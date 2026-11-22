"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Quote } from "lucide-react";
import type { Period, TitleRanking, TrendsData } from "@/lib/trends";
import { Rating } from "@/lib/rating-scale";
import styles from "./palmares.module.css";

type TabKey = "watched" | "liked" | "rated" | "watchlisted";

const PERIOD_LABELS: Record<Period, string> = { week: "Cette semaine", month: "Ce mois", year: "Cette année" };
const PERIOD_SHORT: Record<Period, string> = { week: "de la semaine", month: "du mois", year: "de l'année" };

const TABS: { key: TabKey; label: string; unit: string }[] = [
  { key: "watched", label: "Les plus vus", unit: "vues" },
  { key: "liked", label: "Les plus aimés", unit: "j'aime" },
  { key: "rated", label: "Les mieux notés", unit: "notes" },
  { key: "watchlisted", label: "Les plus attendus", unit: "en liste" },
];

// Teintes des genres : la palette de la charte, du plus présent au moins présent
const GENRE_TINTS = ["var(--accent)", "var(--gold)", "#c98a6b", "#8f6f5c", "#6f5a4d", "#54463d", "#3f3530"];

function timeAgo(iso: string) {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `il y a ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.floor(h / 24)} j`;
}

function Avatar({ url, name, size }: { url: string | null; name: string; size: number }) {
  return url ? (
    <Image src={url} alt="" width={size} height={size} className={styles.avatar} style={{ width: size, height: size }} />
  ) : (
    <span className={styles.avatarFallback} style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {name[0]?.toUpperCase()}
    </span>
  );
}

/** Ce qu'affiche la ligne d'un titre selon le palmarès. */
function Score({ film, tab }: { film: TitleRanking; tab: (typeof TABS)[number] }) {
  if (tab.key === "rated" && film.avgRating != null) {
    return (
      <span className={styles.score}>
        ★ <Rating value={film.avgRating} />
      </span>
    );
  }
  return (
    <span className={styles.score}>
      {film.count} <small>{tab.unit}</small>
    </span>
  );
}

/**
 * Tendances en « palmarès » (films ou séries) : le n°1 de la période en hero,
 * un podium, le classement, puis les avis, les genres et les membres actifs.
 */
