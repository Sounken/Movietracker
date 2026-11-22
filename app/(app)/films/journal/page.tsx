import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { prisma } from "@/lib/db";
import { getFilmCards } from "@/lib/films";
import { Rating } from "@/lib/rating-scale";
import { formatHours } from "../home-data";
import JournalFilters from "./JournalFilters";
import styles from "./journal.module.css";

export const metadata: Metadata = { title: "Journal", robots: { index: false } };

const PAGE_SIZE = 100;

const MONTH_NAME = new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "UTC" });
const MONTH_SHORT = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
const WEEKDAY = new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "UTC" });
const DAY_FULL = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Frise de l'année, une case par jour, semaines en colonnes (du lundi au
 * dimanche). Les jours hors de l'année ou à venir restent vides.
 */
function yearGrid(year: number, counts: Map<string, number>, today: string) {
  const first = new Date(Date.UTC(year, 0, 1));
  // Recule au lundi de la première semaine
  const start = new Date(first);
  start.setUTCDate(first.getUTCDate() - ((first.getUTCDay() + 6) % 7));
  const weeks: { key: string; count: number; inYear: boolean; future: boolean }[][] = [];
  const months: { label: string; col: number }[] = [];
  const cursor = new Date(start);
  for (let w = 0; cursor.getUTCFullYear() <= year; w++) {
    const week = [];
    for (let d = 0; d < 7; d++) {
      const key = dayKey(cursor);
      const inYear = cursor.getUTCFullYear() === year;
      if (inYear && cursor.getUTCDate() === 1) months.push({ label: MONTH_SHORT.format(cursor), col: w });
      week.push({ key, count: counts.get(key) ?? 0, inYear, future: key > today });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    weeks.push(week);
  }
  return { weeks, months };
}

/** Une ligne du journal : un visionnage daté, ou un film noté sans date. */
type Entry = {
  id: string;
  tmdbId: number;
  watchedAt: Date;
  note: string | null;
  /** Film noté ou vu sans visionnage daté : date de sa dernière mise à jour. */
  approx: boolean;
};

export default async function JournalPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; genre?: string; limite?: string }>;
}) {
  const [session, params] = await Promise.all([getSession(), searchParams]);
  if (!session) redirect("/login");
  const userId = session.userId;
  const query = (params.q ?? "").trim().slice(0, 80);
  const genre = (params.genre ?? "").slice(0, 40);
  const limit = Math.min(5000, Math.max(PAGE_SIZE, Number(params.limite) || PAGE_SIZE));
  const now = new Date();
  const year = now.getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const monthStart = new Date(Date.UTC(year, now.getUTCMonth(), 1));
  const today = dayKey(now);

  // Tout le journal d'un coup : quelques centaines de lignes légères, et la
  // recherche comme les genres portent sur l'ensemble.
  const [watches, films] = await Promise.all([
    prisma.filmWatch.findMany({
      where: { userId },
      orderBy: [{ watchedAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      select: { id: true, tmdbId: true, watchedAt: true, note: true },
    }),
    prisma.userFilm.findMany({
      where: { userId, OR: [{ rating: { not: null } }, { watched: true }] },
      select: { tmdbId: true, rating: true, runtime: true, watchedAt: true, updatedAt: true },
    }),
  ]);

  // Les films notés sans visionnage daté (avant que noter ne date le film)
  // entrent aussi au journal, à la date de leur dernière mise à jour : sinon
  // il s'arrêtait au dernier import Letterboxd.
  const logged = new Set(watches.map((w) => w.tmdbId));
  const undated: Entry[] = films
    .filter((f) => !logged.has(f.tmdbId))
    .map((f) => {
      const d = f.watchedAt ?? f.updatedAt;
      return {
        id: `u${f.tmdbId}`,
        tmdbId: f.tmdbId,
        watchedAt: new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())),
        note: null,
        approx: !f.watchedAt,
      };
    });
  const all: Entry[] = [...watches.map((w) => ({ ...w, approx: false })), ...undated].sort(
    (a, b) => b.watchedAt.getTime() - a.watchedAt.getTime(),
  );

  const cards = await getFilmCards([...new Set(all.map((e) => e.tmdbId))]);
  const ratingOf = new Map(films.map((e) => [e.tmdbId, e.rating]));
  const runtimeOf = new Map(films.map((e) => [e.tmdbId, e.runtime ?? 0]));

  // Un visionnage est un revisionnage s'il n'est pas le premier du film.
  const firstIds = new Set<string>();
  const seenFilm = new Set<number>();
  for (const e of [...all].reverse()) {
    if (!seenFilm.has(e.tmdbId)) firstIds.add(e.id);
    seenFilm.add(e.tmdbId);
  }

  // ——— Filtres : titre (accents ignorés) et genre ———
  const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const genreCount = new Map<string, number>();
  for (const id of new Set(all.map((e) => e.tmdbId))) {
    for (const g of cards.get(id)?.genres ?? []) genreCount.set(g, (genreCount.get(g) ?? 0) + 1);
  }
  const genres = [...genreCount].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  const filtered = all.filter((e) => {
    const card = cards.get(e.tmdbId);
    if (genre && !card?.genres.includes(genre)) return false;
    if (query && !fold(card?.title ?? "").includes(fold(query))) return false;
    return true;
  });
  const filtering = Boolean(query || genre);
  const shown = filtered.slice(0, limit);
  const hasMore = filtered.length > limit;
  const total = all.length;

  // ——— Chiffres de l'année (toujours sur tout le journal) ———
  const yearWatches = all.filter((e) => e.watchedAt >= yearStart);
  const minutes = (list: { tmdbId: number }[]) => list.reduce((s, w) => s + (runtimeOf.get(w.tmdbId) ?? 0), 0);
  const yearMinutes = minutes(yearWatches);
  const yearRatings = [...new Set(yearWatches.map((w) => w.tmdbId))]
    .map((id) => ratingOf.get(id))
    .filter((r): r is number => r != null);
  const avgRating = yearRatings.length ? yearRatings.reduce((a, b) => a + b, 0) / yearRatings.length : null;
  const stats = [
    { label: `Visionnages ${year}`, value: yearWatches.length },
    { label: "Ce mois-ci", value: yearWatches.filter((w) => w.watchedAt >= monthStart).length },
    { label: `Note moyenne ${year}`, value: avgRating != null ? <Rating value={Math.round(avgRating * 10) / 10} /> : "—" },
    { label: "Devant l'écran", value: yearMinutes > 0 ? formatHours(yearMinutes) : "—" },
  ];

  const counts = new Map<string, number>();
  for (const w of yearWatches) counts.set(dayKey(w.watchedAt), (counts.get(dayKey(w.watchedAt)) ?? 0) + 1);
  const grid = yearGrid(year, counts, today);

  // Faits marquants, à côté de la frise
  const byMonth = new Map<number, number>();
  for (const w of yearWatches) byMonth.set(w.watchedAt.getUTCMonth(), (byMonth.get(w.watchedAt.getUTCMonth()) ?? 0) + 1);
  const bestMonth = [...byMonth].sort((a, b) => b[1] - a[1])[0];
  const bestDay = [...counts].sort((a, b) => b[1] - a[1])[0];

  // ——— Regroupement par mois, dans l'ordre d'affichage ———
  const months: { key: string; name: string; year: number; items: Entry[] }[] = [];
  for (const w of shown) {
    const key = w.watchedAt.toISOString().slice(0, 7);
    if (months.at(-1)?.key !== key) {
      months.push({ key, name: MONTH_NAME.format(w.watchedAt), year: w.watchedAt.getUTCFullYear(), items: [] });
    }
    months.at(-1)!.items.push(w);
  }

  const moreHref = () => {
    const q = new URLSearchParams();
    if (query) q.set("q", query);
    if (genre) q.set("genre", genre);
    q.set("limite", String(limit + PAGE_SIZE));
    return `/films/journal?${q}`;
  };

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div className={styles.sectionSub}>Bibliothèque</div>
        <h2 className={styles.sectionTitle}>Journal</h2>
        <p className={styles.lead}>
          Chaque visionnage daté, revisionnages compris. {total} au total.
        </p>
      </div>

      {total === 0 ? (
        <div className={styles.empty}>
          <p>Votre journal est vide.</p>
          <p className={styles.emptyHint}>
            Sur la fiche d&apos;un film, « Vu aujourd&apos;hui » l&apos;y ajoute.
          </p>
        </div>
      ) : (
        <>
          <div className={styles.stats}>
            {stats.map((s) => (
              <div key={s.label} className={styles.stat}>
                <span className={styles.statVal}>{s.value}</span>
                <span className={styles.statLab}>{s.label}</span>
              </div>
            ))}
          </div>

          {/* L'année en un coup d'œil */}
          <section className={styles.yearCard}>
            <div className={styles.yearHead}>
              <span className={styles.eyebrow}>{year} en un coup d&apos;œil</span>
              <span className={styles.legend}>
                Moins
                {[0, 1, 2, 3].map((l) => (
                  <i key={l} className={styles[`lvl${l}`]} />
                ))}
                Plus
              </span>
            </div>
            <div className={styles.yearBody}>
            <div className={styles.yearScroll}>
              <div className={styles.yearGrid} style={{ gridTemplateColumns: `repeat(${grid.weeks.length}, minmax(0, 1fr))` }}>
                {grid.months.map((m) => (
                  <span key={m.label} className={styles.monthLabel} style={{ gridColumn: m.col + 1 }}>
                    {m.label}
                  </span>
                ))}
                {grid.weeks.map((week, w) =>
                  week.map((d, i) => (
                    <span
                      key={d.key}
                      className={`${styles.day} ${!d.inYear || d.future ? styles.dayOff : styles[`lvl${Math.min(d.count, 3)}`]} ${d.key === today ? styles.dayToday : ""}`}
                      style={{ gridColumn: w + 1, gridRow: i + 2 }}
                      title={d.inYear && !d.future ? `${DAY_FULL.format(new Date(`${d.key}T00:00:00Z`))} : ${d.count} film${d.count > 1 ? "s" : ""}` : undefined}
                    />
                  )),
                )}
              </div>
            </div>
            {bestMonth && (
              <dl className={styles.facts}>
                <div>
                  <dt>Mois record</dt>
                  <dd>
                    <span className={styles.factVal}>{MONTH_NAME.format(new Date(Date.UTC(year, bestMonth[0], 1)))}</span>
                    <span className={styles.factSub}>{bestMonth[1]} film{bestMonth[1] > 1 ? "s" : ""}</span>
                  </dd>
                </div>
                {bestDay && (
                  <div>
                    <dt>Jour record</dt>
                    <dd>
                      <span className={styles.factVal}>
                        {new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${bestDay[0]}T00:00:00Z`))}
                      </span>
                      <span className={styles.factSub}>{bestDay[1]} film{bestDay[1] > 1 ? "s" : ""} dans la journée</span>
                    </dd>
                  </div>
                )}
              </dl>
            )}
            </div>
          </section>

          <JournalFilters query={query} genre={genre} genres={genres} />
          {filtering && (
            <p className={styles.resultCount}>
              {filtered.length === 0
                ? "Aucun film du journal ne correspond."
                : `${filtered.length} visionnage${filtered.length > 1 ? "s" : ""} trouvé${filtered.length > 1 ? "s" : ""}`}
            </p>
          )}

          {/* Mois par mois */}
          {months.map((month) => {
            const monthMinutes = minutes(month.items);
            return (
              <section key={month.key} className={styles.month}>
                <div className={styles.monthSide}>
                  <h3 className={styles.monthName}>{month.name}</h3>
                  {month.year !== year && <span className={styles.monthYear}>{month.year}</span>}
                  <span className={styles.monthMeta}>
                    {month.items.length} film{month.items.length > 1 ? "s" : ""}
                    {monthMinutes > 0 && ` • ${formatHours(monthMinutes)}`}
                  </span>
                </div>
                <ul className={styles.grid}>
                  {month.items.map((w, i) => {
                    const card = cards.get(w.tmdbId);
                    const rating = ratingOf.get(w.tmdbId);
                    return (
                      <li key={w.id}>
                        <Link href={`/film/${w.tmdbId}`} className={styles.card}>
                          <span className={styles.poster}>
                            {card?.posterUrl && (
                              <Image
                                src={card.posterUrl}
                                alt=""
                                fill
                                sizes="(max-width: 768px) 30vw, 160px"
                                style={{ objectFit: "cover" }}
                                loading={i < 6 ? "eager" : undefined}
                              />
                            )}
                            <span
                              className={`${styles.date} ${w.approx ? styles.dateApprox : ""}`}
                              title={w.approx ? "Noté sans date de visionnage : date de la note" : undefined}
                            >
                              <b>{w.watchedAt.getUTCDate()}</b>
                              {WEEKDAY.format(w.watchedAt).replace(".", "")}
                            </span>
                            {!firstIds.has(w.id) && <span className={styles.rewatch}>Revu</span>}
                          </span>
                          <span className={styles.title}>{card?.title ?? "Film inconnu"}</span>
                          <span className={styles.meta}>
                            {card?.year && <span>{card.year}</span>}
                            {card?.year && rating != null && <span>•</span>}
                            {rating != null && <span className={styles.stars}>★ <Rating value={rating} outOf /></span>}
                          </span>
                          {w.note && <span className={styles.note}>« {w.note} »</span>}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}

          {hasMore && (
            <div className={styles.more}>
              <Link href={moreHref()} className={styles.moreBtn} scroll={false}>
                Plus anciens
              </Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
