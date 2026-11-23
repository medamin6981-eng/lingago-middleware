// Normalisation commune à toute l'analyse.
//
// Les utilisateurs tapent souvent le haoussa sans les lettres crochetées
// (ɗ, ƙ, ɓ, ƴ) ni l'apostrophe (ma'auni / maauni / ma’auni) : on ramène tout
// à une forme simple pour comparer, sans jamais toucher au texte d'origine.

const HOOKED = { "ɗ": "d", "Ɗ": "d", "ƙ": "k", "Ƙ": "k", "ɓ": "b", "Ɓ": "b", "ƴ": "y", "Ƴ": "y" };

/** Forme de comparaison : minuscules, sans accents ni lettres crochetées, apostrophes unifiées. */
export function normalize(text) {
  return String(text ?? "")
    .replace(/[ɗƊƙƘɓƁƴƳ]/gu, (c) => HOOKED[c])
    .normalize("NFD")
    .replace(/\p{M}/gu, "") // accents français
    .replace(/[’ʼ`´]/gu, "'")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase();
}

/** Comme normalize, mais supprime aussi les apostrophes (ma'auni -> maauni). */
export function squash(text) {
  return normalize(text).replace(/'/gu, "");
}

/** Découpe en mots (après normalize) en gardant les apostrophes internes. */
export function words(text) {
  return normalize(text)
    .replace(/[^\p{L}\p{N}'+#*]+/gu, " ")
    .split(" ")
    .filter(Boolean);
}

/** Vrai si `phrase` (déjà écrite simplement) apparaît comme suite de mots dans `text`. */
export function containsPhrase(text, phrase) {
  const hay = ` ${words(text).join(" ").replace(/'/gu, "")} `;
  const needle = ` ${words(phrase).join(" ").replace(/'/gu, "")} `;
  return hay.includes(needle);
}

export const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
