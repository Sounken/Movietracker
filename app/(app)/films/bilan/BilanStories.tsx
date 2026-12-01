"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Heart, Pause, Play, RotateCcw, X } from "lucide-react";
import type { Bilan, BilanFilm } from "@/lib/bilan";
import { Rating } from "@/lib/rating-scale";
import BilanShare from "./BilanShare";
import styles from "./stories.module.css";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MONTH_INITIALS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const DAY = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
/** « 1er janvier », « 14 février ». */
const dayLabel = (d: Date) => DAY.format(d).replace(/^1 /, "1er ");

/** Durée d'une diapositive avant de passer à la suivante. */
const SLIDE_MS = 6500;
/** Au-delà, un appui est un « maintenir pour mettre en pause », pas un tap. */
const HOLD_MS = 250;

type Tone = "ember" | "gold" | "night" | "photo";
type Slide = { key: string; tone: Tone; body: ReactNode; backdrop?: string };

/** Élément qui entre en scène avec un léger décalage (`--d`, en ms). */
function In({ d = 0, className = "", children }: { d?: number; className?: string; children: ReactNode }) {
  return (
    <div className={`${styles.in} ${className}`} style={{ "--d": `${d}ms` } as CSSProperties}>
      {children}
    </div>
  );
}

function Poster({ film, size, rank }: { film: Pick<BilanFilm, "posterUrl" | "title">; size: number; rank?: number }) {
  return (
    <span className={styles.poster} style={{ width: size }}>
      {film.posterUrl ? (
        <Image src={film.posterUrl} alt={film.title} fill sizes={`${size}px`} style={{ objectFit: "cover" }} />
      ) : (
        <span className={styles.posterEmpty}>{film.title}</span>
      )}
      {rank != null && <span className={styles.posterRank}>{rank}</span>}
    </span>
  );
}

const plural = (n: number, word: string) => `${word}${n > 1 ? "s" : ""}`;

