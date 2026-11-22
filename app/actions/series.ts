"use server";

import { getSession } from "@/lib/session";
import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { tmdbTitleExists } from "@/lib/tmdb";
import { forgetRating, recordRating, track } from "@/lib/activity";

// Mêmes anciennes routes que pour les films : `/`, `/watchlist` et `/profile`
// n'existent plus depuis la scission Films / Séries, elles ne revalidaient
// donc plus rien et les pages restaient en cache.
function revalidateSeriesPages() {
  revalidatePath("/series");
  revalidatePath("/series/profile");
  revalidatePath("/series/watchlist");
  revalidatePath("/series/favorites");
  // Pas la fiche elle-même : elle est rendue dynamiquement (session) et ses
  // données TMDB ne dépendent pas des actions de l'utilisateur. La revalider
  // purgeait son cache TMDB et forçait un rendu complet dans la réponse de
  // l'action — d'où des clics qui semblaient ne rien faire pendant une seconde.
}

/**
 * Retire de sa bibliothèque une série que TMDB a supprimée ou fusionnée.
 *
 * La fiche n'existant plus, aucun bouton habituel n'est atteignable : sans
 * cette action, l'entrée restait dans la watchlist pour toujours, menant à
 * une 404. Refusé tant que TMDB connaît le titre, pour qu'on ne s'en serve
 * pas à la place des actions normales.
 */
export async function removeDeletedSeries(tmdbId: number) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");
  if (await tmdbTitleExists("tv", tmdbId)) throw new Error("Cette série existe toujours");

  const userId = session.userId;
  await prisma.$transaction([
    prisma.userSeries.deleteMany({ where: { userId, tmdbId } }),
    prisma.userFavoriteSeries.deleteMany({ where: { userId, tmdbId } }),
    prisma.userEpisode.deleteMany({ where: { userId, seriesId: tmdbId } }),
    prisma.userSeason.deleteMany({ where: { userId, seriesId: tmdbId } }),
  ]);
  revalidateSeriesPages();
  redirect("/series/watchlist");
}

// ——— Niveau série (note / avis / watchlist / like) ———

export async function saveSeriesRating(tmdbId: number, rating: number, review: string) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  await prisma.userSeries.upsert({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
    update: { rating, review, watched: true, watchlist: false },
    create: { userId: session.userId, tmdbId, rating, review, watched: true, watchlist: false },
  });
  await track(recordRating(session.userId, "tv", tmdbId, rating, review));

  revalidateSeriesPages();
}

export async function toggleSeriesWatchlist(tmdbId: number) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  const existing = await prisma.userSeries.findUnique({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
  });

  await prisma.userSeries.upsert({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
    update: { watchlist: !existing?.watchlist },
    create: { userId: session.userId, tmdbId, watchlist: true },
  });

  // Pas de revalidation : les pages qui affichent ces listes sont dynamiques
  // (session) et toujours rendues à neuf à la navigation, et l'écran a déjà
  // basculé de façon optimiste. Revalider forçait un rendu complet de la page
  // courante dans la réponse, ce qui retardait l'action et les clics suivants.
}

export async function toggleSeriesLiked(tmdbId: number) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  const existing = await prisma.userSeries.findUnique({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
  });

  await prisma.userSeries.upsert({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
    update: { liked: !existing?.liked },
    create: { userId: session.userId, tmdbId, liked: true },
  });

  // Pas de revalidation : les pages qui affichent ces listes sont dynamiques
  // (session) et toujours rendues à neuf à la navigation, et l'écran a déjà
  // basculé de façon optimiste. Revalider forçait un rendu complet de la page
  // courante dans la réponse, ce qui retardait l'action et les clics suivants.
}

export async function deleteSeriesRating(tmdbId: number) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  const existing = await prisma.userSeries.findUnique({
    where: { userId_tmdbId: { userId: session.userId, tmdbId } },
  });
  if (!existing) return;

  if (!existing.watchlist && !existing.liked) {
    await prisma.userSeries.delete({
      where: { userId_tmdbId: { userId: session.userId, tmdbId } },
    });
  } else {
    await prisma.userSeries.update({
      where: { userId_tmdbId: { userId: session.userId, tmdbId } },
      data: { rating: null, review: "" },
    });
  }
  // Sans note, plus de détail à ré-afficher
  await prisma.ratingDetail.deleteMany({ where: { userId: session.userId, media: "tv", tmdbId } });
  await track(forgetRating(session.userId, "tv", tmdbId));

  revalidateSeriesPages();
}

// ——— Séries préférées (4 emplacements épinglés sur le profil) ———

