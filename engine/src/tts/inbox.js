// « Attribuer les voix » : enregistrements du linguiste dont le nom ne dit pas la phrase
// (notes vocales WhatsApp, etc.). Ils attendent dans voix/_inbox/ ; la page /voix permet de les
// écouter et de confirmer, pour chacun, la phrase du script qu'il contient.
//
// Pré-attribution automatique, à vérifier à l'oreille :
//  1. Whisper (npm run asr), s'il tourne : transcription comparée aux 36 phrases du script ;
//  2. sinon l'ordre d'envoi : le linguiste suit le script ; l'alignement tient compte de la durée
//     (≈ 0,15 s par caractère) et autorise les phrases sautées.
// Les doublons exacts (même message transféré deux fois) sont écartés.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { textKey } from "./recordings.js";

export const AUDIO_EXT = new Set([".wav", ".m4a", ".mp3", ".ogg", ".opus", ".aac", ".webm", ".3gp", ".amr", ".flac"]);
export const CONVERT_FILTER =
  "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-18:TP=-1.5:LRA=11,apad=pad_dur=0.08";

/** Lignes du script d'enregistrement : [{ order, key, text }]. */
export function scriptRows(voixDir, lang = "ha") {
  const file = join(voixDir, `script-enregistrement-${lang}.csv`);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .replace(/^﻿/u, "")
    .split("\n")
    .slice(1)
    .map((line) => line.match(/"((?:[^"]|"")*)"/gu)?.map((c) => c.slice(1, -1).replace(/""/gu, '"')) ?? [])
    .filter((c) => c.length >= 3)
    .map((c) => ({ order: Number(c[0]), key: basename(c[1], ".wav"), text: c[2] }));
}

/** Ordre d'envoi : « WhatsApp Audio 2026-11-28 at 00.14.51 (2).ogg » → heure puis numéro. */
export function sendOrder(name) {
  const m = name.match(/(\d{4}-\d{2}-\d{2}).*?(\d{1,2})[.:](\d{2})[.:](\d{2})(?:\s*\((\d+)\))?/u);
  if (!m) return [name, 0];
  return [`${m[1]} ${m[2].padStart(2, "0")}:${m[3]}:${m[4]}`, Number(m[5] ?? 0)];
}
const byOrder = (a, b) => {
  const [ta, na] = sendOrder(a.name);
  const [tb, nb] = sendOrder(b.name);
  return ta < tb ? -1 : ta > tb ? 1 : na - nb;
};

const expectedSeconds = (text) => Math.max(1.2, 0.15 * text.length + 0.3);

/** Alignement « ordre du script » : chaque fichier ↦ une ligne, dans l'ordre, lignes sautables. */
export function alignByOrder(files, rows) {
  const n = files.length;
  const m = rows.length;
  if (!n || !m) return files.map(() => null);
  const cost = (i, j) => Math.abs(Math.log(files[i].seconds / expectedSeconds(rows[j].text)));
  const INF = 1e9;
  // best[i][j] : coût minimal pour placer les i premiers fichiers dans les j premières lignes
  const best = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(INF));
  const take = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  const SKIP = 0.15; // sauter une ligne : le linguiste suit d'ordinaire le script
  for (let j = 0; j <= m; j += 1) best[0][j] = j * SKIP; // commencer plus loin coûte aussi
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const skip = best[i][j - 1] + SKIP;
      const use = best[i - 1][j - 1] + cost(i - 1, j - 1);
      if (use <= skip) {
        best[i][j] = use;
        take[i][j] = 1;
      } else best[i][j] = skip;
    }
  }
  // S'arrêter avant la fin du script ne coûte rien (toutes les phrases ne sont pas enregistrées).
  let end = n;
  for (let j = n; j <= m; j += 1) if (best[n][j] < best[n][end]) end = j;
  const out = new Array(n).fill(null);
  for (let i = n, j = end; i > 0 && j > 0; ) {
    if (take[i][j]) {
      out[i - 1] = { key: rows[j - 1].key, score: Math.exp(-cost(i - 1, j - 1)) };
      i -= 1;
      j -= 1;
    } else j -= 1;
  }
  return out;
}

