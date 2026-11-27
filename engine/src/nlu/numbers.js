// Montants : chiffres, nombres écrits en haoussa et en français.
//
//   "5000", "5 000 FCFA", "5k", "5 mille", "5 dubu", "dubu 5"
//   "dubu biyar" (5 000), "dubu goma sha biyu" (12 000), "dubu biyar da ɗari biyu" (5 200)
//   "cinq mille", "deux mille cinq cents"
//
// En haoussa le multiplicateur vient AVANT (dubu biyar = 1000 × 5),
// en français APRÈS (cinq mille = 5 × 1000) : deux analyseurs distincts.
//
// ⚠ Les règles haoussa sont à faire confirmer par le linguiste
//   (ex. « dubu ashirin da biyar » = 25 000 ou 20 005 ?).

import { squash } from "./normalize.js";

// --- Lexique numérique haoussa (forme « squash » : sans ɗ/ƙ ni apostrophe) ---
const HA_UNITS = { daya: 1, biyu: 2, uku: 3, hudu: 4, biyar: 5, shida: 6, bakwai: 7, takwas: 8, tara: 9 };
const HA_TENS = {
  goma: 10, ashirin: 20, talatin: 30, arbain: 40, hamsin: 50,
  sittin: 60, sabain: 70, tamanin: 80, casain: 90, tisain: 90
};
const HA_HUNDRED = new Set(["dari"]);
const HA_THOUSAND = new Set(["dubu"]);
const HA_MILLION = new Set(["miliyan"]);
const HA_LINKS = new Set(["da", "sha"]);

// --- Lexique numérique français ---
const FR_UNITS = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
  dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16
};
const FR_TENS = { vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, septante: 70, octante: 80, nonante: 90 };
const FR_SCALE = new Set(["cent", "cents", "mille", "million", "millions"]);

// --- Lexique numérique anglais ---
const EN_UNITS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19
};
const EN_TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const EN_SCALE = new Set(["hundred", "thousand", "million", "millions"]);

const CURRENCY_WORDS = new Set(["fcfa", "cfa", "f", "francs", "franc", "xaf", "sefa", "frs", "fr"]);

const isHaNumberWord = (w) =>
  w in HA_UNITS || w in HA_TENS || HA_HUNDRED.has(w) || HA_THOUSAND.has(w) || HA_MILLION.has(w) || w === "metan";
const isFrNumberWord = (w) => w in FR_UNITS || w in FR_TENS || FR_SCALE.has(w);
const isEnNumberWord = (w) => w in EN_UNITS || w in EN_TENS || EN_SCALE.has(w);

/** Vrai pour un mot-nombre ou une devise, quelle que soit la langue (jamais un nom de personne). */
export const isNumberOrCurrencyWord = (w) =>
  isHaNumberWord(w) || isFrNumberWord(w) || isEnNumberWord(w) || CURRENCY_WORDS.has(w) || ["da", "sha", "and", "et"].includes(w);

// « five thousand two hundred and fifty »
function parseEnglishTokens(tokens) {
  let total = 0;
  let current = 0;
  let got = false;
  let i = 0;
  for (; i < tokens.length; i += 1) {
    const w = tokens[i];
    if (w === "and" && got && i + 1 < tokens.length && isEnNumberWord(tokens[i + 1])) continue;
    if (w === "a" && !got && EN_SCALE.has(tokens[i + 1])) { current = 1; got = true; continue; } // « a thousand »
    if (w in EN_UNITS) current += EN_UNITS[w];
    else if (w in EN_TENS) current += EN_TENS[w];
    else if (w === "hundred") current = (current || 1) * 100;
    else if (w === "thousand") { total += (current || 1) * 1000; current = 0; }
    else if (w === "million" || w === "millions") { total += (current || 1) * 1e6; current = 0; }
    else break;
    got = true;
  }
  return got ? { value: total + current, consumed: i } : null;
}

