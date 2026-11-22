"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import styles from "./journal.module.css";

/** Genres proposés d'emblée ; les autres restent dans « Plus ». */
const VISIBLE_GENRES = 8;

/**
 * Recherche par titre et filtre par genre du journal. Tout passe par l'URL
 * (`?q=`, `?genre=`) : le filtrage se fait côté serveur, sur tout le journal.
 */
export default function JournalFilters({
  query,
  genre,
  genres,
}: {
  query: string;
  genre: string;
  genres: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [text, setText] = useState(query);
  const [allGenres, setAllGenres] = useState(false);
  const [pending, startTransition] = useTransition();

  const go = (q: string, g: string) => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (g) params.set("genre", g);
    const s = params.toString();
    startTransition(() => router.replace(`${pathname}${s ? `?${s}` : ""}`, { scroll: false }));
  };

  // Recherche à la frappe, après une courte pause
  useEffect(() => {
    if (text.trim() === query) return;
    const t = setTimeout(() => go(text, genre), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const visible = allGenres ? genres : genres.slice(0, VISIBLE_GENRES);
  // Le genre choisi reste visible même s'il est replié dans « Plus »
  if (genre && !visible.includes(genre)) visible.push(genre);

  return (
    <div className={styles.filters} data-pending={pending || undefined}>
      <label className={styles.search}>
        <Search size={16} aria-hidden />
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Chercher un film du journal"
          aria-label="Chercher un film du journal"
        />
        {text && (
          <button type="button" className={styles.searchClear} onClick={() => setText("")} aria-label="Effacer">
            <X size={14} />
          </button>
        )}
      </label>

      {genres.length > 0 && (
        <div className={styles.genres}>
          <button
            type="button"
            className={`${styles.genre} ${!genre ? styles.genreOn : ""}`}
            onClick={() => go(text, "")}
          >
            Tous
          </button>
          {visible.map((g) => (
            <button
              key={g}
              type="button"
              className={`${styles.genre} ${genre === g ? styles.genreOn : ""}`}
              onClick={() => go(text, genre === g ? "" : g)}
            >
              {g}
            </button>
          ))}
          {genres.length > VISIBLE_GENRES && (
            <button type="button" className={styles.genreMore} onClick={() => setAllGenres((v) => !v)}>
              {allGenres ? "Moins" : `Plus (${genres.length - VISIBLE_GENRES})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
