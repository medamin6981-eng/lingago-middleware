// Interroge l'API bancaire SAFINUM et affiche les réponses BRUTES,
// pour vérifier les noms de champs lus par src/backend/safinum.js.
//
//   npm run probe -- 237677000001            (lecture seule)
//   npm run probe -- 237677000001 --tx 237677000002
//        + crée un transfert EN ATTENTE de 1 000 FCFA puis l'ANNULE (rien n'est débité)

import { readFileSync, existsSync } from "node:fs";

const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) {
  for (const line of readFileSync(ENV_FILE, "utf8").split(/\r?\n/u)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/u);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/gu, "");
  }
}

const key = process.env.SAFINUM_TEAM_KEY;
const base = (process.env.SAFINUM_BANK_URL ?? "https://safinum.cm/api/v1").replace(/\/+$/u, "");
const args = process.argv.slice(2);
const phone = args[0];
const txTarget = args.includes("--tx") ? args[args.indexOf("--tx") + 1] : null;

if (!key || key.includes("remplacer") || !phone) {
  console.error("Usage : npm run probe -- <numéro de compte de test> [--tx <numéro bénéficiaire>]  (clé dans engine/.env)");
  process.exit(1);
}

async function show(method, path, body) {
  const t0 = Date.now();
  const res = await fetch(`${base}/${path}`, {
    method,
    headers: { "X-Team-Key": key, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  console.log(`\n=== ${method} /${path} → ${res.status} (${Date.now() - t0} ms)`);
  console.log(text.length > 2500 ? `${text.slice(0, 2500)}…` : text);
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

await show("GET", `accounts/${phone}`);
await show("GET", `accounts/${phone}/transactions?limit=3`);
await show("GET", "beneficiaries?q=a");
await show("GET", `beneficiaries?phone=${phone}`);
await show("GET", "fees?type=transfer&amount=5001");
await show("GET", "fees?type=bill&amount=15000");
await show("GET", "billers");
await show("GET", "sandbox/endpoint");

if (txTarget) {
  const created = await show("POST", "transactions", { type: "transfer", from: phone, to: txTarget, amount: 1000 });
  const id = created?.id ?? created?.data?.id ?? created?.transaction_id ?? created?.data?.transaction_id;
  if (id) {
    await show("POST", `transactions/${id}/update`, { amount: 1500 });
    await show("POST", `transactions/${id}/cancel`);
  } else console.log("\n(identifiant de transaction introuvable dans la réponse : à regarder ci-dessus)");
}
