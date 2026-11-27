// Lecture audio (un service worker ne peut pas jouer de son en Manifest V3).
// Le texte est découpé en phrases : la 1re est lue pendant que la suivante se prépare.

let audio = null;
let finish = null;
let token = 0;

function chunks(text, max = 350) {
  const sentences = String(text).replace(/\s+/gu, " ").trim().match(/[^.!?;:\n]+[.!?;:]*\s*/gu) ?? [];
  const out = [];
  let buf = "";
  for (const s of sentences) {
    if ((buf + s).length > max && buf) {
      out.push(buf.trim());
      buf = "";
    }
    if (s.length > max) {
      for (const w of s.split(" ")) {
        if ((buf + w).length > max && buf) {
          out.push(buf.trim());
          buf = "";
        }
        buf += `${w} `;
      }
    } else buf += s;
  }
  if (buf.trim()) out.push(buf.trim());
  return out.filter((p) => /[\p{L}\p{N}]/u.test(p));
}

function stop() {
  token += 1;
  if (audio) audio.pause();
  audio = null;
  finish?.();
  finish = null;
}

async function fetchWav(engineUrl, text, lang) {
  const r = await fetch(`${engineUrl}/v1/tts`, {
    method: "POST",
    headers: { "content-type": "application/json", "ngrok-skip-browser-warning": "1" },
    body: JSON.stringify({ text, lang })
  });
  if (!r.ok) throw new Error(`Moteur Lingago : HTTP ${r.status} (npm start et npm run voix sont-ils lancés ?)`);
  return URL.createObjectURL(await r.blob());
}

function play(url, rate, volume) {
  return new Promise((resolve, reject) => {
    audio = new Audio(url);
    audio.playbackRate = Math.min(2, Math.max(0.5, rate));
    audio.preservesPitch = true;
    audio.volume = volume;
    finish = resolve;
    audio.onended = () => resolve();
    audio.onerror = () => reject(new Error("Lecture audio impossible"));
    audio.play().catch(reject);
  });
}

async function speak({ id, text, lang, rate, volume, engineUrl }) {
  stop();
  const mine = ++token;
  const send = (type, extra = {}) =>
    chrome.runtime.sendMessage({ target: "background", id, type, ...extra }).catch(() => {});
  const parts = chunks(text);
  if (!parts.length) return send("end", { length: text.length });
  const ping = setInterval(() => send("ping"), 15000);
  try {
    let next = fetchWav(engineUrl, parts[0], lang);
    for (let i = 0; i < parts.length; i += 1) {
      const url = await next;
      if (mine !== token) return;
      next = i + 1 < parts.length ? fetchWav(engineUrl, parts[i + 1], lang) : null;
      next?.catch(() => {});
      if (i === 0) send("start");
      await play(url, rate, volume);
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