function buildSlides(
  bilan: Bilan,
  name: string,
  ongoing: boolean,
  favoriteBackdrop: string,
  years: number[],
  controls: { back: () => void; restart: () => void },
): Slide[] {
  const { films, series, year } = bilan;
  const hours = Math.round((films.minutes + series.minutes) / 60);
  const days = Math.floor(hours / 24);
  const maxMonth = Math.max(...bilan.months);
  const peak = maxMonth > 0 ? bilan.months.indexOf(maxMonth) : -1;
  const favorite = bilan.topFilms[0];
  const posters = [
    ...bilan.topFilms,
    ...[bilan.firstFilm, bilan.lastFilm, bilan.boldest].filter((f): f is NonNullable<typeof f> => f != null),
  ].filter((f, i, all) => f.posterUrl && all.findIndex((g) => g.tmdbId === f.tmdbId) === i);

  const slides: Slide[] = [];

  slides.push({
    key: "intro",
    tone: "ember",
    body: (
      <div className={styles.center}>
        <In className={styles.kicker}>{name ? `${name}, voici` : "Voici"}</In>
        <In d={150} className={styles.lead}>votre année</In>
        <In d={300} className={styles.giantYear}>{year}</In>
        <In d={500} className={styles.lead}>en cinéma</In>
        {ongoing && <In d={800} className={styles.small}>L&apos;année n&apos;est pas finie : bilan arrêté à aujourd&apos;hui.</In>}
      </div>
    ),
  });

  if (films.count > 0) {
    slides.push({
      key: "count",
      tone: "night",
      body: (
        <div className={styles.center}>
          <In className={styles.kicker}>Cette année, vous avez vu</In>
          <In d={200} className={styles.huge}>{films.count}</In>
          <In d={350} className={styles.lead}>{plural(films.count, "film")}</In>
          {films.rewatches > 0 && (
            <In d={600} className={styles.small}>
              dont {films.rewatches} {plural(films.rewatches, "revisionnage")}, parce que certains méritent un
              deuxième tour.
            </In>
          )}
          {posters.length >= 3 && (
            <In d={800} className={styles.fan}>
              {posters.slice(0, 5).map((f, i) => (
                <span key={f.tmdbId} style={{ "--i": i - (Math.min(posters.length, 5) - 1) / 2 } as CSSProperties}>
                  <Poster film={f} size={92} />
                </span>
              ))}
            </In>
          )}
        </div>
      ),
    });
  }

  if (hours > 0) {
    slides.push({
      key: "time",
      tone: "gold",
      body: (
        <div className={styles.center}>
          <In className={styles.kicker}>Devant l&apos;écran</In>
          <In d={200} className={styles.huge}>{hours.toLocaleString("fr-FR")}</In>
          <In d={350} className={styles.lead}>{plural(hours, "heure")}</In>
          {days >= 1 && (
            <In d={600} className={styles.sentence}>
              Soit <b>{days} {plural(days, "jour")}</b> et autant de nuits, sans entracte.
            </In>
          )}
          {series.minutes >= 60 && (
            <In d={800} className={styles.small}>Dont {Math.round(series.minutes / 60)} h de séries.</In>
          )}
        </div>
      ),
    });
  }

  // Le détail mois par mois n'a de sens qu'avec un vrai volume
  if (peak >= 0 && films.count >= 12) {
    slides.push({
      key: "months",
      tone: "night",
      body: (
        <div className={styles.center}>
          <In className={styles.kicker}>Votre mois le plus chargé</In>
          <In d={200} className={styles.title}>{MONTHS[peak]}</In>
          <In d={350} className={styles.lead}>
            {maxMonth} {plural(maxMonth, "film")}
          </In>
          <In d={500} className={styles.bars}>
            {bilan.months.map((count, m) => (
              <span key={m} className={`${styles.barCol} ${m === peak ? styles.barPeak : ""}`}>
                <span className={styles.barTrack}>
                  <span
                    className={styles.bar}
                    style={{ height: `${(count / maxMonth) * 100}%`, "--m": m } as CSSProperties}
                  />
                </span>
                <span className={styles.barLabel}>{MONTH_INITIALS[m]}</span>
              </span>
            ))}
          </In>
        </div>
      ),
    });
  }

  if (bilan.genres.length >= 2) {
    slides.push({
      key: "genres",
      tone: "ember",
      body: (
        <div className={styles.stack}>
          <In className={styles.kicker}>Vos genres de l&apos;année</In>
          <ol className={styles.genres}>
            {bilan.genres.map((g, i) => (
              <li key={g.name}>
                <In d={200 + i * 140} className={styles.genreRow}>
                  <span className={styles.genreRank}>{i + 1}</span>
                  <span className={styles.genreName} style={{ fontSize: Math.max(26, 54 - i * 7) }}>
                    {g.name}
                  </span>
                  <span className={styles.genreCount}>{g.count}</span>
                </In>
              </li>
            ))}
          </ol>
          {bilan.decade && (
            <In d={1000} className={styles.small}>
              Et une décennie de cœur : <b>les années {bilan.decade}</b>.
            </In>
          )}
        </div>
      ),
    });
  }

  if (bilan.firstFilm) {
    const f = bilan.firstFilm;
    slides.push({
      key: "first",
      tone: "night",
      body: (
        <div className={styles.center}>
          <In className={styles.kicker}>Tout a commencé le {dayLabel(new Date(f.date))}</In>
          <In d={250} className={styles.posterIn}>
            <Poster film={f} size={190} />
          </In>
          <In d={450} className={styles.filmTitle}>{f.title}</In>
          {f.rating != null && (
            <In d={600} className={styles.rating}>
              ★ <Rating value={f.rating} outOf />
            </In>
          )}
        </div>
      ),
    });
  }

  if (bilan.boldest && bilan.boldest.rating != null) {
    const b = bilan.boldest;
    const above = b.rating! > b.tmdbAverage;
    slides.push({
      key: "boldest",
      tone: "gold",
      body: (
        <div className={styles.center}>
          <In className={styles.kicker}>Votre avis à contre-courant</In>
          <In d={250} className={styles.posterIn}>
            <Poster film={b} size={170} />
          </In>
          <In d={450} className={styles.filmTitle}>{b.title}</In>
          <In d={600} className={styles.versus}>
            <span>
              <small>Vous</small>★ <Rating value={b.rating} />
            </span>
            <span className={styles.versusSep}>contre</span>
            <span>
              <small>TMDB</small>★ <Rating value={b.tmdbAverage} />
            </span>
          </In>
          <In d={800} className={styles.small}>
            {above ? "Vous l'avez bien plus aimé que tout le monde." : "Les autres l'ont bien mieux noté. Pas vous."}
          </In>
        </div>
      ),
    });
  }

  if (series.episodes > 0) {
    const top = series.top[0];
    slides.push({
      key: "series",
      tone: "night",
      body: (
        <div className={styles.center}>
          <In className={styles.kicker}>Côté séries</In>
          <In d={200} className={styles.huge}>{series.episodes}</In>
          <In d={350} className={styles.lead}>{plural(series.episodes, "épisode")}</In>
          {top && (
            <In d={600} className={styles.seriesTop}>
              <Poster film={{ posterUrl: top.posterUrl, title: top.name }} size={84} />
              <span>
                <small>La plus suivie</small>
                <b>{top.name}</b>
                {top.episodes} {plural(top.episodes, "épisode")}
              </span>
            </In>
          )}
        </div>
      ),
    });
  }

  if (favorite) {
    slides.push({
      key: "favorite",
      tone: "photo",
      backdrop: favoriteBackdrop,
      body: (
        <div className={styles.center}>
          <In className={styles.kicker}>Votre film de l&apos;année</In>
          <In d={300} className={`${styles.posterIn} ${styles.posterHero}`}>
            <Poster film={favorite} size={220} />
          </In>
          <In d={550} className={styles.filmTitle}>{favorite.title}</In>
          <In d={700} className={styles.rating}>
            ★ <Rating value={favorite.rating} outOf />
            {favorite.liked && <Heart size={16} className={styles.heart} aria-label="Aimé" />}
          </In>
        </div>
      ),
    });
  }

  // Carte finale : le récapitulatif à partager
  slides.push({
    key: "recap",
    tone: "night",
    body: (
      <div className={styles.recap}>
        <In className={styles.recapHead}>
          <span className={styles.recapBrand}>
            Movie<em>tracker</em>
          </span>
          <span className={styles.recapYear}>{year}</span>
        </In>
        {bilan.topFilms.length > 0 && (
          <In d={150} className={styles.recapTop}>
            {bilan.topFilms.slice(0, 3).map((f, i) => (
              <Link key={f.tmdbId} href={`/film/${f.tmdbId}`} className={styles.recapFilm} data-interactive>
                <Poster film={f} size={104} rank={i + 1} />
                <span className={styles.recapFilmTitle}>{f.title}</span>
                <span className={styles.recapFilmRating}>
                  ★ <Rating value={f.rating} />
                  {f.liked && <Heart size={11} className={styles.heart} />}
                </span>
              </Link>
            ))}
          </In>
        )}
        <In d={300}>
          <dl className={styles.recapStats}>
            <div>
              <dt>Films vus</dt>
              <dd>{films.count}</dd>
            </div>
            <div>
              <dt>Heures</dt>
              <dd>{hours.toLocaleString("fr-FR")}</dd>
            </div>
            <div>
              <dt>Note moyenne</dt>
              <dd>{films.avgRating != null ? <Rating value={films.avgRating} /> : "—"}</dd>
            </div>
            <div>
              <dt>Genre n°1</dt>
              <dd className={styles.recapGenre}>{bilan.genres[0]?.name ?? "—"}</dd>
            </div>
          </dl>
        </In>
        {/* Commandes visibles : l'icône du haut et le tap à gauche (qui tombait
            souvent sur une affiche) ne suffisaient pas à revenir en arrière */}
        <In d={400} className={styles.recapNav}>
          <span data-interactive>
            <button type="button" className={styles.navBtn} onClick={controls.back}>
              <ChevronLeft size={15} /> Précédente
            </button>
          </span>
          <span data-interactive>
            <button type="button" className={styles.navBtn} onClick={controls.restart}>
              <RotateCcw size={14} /> Revoir le bilan
            </button>
          </span>
        </In>
        <In d={450} className={styles.recapActions}>
          <span data-interactive>
            <BilanShare year={year} />
          </span>
          {years.length > 1 && (
            <span className={styles.recapYears} data-interactive>
              {years.slice(0, 4).map((y) => (
                <Link
                  key={y}
                  href={y === years[0] ? "/films/bilan" : `/films/bilan?annee=${y}`}
                  className={`${styles.recapYearLink} ${y === year ? styles.recapYearOn : ""}`}
                >
                  {y}
                </Link>
              ))}
            </span>
          )}
        </In>
      </div>
    ),
  });

  return slides;
}