const plain = (s) => textKey(s).replace(/ɗ/gu, "d").replace(/ƙ/gu, "k").replace(/ɓ/gu, "b").replace(/ƴ/gu, "y").replace(/'/gu, "");

/** Phrase du script la plus proche d'une transcription (mots communs). */
export function matchTranscript(transcript, rows) {
  const words = new Set(plain(transcript).split(" ").filter((w) => w.length > 1));
  if (!words.size) return null;
  let best = null;
  for (const row of rows) {
    const target = plain(row.text).split(" ").filter((w) => w.length > 1);
    if (!target.length) continue;
    const hits = target.filter((w) => words.has(w)).length;
    const score = hits / Math.max(target.length, words.size);
    if (!best || score > best.score) best = { key: row.key, score };
  }
  return best && best.score >= 0.34 ? best : null;
}

export function createInbox({ voixDir, lang = "ha", asr = null }) {
  const dir = join(voixDir, "_inbox");
  const store = join(dir, "attributions.json");
  const meta = new Map(); // nom → { md5, seconds, transcript }

  const readAssignments = () => (existsSync(store) ? JSON.parse(readFileSync(store, "utf8")) : {});

  function files() {
    if (!existsSync(dir)) return [];
    const seen = new Map();
    const out = [];
    for (const name of readdirSync(dir).sort()) {
      if (!AUDIO_EXT.has(extname(name).toLowerCase())) continue;
      let info = meta.get(name);
      if (!info) {
        const buf = readFileSync(join(dir, name));
        const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(dir, name)], { encoding: "utf8" });
        info = { md5: createHash("md5").update(buf).digest("hex"), seconds: Number(probe.stdout) || 0 };
        meta.set(name, info);
      }
      out.push({ name, ...info });
    }
    out.sort(byOrder);
    for (const f of out) {
      if (seen.has(f.md5)) f.duplicateOf = seen.get(f.md5);
      else seen.set(f.md5, f.name);
    }
    return out;
  }

  async function list() {
    const rows = scriptRows(voixDir, lang);
    const all = files();
    const unique = all.filter((f) => !f.duplicateOf);
    const byOrderGuess = alignByOrder(unique, rows);
    let asrOn = false;
    if (asr) {
      const h = await asr.health().catch(() => ({}));
      asrOn = h.asr === "ok";
    }
    const assigned = readAssignments();
    const out = [];
    for (const [i, f] of unique.entries()) {
      let suggestion = byOrderGuess[i] ? { ...byOrderGuess[i], source: "ordre d'envoi et durée" } : null;
      if (asrOn) {
        if (f.transcript === undefined) {
          const base64 = readFileSync(join(dir, f.name)).toString("base64");
          const r = await asr.transcribe({ base64, lang, timeoutMs: 20000 });
          f.transcript = r.text || "";
          meta.get(f.name).transcript = f.transcript;
        }
        const hit = matchTranscript(f.transcript, rows);
        if (hit) suggestion = { ...hit, source: "reconnaissance vocale" };
      }
      out.push({ name: f.name, seconds: Math.round(f.seconds * 10) / 10, transcript: f.transcript ?? null, suggestion, assigned: assigned[f.name] ?? null });
    }
    return {
      lang,
      asr: asrOn,
      rows,
      files: out,
      duplicates: all.filter((f) => f.duplicateOf).map((f) => ({ name: f.name, of: f.duplicateOf }))
    };
  }

  function audio(name) {
    const file = join(dir, basename(name));
    return existsSync(file) && AUDIO_EXT.has(extname(file).toLowerCase()) ? readFileSync(file) : null;
  }

  /** Convertit le fichier en voix/<langue>/<clé>.wav (key null : retirer l'attribution). */
  function assign(name, key) {
    const src = join(dir, basename(name));
    if (!existsSync(src)) throw new Error("Fichier inconnu");
    const assigned = readAssignments();
    if (key) {
      if (!scriptRows(voixDir, lang).some((r) => r.key === key)) throw new Error("Phrase inconnue");
      mkdirSync(join(voixDir, lang), { recursive: true });
      const out = join(voixDir, lang, `${key}.wav`);
      const r = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-i", src, "-af", CONVERT_FILTER, "-ar", "22050", "-ac", "1", "-sample_fmt", "s16", out], { encoding: "utf8" });
      if (r.status !== 0) throw new Error(`Conversion impossible : ${(r.stderr || r.error?.message || "ffmpeg manquant").trim()}`);
      for (const [other, k] of Object.entries(assigned)) if (k === key && other !== name) delete assigned[other];
      assigned[name] = key;
    } else delete assigned[name];
    writeFileSync(store, JSON.stringify(assigned, null, 2));
    return assigned;
  }

  return { list, audio, assign, dir };
}
