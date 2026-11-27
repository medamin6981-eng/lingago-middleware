// Génère la liste des phrases que le linguiste peut enregistrer (voix réelle).
//   npm run voix:script            → voix/script-enregistrement-ha.csv
//   npm run voix:script -- fr      → pour une autre langue
//
// Seules les phrases FIXES (sans montant, nom ni numéro) sont enregistrables :
// les phrases variables restent lues par Piper. Le moteur choisit tout seul.

import { writeFile } from "node:fs/promises";
import { TEMPLATES, render } from "../src/nlg/templates.js";
import { GLOSSARY, GLOSSARY_ORDER } from "../src/nlg/glossary.js";

const lang = process.argv[2] ?? "ha";
const cell = (v) => `"${String(v ?? "").replace(/"/gu, '""')}"`;

// Les plus utiles d'abord (démo), puis le reste.
const PRIORITY = [
  "menu.title", "ask.amount.transfer", "fees.ask", "history.title", "cancelled", "pending.reminder",
  "already.done", "beneficiary.new", "security.pin", "unknown", "explain.which", "lang.changed", "corrected"
];
const fixedKeys = Object.keys(TEMPLATES).filter((k) => {
  const source = TEMPLATES[k][lang] ?? TEMPLATES[k].fr;
  return !/\{\w+\}/u.test(source) && !k.startsWith("opt.") && !k.startsWith("tx.") && !["ivr.press", "sms.reply", "lang.choose", "explain.result"].includes(k);
});
const ordered = [...PRIORITY.filter((k) => fixedKeys.includes(k)), ...fixedKeys.filter((k) => !PRIORITY.includes(k))];

const rows = [["ordre", "fichier_a_creer", "texte_a_lire", "consigne"]];
let n = 0;
for (const key of ordered) {
  rows.push([++n, `voix/${lang}/${key}.wav`, render(key, lang).text, "Ton calme et clair, débit lent"]);
}
for (const id of GLOSSARY_ORDER) {
  const text = GLOSSARY[id]?.[lang];
  if (text) rows.push([++n, `voix/${lang}/glossary.${id}.wav`, text, "Explication pour quelqu'un sans compte bancaire : lentement"]);
}

const file = new URL(`../voix/script-enregistrement-${lang}.csv`, import.meta.url);
await writeFile(file, "﻿" + rows.map((r) => r.map(cell).join(";")).join("\n"), "utf8");
console.log(`${rows.length - 1} phrases à enregistrer → ${file.pathname}`);
console.log("Après l'enregistrement : npm run voix:convertir -- <dossier des enregistrements bruts>");
