// Compréhension d'un message utilisateur (haoussa ou français).
//
// 100 % déterministe et local : pas de modèle payant, résultat explicable
// (le jury voit pourquoi telle intention a été choisie), et les montants sont
// extraits du texte lui-même : ils ne peuvent pas être « inventés ».

import { normalize, squash } from "./normalize.js";
import { extractAmounts, isNumberOrCurrencyWord } from "./numbers.js";
import {
  INTENT_KEYWORDS, BILLERS, METHODS, OPERATORS, EXPLAIN_MARKERS, YES_WORDS, NO_WORDS,
  CORRECTION_MARKERS, LANGUAGE_SWITCH, LANGUAGE_MARKERS
} from "./lexicon.js";
import { GLOSSARY } from "../nlg/glossary.js";

export const LANGS = ["ha", "fr", "en"];


// Priorité en cas d'égalité de score.
const INTENT_PRIORITY = ["CHECK_FEES", "HISTORY", "CHECK_BALANCE", "PAY_BILL", "BUY_AIRTIME", "TRANSFER", "MENU"];

// Numéro camerounais : 9 chiffres commençant par 6 (mobile) ou 2 (fixe), +237 optionnel.
const PHONE_RE = /(?<!\d)(?:\+?237[\s.-]?)?([62](?:[\s.-]?\d){8})(?!\d)/gu;