export async function setFavoriteSeries(position: 1 | 2 | 3 | 4, tmdbId: number | null) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  if (tmdbId === null) {
    await prisma.userFavoriteSeries.deleteMany({
      where: { userId: session.userId, position },
    });
  } else {
    // Retire la série d'un autre emplacement d'abord (contrainte @@unique tmdbId)
    await prisma.userFavoriteSeries.deleteMany({
      where: { userId: session.userId, tmdbId, NOT: { position } },
    });
    await prisma.userFavoriteSeries.upsert({
      where: { userId_position: { userId: session.userId, position } },
      update: { tmdbId },
      create: { userId: session.userId, tmdbId, position },
    });
  }

  revalidatePath("/series/profile");
}

// ——— Niveau épisode ———

// S'assure qu'une ligne UserSeries existe (regarder un épisode = commencer la série).
async function ensureUserSeries(userId: string, seriesId: number) {
  await prisma.userSeries.upsert({
    where: { userId_tmdbId: { userId, tmdbId: seriesId } },
    update: { watched: true, watchlist: false },
    create: { userId, tmdbId: seriesId, watched: true },
  });
}

export async function toggleEpisode(
  seriesId: number,
  seasonNumber: number,
  episodeNumber: number,
  runtime: number | null,
) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  const key = {
    userId_seriesId_seasonNumber_episodeNumber: {
      userId: session.userId,
      seriesId,
      seasonNumber,
      episodeNumber,
    },
  };
  const existing = await prisma.userEpisode.findUnique({ where: key });

  if (existing) {
    await prisma.userEpisode.delete({ where: key });
  } else {
    await prisma.userEpisode.create({
      data: { userId: session.userId, seriesId, seasonNumber, episodeNumber, runtime },
    });
    await ensureUserSeries(session.userId, seriesId);
  }

  /**
   * **La fiche elle-même n'est pas revalidée ici**, contrairement aux autres
   * actions — et c'est volontaire.
   *
   * Une Server Action appelée depuis le client renvoie la page courante
   * re-rendue si elle a été invalidée. Cocher un épisode déclenchait donc un
   * rendu serveur complet de la fiche série : appel TMDB groupé, Wikidata,
   * requêtes Prisma — la page la plus lourde du site. Next exécutant les
   * Server Actions une par une, cocher une saison entière empilait autant de
   * rendus, et **toute navigation lancée pendant ce temps attendait son tour**.
   *
   * Symptôme rapporté en production : depuis une fiche série où l'on venait de
   * cocher beaucoup d'épisodes, cliquer un résultat de recherche ne faisait
   * rien — la page ne changeait qu'au clic suivant, quand React vidait la file.
   *
   * Le suivi est optimiste côté client : la case est déjà cochée à l'écran, le
   * rendu serveur n'apportait rien. Les pages de liste restent invalidées, ce
   * qui ne coûte qu'un marquage de cache sans aucun rendu.
   */
  revalidateSeriesPages();
}

// Marque (ou démarque) toute une saison d'un coup.
export async function setSeasonWatched(
  seriesId: number,
  seasonNumber: number,
  episodes: { episodeNumber: number; runtime: number | null }[],
  watched: boolean,
) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  if (watched) {
    await prisma.userEpisode.createMany({
      data: episodes.map((e) => ({
        userId: session.userId,
        seriesId,
        seasonNumber,
        episodeNumber: e.episodeNumber,
        runtime: e.runtime,
      })),
      skipDuplicates: true,
    });
    await ensureUserSeries(session.userId, seriesId);
  } else {
    await prisma.userEpisode.deleteMany({
      where: { userId: session.userId, seriesId, seasonNumber },
    });
  }

  revalidateSeriesPages();
}

// ——— Note par saison ———

/**
 * Enregistre la note d'une saison (sur 10, demi-points compris).
 * `rating` à null retire la note.
 */
export async function saveSeasonRating(
  seriesId: number,
  seasonNumber: number,
  rating: number | null,
) {
  const session = await getSession();
  if (!session) throw new Error("Non authentifié");

  if (rating === null) {
    await prisma.userSeason.deleteMany({
      where: { userId: session.userId, seriesId, seasonNumber },
    });
  } else {
    // Borné côté serveur : le client ne doit pas pouvoir enregistrer 42/10.
    const bounded = Math.min(10, Math.max(0.5, rating));
    await prisma.userSeason.upsert({
      where: {
        userId_seriesId_seasonNumber: { userId: session.userId, seriesId, seasonNumber },
      },
      update: { rating: bounded },
      create: { userId: session.userId, seriesId, seasonNumber, rating: bounded },
    });
    // Noter une saison, c'est suivre la série.
    await ensureUserSeries(session.userId, seriesId);
  }

  revalidateSeriesPages();
}
