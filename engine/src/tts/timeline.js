// Surligneur de lecture : à quel moment chaque mot est-il prononcé ?
//
// Piper ne donne pas l'instant de chaque mot. On connaît en revanche, au millième près, la durée
// de chaque morceau (phrase, choix) puisqu'il est synthétisé à part. Dans un morceau, le temps
// est réparti entre les mots selon leur longueur PRONONCÉE : « 5 000 FCFA » pèse « dubu biyar
// sefa », pas 10 caractères. Le surlignage suit ainsi la voix d'assez près pour l'œil, et se
// recale exactement au début de chaque morceau.

import { speakable } from "./speech.js";

// Un montant (« 5 000 FCFA ») ou un numéro (« 670 11 22 33 ») compte pour un seul mot affiché.
const TOKEN_RE = /\d[\d   .,]*\d(?:\s*(?:FCFA|XAF))?|\S+/gu;

/** Mots d'un texte avec leur position (caractères) et leur poids à l'oral. */
export function wordsOf(text, lang = "ha") {
  const out = [];
  for (const m of String(text).matchAll(TOKEN_RE)) {
    const spoken = speakable(m[0], lang).replace(/[^\p{L}\p{N}]/gu, "");
    if (!spoken && !/[\p{L}\p{N}]/u.test(m[0])) continue; // ponctuation isolée : pas un mot
    const pause = /[.!?:;]$/u.test(m[0]) ? 3 : /,$/u.test(m[0]) ? 1.5 : 0;
    out.push({ start: m.index, end: m.index + m[0].length, text: m[0], weight: Math.max(2, spoken.length) + 1 + pause });
  }
  return out;
}

/** Durée d'un WAV PCM (secondes). */
export function wavSeconds(wav) {
  const rate = wav.readUInt32LE(28); // octets par seconde (en-tête « fmt » standard)
  let offset = 12;
  while (offset + 8 <= wav.length) {
    const id = wav.toString("ascii", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === "data") return Math.min(size, wav.length - offset - 8) / rate;
    offset += 8 + size + (size % 2);
  }
  return 0;
}

/**
 * @param {Array<{text: string, key?: string}>} parts   morceaux lus, dans l'ordre
 * @param {number[]} durations                          durée de chaque morceau (s)
 * @param {number} gap                                  silence entre deux morceaux (s)
 */
export function buildTimeline(parts, durations, gap, lang = "ha") {
  let t = 0;
  const out = parts.map((part, i) => {
    const d = durations[i] ?? 0;
    const start = t;
    const lead = Math.min(0.12, d * 0.06);
    const tail = Math.min(0.18, d * 0.08);
    const words = wordsOf(part.text, lang);
    const total = words.reduce((n, w) => n + w.weight, 0) || 1;
    let cursor = start + lead;
    const span = Math.max(0, d - lead - tail);
    const timed = words.map((w) => {
      const t0 = cursor;
      cursor += (span * w.weight) / total;
      return { start: w.start, end: w.end, t0: round(t0), t1: round(cursor) };
    });
    t = start + d + (i < parts.length - 1 ? gap : 0);
    return { index: i, key: part.key ?? null, text: part.text, start: round(start), end: round(start + d), words: timed };
  });
  return { duration: round(t), parts: out };
}

const round = (x) => Math.round(x * 1000) / 1000;
