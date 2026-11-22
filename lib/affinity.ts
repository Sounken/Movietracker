import "server-only";
import { prisma } from "@/lib/db";

/**
 * Affinité de goûts entre deux membres : l'écart moyen de leurs notes sur
 * les titres notés par les deux.
 *
 * 0 point d'écart moyen donne 100 %, 2,5 points 50 %, 5 points ou plus 0 %.
 * À 10 % par point d'écart, presque tout le monde sortait autour de 90 % : on
 * se met vite d'accord à un point près sur les films qu'on a tous deux vus.
 */

/** En dessous, pas de pourcentage : trop peu de titres en commun. */
export const AFFINITY_MIN_COMMON = 3;

export type Affinity = {
  /** Pourcentage, ou `null` sous le seuil de titres en commun. */
  percent: number | null;
  common: number;
  /** Le titre sur lequel les deux sont le plus d'accord (à note égale, la plus haute). */
  agree: { tmdbId: number; mine: number; theirs: number } | null;
};

export type RatedTitle = { tmdbId: number; rating: number | null };

/** Notes indexées par titre, pour comparer un membre à plusieurs autres. */
export function ratingMap(titles: RatedTitle[]): Map<number, number> {
  return new Map(titles.filter((t) => t.rating != null).map((t) => [t.tmdbId, t.rating!]));
}

export function computeAffinity(mine: Map<number, number>, theirs: RatedTitle[]): Affinity {
  const common = theirs
    .filter((t): t is { tmdbId: number; rating: number } => t.rating != null && mine.has(t.tmdbId))
    .map((t) => {
      const my = mine.get(t.tmdbId)!;
      return { tmdbId: t.tmdbId, mine: my, theirs: t.rating, gap: Math.abs(t.rating - my) };
    });
  if (common.length === 0) return { percent: null, common: 0, agree: null };

  const meanGap = common.reduce((s, c) => s + c.gap, 0) / common.length;
  const best = [...common].sort((a, b) => a.gap - b.gap || b.mine - a.mine)[0];
  return {
    percent: common.length >= AFFINITY_MIN_COMMON ? Math.max(0, Math.round(100 - meanGap * 20)) : null,
    common: common.length,
    agree: { tmdbId: best.tmdbId, mine: best.mine, theirs: best.theirs },
  };
}

/** Affinité entre deux membres, sur les films ou sur les séries. */
export async function getAffinity(viewerId: string, otherId: string, media: "movie" | "tv"): Promise<Affinity> {
  const where = (userId: string) => ({ userId, rating: { not: null } });
  const select = { tmdbId: true, rating: true } as const;
  const [mine, theirs] =
    media === "movie"
      ? await Promise.all([
          prisma.userFilm.findMany({ where: where(viewerId), select }),
          prisma.userFilm.findMany({ where: where(otherId), select }),
        ])
      : await Promise.all([
          prisma.userSeries.findMany({ where: where(viewerId), select }),
          prisma.userSeries.findMany({ where: where(otherId), select }),
        ]);
  return computeAffinity(ratingMap(mine), theirs);
}
