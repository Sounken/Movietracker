"use server";

import { getSession } from "@/lib/session";
import { prisma } from "@/lib/db";
import { fetchFilmDetail, tmdbTitleExists } from "@/lib/tmdb";
import { revalidatePath } from "next/cache";
import { addMissingWatches, parseWatchDate } from "@/lib/journal";
import { parisToday } from "@/lib/releases";
import { forgetRating, recordRating, recordWatch, track } from "@/lib/activity";
import { redirect } from "next/navigation";

// Toutes les pages « monde Films » qui affichent la collection de l'utilisateur.
// `/` n'existe plus (redirigé vers /films par next.config), il fallait donc
// invalider les vraies routes — sinon la page restait en cache et il fallait
// rafraîchir à la main après chaque ajout/notation.
function revalidateFilmPages() {
  revalidatePath("/films");
  revalidatePath("/films/profile");
  revalidatePath("/films/watchlist");
  revalidatePath("/films/favorites");
  revalidatePath("/films/lists");
  // Pas la fiche elle-même : elle est rendue dynamiquement (session) et ses
  // données TMDB ne dépendent pas des actions de l'utilisateur. La revalider
  // purgeait son cache TMDB et forçait un rendu complet dans la réponse de
  // l'action — d'où des clics qui semblaient ne rien faire pendant une seconde.
}

/**
 * Retire de sa bibliothèque un film que TMDB a supprimé ou fusionné.
 * Pendant de `removeDeletedSeries`, mêmes garde-fous.
 */
export async function removeDeletedFilm(tmdbId: number) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");
  if (await tmdbTitleExists("movie", tmdbId)) throw new Error("Ce film existe toujours");

  const userId = session.userId;
  await prisma.$transaction([
    prisma.userFilm.deleteMany({ where: { userId, tmdbId } }),
    prisma.userFavoriteFilm.deleteMany({ where: { userId, tmdbId } }),
    prisma.userListFilm.deleteMany({ where: { tmdbId, list: { userId } } }),
  ]);
  revalidateFilmPages();
  redirect("/films/watchlist");
}

export async function saveRating(tmdbId: number, rating: number, review: string) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  const existing = await prisma.userFilm.findUnique({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
  });

  // Fetch runtime from TMDB if not already stored
  let runtime = existing?.runtime ?? null;
  if (!runtime) {
    const detail = await fetchFilmDetail(tmdbId);
    runtime = detail?.runtime ?? null;
  }

  // Noter un film = film vu → on le retire de la watchlist (« à voir »).
  await prisma.userFilm.upsert({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
    update: { rating, review, watched: true, watchlist: false, ...(runtime ? { runtime } : {}) },
    create: { userId: session.userId, tmdbId, rating, review, watched: true, watchlist: false, runtime },
  });
  await track(recordRating(session.userId, "movie", tmdbId, rating, review));

  revalidateFilmPages();
}

export async function addFilm(data: {
  tmdbId: number;
  rating: number | null;
  review: string;
  watched: boolean;
  watchedAt: string | null;
}) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  const detail = await fetchFilmDetail(data.tmdbId);
  const runtime = detail?.runtime ?? null;

  await prisma.userFilm.upsert({
    where: { userId_tmdbId: { userId: session.userId, tmdbId: data.tmdbId } },
    update: {
      rating: data.rating,
      review: data.review,
      watched: data.watched,
      watchedAt: data.watchedAt ? new Date(data.watchedAt) : null,
      runtime,
      // Un film noté n'est plus « à voir » : on le sort de la watchlist.
      ...(data.rating != null ? { watchlist: false } : {}),
    },
    create: {
      userId: session.userId,
      tmdbId: data.tmdbId,
      rating: data.rating,
      review: data.review,
      watched: data.watched,
      watchedAt: data.watchedAt ? new Date(data.watchedAt) : null,
      runtime,
      ...(data.rating != null ? { watchlist: false } : {}),
    },
  });

  if (data.rating != null) {
    await track(recordRating(session.userId, "movie", data.tmdbId, data.rating, data.review));
  }

  // Une date de visionnage saisie à l'ajout devient une ligne du journal.
  const watchedAt = data.watched ? parseWatchDate(data.watchedAt) : null;
  if (watchedAt) {
    const [created] = await addMissingWatches(session.userId, data.tmdbId, [watchedAt]);
    if (created) await track(recordWatch(session.userId, data.tmdbId, created.id, false));
  } else if (data.rating != null) {
    // Noter un film sans date le date du jour dans le journal, s'il n'y est pas
    // encore : sans cela, le journal s'arrêtait au dernier import Letterboxd.
    // Pas d'activité en plus, la note en crée déjà une.
    const logged = await prisma.filmWatch.count({ where: { userId: session.userId, tmdbId: data.tmdbId } });
    if (logged === 0) await addMissingWatches(session.userId, data.tmdbId, [new Date(`${parisToday()}T00:00:00Z`)]);
  }

  revalidateFilmPages();
  revalidatePath("/films/journal");
}

export async function toggleWatchlist(tmdbId: number) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  const existing = await prisma.userFilm.findUnique({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
  });

  await prisma.userFilm.upsert({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
    update: { watchlist: !existing?.watchlist },
    create: { userId: session.userId, tmdbId, watchlist: true },
  });

  // Pas de revalidation : les pages qui affichent ces listes sont dynamiques
  // (session) et toujours rendues à neuf à la navigation, et l'écran a déjà
  // basculé de façon optimiste. Revalider forçait un rendu complet de la page
  // courante dans la réponse, ce qui retardait l'action et les clics suivants.
}

export async function deleteRating(tmdbId: number) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  const existing = await prisma.userFilm.findUnique({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
  });

  if (!existing) return;

  if (!existing.watchlist && !existing.liked) {
    await prisma.userFilm.delete({
      where: { userId_tmdbId: { userId: session.userId, tmdbId } },
    });
  } else {
    await prisma.userFilm.update({
      where: { userId_tmdbId: { userId: session.userId, tmdbId } },
      data: { rating: null, review: "" },
    });
  }
  // Sans note, plus de détail à ré-afficher
  await prisma.ratingDetail.deleteMany({ where: { userId: session.userId, media: "movie", tmdbId } });
  await track(forgetRating(session.userId, "movie", tmdbId));

  revalidateFilmPages();
}

export async function toggleLiked(tmdbId: number) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  const existing = await prisma.userFilm.findUnique({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
  });

  await prisma.userFilm.upsert({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
    update: { liked: !existing?.liked },
    create: { userId: session.userId, tmdbId, liked: true },
  });

  // Pas de revalidation : les pages qui affichent ces listes sont dynamiques
  // (session) et toujours rendues à neuf à la navigation, et l'écran a déjà
  // basculé de façon optimiste. Revalider forçait un rendu complet de la page
  // courante dans la réponse, ce qui retardait l'action et les clics suivants.
}
