import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/db";
import { bilanYears, computeBilan } from "@/lib/bilan";
import { fetchFilmDetail } from "@/lib/tmdb";
import BilanStories from "./BilanStories";

export const metadata: Metadata = { title: "Bilan de l'année", robots: { index: false } };

/**
 * Bilan de l'année en « stories » : des diapositives plein écran qu'on fait
 * défiler, puis une carte récapitulative à partager.
 */
export default async function BilanPage({
  searchParams,
}: {
  searchParams: Promise<{ annee?: string }>;
}) {
  const [session, { annee }] = await Promise.all([getSession(), searchParams]);
  if (!session) redirect("/login");

  const years = await bilanYears(session.userId);
  const year = years.includes(Number(annee)) ? Number(annee) : years[0];
  const [bilan, user] = await Promise.all([
    computeBilan(session.userId, year),
    prisma.user.findUnique({ where: { id: session.userId }, select: { name: true } }),
  ]);

  // Le fond du film de l'année (diapositive « Votre film de l'année »)
  const favorite = bilan.topFilms[0];
  const favoriteDetail = favorite ? await fetchFilmDetail(favorite.tmdbId) : null;

  return (
    <BilanStories
      bilan={bilan}
      years={years}
      name={user?.name ?? ""}
      ongoing={year === new Date().getUTCFullYear()}
      favoriteBackdrop={favoriteDetail?.backdropUrl ?? ""}
    />
  );
}
