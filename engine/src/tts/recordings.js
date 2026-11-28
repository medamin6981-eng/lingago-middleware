// Enregistrements du linguiste : voix/<langue>/<clé>.wav (WAV 22 050 Hz, mono, 16 bits).
//
// Optimisations :
//  - fichiers lus une seule fois puis gardés en mémoire (aucun accès disque pendant la lecture) ;
//  - dossier relu automatiquement quand on y ajoute des fichiers (pas besoin de redémarrer) ;
//  - un enregistrement est utilisé par sa clé (morceau « fixe » d'une réponse) MAIS AUSSI quand
//    un texte lu est exactement la phrase enregistrée : l'extension « Lingago Hausa », qui ne
//    reçoit que du texte, profite donc elle aussi de la vraie voix.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { TEMPLATES } from "../nlg/templates.js";
import { GLOSSARY } from "../nlg/glossary.js";

/** Forme de comparaison : minuscules, sans ponctuation ni espaces multiples, ɗ/ƙ/ɓ gardés. */
export const textKey = (text) =>
  String(text ?? "")
    .toLocaleLowerCase("ha")
    .replace(/[’`]/gu, "'")
    .replace(/[^\p{L}\p{N}' ]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();

/** Texte de référence d'une clé (phrase fixe d'un modèle ou explication du glossaire). */
export function referenceText(key, lang) {
  if (key.startsWith("glossary.")) return GLOSSARY[key.slice(9)]?.[lang] ?? null;
  const t = TEMPLATES[key];
  const source = t?.[lang];
  return source && !/\{\w+\}/u.test(source) ? source : null;
}

export function createRecordings(dir) {
  const byLang = new Map(); // lang → { mtime, checkedAt, byKey: Map, byText: Map }

  function load(lang) {
    const now = Date.now();
    const folder = dir ? join(dir, lang) : null;
    let entry = byLang.get(lang);
    if (entry && now - entry.checkedAt < 2000) return entry;
    const mtime = folder && existsSync(folder) ? statSync(folder).mtimeMs : 0;
    if (entry && entry.mtime === mtime) {
      entry.checkedAt = now;
      return entry;
    }
    entry = { mtime, checkedAt: now, byKey: new Map(), byText: new Map() };
    if (mtime) {
      for (const file of readdirSync(folder)) {
        if (!file.toLowerCase().endsWith(".wav")) continue;
        const key = file.slice(0, -4);
        try {
          const wav = readFileSync(join(folder, file));
          if (wav.toString("ascii", 0, 4) !== "RIFF") continue;
          entry.byKey.set(key, wav);
          const ref = referenceText(key, lang);
          if (ref) entry.byText.set(textKey(ref), key);
        } catch {
          /* fichier illisible : ignoré, Piper prendra le relais */
        }
      }
    }
    byLang.set(lang, entry);
    return entry;
  }

  /** Enregistrement à utiliser pour ce morceau, ou null. */
  function find(lang, part) {
    const entry = load(lang);
    if (!entry.byKey.size) return null;
    if (part.fixed && part.key && entry.byKey.has(part.key)) return { key: part.key, wav: entry.byKey.get(part.key) };
    const key = entry.byText.get(textKey(part.text));
    return key ? { key, wav: entry.byKey.get(key) } : null;
  }

  function summary() {
    const out = {};
    for (const lang of ["ha", "fr", "en"]) out[lang] = load(lang).byKey.size;
    return out;
  }

  return { find, summary };
}
