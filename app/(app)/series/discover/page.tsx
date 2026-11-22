import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { X } from "lucide-react";
import { getSession } from "@/lib/session";
import { getUserWatchProviders } from "@/lib/user-settings";
import { fetchDiscoverSeries, fetchKeywordName, fetchOnTheAirSeries, fetchSeriesLogo } from "@/lib/tmdb";
import { fetchForYouSeries } from "@/lib/recommendations";
import { parseProviders } from "@/lib/watch-providers";
import { discoverQuery, parseDiscoverParams } from "@/lib/discover-params";
import { getSeriesLibraryStatus } from "@/lib/library-status";
import HeroCarousel from "../../components/HeroCarousel";
import SeriesDiscoverFilters from "./SeriesDiscoverFilters";
import SeriesDiscoverGrid from "./SeriesDiscoverGrid";
import styles from "../../films/discover/discover.module.css";

export const metadata: Metadata = {
  title: "Découvrir des séries : du moment, populaires, mieux notées",
  description:
    "Les séries du moment, les plus populaires et les mieux notées. Filtrez par genre, année, note ou plateforme de streaming : Netflix, Prime Video, Disney+…",
  // Les filtres passent par l'URL : sans canonique, chaque combinaison serait
  // une page distincte pour Google.
  alternates: { canonical: "/series/discover" },
};

export default async function SeriesDiscoverPage({
  searchParams,
}: {
  searchParams: Promise<{
    category?: string;
    genre?: string;
    anime?: string;
    minYear?: string;
    maxYear?: string;
    minRating?: string;
    providers?: string;
    keyword?: string;
  }>;
}) {
  const [session, raw] = await Promise.all([getSession(), searchParams]);

  // Filtres invalides déjà redirigés par le proxy ; filet (cf. films/discover).
  const { params, valid } = parseDiscoverParams((k) => raw[k as keyof typeof raw], "tv");
  if (!valid) redirect(`/series/discover${discoverQuery(params)}`);

  const { genre, anime, minYear, maxYear, minRating, providers, keyword } = params;

  // Sans compte, « Pour vous » n'a rien sur quoi se baser : on retombe sur Populaires.
  const category = params.category === "for_you" && !session ? "popular" : params.category;

  // Le carrousel n'est destiné qu'aux visiteurs non connectés, comme sur
  // « Découvrir » côté films : les connectés l'ont déjà sur leur accueil.
  const showHero = !session;

  const [series, onAir, libraryStatus, myProviders, keywordName] = await Promise.all([
    category === "for_you" && session
      ? fetchForYouSeries(session.userId)
      : fetchDiscoverSeries(category, {
          genreId: genre ? Number(genre) : null,
          anime,
          minYear,
          maxYear,
          minRating: minRating ? Number(minRating) : undefined,
          providers: parseProviders(providers),
          keywordId: keyword ? Number(keyword) : null,
        }),
    showHero ? fetchOnTheAirSeries() : Promise.resolve([]),
    getSeriesLibraryStatus(session?.userId ?? null),
    getUserWatchProviders(session?.userId),
    keyword ? fetchKeywordName(Number(keyword)) : Promise.resolve(null),
  ]);

  const heroLogos = Object.fromEntries(
    (
      await Promise.all(onAir.map(async (m) => [m.id, await fetchSeriesLogo(m.id)] as const))
    ).filter((entry): entry is readonly [number, string] => entry[1] !== null),
  ) as Record<number, string>;

  return (
    <div className={styles.page}>
      {showHero && onAir.length > 0 && (
        <>
          <div className={styles.header}>
            <div className={styles.sectionSub}>01 — À l&apos;affiche</div>
            <h2 className={styles.sectionTitle}>Séries du moment</h2>
          </div>

          <HeroCarousel movies={onAir} logos={heroLogos} kind="series" />
        </>
      )}

      <div className={styles.header}>
        <div className={styles.sectionSub}>
          {showHero && onAir.length > 0 ? "02" : "01"} — Explorer
        </div>
        <h2 className={styles.sectionTitle}>
          {category === "for_you" ? "Pour vous" : "Découvrir des séries"}
        </h2>
      </div>

      {/* Thème venu d'une fiche (mot-clé TMDB) : rappelé ici, retirable. */}
      {keyword && (
        <Link href={`/series/discover${discoverQuery({ ...params, keyword: "" })}`} className={styles.themeChip}>
          Thème : {keywordName ?? `#${keyword}`}
          <X size={13} aria-label="Retirer le thème" />
        </Link>
      )}

      <Suspense fallback={null}>
        <SeriesDiscoverFilters
          category={category}
          genre={genre}
          anime={anime}
          minYear={minYear}
          maxYear={maxYear}
          minRating={minRating}
          providers={providers}
          showForYou={Boolean(session)}
          myProviders={session ? myProviders : null}
        />
      </Suspense>

      <SeriesDiscoverGrid
        key={`${category}-${genre}-${anime}-${minYear}-${maxYear}-${minRating}-${providers}-${keyword}`}
        initialSeries={series}
        category={category}
        genre={genre}
        anime={anime}
        minYear={minYear}
        maxYear={maxYear}
        minRating={minRating}
        providers={providers}
        keyword={keyword}
        libraryStatus={libraryStatus}
        emptyMessage={
          category === "for_you"
            ? "Notez quelques séries pour que l'on puisse vous en conseiller."
            : undefined
        }
      />
    </div>
  );
}
