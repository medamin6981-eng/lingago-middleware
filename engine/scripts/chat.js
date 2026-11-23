// Console de test : discuter avec le moteur sans serveur ni navigateur.
//   npm run chat                       (haoussa, canal web)
//   npm run chat -- --channel ussd --lang fr --user pauvre
// Commandes : /canal <nom>  /reset  /debug  /quit

import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { createEngine } from "../src/engine.js";
import { createMockBackend } from "../src/backend/mock.js";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith("--") ? [...acc, [a.slice(2), all[i + 1]]] : acc), [])
);
let channel = args.channel ?? "web";
let debug = false;
let session = `cli-${Date.now()}`;
const engine = createEngine({ backend: createMockBackend(), defaultLang: args.lang ?? "ha" });
const rl = readline.createInterface({ input: stdin, output: stdout });

console.log(`Canal : ${channel}. Tapez un message (ex. « aika dubu biyar zuwa Amina »), /quit pour sortir.\n`);
for (;;) {
  const text = await rl.question(`[${channel}] vous > `);
  if (text === "/quit") break;
  if (text === "/reset") { session = `cli-${Date.now()}`; continue; }
  if (text === "/debug") { debug = !debug; console.log(`debug ${debug ? "activé" : "désactivé"}`); continue; }
  if (text.startsWith("/canal ")) { channel = text.slice(7).trim(); continue; }
  const r = await engine.handle({ session_id: session, text, channel, lang: args.lang, user_id: args.user });
  const shown = r.rendered.text ?? r.rendered.speech ?? r.rendered.screen ?? r.reply;
  console.log(`\n${shown}`);
  if (!r.rendered.text && r.options.length) console.log(r.options.map((o) => `  ${o.key}. ${o.label}`).join("\n"));
  console.log(`  ↳ ${r.intent ?? "—"} · ${r.status} · ${JSON.stringify(r.params)}${r.validation.linguistically_validated ? "" : " · ⚠ à valider"}\n`);
  if (debug) console.log(JSON.stringify(r.understanding, null, 2));
}
rl.close();
