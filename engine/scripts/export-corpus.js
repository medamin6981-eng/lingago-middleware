// Exporte toutes les phrases haoussa du moteur dans un CSV pour le linguiste.
//   npm run corpus  →  corpus-linguiste.csv (ouvrable dans Excel / Google Sheets)
//
// Colonnes : identifiant, français, haoussa proposé, déjà validé, correction, commentaire.
// Le linguiste remplit « correction » ; on reporte ensuite dans templates.js / glossary.js.

import { writeFile } from "node:fs/promises";
import { TEMPLATES } from "../src/nlg/templates.js";
import { GLOSSARY } from "../src/nlg/glossary.js";
import { INTENT_KEYWORDS, YES_WORDS, NO_WORDS } from "../src/nlu/lexicon.js";
import { toHausaWords } from "../src/nlu/numbers.js";

const cell = (v) => `"${String(v ?? "").replace(/"/gu, '""')}"`;
const rows = [["section", "identifiant", "francais", "haoussa_propose", "deja_valide", "correction", "commentaire"]];

for (const [key, t] of Object.entries(TEMPLATES)) {
  rows.push(["reponse", key, t.fr, t.ha, t.haValidated ? "oui" : "non", "", ""]);
}
for (const [id, g] of Object.entries(GLOSSARY)) {
  rows.push(["glossaire", id, g.fr, g.ha, g.haValidated ? "oui" : "non", "", ""]);
}
// Ce que l'utilisateur peut DIRE : le linguiste ajoute les tournures manquantes.
for (const [intent, byLang] of Object.entries(INTENT_KEYWORDS)) {
  rows.push(["comprehension", intent, (byLang.fr ?? []).map(([p]) => p).join(" | "), (byLang.ha ?? []).map(([p]) => p).join(" | "), "non", "", "Autres façons de le dire ?"]);
}
rows.push(["comprehension", "OUI", YES_WORDS.fr.join(" | "), YES_WORDS.ha.join(" | "), "non", "", ""]);
rows.push(["comprehension", "NON", NO_WORDS.fr.join(" | "), NO_WORDS.ha.join(" | "), "non", "", ""]);
// Montants en lettres
for (const n of [100, 500, 1000, 2500, 5000, 5200, 12000, 25000, 150000, 1500000]) {
  rows.push(["nombres", String(n), String(n), toHausaWords(n), "non", "", "Écriture correcte ? Comment le dit-on au marché (ex. « jaka ») ?"]);
}

const file = new URL("../corpus-linguiste.csv", import.meta.url);
await writeFile(file, "﻿" + rows.map((r) => r.map(cell).join(";")).join("\n"), "utf8");
console.log(`${rows.length - 1} lignes écrites dans ${file.pathname}`);
