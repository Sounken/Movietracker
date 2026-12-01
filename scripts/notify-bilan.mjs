// Annonce le bilan de l'année à tous les membres : une notification chacun,
// jamais deux (clé `bilan:<année>:<membre>`, relancer le script n'ajoute rien).
// Une fois lue, la cloche ne la montre plus et l'efface (cf. api/notifications).
//
// Essai à blanc :  node --env-file=.env.local scripts/notify-bilan.mjs
// Envoi réel :     node --env-file=.env.local scripts/notify-bilan.mjs --envoyer
//
// À lancer seulement une fois le code de la cloche déployé : sans lui, le type
// « bilan » s'afficherait comme un abonnement.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Client } = require("pg");

const year = new Date().getUTCFullYear();
const send = process.argv.includes("--envoyer");

const db = new Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  const { rows } = await db.query(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE NOT EXISTS (
              SELECT 1 FROM "Notification" n WHERE n."dedupeKey" = 'bilan:' || $1 || ':' || u.id
            ))::int AS missing
       FROM "User" u`,
    [String(year)],
  );
  console.log(`Membres : ${rows[0].total} • sans annonce du bilan ${year} : ${rows[0].missing}`);

  if (!send) {
    console.log("Essai à blanc. Ajouter --envoyer pour créer les notifications.");
  } else {
    const res = await db.query(
      `INSERT INTO "Notification" (id, "userId", type, title, "dedupeKey", "createdAt")
       SELECT 'bilan_' || $1 || '_' || u.id, u.id, 'bilan', $1, 'bilan:' || $1 || ':' || u.id, now()
         FROM "User" u
       ON CONFLICT ("dedupeKey") DO NOTHING`,
      [String(year)],
    );
    console.log(`Notifications créées : ${res.rowCount}`);
  }
} finally {
  await db.end();
}
