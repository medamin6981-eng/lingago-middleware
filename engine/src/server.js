// Serveur du moteur linguistique (Node.js natif, aucune dépendance).
//
//   POST   /middleware             ← appelé par la passerelle SAFINUM (contrat officiel)
//   POST   /v1/message             notre API directe (page de démo, tests manuels)
//   GET    /v1/traces?limit=50     journal : intention, paramètres, appels bancaires, durée
//   GET    /v1/gateway-log         derniers messages bruts reçus de la passerelle
//   DELETE /v1/sessions/:id        réinitialise une conversation (id = numéro)
//   GET    /v1/health
//   GET    /                       page de démonstration multicanale
//
// Configuration : fichier engine/.env (voir .env.example)
//   BACKEND=safinum|mock   SAFINUM_TEAM_KEY=sbx_…   PORT=3000   DEFAULT_LANG=ha

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Chargement minimal de engine/.env (sans dépendance)
const ENV_FILE = fileURLToPath(new URL("../.env", import.meta.url));
if (existsSync(ENV_FILE)) {
  for (const line of readFileSync(ENV_FILE, "utf8").split(/\r?\n/u)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/u);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/gu, "");
  }
}

const { createEngine } = await import("./engine.js");
const { createMockBackend } = await import("./backend/mock.js");
const { createSafinumBackend } = await import("./backend/safinum.js");
const { handleGatewayTurn, gatewayLog } = await import("./gateway.js");
const { CHANNELS } = await import("./channels/format.js");
const { uiSeen } = await import("./ui/translate.js");
const { createTts } = await import("./tts/index.js");
const { isAllowed, isFromTunnel, maskPhone, SECURITY_HEADERS } = await import("./security.js");
const { createAsr } = await import("./asr.js");
const { createClipStore } = await import("./tts/clips.js");

