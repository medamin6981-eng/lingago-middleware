// Lecture audio (un service worker ne peut pas jouer de son en Manifest V3).
// Le texte est découpé en phrases : la 1re est lue pendant que la suivante se prépare.
// Pour chaque phrase, le moteur renvoie l'instant de chaque mot : on signale à la page la
// phrase puis le mot en cours (événements « sentence » et « word », positions dans le texte).

let audio = null;
let finish = null;
let token = 0;

/** Découpe en phrases de 350 caractères au plus, en gardant leur position dans le texte. */
function chunks(text, max = 350) {
  const out = [];
  let cur = null;
  const push = (start, end) => {
    const piece = text.slice(start, end);
    if (!/[\p{L}\p{N}]/u.test(piece)) return;
    if (cur && end - cur.start <= max) cur.end = end;
    else {
      if (cur) out.push(cur);
      cur = { start, end };
    }
  };
  for (const m of text.matchAll(/[^.!?;:\n]+[.!?;:]*\s*|\n+/gu)) {
    const start = m.index;
    const end = start + m[0].length;
    if (end - start <= max) push(start, end);
    else for (const w of m[0].matchAll(/\S+\s*/gu)) push(start + w.index, start + w.index + w[0].length);
  }
  if (cur) out.push(cur);
  return out.map((c) => {
    const raw = text.slice(c.start, c.end);
    const lead = raw.length - raw.trimStart().length;
    return { start: c.start + lead, text: raw.trim() };
  });
}

function stop() {
  token += 1;
  if (audio) audio.pause();
  audio = null;
  finish?.();
  finish = null;
}

async function fetchVoice(engineUrl, text, lang) {
  const r = await fetch(`${engineUrl}/v1/tts`, {
    method: "POST",
    headers: { "content-type": "application/json", "ngrok-skip-browser-warning": "1" },
    body: JSON.stringify({ text, lang, format: "json" })
  });
  if (!r.ok) throw new Error(`Moteur Lingago : HTTP ${r.status} (npm start et npm run voix sont-ils lancés ?)`);
  const body = await r.json();
  const bytes = Uint8Array.from(atob(body.audio), (c) => c.charCodeAt(0));
  const words = body.timeline?.parts?.flatMap((p) => p.words) ?? [];
  return { url: URL.createObjectURL(new Blob([bytes], { type: body.mime || "audio/wav" })), words };
}

function play(url, rate, volume, onTime) {
  return new Promise((resolve, reject) => {
    audio = new Audio(url);
    audio.playbackRate = Math.min(2, Math.max(0.5, rate));
    audio.preservesPitch = true;
    audio.volume = volume;
    const timer = setInterval(() => audio && onTime(audio.currentTime), 40);
    finish = () => {
      clearInterval(timer);
      resolve();
    };
    audio.onended = finish;
    audio.onerror = () => {
      clearInterval(timer);
      reject(new Error("Lecture audio impossible"));
    };
    audio.play().catch((e) => {
      clearInterval(timer);
      reject(e);
    });
  });
}

async function speak({ id, text, lang, rate, volume, engineUrl }) {
  stop();
  const mine = ++token;
  const send = (type, extra = {}) =>
    chrome.runtime.sendMessage({ target: "background", id, type, ...extra }).catch(() => {});
  const parts = chunks(String(text));
  if (!parts.length) return send("end", { length: text.length });
  const ping = setInterval(() => send("ping"), 15000);
  try {
    let next = fetchVoice(engineUrl, parts[0].text, lang);
    for (let i = 0; i < parts.length; i += 1) {
      const { url, words } = await next;
      if (mine !== token) return;
      next = i + 1 < parts.length ? fetchVoice(engineUrl, parts[i + 1].text, lang) : null;
      next?.catch(() => {});
      if (i === 0) send("start");
      send("sentence", { charIndex: parts[i].start, length: parts[i].text.length });
      let last = -1;
      await play(url, rate, volume, (t) => {
        const k = words.findIndex((w) => t >= w.t0 && t < w.t1);
        if (k >= 0 && k !== last) {
          last = k;
          send("word", { charIndex: parts[i].start + words[k].start, length: words[k].end - words[k].start });
        }
      });
      URL.revokeObjectURL(url);
      if (mine !== token) return;
    }
    send("end", { length: text.length });
  } catch (error) {
    if (mine === token) send("error", { message: String(error?.message ?? error) });
  } finally {
    clearInterval(ping);
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.target !== "offscreen") return;
  if (msg.type === "stop") stop();
  if (msg.type === "speak") speak(msg);
});
