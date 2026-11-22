"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Check, GitCompare, Search, X } from "lucide-react";
import { followUser, unfollowUser } from "@/app/actions/friends";
import { Rating } from "@/lib/rating-scale";
import styles from "./friends.module.css";

export type FriendPerson = {
  id: string;
  name: string;
  avatarUrl: string | null;
  level: number;
  levelTitle: string;
  /** Titres dans la collection. */
  count: number;
  avgRating: number | null;
  /** Affinité de goûts en %, ou `null` sous le seuil de titres en commun. */
  affinity: number | null;
  common: number;
  iFollow: boolean;
  followsMe: boolean;
};

/** Personnes affichées avant « Afficher les autres » : trois rangées de trois. */
const PREVIEW = 9;

type SearchResult = { id: string; name: string; avatarUrl: string | null; filmCount: number; isFollowing: boolean };

/** « Amélie » doit répondre à « amelie ». */
const normalize = (v: string) => v.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

function Avatar({ url, name, size, level, title }: { url: string | null; name: string; size: number; level?: number; title?: string }) {
  return (
    <span className={styles.avatarWrap} style={{ width: size, height: size }}>
      <span className={styles.avatar} style={{ width: size, height: size }}>
        {url ? (
          <Image src={url} alt="" width={size} height={size} className={styles.avatarImg} />
        ) : (
          <span style={{ fontSize: size * 0.4 }}>{name[0]?.toUpperCase()}</span>
        )}
      </span>
      {level != null && (
        <span className={styles.levelBadge} title={title ? `${title} • niveau ${level}` : `Niveau ${level}`}>
          {level}
        </span>
      )}
    </span>
  );
}

/**
 * Recherche de membres, puis les personnes suivies et les abonnés en cartes,
 * avec l'affinité de goûts. Suivre / ne plus suivre bascule tout de suite à
 * l'écran (optimiste), puis la page se rafraîchit.
 */