const PORT = Number(process.env.PORT ?? 3000);
const backend = process.env.BACKEND === "safinum" ? createSafinumBackend() : createMockBackend();
const engine = createEngine({
  backend,
  persistFile: process.env.SESSIONS_FILE ?? fileURLToPath(new URL("../data/sessions.json", import.meta.url)),
  defaultLang: process.env.DEFAULT_LANG ?? "ha",
  team: process.env.TEAM ?? "Lingago"
});
// Voix : Piper local + enregistrements du linguiste (engine/voix/<langue>/<clé>.wav)
const tts = createTts({
  recordingsDir: process.env.TTS_RECORDINGS_DIR ?? fileURLToPath(new URL("../voix", import.meta.url))
});
const asr = createAsr();
const clips = createClipStore({ tts });
const PLAYGROUND = fileURLToPath(new URL("../public/playground.html", import.meta.url));
const VOIX_PAGE = fileURLToPath(new URL("../public/voix.html", import.meta.url));
const { createInbox } = await import("./tts/inbox.js");
const inbox = createInbox({ voixDir: process.env.TTS_RECORDINGS_DIR ?? fileURLToPath(new URL("../voix", import.meta.url)), asr });

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, {
    "content-type": type,
    ...SECURITY_HEADERS,
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type, authorization, x-trace-id, ngrok-skip-browser-warning",
    // Évite la page d'avertissement de ngrok gratuit
    "ngrok-skip-browser-warning": "1"
  });
  res.end(type.startsWith("application/json") ? JSON.stringify(body) : body);
}

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 2_000_000) throw Object.assign(new Error("Requête trop longue"), { status: 413 });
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
    // Par le tunnel public : uniquement la passerelle, la voix et l'état de santé.
    if (!isAllowed(url.pathname, req.headers)) {
      return send(res, 403, { error: "Route réservée à l'ordinateur de l'équipe (ouvrir http://localhost:" + PORT + ")" });
    }

    // ---- Passerelle SAFINUM --------------------------------------------------
    if (url.pathname.startsWith("/middleware")) {
      if (req.method !== "POST") return send(res, 200, { status: "ok", team: process.env.TEAM ?? "Lingago" });
      const payload = await readJson(req);
      try {
        const host = req.headers["x-forwarded-host"] ?? req.headers.host;
        const proto = req.headers["x-forwarded-proto"] ?? (isFromTunnel(req.headers) ? "https" : "http");
        const { body, engine: r, ui, asr: heard } = await handleGatewayTurn(engine, payload, {
          asr,
          ivrAudio: (turn) => clips.offer(turn, { proto, host })
        });
        if (ui) {
          console.log(
            `[${payload.channel}] écran « ${ui.screen} » → ${body.language}${ui.remembered ? " (langue retenue pour ce numéro)" : ""} · ${ui.total} textes` +
              ` (catalogue ${ui.catalogue}, dictionnaire ${ui.dictionnaire}, restés en français ${ui.francais}) · ${ui.ms} ms`
          );
          return send(res, 200, body);
        }
        if (heard) console.log(`[ivr] parole → « ${heard.text || "(rien compris)"} »${heard.error ? ` · ${heard.error}` : ""}${heard.ms ? ` · ${heard.ms} ms` : ""}`);
        console.log(
          `[${payload.channel}] ${maskPhone(payload.phone)} « ${String(payload.input?.text ?? "").slice(0, 60)} » → ${body.interpretation.intent}` +
            ` · ${r.status} · tx ${body.transaction.id ?? "-"}/${body.transaction.status} · ${r.bank_calls.length} appel(s) banque · ${r.duration_ms} ms`
        );
        return send(res, 200, body);
      } catch (error) {
        console.error("Erreur middleware :", error);
        // Toujours une réponse valide : mieux vaut « non compris » qu'un INVALID_RESPONSE.
        if (payload.type === "ui_translation") {
          const strings = Object.fromEntries(Object.entries(payload.strings ?? {}).map(([k, v]) => [k, v?.text ?? String(v)]));
          return send(res, 200, { language: payload.language ?? "fr", strings });
        }
        return send(res, 200, {
          response: { text: "Service momentanément indisponible. / Sabis ba ya aiki yanzu.", end_session: false, options: [] },
          interpretation: { intent: "UNKNOWN", parameters: {}, language: "fr" },
          transaction: { id: null, status: "none" }
        });
      }
    }

    // ---- API directe ------------------------------------------------------------
    if (req.method === "POST" && url.pathname === "/v1/message") {
      const body = await readJson(req);
      if (typeof body.text !== "string") return send(res, 400, { error: "Champ requis : text" });
      if (body.channel && !CHANNELS.includes(body.channel)) {
        return send(res, 400, { error: `Canal inconnu. Canaux : ${CHANNELS.join(", ")}` });
      }
      return send(res, 200, await engine.handle({ ...body, user_id: body.user_id ?? body.session_id }));
    }

    // ---- Voix (synthèse vocale) ---------------------------------------------------
    if (url.pathname === "/v1/tts/health") return send(res, 200, await tts.health());
    if (url.pathname === "/v1/asr/health") return send(res, 200, await asr.health());

    // ---- Serveur vocal : fichiers MP3 de nos réponses (response.audio) ---------------
    const clip = url.pathname.match(/^\/ivr-audio\/([a-f0-9]{16})\.mp3$/u);
    if (clip && req.method === "GET") {
      const mp3 = await clips.get(clip[1]);
      if (!mp3) return send(res, 404, { error: "Fichier audio indisponible" });
      res.writeHead(200, { "content-type": "audio/mpeg", "content-length": mp3.length, "access-control-allow-origin": "*", "cache-control": "public, max-age=600", ...{ "x-content-type-options": "nosniff" } });
      return res.end(mp3);
    }
    if (url.pathname === "/v1/tts" && (req.method === "POST" || req.method === "GET")) {
      const body = req.method === "POST" ? await readJson(req) : { text: url.searchParams.get("text"), lang: url.searchParams.get("lang") };
      const lang = ["ha", "fr", "en"].includes(body.lang) ? body.lang : "ha";
      const parts = Array.isArray(body.parts) ? body.parts.slice(0, 20) : null;
      const total = (parts ?? [{ text: body.text ?? "" }]).reduce((n, p) => n + String(p.text ?? "").length, 0);
      if (!total) return send(res, 400, { error: "Champ requis : text ou parts" });
      if (total > 1500) return send(res, 413, { error: "Texte trop long pour la voix (1 500 caractères max)" });
      try {
        const { wav, sources, timeline } = await tts.speak({ lang, parts, text: body.text });
        // format=json : audio + chronologie des mots (surligneur de lecture)
        if (body.format === "json" || url.searchParams.get("format") === "json") {
          return send(res, 200, { mime: "audio/wav", audio: wav.toString("base64"), sources, timeline });
        }
        res.writeHead(200, {
          "content-type": "audio/wav",
          "content-length": wav.length,
          "access-control-allow-origin": "*",
          "access-control-expose-headers": "x-voice-sources",
          "x-voice-sources": sources.join(",")
        });
        return res.end(wav);
      } catch (error) {
        console.error("Voix indisponible :", error.message);
        return send(res, 503, { error: "Voix indisponible : Piper est-il lancé ? (npm run voix)", detail: error.message });
      }
    }

    if (req.method === "GET" && url.pathname === "/v1/traces") {
      const limit = Math.min(500, Number(url.searchParams.get("limit") ?? 50));
      return send(res, 200, engine.traces().slice(0, limit));
    }

    if (req.method === "GET" && url.pathname === "/v1/ui-strings") {
      return send(res, 200, Object.fromEntries([...uiSeen.entries()].sort()));
    }

    if (req.method === "GET" && url.pathname === "/v1/gateway-log") {
      return send(res, 200, gatewayLog);
    }

    const sessionMatch = url.pathname.match(/^\/v1\/sessions\/([^/]+)$/u);
    if (req.method === "DELETE" && sessionMatch) {
      engine.resetSession(decodeURIComponent(sessionMatch[1]));
      return send(res, 200, { ok: true });
    }

    if (req.method === "GET" && url.pathname === "/v1/health") {
      return send(res, 200, { status: "ok", backend: backend.name });
    }

    // ---- Attribuer les voix du linguiste (page locale uniquement) -------------------
    if (req.method === "GET" && url.pathname === "/voix") {
      return send(res, 200, await readFile(VOIX_PAGE, "utf8"), "text/html; charset=utf-8");
    }
    if (req.method === "GET" && url.pathname === "/v1/voix/inbox") return send(res, 200, await inbox.list());
    const inboxFile = url.pathname.match(/^\/v1\/voix\/inbox\/(.+)$/u);
    if (req.method === "GET" && inboxFile) {
      const buf = inbox.audio(decodeURIComponent(inboxFile[1]));
      if (!buf) return send(res, 404, { error: "Fichier inconnu" });
      const ext = inboxFile[1].split(".").pop().toLowerCase();
      const mime = { ogg: "audio/ogg", opus: "audio/ogg", mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", webm: "audio/webm", aac: "audio/aac", flac: "audio/flac" }[ext] ?? "application/octet-stream";
      res.writeHead(200, { "content-type": mime, "content-length": buf.length });
      return res.end(buf);
    }
    if (req.method === "POST" && url.pathname === "/v1/voix/assign") {
      const body = await readJson(req);
      try {
        return send(res, 200, { assigned: inbox.assign(String(body.name ?? ""), body.key ? String(body.key) : null) });
      } catch (error) {
        return send(res, 400, { error: error.message });
      }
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
  console.log(`Middleware pour la passerelle : http://localhost:${PORT}/middleware (à exposer avec cloudflared ou ngrok)`);
});
