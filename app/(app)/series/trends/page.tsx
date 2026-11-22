import type { Metadata } from "next";
import { Suspense } from "react";
import { getSeriesTrends, parsePeriod, type Period } from "@/lib/trends";
import { fetchSeriesDetail } from "@/lib/tmdb";
import TrendsPalmares from "../../films/trends/TrendsPalmares";
import styles from "../../films/trends/palmares.module.css";

export const metadata: Metadata = {
  title: "Tendances séries : les plus suivies et les mieux notées",
  description:
    "Les séries les plus suivies, les plus aimées et les mieux notées par les membres de MovieTracker, sur la période de votre choix.",
  // Les filtres passent par l'URL : sans canonique, chaque combinaison serait
  // une page distincte pour Google.
  alternates: { canonical: "/series/trends" },
};

// Même architecture que les tendances films.
async function SeriesTrendsContent({ period }: { period: Period }) {
  const data = await getSeriesTrends(period);
  const top = data.topWatched[0] ?? data.topRated[0] ?? null;
  const detail = top ? await fetchSeriesDetail(top.tmdbId).catch(() => null) : null;

  return (
    <TrendsPalmares
      period={period}
      data={data}
      hero={top ? { ...top, backdropUrl: detail?.backdropUrl ?? "", overview: detail?.overview ?? "" } : null}
      basePath="/series/trends"
      mediaBase="/series"
      media="series"
    />
  );
}

export default async function SeriesTrendsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const { period: periodParam } = await searchParams;
  const period = parsePeriod(periodParam);

  return (
    <Suspense
      fallback={
        <div className={styles.page} data-hero>
          <div className={`${styles.skeleton} ${styles.skeletonHero}`} />
          <div className={`${styles.skeleton} ${styles.skeletonMain}`} />
        </div>
      }
    >
      <SeriesTrendsContent period={period} />
    </Suspense>
  );
}
