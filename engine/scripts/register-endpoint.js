// Déclare l'URL publique de notre middleware auprès du bac à sable SAFINUM,
// pour chaque canal servi. À relancer à chaque nouvelle URL de tunnel.
//
//   npm run register -- https://xxxx.trycloudflare.com
//   npm run register -- https://xxxx.trycloudflare.com ivr        (un seul canal)

import { readFileSync, existsSync } from "node:fs";

const ENV_FILE = new URL("../.env", import.meta.url);
if (existsSync(ENV_FILE)) {
  for (const line of readFileSync(ENV_FILE, "utf8").split(/\r?\n/u)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/u);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/gu, "");
  }
}

const [publicUrl, ...channelArgs] = process.argv.slice(2);
const key = process.env.SAFINUM_TEAM_KEY;
const base = (process.env.SAFINUM_BANK_URL ?? "https://safinum.cm/api/v1").replace(/\/+$/u, "");
const channels = channelArgs.length ? channelArgs : ["ussd", "mobile", "web", "sms", "atm", "ivr"];

if (!publicUrl || !/^https:\/\//u.test(publicUrl)) {
  console.error("Usage : npm run register -- https://votre-tunnel.example  [ussd mobile web]");
  process.exit(1);
}
if (!key || key.includes("remplacer")) {
  console.error("SAFINUM_TEAM_KEY manquant : remplissez engine/.env");
  process.exit(1);
}

const middleware = `${publicUrl.replace(/\/+$/u, "")}/middleware`;
const headers = { "X-Team-Key": key, "Content-Type": "application/json", Accept: "application/json" };

for (const channel of channels) {
  const res = await fetch(`${base}/sandbox/endpoint`, {
    method: "POST",
    headers,
    body: JSON.stringify({ channel, url: middleware })
  });
  const body = await res.text();
  console.log(`${channel.padEnd(7)} → ${res.status} ${body}`);
}

const check = await fetch(`${base}/sandbox/endpoint`, { headers });
console.log("\nConfiguration enregistrée :", await check.text());
