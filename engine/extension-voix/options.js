const DEFAULTS = { engineUrl: "http://localhost:3000", fr: false, en: false, highlightPage: false };
const PAGE = { origins: ["https://safinum.cm/*"] };
const SCRIPT_ID = "lingago-surligneur";

// Surligneur : autorisation d'accès à safinum.cm demandée seulement si on l'active.
async function setHighlighter(on) {
  // La demande d'autorisation doit partir tout de suite après le clic (geste de l'utilisateur).
  const granted = on ? await chrome.permissions.request(PAGE) : false;
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] }).catch(() => []);
  if (!granted) {
    if (registered.length) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
    if (!on) await chrome.permissions.remove(PAGE).catch(() => {});
    return false;
  }
  if (!registered.length) {
    await chrome.scripting.registerContentScripts([{ id: SCRIPT_ID, matches: PAGE.origins, js: ["highlighter.js"], allFrames: true, runAt: "document_idle" }]);
  }
  for (const tab of await chrome.tabs.query({ url: PAGE.origins })) {
    chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["highlighter.js"] }).catch(() => {});
  }
  return true;
}
const $ = (id) => document.getElementById(id);
const etat = (t) => ($("etat").textContent = t);

async function load() {
  const s = await chrome.storage.local.get(DEFAULTS);
  $("engineUrl").value = s.engineUrl;
  $("fr").checked = s.fr;
  $("en").checked = s.en;
  $("highlightPage").checked = s.highlightPage;
  check(s.engineUrl);
}

async function check(url) {
  try {
    const r = await fetch(`${url.replace(/\/+$/u, "")}/v1/tts/health`, { headers: { "ngrok-skip-browser-warning": "1" } });
    etat(`Moteur joint ✔\n${JSON.stringify(await r.json())}`);
  } catch (e) {
    etat(`Moteur injoignable à ${url} — lance « npm start » et « npm run voix ».`);
  }
}

$("save").onclick = async () => {
  const highlightPage = await setHighlighter($("highlightPage").checked).catch(() => false);
  $("highlightPage").checked = highlightPage;
  const s = { engineUrl: $("engineUrl").value.trim() || DEFAULTS.engineUrl, fr: $("fr").checked, en: $("en").checked, highlightPage };
  await chrome.storage.local.set(s);
  etat("Enregistré ✔");
  check(s.engineUrl);
};

$("test").onclick = () => {
  etat("Lecture…");
  chrome.tts.speak("Sannu! Kuɗin da ke cikin asusu: 843 FCFA.", {
    voiceName: "Lingago Hausa",
    onEvent: (e) => {
      if (e.type === "end") etat("Lecture terminée ✔");
      if (e.type === "error") etat(`Erreur : ${e.errorMessage}`);
    }
  });
};

load();
