// Lingago — Voix haoussa : moteur de synthèse vocale du navigateur (chrome.ttsEngine).
//
// Toute page qui utilise la lecture vocale du navigateur (speechSynthesis) — comme le
// panneau « Lecture vocale » du bac à sable — voit apparaître la voix « Lingago Hausa »
// (langue « ha ») et la choisit d'elle-même pour le haoussa. On ne modifie aucune page :
// on fournit au navigateur la voix haoussa qui lui manquait.
//
// Le texte est envoyé à NOTRE moteur (/v1/tts) qui le prépare (montants en lettres,
// numéros chiffre par chiffre, minuscules) et le fait lire par Piper, voix n°5.

const DEFAULTS = { engineUrl: "http://localhost:3000", fr: false, en: false };
const EVENTS = ["start", "end", "error"];
const VOICES = {
  ha: { voice_name: "Lingago Hausa", lang: "ha" },
  fr: { voice_name: "Lingago Français", lang: "fr-FR" },
  en: { voice_name: "Lingago English", lang: "en-US" }
};

const settings = () => chrome.storage.local.get(DEFAULTS);

async function registerVoices() {
  const s = await settings();
  const list = [VOICES.ha, ...(s.fr ? [VOICES.fr] : []), ...(s.en ? [VOICES.en] : [])];
  chrome.ttsEngine.updateVoices(list.map((v) => ({ voiceName: v.voice_name, lang: v.lang, eventTypes: EVENTS })));
}
chrome.runtime.onInstalled.addListener(registerVoices);
chrome.runtime.onStartup.addListener(registerVoices);
chrome.storage.onChanged.addListener(registerVoices);

function langOf(options) {
  const name = options.voiceName ?? "";
  for (const [lang, v] of Object.entries(VOICES)) if (v.voice_name === name) return lang;
  const l = String(options.lang ?? "ha").toLowerCase();
  return l.startsWith("fr") ? "fr" : l.startsWith("en") ? "en" : "ha";
}

async function ensureOffscreen() {
  const existing = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
  if (existing.length) return;
  try {
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["AUDIO_PLAYBACK"],
      justification: "Lire la voix haoussa Lingago"
    });
  } catch (error) {
    if (!String(error).includes("single offscreen")) throw error;
  }
}

let current = null; // { id, sendTtsEvent }

chrome.ttsEngine.onSpeak.addListener(async (utterance, options, sendTtsEvent) => {
  const id = crypto.randomUUID();
  current = { id, sendTtsEvent };
  try {
    await ensureOffscreen();
    const s = await settings();
    await chrome.runtime.sendMessage({
      target: "offscreen",
      type: "speak",
      id,
      text: utterance,
      lang: langOf(options),
      rate: options.rate ?? 1,
      volume: options.volume ?? 1,
      engineUrl: String(s.engineUrl || DEFAULTS.engineUrl).replace(/\/+$/u, "")
    });
  } catch (error) {
    sendTtsEvent({ type: "error", errorMessage: String(error?.message ?? error) });
    current = null;
  }
});

chrome.ttsEngine.onStop.addListener(() => {
  current = null;
  chrome.runtime.sendMessage({ target: "offscreen", type: "stop" }).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.target !== "background" || !current || msg.id !== current.id) return;
  if (msg.type === "start") current.sendTtsEvent({ type: "start", charIndex: 0 });
  else if (msg.type === "end") {
    current.sendTtsEvent({ type: "end", charIndex: msg.length ?? 0 });
    current = null;
  } else if (msg.type === "error") {
    current.sendTtsEvent({ type: "error", errorMessage: msg.message });
    current = null;
  }
  // « ping » : garde le service worker éveillé pendant une longue lecture.
});
