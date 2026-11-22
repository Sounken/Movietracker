"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import Image from "next/image";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Check, Download, KeyRound, LogOut, MonitorSmartphone, Sparkles } from "lucide-react";
import { WATCH_PROVIDERS } from "@/lib/tmdb-catalog";
import type { RatingScale } from "@/lib/rating";
import { updateWatchProviders, type PushPreferences } from "@/app/actions/settings";
import { updateProfile } from "@/app/actions/profile";
import { logout, logoutEverywhere } from "@/app/actions/auth";
import PushSettings from "./PushSettings";
import styles from "./settings.module.css";

const ImportModal = dynamic(() => import("../films/profile/ImportModal"), { ssr: false });

const BIO_MAX_LENGTH = 1000;

const SECTIONS = [
  { id: "profil", label: "Profil" },
  { id: "notation", label: "Notation" },
  { id: "plateformes", label: "Plateformes" },
  { id: "notifications", label: "Notifications" },
  { id: "donnees", label: "Données" },
  { id: "compte", label: "Compte" },
];

type Profile = { name: string; email: string; bio: string; avatarUrl: string; joined: string };

/** Libellé d'état d'une carte : enregistrement en cours, fait, ou erreur. */
function Status({ pending, done, error }: { pending: boolean; done?: boolean; error?: string }) {
  return (
    <span className={`${styles.status} ${error ? styles.statusError : ""}`} aria-live="polite">
      {error || (pending ? "Enregistrement…" : done ? "Enregistré" : "")}
    </span>
  );
}

