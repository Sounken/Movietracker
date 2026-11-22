import { AFFINITY_MIN_COMMON, type Affinity } from "@/lib/affinity";
import styles from "../films/profile/profile.module.css";

/**
 * Affinité de goûts avec le membre dont on visite le profil : anneau doré
 * proportionnel au pourcentage, et le nombre de titres en commun.
 */
export default function AffinityBadge({ affinity, noun }: { affinity: Affinity; noun: "film" | "série" }) {
  const plural = (n: number) => `${noun}${n > 1 ? "s" : ""}`;
  return (
    <div
      className={styles.affinity}
      title={
        affinity.percent == null
          ? `L'affinité se calcule à partir de ${AFFINITY_MIN_COMMON} ${noun}s notés en commun`
          : "Écart moyen entre vos notes sur les titres que vous avez notés tous les deux"
      }
    >
      <span className={styles.affinityRing} style={{ "--p": affinity.percent ?? 0 } as React.CSSProperties}>
        <span>{affinity.percent != null ? <>{affinity.percent}<small>%</small></> : "—"}</span>
      </span>
      <span className={styles.affinityText}>
        <b>{affinity.percent != null ? "d'affinité" : "Affinité à venir"}</b>
        <small>
          {affinity.common} {plural(affinity.common)} en commun
        </small>
      </span>
    </div>
  );
}