export default function BilanStories({
  bilan,
  years,
  name,
  ongoing,
  favoriteBackdrop,
}: {
  bilan: Bilan;
  years: number[];
  name: string;
  ongoing: boolean;
  favoriteBackdrop: string;
}) {
  const empty = bilan.films.count === 0 && bilan.series.episodes === 0;
  const [index, setIndex] = useState(0);
  const slides = buildSlides(bilan, name, ongoing, favoriteBackdrop, years, {
    back: () => setIndex((i) => Math.max(0, i - 1)),
    restart: () => setIndex(0),
  });
  const [paused, setPaused] = useState(false);
  const pressStart = useRef(0);
  const last = slides.length - 1;
  const slide = slides[index];

  const go = (delta: number) => setIndex((i) => Math.min(last, Math.max(0, i + delta)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setIndex((i) => Math.min(last, i + 1));
      else if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
      else if (e.key === " ") {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [last]);

  // Pas de défilement de la page derrière les stories
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // Tap à gauche : précédente ; ailleurs : suivante. Maintenir : pause.
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-interactive]")) return;
    pressStart.current = Date.now();
    setPaused(true);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (!pressStart.current) return;
    const held = Date.now() - pressStart.current;
    pressStart.current = 0;
    setPaused(false);
    if (held > HOLD_MS) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    go(e.clientX - rect.left < rect.width * 0.3 ? -1 : 1);
  };

  if (empty) {
    return (
      <div className={styles.overlay}>
        <div className={`${styles.frame} ${styles.ember}`}>
          <div className={styles.center}>
            <div className={styles.kicker}>Bilan {bilan.year}</div>
            <p className={styles.sentence}>
              Rien de vu en {bilan.year} pour l&apos;instant. Notez des films ou cochez des épisodes : votre
              bilan se remplira tout seul.
            </p>
            <Link href="/films" className={styles.ghostBtn}>Retour à l&apos;accueil</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.overlay}>
      {favoriteBackdrop && (
        <div className={styles.ambient} aria-hidden>
          <Image src={favoriteBackdrop} alt="" fill sizes="100vw" style={{ objectFit: "cover" }} />
        </div>
      )}

      <button type="button" className={`${styles.side} ${styles.sidePrev}`} onClick={() => go(-1)} disabled={index === 0} aria-label="Précédente">
        <ChevronLeft size={22} />
      </button>

      <div
        className={`${styles.frame} ${styles[slide.tone]}`}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerLeave={() => {
          if (pressStart.current) {
            pressStart.current = 0;
            setPaused(false);
          }
        }}
        role="region"
        aria-roledescription="diaporama"
        aria-label={`Bilan ${bilan.year}, diapositive ${index + 1} sur ${slides.length}`}
      >
        {slide.tone === "photo" && slide.backdrop && (
          <div className={styles.photoBg} key={`bg-${slide.key}`}>
            <Image src={slide.backdrop} alt="" fill sizes="480px" style={{ objectFit: "cover" }} />
          </div>
        )}
        <div className={styles.motif} aria-hidden />

        {/* Progression : une barre par diapositive, la courante se remplit */}
        <div className={styles.progress}>
          {slides.map((s, i) => (
            <span key={s.key} className={styles.seg}>
              <span
                key={i === index ? `on-${index}` : s.key}
                className={`${styles.segFill} ${i < index ? styles.segDone : ""} ${i === index && index < last ? styles.segOn : ""} ${i === index && index === last ? styles.segDone : ""}`}
                style={{ animationDuration: `${SLIDE_MS}ms`, animationPlayState: paused ? "paused" : "running" }}
                onAnimationEnd={() => i === index && go(1)}
              />
            </span>
          ))}
        </div>

        <div className={styles.topBar} data-interactive>
          <span className={styles.topBrand}>Bilan {bilan.year}</span>
          <span className={styles.topActions}>
            {index < last ? (
              <button type="button" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Reprendre" : "Pause"}>
                {paused ? <Play size={16} /> : <Pause size={16} />}
              </button>
            ) : (
              <button type="button" onClick={() => setIndex(0)} aria-label="Revoir depuis le début">
                <RotateCcw size={16} />
              </button>
            )}
            <Link href="/films/profile" aria-label="Fermer le bilan">
              <X size={18} />
            </Link>
          </span>
        </div>

        <div className={styles.slide} key={slide.key}>
          {slide.body}
        </div>

        {index === 0 && <div className={styles.hint}>Touchez pour continuer</div>}
      </div>

      <button type="button" className={`${styles.side} ${styles.sideNext}`} onClick={() => go(1)} disabled={index === last} aria-label="Suivante">
        <ChevronRight size={22} />
      </button>
    </div>
  );
}
