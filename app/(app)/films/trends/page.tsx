import type { Metadata } from "next";
import { Suspense } from "react";
import { getFilmTrends, parsePeriod, type Period } from "@/lib/trends";
import { fetchFilmDetail } from "@/lib/tmdb";
import TrendsPalmares from "./TrendsPalmares";
import styles from "./palmares.module.css";

export const metadata: Metadata = {
  title: "Tendances films : les plus vus et les mieux notés",
  description:
    "Les films les plus vus, les plus aimés et les mieux notés par les membres de MovieTracker, sur la période de votre choix.",
  // Les filtres passent par l'URL : sans canonique, chaque combinaison serait
  // une page distincte pour Google.
  alternates: { canonical: "/films/trends" },
};

// Une seule agrégation (cachée) pour tout le contenu, plus la fiche du n°1
// pour le fond du hero : un seul boundary Suspense, l'en-tête reste immédiat.
async function TrendsContent({ period }: { period: Period }) {
  const data = await getFilmTrends(period);
  const top = data.topWatched[0] ?? data.topRated[0] ?? null;
  const detail = top ? await fetchFilmDetail(top.tmdbId) : null;

  return (
    <TrendsPalmares
      period={period}
      data={data}
      hero={top ? { ...top, backdropUrl: detail?.backdropUrl ?? "", overview: detail?.overview ?? "" } : null}
    />
  );
}

export default async function TrendsPage({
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
      <TrendsContent period={period} />
    </Suspense>
  );
}