// ---------------------------------------------------------------------------
// Analyse haoussa (descente récursive, grandeurs strictement décroissantes)
// ---------------------------------------------------------------------------
function parseHausaTokens(tokens) {
  let i = 0;
  const peek = () => tokens[i];
  const linkThen = (pred) => tokens[i] === "da" && tokens[i + 1] !== undefined && pred(tokens[i + 1]);

  function unit() {
    if (peek() in HA_UNITS) return HA_UNITS[tokens[i++]];
    return null;
  }

  function belowThousand() {
    let value = 0;
    let got = false;
    if (HA_HUNDRED.has(peek())) {
      i += 1;
      const n = unit();
      value += (n ?? 1) * 100;
      got = true;
      if (linkThen((w) => w in HA_TENS || w in HA_UNITS)) i += 1;
    } else if (peek() === "metan") {
      i += 1;
      value += 200;
      got = true;
      if (linkThen((w) => w in HA_TENS || w in HA_UNITS)) i += 1;
    }
    if (peek() in HA_TENS) {
      const tens = HA_TENS[tokens[i++]];
      value += tens;
      got = true;
      if (tens === 10 && peek() === "sha" && tokens[i + 1] in HA_UNITS) {
        i += 1;
        value += unit();
      } else if (linkThen((w) => w in HA_UNITS)) {
        i += 1;
        value += unit();
      }
    } else if (peek() in HA_UNITS) {
      value += unit();
      got = true;
    }
    return got ? value : null;
  }

  let total = 0;
  let got = false;
  let lastScale = Infinity;
  while (i < tokens.length) {
    const start = i;
    if (tokens[i] === "da" && got) i += 1; // liaison entre groupes
    let scale;
    let group;
    if (HA_MILLION.has(peek())) {
      i += 1;
      scale = 1e6;
      group = (belowThousand() ?? 1) * 1e6;
    } else if (HA_THOUSAND.has(peek())) {
      i += 1;
      scale = 1e3;
      group = (belowThousand() ?? 1) * 1e3;
    } else {
      const rest = belowThousand();
      if (rest === null) {
        i = start;
        break;
      }
      scale = 1;
      group = rest;
    }
    if (scale >= lastScale) {
      i = start; // « dubu biyar dubu » : on s'arrête, deux nombres distincts
      break;
    }
    lastScale = scale;
    total += group;
    got = true;
  }
  return got ? { value: total, consumed: i } : null;
}

// ---------------------------------------------------------------------------
// Analyse française (accumulateur classique)
// ---------------------------------------------------------------------------
function parseFrenchTokens(tokens) {
  let total = 0;
  let current = 0;
  let got = false;
  let i = 0;
  for (; i < tokens.length; i += 1) {
    const w = tokens[i];
    if (w === "et" && got && i + 1 < tokens.length && isFrNumberWord(tokens[i + 1])) continue;
    if (w in FR_UNITS) current += FR_UNITS[w];
    else if (w in FR_TENS) {
      // quatre-vingt(s) = 80
      if ((w === "vingt" || w === "vingts") && current % 100 === 4 && tokens[i - 1] === "quatre") current += 76;
      else current += FR_TENS[w];
    } else if (w === "cent" || w === "cents") current = (current || 1) * 100;
    else if (w === "mille") {
      total += (current || 1) * 1000;
      current = 0;
    } else if (w === "million" || w === "millions") {
      total += (current || 1) * 1e6;
      current = 0;
    } else break;
    got = true;
  }
  return got ? { value: total + current, consumed: i } : null;
}

// ---------------------------------------------------------------------------
// Extraction depuis une phrase
// ---------------------------------------------------------------------------
const DIGIT_AMOUNT_RE = new RegExp(
  "(?<![\\d*#])" +
    "(?:(dubu|mille|miliyan)\\s+)?" + // « dubu 5 »
    "(\\d{1,3}(?:[ .\\u00a0\\u202f]\\d{3})+|\\d+(?:[.,]\\d+)?)" +
    "\\s*(k|mille|dubu|miliyan|millions?|m)?(?![\\p{L}\\d*#])",
  "giu"
);

const SCALE_FACTOR = { k: 1e3, mille: 1e3, dubu: 1e3, miliyan: 1e6, million: 1e6, millions: 1e6, m: 1e6 };

function digitsToNumber(raw) {
  const compact = raw.replace(/[ .  ]/gu, (sep, offset, whole) =>
    // « 5.000 » / « 5 000 » = séparateur de milliers ; « 2,5 » = décimale
    /^\d{3}(?!\d)/u.test(whole.slice(offset + 1)) ? "" : sep === "." ? "." : ""
  );
  return Number(compact.replace(",", "."));
}

