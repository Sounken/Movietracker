import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { getCalendar, type CalendarEntry } from "@/lib/calendar";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { fetchFilmDetail, fetchFrenchReleases, fetchSeriesDetail } from "@/lib/tmdb";
import ReminderToggle from "../../components/ReminderToggle";
import styles from "./calendrier.module.css";

export const metadata: Metadata = { title: "Calendrier", robots: { index: false } };

const KIND_LABEL: Record<CalendarEntry["kind"], string> = {
  cinema: "Au cinéma",
  digital: "En numérique",
  episode: "Épisode",
};

const WEEKDAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { ...opts, timeZone: "UTC" });
const DAY_LONG = fmt({ weekday: "long", day: "numeric", month: "long" });
const DAY_SHORT = fmt({ day: "numeric", month: "short" });
const MONTH_YEAR = fmt({ month: "long", year: "numeric" });

const asDate = (day: string) => new Date(`${day}T00:00:00Z`);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Mois atteignables : le calendrier connaît les sorties à un an. */
const MAX_MONTH_OFFSET = 11;
const hrefOf = (e: CalendarEntry) => (e.media === "tv" ? `/series/${e.tmdbId}` : `/film/${e.tmdbId}`);

/** Jours entre aujourd'hui et la date, en libellé lisible. */
function countdown(day: string, today: string): string {
  const days = Math.round((asDate(day).getTime() - asDate(today).getTime()) / 86_400_000);
  if (days <= 0) return "Aujourd'hui";
  if (days === 1) return "Demain";
  return `Dans ${days} jours`;
}

