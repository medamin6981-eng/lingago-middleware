// Serveur vocal : nos propres enregistrements dans la réponse (response.audio).
//
// À chaque tour, on renvoie l'adresse d'un fichier MP3 (/ivr-audio/<id>.mp3) servi par notre
// adresse déclarée ; il est fabriqué tout de suite en arrière-plan (Piper, voix n°5, phrases
// du linguiste) puis converti en MP3 (le simulateur accepte m4a ou mp3).
// Le texte reste obligatoire : si le fichier manque, le simulateur le lit à la place.
//
// ⚠ ngrok gratuit intercale une page d'avertissement que le lecteur audio ne sait pas passer :
//   derrière ngrok, on n'envoie pas d'audio (sauf IVR_AUDIO=1). Avec cloudflared, ça marche.

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";

export function wavToMp3(wav) {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "wav", "-i", "pipe:0", "-codec:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", "pipe:1"]);
    const out = [];
    let err = "";
    ff.stdout.on("data", (d) => out.push(d));
    ff.stderr.on("data", (d) => (err += d));
    ff.on("error", (e) => reject(new Error(`ffmpeg introuvable (sudo apt install ffmpeg) : ${e.message}`)));
    ff.on("close", (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg : ${err.trim() || code}`))));
    ff.stdin.on("error", () => {});
    ff.stdin.end(wav);
  });
}

export function createClipStore({ tts, convert = wavToMp3, max = 200 } = {}) {
  const clips = new Map(); // id → Promise<Buffer>
  let ttsOk = { at: 0, ok: false };

  async function voiceReady() {
    if (Date.now() - ttsOk.at < 30_000) return ttsOk.ok;
    const h = await tts.health().catch(() => ({}));
    ttsOk = { at: Date.now(), ok: h.piper === "ok" };
    return ttsOk.ok;
  }

  /** Prépare le fichier de ce tour et renvoie les morceaux à mettre dans response.audio. */
  async function offer(r, { proto, host }) {
    if (process.env.IVR_AUDIO === "0" || !host) return null;
    if (process.env.IVR_AUDIO !== "1" && /ngrok/iu.test(host)) return null;
    if (!r?.speech?.parts?.length || !(await voiceReady())) return null;
    const id = randomUUID().replace(/-/gu, "").slice(0, 16);
    const job = tts.speak({ lang: r.speech.lang, parts: r.speech.parts }).then(({ wav }) => convert(wav));
    job.catch((e) => console.error("Voix du serveur vocal :", e.message));
    clips.set(id, job);
    if (clips.size > max) clips.delete(clips.keys().next().value);
    return [{ url: `${proto}://${host}/ivr-audio/${id}.mp3` }];
  }

  /** Fichier MP3 d'un tour, ou null. */
  async function get(id) {
    const job = clips.get(id);
    return job ? job.catch(() => null) : null;
  }

  return { offer, get };
}
