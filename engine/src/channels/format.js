// Mise en forme d'UNE réponse du moteur pour chaque canal.
//
// Le moteur produit toujours la même chose (texte + options numérotées).
// Ici on ne fait que l'habiller : menu USSD, SMS, écran de GAB, voix…
// → même opération, même sens, quel que soit le canal (exigence n°5).

import { render } from "../nlg/templates.js";
import { toHausaWords } from "../nlu/numbers.js";

export const CHANNELS = ["web", "mobile", "ussd", "sms", "atm", "ivr"];

const USSD_MAX = 182;
const GSM7_SAFE = { "ɗ": "d", "Ɗ": "D", "ƙ": "k", "Ƙ": "K", "ɓ": "b", "Ɓ": "B", "ƴ": "y", "Ƴ": "Y", "’": "'", "«": "\"", "»": "\"" };

/**
 * Téléphones basiques : les lettres ɗ ƙ ɓ forcent l'encodage UCS-2
 * (70 caractères par SMS au lieu de 160). On les remplace par d/k/b,
 * graphie courante sur téléphone. ⚠ À valider avec le linguiste.
 */
export const toGsm7 = (text) =>
  text
    .replace(/«\s?/gu, "\"")
    .replace(/\s?»/gu, "\"")
    .replace(/[ɗƊƙƘɓƁƴƳ’]/gu, (c) => GSM7_SAFE[c]);

function ussd(response) {
  const lines = [response.reply, ...response.options.map((o) => `${o.key}. ${o.label}`)];
  const text = toGsm7(lines.join("\n"));
  return {
    // Convention courante des passerelles USSD : CON = la session continue, END = fin.
    mode: response.state === "IDLE" && response.options.length === 0 ? "END" : "CON",
    text,
    length: text.length,
    overflow: text.length > USSD_MAX
  };
}

function sms(response) {
  const lines = [
    response.reply,
    ...response.options.map((o) => render("sms.reply", response.lang, { key: o.key, label: o.label }).text)
  ];
  const text = toGsm7(lines.join("\n"));
  return { text, segments: Math.max(1, Math.ceil(text.length / 153)) };
}

function atm(response) {
  // GAB : 4 touches à gauche, 4 à droite.
  const keys = ["L1", "L2", "L3", "L4", "R1", "R2", "R3", "R4"];
  return {
    screen: response.reply,
    buttons: response.options.slice(0, keys.length).map((o, i) => ({ key: keys[i], option: o.key, label: o.label }))
  };
}

function ivr(response) {
  // Les montants sont lus en toutes lettres en haoussa pour la synthèse vocale.
  const speak = (text) =>
    response.lang === "ha"
      ? text.replace(/(\d{1,3}(?: \d{3})*) FCFA/gu, (_m, digits) => `${toHausaWords(Number(digits.replace(/ /gu, "")))} FCFA`)
      : text;
  const prompts = response.options.map((o) => render("ivr.press", response.lang, { key: o.key, label: o.label }).text);
  return { speech: speak([response.reply, ...prompts].join(" ")), dtmf: response.options.map((o) => o.key) };
}

export function formatForChannel(response, channel) {
  switch (channel) {
    case "ussd":
      return ussd(response);
    case "sms":
      return sms(response);
    case "atm":
      return atm(response);
    case "ivr":
      return ivr(response);
    default:
      return { text: response.reply, options: response.options };
  }
}