function ProfileCard({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [name, setName] = useState(profile.name);
  const [bio, setBio] = useState(profile.bio);
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const dirty = name !== profile.name || bio !== profile.bio;

  const save = () => {
    setError("");
    setDone(false);
    startTransition(async () => {
      try {
        await updateProfile({ name: name.trim(), bio: bio.slice(0, BIO_MAX_LENGTH) });
        setDone(true);
        router.refresh();
      } catch {
        setError("Enregistrement impossible, réessayez.");
      }
    });
  };

  return (
    <section id="profil" className={styles.card}>
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>Profil</h3>
        <Status pending={pending} done={done && !dirty} error={error} />
      </div>

      <div className={styles.identity}>
        <span className={styles.avatar}>
          {profile.avatarUrl ? (
            <Image src={profile.avatarUrl} alt="" width={64} height={64} className={styles.avatarImg} />
          ) : (
            (name || profile.email).charAt(0).toUpperCase()
          )}
        </span>
        <div className={styles.identityText}>
          <span className={styles.identityName}>{name || "Cinéphile"}</span>
          <span className={styles.identitySub}>Membre depuis {profile.joined}</span>
        </div>
        {/* Photo et bannière passent par le recadrage du profil */}
        <Link href="/films/profile?modifier=1" className={styles.btn}>
          Photo et bannière
        </Link>
      </div>

      <label className={styles.field}>
        <span className={styles.label}>Nom affiché</span>
        <input className={styles.input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Votre nom" />
      </label>

      <label className={styles.field}>
        <span className={styles.labelRow}>
          <span className={styles.label}>Bio</span>
          <span className={styles.count}>{bio.length}/{BIO_MAX_LENGTH}</span>
        </span>
        <textarea
          className={styles.textarea}
          value={bio}
          onChange={(e) => setBio(e.target.value.slice(0, BIO_MAX_LENGTH))}
          placeholder="Quelques mots sur vous…"
          rows={4}
        />
      </label>

      <div className={styles.cardFoot}>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnAccent}`}
          onClick={save}
          disabled={!dirty || pending || !name.trim()}
        >
          Enregistrer
        </button>
      </div>
    </section>
  );
}

function RatingCard({ initial }: { initial: RatingScale }) {
  const router = useRouter();
  const [scale, setScale] = useState<RatingScale>(initial);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  // Enregistré au clic, comme les plateformes
  const choose = (next: RatingScale) => {
    if (next === scale) return;
    const previous = scale;
    setScale(next);
    setError("");
    startTransition(async () => {
      try {
        await updateProfile({ ratingScale: next });
        router.refresh();
      } catch {
        setScale(previous);
        setError("Enregistrement impossible, réessayez.");
      }
    });
  };

  return (
    <section id="notation" className={styles.card}>
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>Notation</h3>
        <Status pending={pending} error={error} />
      </div>
      <p className={styles.cardText}>
        L&apos;échelle de vos notes, partout dans l&apos;application. Les notes déjà saisies sont converties (8,5
        devient 85) : rien n&apos;est perdu si vous changez d&apos;avis.
      </p>
      <div className={styles.scales}>
        {([10, 100] as const).map((s) => (
          <button
            key={s}
            type="button"
            className={`${styles.scale} ${scale === s ? styles.scaleOn : ""}`}
            onClick={() => choose(s)}
            aria-pressed={scale === s}
          >
            <span className={styles.scaleVal}>/{s}</span>
            <span className={styles.scaleHint}>{s === 10 ? "Étoiles et demi-étoiles" : "Note exacte, au point près"}</span>
            <span className={styles.scaleExample}>
              Exemple : <b>★ {s === 10 ? "8,5/10" : "85/100"}</b>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function ProvidersCard({ initial }: { initial: number[] }) {
  const [selected, setSelected] = useState<number[]>(initial);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");

  // Enregistré à chaque clic : une case à cocher n'appelle pas de bouton
  // « Sauvegarder », et l'oublier ferait perdre la sélection.
  const toggle = (id: number) => {
    const previous = selected;
    const next = selected.includes(id) ? selected.filter((p) => p !== id) : [...selected, id];
    setSelected(next);
    setError("");
    startTransition(async () => {
      try {
        await updateWatchProviders(next);
      } catch {
        setSelected(previous);
        setError("Enregistrement impossible, réessayez.");
      }
    });
  };

  return (
    <section id="plateformes" className={styles.card}>
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>Mes plateformes</h3>
        <Status pending={pending} error={error} />
      </div>
      <p className={styles.cardText}>
        Les services auxquels vous êtes abonné. Découvrir peut n&apos;afficher que ce qu&apos;ils proposent, et les
        fiches signalent ce qui y est inclus.
      </p>
      <div className={styles.providers}>
        {WATCH_PROVIDERS.map((p) => {
          const on = selected.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              className={`${styles.provider} ${on ? styles.providerOn : ""}`}
              onClick={() => toggle(p.id)}
              aria-pressed={on}
            >
              <span className={`${styles.checkBox} ${on ? styles.checkBoxOn : ""}`}>
                {on && <Check size={11} strokeWidth={3} />}
              </span>
              {p.name}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function DataCard() {
  const router = useRouter();
  const [importing, setImporting] = useState(false);
  const year = new Date().getFullYear();

  return (
    <section id="donnees" className={styles.card}>
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>Données</h3>
      </div>
      <ul className={styles.rows}>
        <li className={styles.row}>
          <span className={styles.rowIcon}><Download size={17} /></span>
          <span className={styles.rowText}>
            <span className={styles.rowLabel}>Importer depuis Letterboxd</span>
            <span className={styles.rowHint}>
              Notes, avis, dates de visionnage et liste « À voir », depuis l&apos;export de votre compte Letterboxd.
              Réimporter ne crée pas de doublon.
            </span>
          </span>
          <button type="button" className={styles.btn} onClick={() => setImporting(true)}>
            Importer
          </button>
        </li>
        <li className={styles.row}>
          <span className={styles.rowIcon}><Sparkles size={17} /></span>
          <span className={styles.rowText}>
            <span className={styles.rowLabel}>Bilan {year}</span>
            <span className={styles.rowHint}>Votre année de cinéma en chiffres, à partager.</span>
          </span>
          <Link href="/films/bilan" className={styles.btn}>Voir</Link>
        </li>
      </ul>
      {importing && <ImportModal onClose={() => setImporting(false)} onDone={() => router.refresh()} />}
    </section>
  );
}

function AccountCard({ email }: { email: string }) {
  return (
    <section id="compte" className={styles.card}>
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>Compte</h3>
      </div>
      <ul className={styles.rows}>
        <li className={styles.row}>
          <span className={styles.rowIcon}><KeyRound size={17} /></span>
          <span className={styles.rowText}>
            <span className={styles.rowLabel}>Mot de passe</span>
            <span className={styles.rowHint}>
              Un lien pour le changer est envoyé à <b>{email}</b>.
            </span>
          </span>
          <Link href="/forgot-password" className={styles.btn}>Changer</Link>
        </li>
        <li className={styles.row}>
          <span className={styles.rowIcon}><MonitorSmartphone size={17} /></span>
          <span className={styles.rowText}>
            <span className={styles.rowLabel}>Tous mes appareils</span>
            <span className={styles.rowHint}>Ferme la session partout, celui-ci compris.</span>
          </span>
          <form action={logoutEverywhere}>
            <button type="submit" className={styles.btn}>Tout déconnecter</button>
          </form>
        </li>
        <li className={styles.row}>
          <span className={styles.rowIcon}><LogOut size={17} /></span>
          <span className={styles.rowText}>
            <span className={styles.rowLabel}>Cet appareil</span>
          </span>
          <form action={logout}>
            <button type="submit" className={`${styles.btn} ${styles.btnDanger}`}>Se déconnecter</button>
          </form>
        </li>
      </ul>
    </section>
  );
}

export default function SettingsClient({
  profile,
  ratingScale,
  watchProviders,
  pushPreferences,
  pushConfigured,
}: {
  profile: Profile;
  ratingScale: RatingScale;
  watchProviders: number[];
  pushPreferences: PushPreferences;
  /** Clés VAPID présentes côté serveur. */
  pushConfigured: boolean;
}) {
  return (
    <div className={styles.page}>
      <div className={styles.sectionHead}>
        <div className={styles.sectionSub}>Compte</div>
        <h2 className={styles.sectionTitle}>Réglages</h2>
      </div>

      <div className={styles.layout}>
        <nav className={styles.nav} aria-label="Sections des réglages">
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} className={styles.navItem}>
              {s.label}
            </a>
          ))}
        </nav>

        <div className={styles.cards}>
          <ProfileCard profile={profile} />
          <RatingCard initial={ratingScale} />
          <ProvidersCard initial={watchProviders} />
          <div id="notifications" className={styles.anchor}>
            {pushConfigured ? (
              <PushSettings initialPreferences={pushPreferences} />
            ) : (
              <section className={styles.card}>
                <div className={styles.cardHead}>
                  <h3 className={styles.cardTitle}>Notifications</h3>
                </div>
                <p className={styles.cardText}>
                  Les notifications push ne sont pas encore activées sur ce serveur.
                </p>
              </section>
            )}
          </div>
          <DataCard />
          <AccountCard email={profile.email} />
        </div>
      </div>
    </div>
  );
}
