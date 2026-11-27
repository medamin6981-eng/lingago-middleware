// Prépare un texte pour la voix : ce qu'on LIT n'est pas toujours ce qu'on ÉCRIT.
//
//   « 5 000 FCFA »      → « dubu biyar sefa »          (la voix haoussa n'a pas appris les chiffres)
//   « 670 11 22 33 »    → « shida bakwai sifiri … »     (un numéro se lit chiffre par chiffre)
//   « 1. Ee, na tabbatar » → géré par le moteur avec « Danna ɗaya don: … »
//
// ⚠ Le mot prononcé pour la devise (TTS_CURRENCY_HA, « sefa » par défaut)
//   est à valider avec le linguiste.

import { toHausaWords } from "../nlu/numbers.js";

const HA_DIGITS = ["sifiri", "ɗaya", "biyu", "uku", "huɗu", "biyar", "shida", "bakwai", "takwas", "tara"];
const PHONE_RE = /(?<!\d)(?:\+?237[\s.-]?)?[26]\d{2}(?:[\s.-]?\d{2}){3}(?!\d)|(?<!\d)\d{9,12}(?!\d)/gu;
const AMOUNT_RE = /(?<!\d)(\d+(?:[ \u00a0\u202f]\d{3})*)\s*(?:FCFA|XAF|F CFA)/gu;

const currency = (lang) =>
  ({ ha: process.env.TTS_CURRENCY_HA ?? "sefa", fr: "francs CFA", en: "CFA francs" })[lang] ?? "FCFA";

export function speakable(text, lang) {
  let t = String(text ?? "")
    .replace(/[«»"“”]/gu, "")
    .replace(/[·|]/gu, ",")
    .replace(/(\d)[/:](\d)/gu, "$1 $2") // dates 26/11, heures 13:12
    .replace(/\s*\n\s*/gu, ". ");

  if (lang === "ha") {
    // 1) Numéros de téléphone : chiffre par chiffre
    t = t.replace(PHONE_RE, (m) => [...m.replace(/\D/gu, "")].map((d) => HA_DIGITS[d]).join(" "));
    // 2) Montants : en toutes lettres + devise
    t = t.replace(AMOUNT_RE, (_m, digits) => `${toHausaWords(Number(digits.replace(/\D/gu, "")))} ${currency(lang)}`);
    // 3) Autres nombres (choix « 1 », références…) : en lettres
    t = t.replace(/\d+/gu, (d) => (d.length <= 6 ? toHausaWords(Number(d)) : [...d].map((c) => HA_DIGITS[c]).join(" ")));
    // 4) Minuscules : la voix Murya lit lettre par lettre et ne connaît pas les majuscules
    //    (journal Piper : « Missing phoneme from id map: Z / I / K »).
    t = t.toLocaleLowerCase("ha");
    // 5) Signes inconnus de la voix Murya (journal Piper « Missing phoneme ») :
    //    ( ) / – — deviennent des pauses ; accents français retirés (ç → c, é → e).
    t = t
      .replace(/[([{]/gu, ", ")
      .replace(/[)\]}]/gu, ",")
      .replace(/\s*[/–—|]\s*/gu, ", ")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .normalize("NFC")
      .replace(/\s*,\s*(,\s*)+/gu, ", ")
      .replace(/\s+,/gu, ",")
      .replace(/,\s*([.!?:;])/gu, "$1")
      .replace(/\s{2,}/gu, " ")
      .trim();
  } else {
    // Les voix française et anglaise lisent les chiffres ; on aide pour la devise et les numéros.
    t = t.replace(PHONE_RE, (m) => m.replace(/\D/gu, "").replace(/(\d)(?=\d)/gu, "$1 "));
    t = t.replace(AMOUNT_RE, (_m, digits) => `${digits.replace(/\D/gu, "")} ${currency(lang)}`);
  }
  return t.replace(/\s+/gu, " ").replace(/\.\s*\./gu, ".").trim();
}
