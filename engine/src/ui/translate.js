// Mobile et web : traduction des écrans de l'application (mode « ui_translation »).
//
// Reçu :  { type: "ui_translation", language: "hau", screen: "review",
//           strings: { "review.total": { text: "Total débité", context, max_chars } } }
// Rendu : { language: "hau", strings: { "review.total": "Jimlar da za a cire" } }
//
// Règles SAFINUM appliquées :
//   • toutes les clés sont renvoyées (sinon MISSING_STRINGS) ;
//   • les emplacements {amount}, {name}… sont conservés (sinon PLACEHOLDER_BROKEN) ;
//   • max_chars respecté quand il est fourni (sinon OVER_LENGTH) ;
//   • les chiffres du texte source restent intacts ;
//   • traductions mises en cache par clé.

import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { UI_HA } from "./catalog.js";
import { UI_EN } from "./catalog.en.js";

const CATALOGS = { ha: UI_HA, en: UI_EN };

// Dictionnaire validé de la présélection (extension), en filet de sécurité.
const DICT_FILE = new URL("../../../dictionary.js", import.meta.url);
let PHRASES = new Map();
if (existsSync(DICT_FILE)) {
  createRequire(import.meta.url)(DICT_FILE.pathname);
  const d = globalThis.SAFINUM_HAUSA ?? {};
  const norm = (s) => s.toLowerCase().replace(/[\s.:!?]+$/u, "").trim();
  for (const section of [d.vocabulaire, d.vocabulaireAValider]) {
    for (const [fr, ha] of Object.entries(section ?? {})) PHRASES.set(norm(fr), ha);
  }
  PHRASES = Object.assign(PHRASES, { norm });
}

const PLACEHOLDER_RE = /\{[A-Za-z0-9_]+\}/gu;
const NUMBER_RE = /\d[\d\s  .,]*\d(?:\s?(?:FCFA|XAF|F))?|\d(?:\s?(?:FCFA|XAF))?/gu;

const placeholders = (s) => [...new Set(String(s).match(PLACEHOLDER_RE) ?? [])];
const numbers = (s) => (String(s).replace(PLACEHOLDER_RE, "").match(NUMBER_RE) ?? []).map((n) => n.trim());
const capitalizeLike = (target, source) =>
  /^\p{Lu}/u.test(source) && /^\p{Ll}/u.test(target) ? target[0].toUpperCase() + target.slice(1) : target;

/** Fait correspondre une traduction candidate au texte source (emplacements, chiffres). */
function reconcile(candidate, source) {
  let out = candidate;
  const srcPh = placeholders(source);
  const extra = placeholders(out).filter((p) => !srcPh.includes(p));
  if (extra.length) {
    const nums = numbers(source);
    if (nums.length === extra.length) {
      // Ex. catalogue « Har zuwa {max} » mais source « Jusqu'à 500 000 FCFA » : on recopie le chiffre.
      extra.forEach((p, i) => (out = out.replace(p, nums[i])));
    } else {
      // Ex. catalogue « Kuɗin sabis: {fee} · Jimla: {total} » mais source « Frais : {fee} » :
      // on retire le morceau qui porte l'emplacement en trop.
      const kept = out.split(/\s+·\s+|,\s+/u).filter((seg) => !extra.some((p) => seg.includes(p)));
      if (!kept.length) return null;
      out = kept.join(" · ");
    }
  }
  const missing = srcPh.filter((p) => !out.includes(p));
  if (missing.length) out = `${out.replace(/[\s.:]+$/u, "")}: ${missing.join(" ")}`;
  const lost = numbers(source).filter((n) => !out.includes(n));
  if (lost.length) {
    // Explication sans chiffre (ex. bulle « plafond ») : on recopie le montant source tel quel.
    if (numbers(out).length) return null; // chiffres différents : refus
    out = `${out.replace(/[\s.]+$/u, "")} (${lost.join(", ")}).`;
  }
  return out;
}

const cache = new Map();
/** Registre de tous les textes reçus (pour compléter le catalogue). */
export const uiSeen = new Map();

function translateOne(key, entry, lang) {
  const source = typeof entry === "string" ? entry : entry?.text ?? "";
  const max = typeof entry === "object" ? entry?.max_chars ?? null : null;
  if (!CATALOGS[lang]) return { text: source, origin: "source" }; // français : le texte source tel quel

  const cacheKey = `${lang}|${key}|${source}|${max}`;
  if (cache.has(cacheKey)) return cache.get(cacheKey);

  let result = null;
  const item = CATALOGS[lang][key];
  if (item) {
    const forms = typeof item === "string" ? [item] : [item.ha, item.short].filter(Boolean);
    const fitted = forms.map((f) => reconcile(f, source)).filter(Boolean);
    const pick = max ? fitted.find((f) => [...f].length <= max) ?? fitted.at(-1) : fitted[0];
    if (pick) result = { text: capitalizeLike(pick, source), origin: "catalogue" };
  }
  if (!result && lang === "ha" && PHRASES.norm) {
    const ha = PHRASES.get(PHRASES.norm(source));
    const fitted = ha ? reconcile(ha, source) : null;
    if (fitted) result = { text: fitted, origin: "dictionnaire" };
  }
  // Inconnu : on garde le français plutôt que d'inventer (et on le signale).
  if (!result) result = { text: source, origin: "français (à traduire)" };

  cache.set(cacheKey, result);
  return result;
}

const LANG_IN = { hau: "ha", ha: "ha", fr: "fr", en: "en", eng: "en" };
const LANG_OUT = { ha: process.env.LANG_CODE_HA ?? "hau", fr: "fr", en: "en" };

/** Contrat ui_translation de la passerelle SAFINUM. */
export function handleUiTranslation(payload) {
  const t0 = Date.now();
  // null = « détection par la couche » : sur ces canaux, le texte source est en français,
  // la langue cible est donc celle de notre couche (haoussa).
  const requested = payload.language ?? null;
  const lang = requested === null ? "ha" : LANG_IN[requested] ?? null;
  const out = {};
  const stats = { total: 0, catalogue: 0, dictionnaire: 0, francais: 0 };
  for (const [key, entry] of Object.entries(payload.strings ?? {})) {
    const r = lang ? translateOne(key, entry, lang) : { text: typeof entry === "string" ? entry : entry?.text ?? "", origin: "source" };
    out[key] = r.text;
    stats.total += 1;
    if (r.origin === "catalogue") stats.catalogue += 1;
    else if (r.origin === "dictionnaire") stats.dictionnaire += 1;
    else stats.francais += 1;
    uiSeen.set(key, {
      screen: payload.screen,
      fr: typeof entry === "string" ? entry : entry?.text,
      context: entry?.context ?? null,
      max_chars: entry?.max_chars ?? null,
      ha: r.text,
      origin: r.origin
    });
  }
  return {
    body: { language: lang ? LANG_OUT[lang] : requested, strings: out },
    stats: { ...stats, screen: payload.screen, ms: Date.now() - t0 }
  };
}
