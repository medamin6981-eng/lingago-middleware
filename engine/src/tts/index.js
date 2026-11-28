// Voix de la couche linguistique : Piper (local, gratuit) + enregistrements du linguiste.
//
//   réponse du moteur ─► morceaux { key, text, fixed }
//        │  morceau « fixe » (phrase sans valeur variable) ET enregistrement présent
//        │      → voix/<langue>/<clé>.wav   (vraie voix, validée par le linguiste)
//        │  sinon → Piper (http://127.0.0.1:5000/synthesize)
//        ▼
//   un seul fichier WAV, morceaux séparés par un court silence
//
// Si Piper est éteint, le reste du moteur continue de fonctionner : seule la voix manque.
//
// Variables (.env) : PIPER_URL, TTS_VOICE_HA, TTS_SPEAKER_HA, TTS_VOICE_FR, TTS_VOICE_EN,
//                    TTS_RECORDINGS_DIR, TTS_CURRENCY_HA

import { speakable } from "./speech.js";
import { buildTimeline, wavSeconds } from "./timeline.js";
import { createRecordings } from "./recordings.js";

const MAX_CACHE = 300;
const SILENCE_MS = 250;

/** Lit un WAV PCM : format et données brutes. */
export function parseWav(buffer) {
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") throw new Error("WAV invalide");
  let offset = 12;
  let fmt = null;
  let data = null;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      fmt = {
        format: buffer.readUInt16LE(body),
        channels: buffer.readUInt16LE(body + 2),
        sampleRate: buffer.readUInt32LE(body + 4),
        bits: buffer.readUInt16LE(body + 14)
      };
    } else if (id === "data") {
      data = buffer.subarray(body, Math.min(body + size, buffer.length));
    }
    offset = body + size + (size % 2);
  }
  if (!fmt || !data) throw new Error("WAV incomplet");
  return { ...fmt, data };
}

/** Assemble des WAV de même format, avec un silence entre chaque. */
export function joinWavs(wavs, silenceMs = SILENCE_MS) {
  const parsed = wavs.map(parseWav);
  const [ref] = parsed;
  for (const w of parsed) {
    if (w.sampleRate !== ref.sampleRate || w.channels !== ref.channels || w.bits !== ref.bits || w.format !== 1) {
      throw new Error(`Formats audio différents (${w.sampleRate} Hz / ${w.bits} bits / ${w.channels} canal) : convertir en ${ref.sampleRate} Hz, 16 bits, mono`);
    }
  }
  const bytesPerSample = (ref.bits / 8) * ref.channels;
  const silence = Buffer.alloc(Math.round((ref.sampleRate * silenceMs) / 1000) * bytesPerSample);
  const chunks = parsed.flatMap((w, i) => (i ? [silence, w.data] : [w.data]));
  const data = Buffer.concat(chunks);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(ref.channels, 22);
  header.writeUInt32LE(ref.sampleRate, 24);
  header.writeUInt32LE(ref.sampleRate * bytesPerSample, 28);
  header.writeUInt16LE(bytesPerSample, 32);
  header.writeUInt16LE(ref.bits, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

export function createTts({
  url = process.env.PIPER_URL ?? "http://127.0.0.1:5000",
  voices = {
    ha: { voice: process.env.TTS_VOICE_HA ?? "ha_NG-murya-medium", speaker_id: Number(process.env.TTS_SPEAKER_HA ?? 5) },
    fr: { voice: process.env.TTS_VOICE_FR ?? "fr_FR-siwis-medium" },
    en: { voice: process.env.TTS_VOICE_EN ?? "en_US-lessac-medium" }
  },
  recordingsDir = process.env.TTS_RECORDINGS_DIR ?? null,
  timeoutMs = 20000
} = {}) {
  const cache = new Map();

  async function piper(text, lang) {
    const key = `${lang}|${text}`;
    if (cache.has(key)) return cache.get(key);
    const settings = voices[lang] ?? voices.fr;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${url.replace(/\/+$/u, "")}/synthesize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, ...settings }),
        signal: controller.signal
      });
      if (!res.ok) throw new Error(`Piper HTTP ${res.status} : ${(await res.text()).slice(0, 200)}`);
      const wav = Buffer.from(await res.arrayBuffer());
      cache.set(key, wav);
      if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
      return wav;
    } finally {
      clearTimeout(timer);
    }
  }

  const recordings = createRecordings(recordingsDir);

  /**
   * @param {{lang: string, parts?: Array<{key?: string, text: string, fixed?: boolean}>, text?: string}} request
   * @returns {Promise<{wav: Buffer, sources: string[]}>}
   */
  async function speak({ lang = "ha", parts, text }) {
    const list = (parts?.length ? parts : [{ text }]).filter((p) => p?.text && String(p.text).trim());
    if (!list.length) throw new Error("Rien à lire");
    const sources = [];
    // Morceaux synthétisés en parallèle (Piper traite plusieurs requêtes) : réponse plus rapide.
    const wavs = await Promise.all(
      list.map(async (part) => {
        const recorded = recordings.find(lang, part);
        if (recorded) return { wav: recorded.wav, source: `enregistrement:${recorded.key}` };
        return { wav: await piper(speakable(part.text, lang), lang), source: "piper" };
      })
    );
    let chosen = wavs.map((w) => w.wav);
    wavs.forEach((w) => sources.push(w.source));
    let wav;
    try {
      wav = chosen.length === 1 ? chosen[0] : joinWavs(chosen);
    } catch (error) {
      // Enregistrement au mauvais format : on relit tout avec Piper plutôt que d'échouer.
      console.error("Voix :", error.message);
      chosen = await Promise.all(list.map((p) => piper(speakable(p.text, lang), lang)));
      sources.splice(0, sources.length, ...list.map(() => "piper"));
      wav = chosen.length === 1 ? chosen[0] : joinWavs(chosen);
    }
    const timeline = buildTimeline(list, chosen.map(wavSeconds), chosen.length > 1 ? SILENCE_MS / 1000 : 0, lang);
    return { wav, sources, timeline };
  }

  async function health() {
    try {
      const res = await fetch(`${url.replace(/\/+$/u, "")}/voices`, { signal: AbortSignal.timeout(3000) });
      return { piper: res.ok ? "ok" : `HTTP ${res.status}`, url, voices, recordings: recordingsDir, enregistrements: recordings.summary() };
    } catch (error) {
      return { piper: `injoignable (${error.message})`, url, voices, recordings: recordingsDir, enregistrements: recordings.summary() };
    }
  }

  return { speak, health };
}