/**
 * Renvoie tous les montants trouvés : [{ value, raw, source: 'digits'|'ha'|'fr' }].
 * Les numéros de téléphone doivent avoir été retirés du texte au préalable.
 */
export function extractAmounts(text) {
  const found = [];
  const clean = String(text).replace(/[*#][\d*#]+/gu, " "); // codes USSD (*123#)

  // 1) Chiffres
  const remaining = clean.replace(DIGIT_AMOUNT_RE, (match, prefix, digits, suffix) => {
    let value = digitsToNumber(digits);
    const scale = (prefix || suffix || "").toLowerCase();
    if (scale && SCALE_FACTOR[scale]) value *= SCALE_FACTOR[scale];
    if (Number.isFinite(value)) found.push({ value: Math.round(value), raw: match.trim(), source: "digits" });
    return " ";
  });

  // 2) Nombres en toutes lettres (haoussa puis français)
  const tokens = squash(remaining)
    .replace(/[^\p{L}\s-]+/gu, " ")
    .replace(/-/gu, " ")
    .split(/\s+/u)
    .filter(Boolean);

  for (let i = 0; i < tokens.length; ) {
    const w = tokens[i];
    let parsed = null;
    let source = null;
    if (isHaNumberWord(w)) {
      parsed = parseHausaTokens(tokens.slice(i));
      source = "ha";
    }
    if (!parsed && isFrNumberWord(w)) {
      parsed = parseFrenchTokens(tokens.slice(i));
      source = "fr";
    }
    if (!parsed && (isEnNumberWord(w) || (w === "a" && EN_SCALE.has(tokens[i + 1])))) {
      parsed = parseEnglishTokens(tokens.slice(i));
      source = "en";
    }
    if (!parsed || parsed.consumed === 0) {
      i += 1;
      continue;
    }
    const next = tokens[i + parsed.consumed];
    const hasCurrency = next !== undefined && CURRENCY_WORDS.has(next);
    // « un transfert », « tara » (rassembler) : petits nombres isolés ignorés
    // sauf s'ils sont suivis d'une devise.
    if (parsed.value >= 100 || hasCurrency) {
      found.push({ value: parsed.value, raw: tokens.slice(i, i + parsed.consumed).join(" "), source });
    }
    i += parsed.consumed;
  }

  return found;
}

// ---------------------------------------------------------------------------
// Écriture d'un montant en lettres haoussa (accessibilité, serveur vocal)
// ---------------------------------------------------------------------------
const HA_UNIT_WORDS = ["", "ɗaya", "biyu", "uku", "huɗu", "biyar", "shida", "bakwai", "takwas", "tara"];
const HA_TENS_WORDS = ["", "goma", "ashirin", "talatin", "arba'in", "hamsin", "sittin", "saba'in", "tamanin", "casa'in"];

function hausaBelowThousand(n) {
  const parts = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h) parts.push(h === 1 ? "ɗari" : `ɗari ${HA_UNIT_WORDS[h]}`);
  if (rest) {
    const t = Math.floor(rest / 10);
    const u = rest % 10;
    let chunk;
    if (t === 0) chunk = HA_UNIT_WORDS[u];
    else if (t === 1) chunk = u ? `goma sha ${HA_UNIT_WORDS[u]}` : "goma";
    else chunk = u ? `${HA_TENS_WORDS[t]} da ${HA_UNIT_WORDS[u]}` : HA_TENS_WORDS[t];
    parts.push(chunk);
  }
  return parts.join(" da ");
}

export function toHausaWords(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 0) return String(value);
  if (n === 0) return "sifiri";
  const parts = [];
  const millions = Math.floor(n / 1e6);
  const thousands = Math.floor((n % 1e6) / 1e3);
  const rest = n % 1e3;
  if (millions) parts.push(`miliyan ${hausaBelowThousand(millions)}`);
  if (thousands) parts.push(`dubu ${hausaBelowThousand(thousands)}`);
  if (rest) parts.push(hausaBelowThousand(rest));
  return parts.join(" da ");
}

/** « 5 000 FCFA » — espace simple (compatible SMS/USSD). */
export function formatAmount(value) {
  const n = Math.round(Number(value));
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/gu, " ");
  return `${n < 0 ? "-" : ""}${digits} FCFA`;
}
