// API REST du moteur linguistique (Node.js natif, aucune dépendance).
//
//   POST   /v1/message            { session_id, text, channel, lang?, user_id? }
//   GET    /v1/traces?limit=50     journal pour le tableau de bord du jury
//   DELETE /v1/sessions/:id        réinitialise une conversation
//   GET    /v1/capabilities        langues, canaux, intentions
//   GET    /v1/health
//   GET    /                       page de démonstration multicanale
//
// Variables : PORT (3000), BACKEND (mock|safinum), DEFAULT_LANG (ha), TEAM (Lingago)

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createEngine } from "./engine.js";
import { createMockBackend } from "./backend/mock.js";
import { createSafinumBackend } from "./backend/safinum.js";
import { CHANNELS } from "./channels/format.js";
import { LANGS } from "./nlu/index.js";

const PORT = Number(process.env.PORT ?? 3000);
const backend = process.env.BACKEND === "safinum" ? createSafinumBackend() : createMockBackend();
const engine = createEngine({
  backend,
  defaultLang: process.env.DEFAULT_LANG ?? "ha",
  team: process.env.TEAM ?? "Lingago"
});
const PLAYGROUND = fileURLToPath(new URL("../public/playground.html", import.meta.url));

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "content-type": type,
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type, authorization"
  });
  res.end(type.startsWith("application/json") ? JSON.stringify(body, null, 2) : body);
}

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000) throw Object.assign(new Error("Requête trop longue"), { status: 413 });
  }
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw Object.assign(new Error("JSON invalide"), { status: 400 });
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
  try {
    if (req.method === "OPTIONS") return send(res, 204, "");

    if (req.method === "POST" && url.pathname === "/v1/message") {
      const body = await readJson(req);
      if (typeof body.text !== "string" || typeof body.session_id !== "string") {
        return send(res, 400, { error: "Champs requis : session_id (texte), text (texte)" });
      }
      if (body.channel && !CHANNELS.includes(body.channel)) {
        return send(res, 400, { error: `Canal inconnu. Canaux : ${CHANNELS.join(", ")}` });
      }
      return send(res, 200, await engine.handle(body));
    }

    if (req.method === "GET" && url.pathname === "/v1/traces") {
      const limit = Math.min(500, Number(url.searchParams.get("limit") ?? 50));
      return send(res, 200, engine.traces().slice(0, limit));
    }

    const sessionMatch = url.pathname.match(/^\/v1\/sessions\/([^/]+)$/u);
    if (req.method === "DELETE" && sessionMatch) {
      engine.resetSession(decodeURIComponent(sessionMatch[1]));
      return send(res, 200, { ok: true });
    }

    if (req.method === "GET" && url.pathname === "/v1/capabilities") {
      return send(res, 200, {
        languages: LANGS,
        channels: CHANNELS,
        intents: ["CHECK_BALANCE", "TRANSFER", "CHECK_FEES", "HISTORY", "BUY_AIRTIME", "PAY_BILL", "EXPLAIN_TERM", "CHANGE_LANGUAGE"],
        backend: backend.name
      });
    }

    if (req.method === "GET" && url.pathname === "/v1/health") {
      return send(res, 200, { status: "ok", backend: backend.name });
    }

    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/playground")) {
      return send(res, 200, await readFile(PLAYGROUND, "utf8"), "text/html; charset=utf-8");
    }

    return send(res, 404, { error: "Route inconnue" });
  } catch (error) {
    console.error(error);
    return send(res, error.status ?? 500, { error: error.status ? error.message : "Erreur interne" });
  }
});

server.listen(PORT, () => {
  console.log(`Moteur Safinum prêt sur http://localhost:${PORT} (backend : ${backend.name})`);
});
