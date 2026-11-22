import Link from "next/link";
import Image from "next/image";
import { prisma } from "@/lib/db";
import { computeXP, getLevelInfo } from "@/lib/xp";
import { getFeed } from "@/lib/activity";
import { computeAffinity, ratingMap } from "@/lib/affinity";
import { getFilmCards } from "@/lib/films";
import { getSeriesCards } from "@/lib/series";
import { Rating } from "@/lib/rating-scale";
import ActivityFeed from "./ActivityFeed";
import FriendsPeople, { type FriendPerson } from "./FriendsPeople";
import styles from "./friends.module.css";

/** Note (sur 10) à partir de laquelle un titre est un coup de cœur. */
const LOVED = 8;

const CONFIG = {
  movie: { noun: "film", base: "/film", profileBase: "/user", compareBase: "/compare" },
  tv: { noun: "série", base: "/series", profileBase: "/series/user", compareBase: "/series/compare" },
} as const;

type Titles = { tmdbId: number; rating: number | null; review: string | null; liked: boolean; watched: boolean }[];
type Member = { id: string; name: string | null; email: string; avatarUrl: string | null };

/**
 * Page Amis (films ou séries) : les personnes suivies et les abonnés avec
 * l'affinité de goûts, leurs coups de cœur pas encore vus, puis le fil
 * d'activité en frise chronologique.
 */