/** Cases d'un mois, semaines du lundi au dimanche ; `null` hors du mois. */
function monthCells(year: number, month: number): (string | null)[] {
  const first = new Date(Date.UTC(year, month, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(new Date(Date.UTC(year, month, d)).toISOString().slice(0, 10));
  while (cells.length % 7) cells.push(null);
  return cells;
}

function KindBadge({ kind }: { kind: CalendarEntry["kind"] }) {
  return <span className={`${styles.badge} ${styles[kind]}`}>{KIND_LABEL[kind]}</span>;
}

/** Affiche datée des rails (« Plus tard », sorties du mois, « Sorti récemment »). */
function DatedPoster({
  href,
  posterUrl,
  title,
  date,
  children,
}: {
  href: string;
  posterUrl: string;
  title: string;
  date: string;
  children: React.ReactNode;
}) {
  const d = asDate(date);
  return (
    <Link href={href} className={styles.railCard}>
      <span className={styles.railPoster}>
        {posterUrl && <Image src={posterUrl} alt="" fill sizes="150px" style={{ objectFit: "cover" }} />}
        <span className={styles.dateChip}>
          <b>{d.getUTCDate()}</b>
          {fmt({ month: "short" }).format(d).replace(".", "")}
        </span>
      </span>
      <span className={styles.railTitle}>{title}</span>
      <span className={styles.railMeta}>{children}</span>
    </Link>
  );
}

function EntryPoster({ entry }: { entry: CalendarEntry }) {
  return (
    <DatedPoster href={hrefOf(entry)} posterUrl={entry.posterUrl} title={entry.title} date={entry.date}>
      <KindBadge kind={entry.kind} />
      {entry.detail && <span className={styles.detail}>{entry.detail.split(" · ")[0]}</span>}
    </DatedPoster>
  );
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const [session, { mois }] = await Promise.all([getSession(), searchParams]);
  if (!session) redirect("/login");

  const { today, upcoming, recent } = await getCalendar(session.userId);

  // Mois affiché (`?mois=AAAA-MM`), borné entre le mois en cours et un an plus tard
  const [y, m] = today.split("-").map(Number);
  const asked = /^\d{4}-\d{2}$/.test(mois ?? "") ? mois!.split("-").map(Number) : null;
  const offset = asked
    ? Math.min(MAX_MONTH_OFFSET, Math.max(0, (asked[0] - y) * 12 + (asked[1] - m)))
    : 0;
  const monthParam = (o: number) => {
    const d = new Date(Date.UTC(y, m - 1 + o, 1));
    return o === 0 ? "/films/calendrier" : `/films/calendrier?mois=${isoDay(d).slice(0, 7)}`;
  };
  const rangeStart = isoDay(new Date(Date.UTC(y, m - 1 + offset, 1)));
  const rangeEnd = isoDay(new Date(Date.UTC(y, m + 1 + offset, 0)));
  const next = upcoming[0] ?? null;

  // Fond et résumé du prochain rendez-vous (fiches déjà en cache TMDB)
  const nextDetail = next
    ? next.media === "movie"
      ? await fetchFilmDetail(next.tmdbId)
      : await fetchSeriesDetail(next.tmdbId).catch(() => null)
    : null;

  // Sorties françaises en salles sur les deux mois affichés, par date
  const releases = (await fetchFrenchReleases(rangeStart, rangeEnd)).sort((a, b) =>
    a.releaseDate.localeCompare(b.releaseDate),
  );

  // Agenda : le mois choisi et le suivant
  const months = [offset, offset + 1].map((o) => {
    const date = new Date(Date.UTC(y, m - 1 + o, 1));
    return { label: MONTH_YEAR.format(date), cells: monthCells(date.getUTCFullYear(), date.getUTCMonth()) };
  });
  const byDay = new Map<string, CalendarEntry[]>();
  for (const e of upcoming) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  const later = upcoming.filter((e) => e.date > rangeEnd);
  const queue = upcoming.slice(1, 5);
  const mine = new Set(upcoming.filter((e) => e.media === "movie").map((e) => e.tmdbId));

  const empty = upcoming.length === 0 && recent.length === 0;

  return (
    <div className={styles.page} {...(next ? { "data-hero": "" } : {})}>
      {next ? (
        <section className={styles.hero}>
          {nextDetail?.backdropUrl && (
            <div className={styles.kb}>
              <Image src={nextDetail.backdropUrl} alt="" fill priority sizes="100vw" style={{ objectFit: "cover" }} />
            </div>
          )}
          <div className={styles.veil} />

          <div className={styles.heroText}>
            <div className={styles.kicker}>
              <span className={styles.dot} />
              Prochain rendez-vous • {KIND_LABEL[next.kind]}
            </div>
            <div className={styles.countdown}>{countdown(next.date, today)}</div>
            <h1 className={styles.heroTitle} style={{ fontSize: next.title.length > 22 ? 44 : 64 }}>{next.title}</h1>
            <div className={styles.heroMeta}>
              <span className={styles.heroDate}>{DAY_LONG.format(asDate(next.date))}</span>
              {next.detail && <span>{next.detail}</span>}
              {next.foreignDate && <span>date hors France</span>}
            </div>
            {nextDetail?.overview && <p className={styles.synopsis}>{nextDetail.overview}</p>}
            <div className={styles.actions}>
              <Link href={hrefOf(next)} className={`${styles.btn} ${styles.btnP}`}>Voir la fiche</Link>
              {next.media === "movie" && (
                <span className={styles.reminder}>
                  <ReminderToggle tmdbId={next.tmdbId} initial={next.reminded} label="Me prévenir le jour J" />
                </span>
              )}
            </div>
          </div>

          {queue.length > 0 && (
            <div className={styles.queue}>
              <div className={styles.queueHead}>Ensuite</div>
              {queue.map((e) => (
                <Link key={`${e.media}-${e.tmdbId}-${e.detail}`} href={hrefOf(e)} className={styles.queueItem}>
                  <span className={styles.queuePoster}>
                    {e.posterUrl && <Image src={e.posterUrl} alt="" fill sizes="36px" style={{ objectFit: "cover" }} />}
                  </span>
                  <span className={styles.queueText}>
                    <span className={styles.queueTitle}>{e.title}</span>
                    <span className={styles.queueMeta}>{DAY_SHORT.format(asDate(e.date))} • {KIND_LABEL[e.kind]}</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      ) : null}

      <div className={next ? styles.below : undefined}>
        <div className={styles.head}>
          <div className={styles.sectionSub}>Bibliothèque</div>
          <h2 className={styles.sectionTitle}>Calendrier</h2>
          <p className={styles.lead}>
            Les sorties françaises des films que vous attendez et les épisodes de vos séries. Avec la cloche, vous
            êtes prévenu le jour J.
          </p>
        </div>

        {empty && (
          <div className={styles.empty}>
            Rien à l&apos;horizon. Ajoutez un film pas encore sorti à « À voir » (ou activez « Me prévenir » sur sa
            fiche), et suivez une série en cours : leurs dates apparaîtront ici.
          </div>
        )}

        {/* Navigation entre les mois */}
        <nav className={styles.monthNav} aria-label="Changer de mois">
          {offset > 0 ? (
            <Link href={monthParam(offset - 1)} className={styles.navBtn} aria-label="Mois précédent" scroll={false}>
              <ChevronLeft size={18} />
            </Link>
          ) : (
            <span className={`${styles.navBtn} ${styles.navOff}`} aria-hidden>
              <ChevronLeft size={18} />
            </span>
          )}
          {offset < MAX_MONTH_OFFSET ? (
            <Link href={monthParam(offset + 1)} className={styles.navBtn} aria-label="Mois suivant" scroll={false}>
              <ChevronRight size={18} />
            </Link>
          ) : (
            <span className={`${styles.navBtn} ${styles.navOff}`} aria-hidden>
              <ChevronRight size={18} />
            </span>
          )}
          <span className={styles.navLabel}>
            {months[0].label.split(" ")[0]} – {months[1].label}
          </span>
          {offset > 0 && (
            <Link href={monthParam(0)} className={styles.navToday} scroll={false}>
              Aujourd&apos;hui
            </Link>
          )}
        </nav>

        <>
            {/* Agenda : mois choisi et suivant */}
            <div className={styles.agenda}>
              {months.map((month) => (
                <section key={month.label} className={styles.monthCard}>
                  <h3 className={styles.monthTitle}>{month.label}</h3>
                  <div className={styles.weekdays}>
                    {WEEKDAYS.map((d) => <span key={d}>{d}</span>)}
                  </div>
                  <div className={styles.cells}>
                    {month.cells.map((day, i) => {
                      if (!day) return <span key={`x${i}`} className={styles.cellOff} />;
                      const items = byDay.get(day) ?? [];
                      return (
                        <div
                          key={day}
                          className={`${styles.cell} ${day < today ? styles.cellPast : ""} ${day === today ? styles.cellToday : ""} ${items.length ? styles.cellBusy : ""}`}
                        >
                          <span className={styles.cellNum}>{Number(day.slice(8))}</span>
                          {items.length > 0 && (
                            <span className={styles.cellPosters}>
                              {items.slice(0, 2).map((e) => (
                                <Link
                                  key={`${e.media}-${e.tmdbId}-${e.detail}`}
                                  href={hrefOf(e)}
                                  className={styles.cellPoster}
                                  title={`${e.title} • ${KIND_LABEL[e.kind]}${e.detail ? ` • ${e.detail}` : ""}`}
                                >
                                  {e.posterUrl && <Image src={e.posterUrl} alt={e.title} fill sizes="40px" style={{ objectFit: "cover" }} />}
                                </Link>
                              ))}
                              {items.length > 2 && <span className={styles.cellMore}>+{items.length - 2}</span>}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>

            {releases.length > 0 && (
              <section className={styles.railBlock}>
                <h3 className={styles.blockTitle}>En salles en {months[0].label.split(" ")[0]} et {months[1].label.split(" ")[0]}</h3>
                <p className={styles.blockLead}>Toutes les sorties nationales en France, pas seulement les vôtres.</p>
                <div className={styles.rail}>
                  {releases.map((f) => (
                    <DatedPoster key={f.id} href={`/film/${f.id}`} posterUrl={f.posterUrl} title={f.title} date={f.releaseDate}>
                      {mine.has(f.id) ? (
                        <span className={`${styles.badge} ${styles.cinema}`}>Dans votre liste</span>
                      ) : (
                        <span className={styles.detail}>{DAY_SHORT.format(asDate(f.releaseDate))}</span>
                      )}
                    </DatedPoster>
                  ))}
                </div>
              </section>
            )}

            {later.length > 0 && (
              <section className={styles.railBlock}>
                <h3 className={styles.blockTitle}>Plus tard</h3>
                <div className={styles.rail}>
                  {later.map((e) => <EntryPoster key={`${e.media}-${e.tmdbId}-${e.detail}`} entry={e} />)}
                </div>
              </section>
            )}

            {offset === 0 && recent.length > 0 && (
              <section className={styles.railBlock}>
                <h3 className={styles.blockTitle}>Sorti ces 7 derniers jours</h3>
                <div className={styles.rail}>
                  {recent.map((e) => <EntryPoster key={`${e.media}-${e.tmdbId}-${e.detail}`} entry={e} />)}
                </div>
              </section>
            )}
        </>
      </div>
    </div>
  );
}