export default function FriendsPeople({
  people,
  countNoun,
  compareBase,
  profileBase,
}: {
  people: FriendPerson[];
  /** « film » ou « série ». */
  countNoun: string;
  /** « /compare » ou « /series/compare ». */
  compareBase: string;
  /** « /user » ou « /series/user ». */
  profileBase: string;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [followed, setFollowed] = useState<Map<string, boolean>>(new Map());
  const iFollow = (p: { id: string; iFollow: boolean }) => followed.get(p.id) ?? p.iFollow;

  const toggle = (id: string, currentlyFollowing: boolean) => {
    setFollowed((m) => new Map(m).set(id, !currentlyFollowing));
    startTransition(async () => {
      try {
        if (currentlyFollowing) await unfollowUser(id);
        else await followUser(id);
        router.refresh();
      } catch {
        setFollowed((m) => new Map(m).set(id, currentlyFollowing));
      }
    });
  };

  // ——— Recherche de membres ———
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    if (query.trim().length < 2) return;
    debounce.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/users/search?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) setResults(await res.json());
      } finally {
        setSearching(false);
      }
    }, 300);
  }, [query]);

  // ——— Onglets ———
  const following = people.filter((p) => p.iFollow);
  const followers = people.filter((p) => p.followsMe);
  const [tab, setTab] = useState<"following" | "followers">(following.length > 0 || followers.length === 0 ? "following" : "followers");
  const [filter, setFilter] = useState("");
  const [showAll, setShowAll] = useState(false);
  const all = tab === "following" ? following : followers;
  const matching = all.filter((p) => !filter || normalize(p.name).includes(normalize(filter)));
  // Un filtre actif montre tout ce qui correspond
  const list = showAll || filter ? matching : matching.slice(0, PREVIEW);
  const hidden = matching.length - list.length;

  return (
    <>
      <div className={styles.search}>
        <Search size={16} aria-hidden />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim().length < 2) setResults([]);
          }}
          placeholder="Rechercher un membre par nom ou e-mail…"
          aria-label="Rechercher un membre"
        />
        {searching && <span className={styles.spinner} />}
        {query && (
          <button type="button" onClick={() => { setQuery(""); setResults([]); }} aria-label="Effacer">
            <X size={14} />
          </button>
        )}
      </div>

      {query.trim().length >= 2 && (
        <section className={styles.results}>
          {results.length === 0 && !searching ? (
            <p className={styles.muted}>Aucun membre trouvé pour « {query} ».</p>
          ) : (
            results.map((u) => {
              const following = followed.get(u.id) ?? u.isFollowing;
              return (
                <div key={u.id} className={styles.resultRow}>
                  <Link href={`${profileBase}/${u.id}`} className={styles.resultWho}>
                    <Avatar url={u.avatarUrl} name={u.name} size={38} />
                    <span>
                      <b>{u.name}</b>
                      <small>{u.filmCount} films dans la collection</small>
                    </span>
                  </Link>
                  <button
                    type="button"
                    className={following ? styles.btnFollowing : styles.btnFollow}
                    onClick={() => toggle(u.id, following)}
                  >
                    {following ? <>Suivi <Check size={12} /></> : "+ Suivre"}
                  </button>
                </div>
              );
            })
          )}
        </section>
      )}

      <section className={styles.people}>
        <div className={styles.peopleHead}>
          <div className={styles.tabs} role="tablist">
            <button type="button" role="tab" aria-selected={tab === "following"} className={`${styles.tab} ${tab === "following" ? styles.tabOn : ""}`} onClick={() => setTab("following")}>
              Tu suis <span>{following.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === "followers"} className={`${styles.tab} ${tab === "followers" ? styles.tabOn : ""}`} onClick={() => setTab("followers")}>
              Abonnés <span>{followers.length}</span>
            </button>
          </div>
          {all.length > PREVIEW && (
            <label className={styles.filter}>
              <Search size={13} aria-hidden />
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filtrer…" aria-label="Filtrer par nom" />
            </label>
          )}
        </div>

        {list.length === 0 ? (
          <p className={styles.muted}>
            {filter
              ? "Aucun nom ne correspond."
              : tab === "following"
                ? "Vous ne suivez personne pour l'instant. Cherchez des amis ci-dessus."
                : "Personne ne vous suit encore."}
          </p>
        ) : (
          <>
            <div className={styles.rows}>
              {list.map((p) => {
                const followingNow = iFollow(p);
                return (
                  <article key={p.id} className={styles.row}>
                    <Link href={`${profileBase}/${p.id}`} className={styles.who}>
                      <Avatar url={p.avatarUrl} name={p.name} size={42} level={p.level} title={p.levelTitle} />
                      <span className={styles.whoText}>
                        <b>{p.name}</b>
                        <small>
                          {followingNow && p.followsMe ? <span className={styles.badge}>Ami</span> : p.followsMe ? "Vous suit" : "Suivi"}
                          {" • "}
                          {p.count} {countNoun}{p.count > 1 ? "s" : ""}
                          {p.avgRating != null && <> • ★ <Rating value={p.avgRating} /></>}
                        </small>
                      </span>
                    </Link>

                    <span
                      className={styles.ring}
                      style={{ "--p": p.affinity ?? 0 } as React.CSSProperties}
                      title={
                        p.affinity == null
                          ? `${p.common} en commun : pas assez pour une affinité`
                          : `${p.affinity} % d'affinité, sur ${p.common} titres en commun`
                      }
                    >
                      <span>{p.affinity != null ? <>{p.affinity}<small>%</small></> : "—"}</span>
                    </span>

                    <span className={styles.rowActions}>
                      <Link href={`${compareBase}/${p.id}`} className={styles.iconBtn} title={`Comparer vos notes avec ${p.name}`} aria-label={`Comparer vos notes avec ${p.name}`}>
                        <GitCompare size={14} />
                      </Link>
                      <button
                        type="button"
                        className={followingNow ? styles.btnFollowing : styles.btnFollow}
                        onClick={() => toggle(p.id, followingNow)}
                      >
                        {followingNow ? <>Suivi <Check size={12} /></> : p.followsMe ? "Suivre en retour" : "+ Suivre"}
                      </button>
                    </span>
                  </article>
                );
              })}
            </div>
            {(hidden > 0 || (showAll && matching.length > PREVIEW && !filter)) && (
              <button type="button" className={styles.showAll} onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Réduire la liste" : `Afficher les ${hidden} autres`}
              </button>
            )}
          </>
        )}
      </section>
    </>
  );
}