export default async function FriendsHub({
  userId,
  media,
  activityId,
}: {
  userId: string;
  media: "movie" | "tv";
  /** Activité à montrer (lien d'une notification de réaction à la vôtre). */
  activityId?: string;
}) {
  const cfg = CONFIG[media];
  const titleSelect = { tmdbId: true, rating: true, review: true, liked: true, watched: true } as const;
  const memberSelect = { id: true, name: true, email: true, avatarUrl: true } as const;

  // Les deux sens de relation, avec la collection de chacun (niveau, affinité)
  const [followingRaw, followersRaw, mineRaw, feed] = await Promise.all([
    prisma.userFollow.findMany({
      where: { followerId: userId },
      orderBy: { createdAt: "desc" },
      include: {
        following: {
          select: media === "movie" ? { ...memberSelect, films: { select: titleSelect } } : { ...memberSelect, series: { select: titleSelect } },
        },
      },
    }),
    prisma.userFollow.findMany({
      where: { followingId: userId },
      orderBy: { createdAt: "desc" },
      include: {
        follower: {
          select: media === "movie" ? { ...memberSelect, films: { select: titleSelect } } : { ...memberSelect, series: { select: titleSelect } },
        },
      },
    }),
    media === "movie"
      ? prisma.userFilm.findMany({ where: { userId }, select: { tmdbId: true, rating: true, watched: true } })
      : prisma.userSeries.findMany({ where: { userId }, select: { tmdbId: true, rating: true, watched: true } }),
    getFeed(userId, media, undefined, { onlyOthers: true }),
  ]);
  // Sa propre activité n'est pas dans la chronique : on l'affiche à part
  // quand on arrive depuis une notification de réaction
  const pinned = activityId
    ? (await getFeed(userId, media, undefined, { onlyId: activityId })).items.filter((i) => i.isMine)
    : [];

  const titlesOf = (m: Member & { films?: Titles; series?: Titles }): Titles => m.films ?? m.series ?? [];
  const mine = ratingMap(mineRaw);
  const seen = new Set(mineRaw.filter((t) => t.watched || t.rating != null).map((t) => t.tmdbId));
  const followerIds = new Set(followersRaw.map((f) => f.followerId));
  const followingIds = new Set(followingRaw.map((f) => f.followingId));

  const toPerson = (m: Member & { films?: Titles; series?: Titles }): FriendPerson => {
    const titles = titlesOf(m);
    const ratings = titles.map((t) => t.rating).filter((r): r is number => r != null);
    const level = getLevelInfo(computeXP(titles));
    const affinity = computeAffinity(mine, titles);
    return {
      id: m.id,
      name: m.name ?? m.email.split("@")[0],
      avatarUrl: m.avatarUrl,
      level: level.level,
      levelTitle: level.title,
      count: titles.length,
      avgRating: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      affinity: affinity.percent,
      common: affinity.common,
      iFollow: followingIds.has(m.id),
      followsMe: followerIds.has(m.id),
    };
  };

  // Une personne par membre, même si la relation va dans les deux sens
  const byId = new Map<string, FriendPerson>();
  for (const f of followingRaw) byId.set(f.followingId, toPerson(f.following as Member & { films?: Titles; series?: Titles }));
  for (const f of followersRaw) {
    if (!byId.has(f.followerId)) byId.set(f.followerId, toPerson(f.follower as Member & { films?: Titles; series?: Titles }));
  }
  // Les plus proches en goûts d'abord, puis par titres en commun
  const people = [...byId.values()].sort((a, b) => (b.affinity ?? -1) - (a.affinity ?? -1) || b.common - a.common);

  // ——— Coups de cœur des personnes suivies, pas encore vus ———
  const pool = new Map<number, { people: { id: string; name: string; avatarUrl: string | null }[]; sum: number }>();
  for (const f of followingRaw) {
    const m = f.following as Member & { films?: Titles; series?: Titles };
    for (const t of titlesOf(m)) {
      if (t.rating == null || t.rating < LOVED || seen.has(t.tmdbId)) continue;
      const entry = pool.get(t.tmdbId) ?? { people: [], sum: 0 };
      entry.people.push({ id: m.id, name: m.name ?? m.email.split("@")[0], avatarUrl: m.avatarUrl });
      entry.sum += t.rating;
      pool.set(t.tmdbId, entry);
    }
  }
  const ranked = [...pool.entries()].sort(
    (a, b) => b[1].people.length - a[1].people.length || b[1].sum / b[1].people.length - a[1].sum / a[1].people.length,
  );
  // Rangée pleine : 8 affiches, ou 4 à défaut (pas de trou)
  const picks = ranked.slice(0, ranked.length >= 8 ? 8 : ranked.length >= 4 ? 4 : 0);
  const cards =
    media === "movie"
      ? new Map([...(await getFilmCards(picks.map(([id]) => id)))].map(([id, c]) => [id, { title: c.title, posterUrl: c.posterUrl }]))
      : new Map([...(await getSeriesCards(picks.map(([id]) => id)))].map(([id, c]) => [id, { title: c.name, posterUrl: c.posterUrl }]));

  const friendsCount = people.filter((p) => p.iFollow && p.followsMe).length;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.sectionSub}>Social</div>
        <h1 className={styles.sectionTitle}>Amis</h1>
        <dl className={styles.counts}>
          <div>
            <dd>{friendsCount}</dd>
            <dt>Amis</dt>
          </div>
          <div>
            <dd>{followingRaw.length}</dd>
            <dt>Suivis</dt>
          </div>
          <div>
            <dd>{followersRaw.length}</dd>
            <dt>Abonnés</dt>
          </div>
        </dl>
      </header>

      <FriendsPeople people={people} countNoun={cfg.noun} compareBase={cfg.compareBase} profileBase={cfg.profileBase} />

      {picks.length > 0 && (
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>Leurs coups de cœur, pas encore vus</h2>
          <div className={styles.rail}>
            {picks.map(([id, entry]) => {
              const c = cards.get(id);
              if (!c) return null;
              return (
                <Link key={id} href={`${cfg.base}/${id}`} className={styles.pick}>
                  <span className={styles.pickPoster}>
                    {c.posterUrl && <Image src={c.posterUrl} alt="" fill sizes="(max-width: 768px) 45vw, 170px" style={{ objectFit: "cover" }} />}
                  </span>
                  <span className={styles.pickTitle}>{c.title}</span>
                  <span className={styles.pickFaces}>
                    {entry.people.slice(0, 4).map((p) => (
                      <span key={p.id} className={styles.face} title={p.name}>
                        {p.avatarUrl ? <Image src={p.avatarUrl} alt="" width={22} height={22} /> : p.name[0]?.toUpperCase()}
                      </span>
                    ))}
                    <small>
                      ★ <Rating value={entry.sum / entry.people.length} />
                    </small>
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {pinned.length > 0 && (
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>Réactions à votre activité</h2>
          <ActivityFeed initialItems={pinned} initialHasMore={false} media={media} mediaBase={cfg.base} profileBase={cfg.profileBase} />
        </section>
      )}

      <section className={styles.block}>
        <h2 className={styles.blockTitle}>La chronique</h2>
        {followingRaw.length === 0 && feed.items.length === 0 ? (
          <p className={styles.muted}>Suivez des amis pour voir leur activité ici.</p>
        ) : (
          <ActivityFeed
            initialItems={feed.items}
            initialHasMore={feed.hasMore}
            media={media}
            mediaBase={cfg.base}
            profileBase={cfg.profileBase}
          />
        )}
      </section>
    </div>
  );
}