// Mots qui introduisent un bénéficiaire.
const BENEFICIARY_MARKERS_RE =
  /(?:^|\s)(?:zuwa\s+ga|zuwa|ga|wa|à|a|pour|vers|au\s+nom\s+de|chez|to|for)\s+((?:[\p{L}'’-]+\s*){1,3})/giu;
const NAME_STOPWORDS = new Set([
  ...["ga", "da", "na", "ta", "a", "ka", "kudi", "kudin", "asusu", "asusun", "lambar", "waya", "ni", "shi", "ita"],
  ...["mon", "ma", "mes", "son", "sa", "le", "la", "les", "un", "une", "de", "du", "des", "moi", "lui", "elle", "compte", "numero", "partir"],
  ...["my", "the", "me", "him", "her", "them", "account", "number", "sending", "money", "send", "a", "an", "of", "it"],
  // Mots du lexique (« envoyer », « Orange Money »…) : jamais des noms de personnes.
  ...Object.values(INTENT_KEYWORDS).flatMap((byLang) => LANGS.flatMap((l) => (byLang[l] ?? []).flatMap(([p]) => p.split(" ")))),
  ...[...METHODS, ...BILLERS, ...OPERATORS].flatMap((entry) => entry.words.flatMap((w) => w.split(" ")))
].map((w) => normalize(w)));

/** Texte réduit en suite de mots comparables, entouré d'espaces. */
const asTokens = (text) =>
  ` ${squash(text).replace(/[^\p{L}\p{N}\s+]+/gu, " ").replace(/\s+/gu, " ").trim()} `;
const has = (tokens, phrase) => tokens.includes(` ${squash(phrase).replace(/[^\p{L}\p{N}\s+]+/gu, " ").trim()} `);
const startsWithAny = (tokens, phrases) =>
  phrases.some((p) => tokens.startsWith(` ${squash(p).replace(/[^\p{L}\p{N}\s+]+/gu, " ").trim()} `));

function detectLanguage(tokens) {
  const scores = Object.fromEntries(LANGS.map((l) => [l, 0]));
  for (const lang of LANGS) {
    for (const marker of LANGUAGE_MARKERS[lang]) if (has(tokens, marker)) scores[lang] += 1;
    for (const intent of Object.values(INTENT_KEYWORDS)) {
      for (const [phrase] of intent[lang] ?? []) if (has(tokens, phrase)) scores[lang] += 1;
    }
  }
  const [best, other] = [...LANGS].sort((a, b) => scores[b] - scores[a]);
  const wordCount = tokens.trim().split(" ").filter(Boolean).length;
  const confident =
    (scores[best] >= 2 && scores[best] > scores[other] * 2) ||
    (scores[best] >= 1 && scores[other] === 0 && wordCount >= 2);
  return { detected: scores[best] > 0 ? best : null, confident, scores };
}

function scoreIntents(tokens) {
  const scores = {};
  for (const [intent, byLang] of Object.entries(INTENT_KEYWORDS)) {
    let score = 0;
    for (const lang of LANGS) for (const [phrase, weight] of byLang[lang] ?? []) if (has(tokens, phrase)) score += weight;
    if (score > 0) scores[intent] = score;
  }
  return scores;
}

function pickIntent(scores) {
  let best = null;
  for (const intent of INTENT_PRIORITY) {
    if (!(intent in scores)) continue;
    if (!best || scores[intent] > scores[best]) best = intent;
  }
  return best;
}

function findTerm(tokens) {
  let found = null;
  let foundLength = 0;
  for (const [id, entry] of Object.entries(GLOSSARY)) {
    for (const lang of LANGS) {
      for (const synonym of entry.synonyms[lang] ?? []) {
        if (has(tokens, synonym) && synonym.length > foundLength) {
          found = id;
          foundLength = synonym.length;
        }
      }
    }
  }
  return found;
}

function findFirst(tokens, table) {
  for (const entry of table) if (entry.words.some((w) => has(tokens, w))) return entry.id;
  return null;
}

function extractPhones(text) {
  const phones = [];
  const rest = text.replace(PHONE_RE, (_m, digits) => {
    phones.push(digits.replace(/[\s.-]/gu, ""));
    return " ";
  });
  return { phones, rest };
}

function extractNameQueries(text) {
  const names = [];
  for (const match of text.matchAll(BENEFICIARY_MARKERS_RE)) {
    const candidate = match[1]
      .trim()
      .split(/\s+/u)
      .filter((w) => !/\d/u.test(w))
      .filter((w, i, all) => !(i === 0 && NAME_STOPWORDS.has(normalize(w))) || all.length === 1)
      .filter((w) => !NAME_STOPWORDS.has(normalize(w)));
    // « send five thousand to Amina » : « five thousand » n'est pas un nom.
    if (candidate.length && !candidate.every((w) => isNumberOrCurrencyWord(squash(w)))) {
      names.push(candidate.filter((w) => !isNumberOrCurrencyWord(squash(w))).join(" "));
    }
  }
  return names;
}

/**
 * Analyse un message. Ne dépend ni du canal ni du backend.
 * @returns {{
 *   text: string, lang: {detected: string|null, confident: boolean, scores: object},
 *   langSwitch: string|null, intent: string|null, intentScores: object, explain: boolean,
 *   term: string|null, isYes: boolean, isNo: boolean, isCorrection: boolean,
 *   amounts: Array<{value:number, raw:string, source:string}>, phones: string[],
 *   nameQueries: string[], method: string|null, biller: string|null, words: string[]
 * }}
 */
export function understand(text) {
  const original = String(text ?? "").trim();
  const tokens = asTokens(original);

  const { phones, rest } = extractPhones(original);
  const amounts = extractAmounts(rest);

  const explainMarker = LANGS.some((l) => EXPLAIN_MARKERS[l].some((m) => has(tokens, m)));
  const term = findTerm(tokens);
  const intentScores = scoreIntents(tokens);

  let langSwitch = null;
  for (const lang of LANGS) if (LANGUAGE_SWITCH[lang].some((p) => has(tokens, p))) langSwitch = lang;

  // « Ee », « oui je confirme », « yes please » : un oui est une réponse COURTE
  // (sinon « I want… » serait lu comme le « i » haoussa, qui veut dire oui).
  const wordCount = tokens.trim().split(" ").filter(Boolean).length;
  const isYes = wordCount <= 4 && LANGS.some((l) => startsWithAny(tokens, YES_WORDS[l]));
  const isNo = LANGS.some((l) => startsWithAny(tokens, NO_WORDS[l]));
  const isCorrection = LANGS.some((l) => CORRECTION_MARKERS[l].some((m) => has(tokens, m)));

  // « What is MY balance? » / « c'est quoi MON solde » / « menene a asusuna » : une demande, pas une définition.
  const possessive = ["my", "mon", "ma", "mes", "asusuna", "kudina"].some((p) => has(tokens, p));
  let intent;
  if (explainMarker && !possessive && (term || !Object.keys(intentScores).length)) intent = "EXPLAIN_TERM";
  else intent = pickIntent(intentScores);
  if (!intent && langSwitch) intent = "CHANGE_LANGUAGE";

  return {
    text: original,
    lang: detectLanguage(tokens),
    langSwitch,
    intent,
    intentScores,
    explain: explainMarker,
    term,
    isYes,
    isNo,
    isCorrection,
    amounts,
    phones,
    nameQueries: extractNameQueries(rest),
    method: findFirst(tokens, METHODS),
    biller: findFirst(tokens, BILLERS),
    operator: findFirst(tokens, OPERATORS),
    // Mots en majuscule hors lexique : noms probables (« aika 5000 Amina »).
    capitalized: rest
      .split(/\s+/u)
      .slice(1)
      .map((w) => w.replace(/[^\p{L}'-]/gu, ""))
      .filter((w) => /^\p{Lu}\p{Ll}+/u.test(w) && !NAME_STOPWORDS.has(normalize(w))),
    words: tokens.trim().split(" ").filter(Boolean)
  };
}
