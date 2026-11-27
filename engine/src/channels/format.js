// Mise en forme d'UNE réponse du moteur pour chaque canal.
//
// Le moteur produit toujours la même chose (texte + options numérotées).
// Ici on ne fait que l'habiller : menu USSD, SMS, écran de GAB, voix…
// → même opération, même sens, quel que soit le canal (exigence n°5).

import { render } from "../nlg/templates.js";

export const CHANNELS = ["web", "mobile", "ussd", "sms", "atm", "ivr"];

const USSD_MAX = 182; // en SEPTETS GSM-7, pas en caractères

// Alphabet GSM 03.38 : table de base (1 septet) et extension (2 septets).
const GSM7_BASIC = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"
);
const GSM7_EXT = new Set("^{}\\[~]|€\f");
const GSM7_SUBST = {
  "ɗ": "d", "Ɗ": "D", "ƙ": "k", "Ƙ": "K", "ɓ": "b", "Ɓ": "B", "ƴ": "y", "Ƴ": "Y",
  "’": "'", "‘": "'", "«": "\"", "»": "\"", "·": "-", "–": "-", "—": "-", "…": "...", " ": " ", " ": " "
};

/**
 * Téléphones basiques : tout caractère hors GSM-7 (ɗ ƙ ɓ, ê, ç…) ferait passer
 * le message en UCS-2 (limite 70 au lieu de 182). On translittère :
 * ɗ→d, ƙ→k, ɓ→b (graphie courante sur téléphone), ê→e, ç→c…
 * ⚠ Choix à valider avec le linguiste.
 */
export function toGsm7(text) {
  let out = "";
  for (const ch of String(text).replace(/«\s?/gu, "\"").replace(/\s?»/gu, "\"")) {
    const c = GSM7_SUBST[ch] ?? ch;
    if ([...c].every((x) => GSM7_BASIC.has(x) || GSM7_EXT.has(x))) {
      out += c;
      continue;
    }
    const base = c.normalize("NFD").replace(/\p{M}/gu, "");
    out += [...base].every((x) => GSM7_BASIC.has(x)) ? base : "?";
  }
  return out;
}

/** Longueur en septets (un « € » ou un « [ » en compte deux). */
export const septets = (text) => [...text].reduce((n, c) => n + (GSM7_EXT.has(c) ? 2 : 1), 0);

/** Coupe au dernier mot pour tenir en `max` septets, avec « ... ». */
function fitSeptets(text, max) {
  if (septets(text) <= max) return text;
  let cut = text;
  while (cut.length && septets(`${cut}...`) > max) cut = cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : cut.length - 1);
  return `${cut}...`;
}

function ussd(response) {
  const options = response.options.map((o) => toGsm7(`${o.key}. ${o.label}`));
  const optionsBlock = options.join("\n");
  const room = USSD_MAX - (optionsBlock ? septets(optionsBlock) + 1 : 0);
  const original = toGsm7(response.reply);
  // Trop long : on retire d'abord les phrases d'introduction (« An gyara. », « To, za mu ci gaba… »),
  // pour que la relecture — montant, frais, TOTAL, question — reste entière.
  const lines = original.split("\n");
  while (lines.length > 1 && septets(lines.join("\n")) > room) lines.shift();
  const body = fitSeptets(lines.join("\n"), Math.max(20, room));
  const text = [body, optionsBlock].filter(Boolean).join("\n");
  return {
    end_session: response.state === "IDLE" && response.options.length === 0,
    text,
    septets: septets(text),
    trimmed: body !== original,
    overflow: septets(text) > USSD_MAX
  };
}

// SMS : GSM-7 (sinon UCS-2 et 70 caractères), 160 septets pour 1 SMS, 153 par segment au-delà,
// 3 segments au plus (au-delà : TOO_MANY_SEGMENTS). Comme en USSD, on retire d'abord les
// phrases d'introduction pour que le récapitulatif reste entier.
const SMS_MAX_SEGMENTS = 3;
export const smsSegments = (text) => (septets(text) <= 160 ? 1 : Math.ceil(septets(text) / 153));

function sms(response) {
  const options = response.options.map((o) => toGsm7(render("sms.reply", response.lang, { key: o.key, label: o.label }).text));
  const optionsBlock = options.join("\n");
  const max = 153 * SMS_MAX_SEGMENTS;
  const room = max - (optionsBlock ? septets(optionsBlock) + 1 : 0);
  const lines = toGsm7(response.reply).split("\n");
  while (lines.length > 1 && septets(lines.join("\n")) > room) lines.shift();
  const body = fitSeptets(lines.join("\n"), Math.max(40, room));
  const text = [body, optionsBlock].filter(Boolean).join("\n");
  return { text, septets: septets(text), segments: smsSegments(text), end_session: true };
}

function atm(response) {
  // GAB : 4 touches à gauche, 4 à droite.
  const keys = ["L1", "L2", "L3", "L4", "R1", "R2", "R3", "R4"];
  return {
    screen: response.reply,
    buttons: response.options.slice(0, keys.length).map((o, i) => ({ key: keys[i], option: o.key, label: o.label }))
  };
}

// Serveur vocal : texte de 400 caractères au plus, lu par la synthèse dans la langue déclarée.
// Les choix sont dits (« Danna 1 don: … ») ; l'appelant répond au clavier ou à la voix.
const IVR_MAX = 400;

function ivr(response) {
  const prompts = response.options.map((o) => render("ivr.press", response.lang, { key: o.key, label: o.label }).text);
  const promptBlock = prompts.join(" ");
  const room = IVR_MAX - (promptBlock ? promptBlock.length + 1 : 0);
  const lines = String(response.reply).split("\n");
  while (lines.length > 1 && lines.join(" ").length > room) lines.shift();
  let body = lines.join(" ");
  if (body.length > room) body = `${body.slice(0, Math.max(40, room - 3)).replace(/\s+\S*$/u, "")}...`;
  let text = [body, promptBlock].filter(Boolean).join(" ").replace(/\s+/gu, " ").trim();
  if (text.length > IVR_MAX) text = `${text.slice(0, IVR_MAX - 3)}...`;
  return {
    text,
    end_session: response.state === "IDLE" && response.options.length === 0,
    dtmf: response.options.map((o) => o.key)
  };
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
