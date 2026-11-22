"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import type { TmdbDiscoverFilm } from "@/lib/tmdb";
import { useRestorableList, appendUnique } from "@/app/(app)/components/use-restorable-list";
import styles from "./discover.module.css";
import LibraryBadge, { useLibraryLookup, useLibraryRating } from "./LibraryBadge";
import type { LibraryStatus } from "@/lib/library-status";
import { Rating } from "@/lib/rating-scale";

const PlusIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" width="36" height="36" strokeLinecap="round">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

const SpinnerIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" width="28" height="28" className={styles.spin}>
    <path d="M12 2a10 10 0 0 1 10 10" strokeLinecap="round" />
  </svg>
);

export default function DiscoverGrid({
  initialFilms,
  category,
  genre,
  minYear = "",
  maxYear = "",
  minRating = "",
  providers = "",
  keyword = "",
  emptyMessage,
  libraryStatus,
}: {
  initialFilms: TmdbDiscoverFilm[];
  category: string;
  genre: string;
  minYear?: string;
  maxYear?: string;
  minRating?: string;
  providers?: string;
  /** Mot-clé TMDB (« Thème » d'une fiche). */
  keyword?: string;
  emptyMessage?: string;
  /** Absent hors connexion : aucune pastille. */
  libraryStatus?: LibraryStatus;
}) {
  const statusOf = useLibraryLookup(libraryStatus);
  const ratingOf = useLibraryRating(libraryStatus);
  // La clé inclut les filtres : changer de genre ou de plateforme doit repartir
  // d'une liste vierge, pas reprendre celle d'un autre réglage.
  const {
    items: films,
    setItems: setFilms,
    page,
    setPage,
    hasMore,
    setHasMore,
    save,
  } = useRestorableList<TmdbDiscoverFilm>(
    `films:${category}:${genre}:${minYear}:${maxYear}:${minRating}:${providers}:${keyword}`,
    initialFilms,
    initialFilms.length === 20,
  );
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);

  const loadMore = useCallback(() => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);

    const nextPage = page + 1;
    const params = new URLSearchParams({ category, page: String(nextPage) });
    if (genre) params.set("genre", genre);
    if (minYear) params.set("minYear", minYear);
    if (maxYear) params.set("maxYear", maxYear);
    if (minRating) params.set("minRating", minRating);
    if (providers) params.set("providers", providers);
    if (keyword) params.set("keyword", keyword);

    fetch(`/api/discover?${params}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((more: TmdbDiscoverFilm[]) => {
        setFilms((prev) => appendUnique(prev, more));
        setPage(nextPage);
        if (more.length < 20) setHasMore(false);
      })
      .finally(() => {
        loadingRef.current = false;
        setLoading(false);
      });
    // Les setters viennent de `useRestorableList` et sont stables (useCallback
    // sans dépendance) : les déclarer ne provoque aucun recalcul.
  }, [category, genre, minYear, maxYear, minRating, providers, keyword, page, setFilms, setPage, setHasMore]);

  // Scroll infini : la carte « Afficher plus » se déclenche seule à l'approche
  const sentinelRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { rootMargin: "400px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loadMore]);

  if (films.length === 0) {
    return (
      <div className={styles.empty}>
        {emptyMessage ?? "Aucun film trouvé pour ces filtres."}
      </div>
    );
  }

  return (
    <div className={`${styles.grid} stagger`}>
      {films.map((film, i) => (
        <Link key={film.id} href={`/film/${film.id}`} className={styles.filmCard} onClick={save}>
          <div className={styles.poster}>
            {film.posterUrl && (
              <Image
                /* Premières affiches au-dessus de la ligne de flottaison : chargées tout de suite (LCP) */
                loading={i < 6 ? "eager" : undefined}
                src={film.posterUrl}
                alt=""
                fill
                sizes="(max-width: 768px) 50vw, 200px"
                style={{ objectFit: "cover" }}
              />
            )}
            {film.voteAverage > 0 && (
              <div className={styles.score}>★ <Rating value={film.voteAverage} /></div>
            )}
            <LibraryBadge kind={statusOf(film.id)} />
          </div>
          <div className={styles.info}>
            <div className={styles.title}>{film.title}</div>
            {(film.year || ratingOf(film.id) !== null) && (
              <div className={`${styles.year} ${styles.metaRow}`}>
                {film.year && <span>{film.year}</span>}
                {film.year && ratingOf(film.id) !== null && <span>•</span>}
                {ratingOf(film.id) !== null && (
                  <span className={styles.myRating}>★ <Rating value={ratingOf(film.id)} outOf /></span>
                )}
              </div>
            )}
          </div>
        </Link>
      ))}

      {hasMore && (
        <button
          ref={sentinelRef}
          className={`${styles.filmCard} ${styles.loadMoreCard}`}
          onClick={loadMore}
          disabled={loading}
        >
          <div className={styles.loadMorePoster}>
            {loading ? <SpinnerIcon /> : <PlusIcon />}
          </div>
          <div className={styles.info}>
            <div className={styles.title}>
              {loading ? "Chargement…" : "Afficher plus"}
            </div>
          </div>
        </button>
      )}
    </div>
  );
}
