// Mémoire des conversations, enregistrée sur disque (JSON), pour qu'un
// redémarrage du moteur pendant la finale ne fasse rien perdre :
// langue choisie, opération en attente, dernier échec.
//
// Écriture atomique (fichier temporaire puis renommage), au plus une fois
// toutes les 300 ms. Aucune donnée sensible : ni clé, ni PIN, ni solde complet.

import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from "node:fs";
import { dirname } from "node:path";

const KEPT = [
  "key", "userId", "lang", "langChosen", "announcedLang", "state", "pending", "awaiting",
  "options", "lastFailure", "dismissedTx", "channel", "channelSession", "createdAt", "updatedAt"
];
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function loadSessions(file) {
  const sessions = new Map();
  if (!file || !existsSync(file)) return sessions;
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    for (const s of data.sessions ?? []) {
      if (s?.key && Date.now() - (s.updatedAt ?? 0) < MAX_AGE_MS) sessions.set(s.key, s);
    }
  } catch (error) {
    console.error(`Mémoire illisible (${file}) : on repart à vide.`, error.message);
  }
  return sessions;
}

const timers = new Map();
export function saveSessionsSoon(file, sessions) {
  if (!file || timers.has(file)) return;
  timers.set(
    file,
    setTimeout(() => {
      timers.delete(file);
      try {
        mkdirSync(dirname(file), { recursive: true });
        const list = [...sessions.values()].map((s) => Object.fromEntries(KEPT.filter((k) => k in s).map((k) => [k, s[k]])));
        writeFileSync(`${file}.tmp`, JSON.stringify({ savedAt: new Date().toISOString(), sessions: list }));
        renameSync(`${file}.tmp`, file);
      } catch (error) {
        console.error("Enregistrement de la mémoire impossible :", error.message);
      }
    }, 300).unref()
  );
}