export default function TrendsPalmares({
  period,
  data,
  hero,
  basePath = "/films/trends",
  mediaBase = "/film",
  media = "film",
}: {
  period: Period;
  data: TrendsData;
  hero: (TitleRanking & { backdropUrl: string; overview: string }) | null;
  /** Route de la page, pour les liens de période. */
  basePath?: string;
  /** « /film » ou « /series ». */
  mediaBase?: string;
  media?: "film" | "series";
}) {
  const isSeries = media === "series";
  // Les profils publics sont scindés par monde, comme les fiches
  const profileBase = isSeries ? "/series/user" : "/user";
  const [tabKey, setTabKey] = useState<TabKey>("watched");
  const tab = TABS.find((t) => t.key === tabKey)!;
  const list = {
    watched: data.topWatched,
    liked: data.topLiked,
    rated: data.topRated,
    watchlisted: data.topWatchlisted,
  }[tabKey];
  const podium = list.slice(0, 3);
  // Le classement tient sur deux colonnes : un nombre pair de lignes, sans trou
  const next = list.slice(3, 13);
  const rest = next.slice(0, next.length - (next.length % 2));
  const { stats } = data;
  // Une note sans texte n'a rien à citer
  const written = data.recentReviews.filter((r) => r.review.trim()).slice(0, 6);
  // Deux colonnes : un nombre pair d'avis (sauf s'il n'y en a qu'un)
  const quotes = written.length > 1 ? written.slice(0, written.length - (written.length % 2)) : written;
  const genres = data.genres.slice(0, 6);
  const maxGenre = genres[0]?.percent ?? 1;

  return (
    <div className={styles.page} {...(hero ? { "data-hero": "" } : {})}>
      {hero && (
        <section className={styles.hero}>
          {hero.backdropUrl && (
            <div className={styles.kb}>
              <Image src={hero.backdropUrl} alt="" fill priority sizes="100vw" style={{ objectFit: "cover" }} />
            </div>
          )}
          <div className={styles.veil} />

          <div className={styles.heroText}>
            <div className={styles.kicker}>
              <span className={styles.dot} />
              {isSeries ? "La série" : "Le film"} {PERIOD_SHORT[period]} sur MovieTracker
            </div>
            <div className={styles.bigRank}>N°1</div>
            <h1 className={styles.heroTitle} style={{ fontSize: hero.title.length > 22 ? 44 : 64 }}>
              {hero.title}
            </h1>
            <div className={styles.heroMeta}>
              <span>{hero.year}</span>
              {hero.genres.length > 0 && <span>{hero.genres.slice(0, 2).join(", ")}</span>}
              <span className={styles.heroCount}>
                Vu {hero.count} fois
                {hero.avgRating != null && (
                  <>
                    {" "}• ★ <Rating value={hero.avgRating} />
                  </>
                )}
              </span>
            </div>
            {hero.overview && <p className={styles.synopsis}>{hero.overview}</p>}
            <div className={styles.actions}>
              <Link href={`${mediaBase}/${hero.tmdbId}`} className={styles.btnP}>
                Voir la fiche
              </Link>
            </div>
          </div>

          {/* La période en chiffres, en verre sombre */}
          <aside className={styles.pulse}>
            <div className={styles.periods}>
              {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
                <Link
                  key={p}
                  href={`${basePath}${p === "month" ? "" : `?period=${p}`}`}
                  className={`${styles.period} ${p === period ? styles.periodOn : ""}`}
                  scroll={false}
                >
                  {PERIOD_LABELS[p]}
                </Link>
              ))}
            </div>
            <dl className={styles.pulseStats}>
              <div>
                <dd>{stats.totalWatched.toLocaleString("fr")}</dd>
                <dt>{isSeries ? "Séries suivies" : "Films vus"}</dt>
              </div>
              <div>
                <dd>{stats.totalRated.toLocaleString("fr")}</dd>
                <dt>Notes</dt>
              </div>
              <div>
                <dd>{stats.totalReviews.toLocaleString("fr")}</dd>
                <dt>Avis</dt>
              </div>
              <div>
                <dd>{stats.totalHours.toLocaleString("fr")}h</dd>
                <dt>Devant l&apos;écran</dt>
              </div>
            </dl>
          </aside>
        </section>
      )}

      <div className={hero ? styles.below : undefined}>
        {/* ——— Palmarès ——— */}
        <div className={styles.head}>
          <div>
            <div className={styles.sectionSub}>Communauté • {PERIOD_LABELS[period]}</div>
            <h2 className={styles.sectionTitle}>Le palmarès</h2>
          </div>
          <div className={styles.tabs} role="tablist">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={t.key === tabKey}
                className={`${styles.tab} ${t.key === tabKey ? styles.tabOn : ""}`}
                onClick={() => setTabKey(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {list.length === 0 ? (
          <div className={styles.empty}>Pas encore assez d&apos;activité sur cette période.</div>
        ) : (
          <>
            <ol className={styles.podium}>
              {podium.map((film, i) => (
                <li key={film.tmdbId} className={styles.podiumItem}>
                  <span className={styles.podiumNum}>{i + 1}</span>
                  <Link href={`${mediaBase}/${film.tmdbId}`} className={styles.podiumCard}>
                    <span className={styles.podiumPoster}>
                      {film.posterUrl && (
                        <Image src={film.posterUrl} alt="" fill sizes="(max-width: 768px) 45vw, 260px" style={{ objectFit: "cover" }} />
                      )}
                    </span>
                    <span className={styles.podiumTitle}>{film.title}</span>
                    <span className={styles.podiumMeta}>
                      {film.year}
                      {film.genres[0] && <> • {film.genres[0]}</>}
                    </span>
                    <Score film={film} tab={tab} />
                  </Link>
                </li>
              ))}
            </ol>

            {rest.length > 0 && (
              <ol className={styles.chart} start={4}>
                {rest.map((film, i) => (
                  <li key={film.tmdbId}>
                    <Link href={`${mediaBase}/${film.tmdbId}`} className={styles.chartRow}>
                      <span className={styles.chartNum}>{i + 4}</span>
                      <span className={styles.chartPoster}>
                        {film.posterUrl && <Image src={film.posterUrl} alt="" fill sizes="44px" style={{ objectFit: "cover" }} />}
                      </span>
                      <span className={styles.chartText}>
                        <span className={styles.chartTitle}>{film.title}</span>
                        <span className={styles.chartMeta}>
                          {film.year}
                          {film.genres.length > 0 && <> • {film.genres.slice(0, 2).join(", ")}</>}
                        </span>
                      </span>
                      <Score film={film} tab={tab} />
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}

        {/* ——— Avis ——— */}
        {quotes.length > 0 && (
          <section className={styles.block}>
            <h3 className={styles.blockTitle}>Ce qu&apos;on en dit</h3>
            <div className={styles.quotes}>
              {quotes.map((r) => (
                <article key={r.id} className={styles.quote}>
                  <div className={styles.quoteMain}>
                  <Quote size={22} className={styles.quoteMark} aria-hidden />
                  <p className={styles.quoteText}>{r.review}</p>
                  <footer className={styles.quoteFoot}>
                    <Link href={`${profileBase}/${r.user.id}`} className={styles.quoteUser}>
                      <Avatar url={r.user.avatarUrl} name={r.user.name} size={30} />
                      <span>
                        <b>{r.user.name}</b>
                        <small>{timeAgo(r.updatedAt)}</small>
                      </span>
                    </Link>
                    <Link href={`${mediaBase}/${r.tmdbId}`} className={styles.quoteFilm}>
                      <span className={styles.quoteFilmTitle}>{r.title}</span>
                      {r.rating != null && (
                        <span className={styles.quoteRating}>
                          ★ <Rating value={r.rating} />
                        </span>
                      )}
                    </Link>
                  </footer>
                  </div>
                  <Link href={`${mediaBase}/${r.tmdbId}`} className={styles.quotePoster}>
                    {r.posterUrl && <Image src={r.posterUrl} alt={r.title} fill sizes="110px" style={{ objectFit: "cover" }} />}
                  </Link>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* ——— Genres et membres ——— */}
        <div className={styles.duo}>
          {data.genres.length > 0 && (
            <section className={styles.card}>
              <h3 className={styles.cardTitle}>La part des genres</h3>
              {/* Une ligne par genre, réparties sur toute la hauteur de la carte */}
              <ul className={styles.genreRows}>
                {genres.map((g, i) => (
                  <li key={g.genre}>
                    <span className={styles.genreName}>{g.genre}</span>
                    <span className={styles.genreTrack}>
                      <span style={{ width: `${(g.percent / maxGenre) * 100}%`, background: GENRE_TINTS[i] }} />
                    </span>
                    <b>{g.percent}%</b>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.activeUsers.length > 0 && (
            <section className={styles.card}>
              <h3 className={styles.cardTitle}>Les plus actifs</h3>
              <ol className={styles.members}>
                {data.activeUsers.slice(0, 6).map((u, i) => (
                  <li key={u.id}>
                    <Link href={`${profileBase}/${u.id}`} className={styles.member}>
                      <span className={styles.memberRank}>{i + 1}</span>
                      <Avatar url={u.avatarUrl} name={u.name} size={36} />
                      <span className={styles.memberName}>{u.name}</span>
                      <span className={styles.memberCount}>
                        {u.count} <small>action{u.count > 1 ? "s" : ""}</small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
