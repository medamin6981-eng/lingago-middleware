// Reconnaissance vocale (serveur vocal) : la passerelle envoie la parole en WAV base64 ;
// on la transcrit avec Whisper (faster-whisper, libre et gratuit), lancé en local par
// « npm run asr » (scripts/asr-server.py). Sans serveur de reconnaissance, l'appel
// continue au clavier (DTMF) : rien ne casse.

const WHISPER_LANG = { ha: "ha", fr: "fr", en: "en" };

export function createAsr({ url = process.env.ASR_URL ?? "http://127.0.0.1:5001" } = {}) {
  async function transcribe({ base64, lang, timeoutMs = 6000 }) {
    if (!base64) return { text: "", error: "audio vide" };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(500, timeoutMs));
    const t0 = Date.now();
    try {
      const params = new URLSearchParams(WHISPER_LANG[lang] ? { lang: WHISPER_LANG[lang] } : {});
      const r = await fetch(`${url}/transcribe?${params}`, {
        method: "POST",
        headers: { "content-type": "audio/wav" },
        body: Buffer.from(base64, "base64"),
        signal: controller.signal
      });
      if (!r.ok) return { text: "", error: `HTTP ${r.status}` };
      const body = await r.json();
      return { text: String(body.text ?? "").trim(), lang: body.language, ms: Date.now() - t0 };
    } catch (error) {
      return { text: "", error: error.name === "AbortError" ? "délai dépassé" : error.message };
    } finally {
      clearTimeout(timer);
    }
  }
  async function health() {
    try {
      const r = await fetch(`${url}/health`, { signal: AbortSignal.timeout(1500) });
      return { asr: r.ok ? "ok" : `HTTP ${r.status}`, url, ...(r.ok ? await r.json() : {}) };
    } catch {
      return { asr: "arrêté", url, aide: "npm run asr" };
    }
  }
  return { transcribe, health };
}
