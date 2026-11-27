const DEFAULTS = { engineUrl: "http://localhost:3000", fr: false, en: false };
const $ = (id) => document.getElementById(id);
const etat = (t) => ($("etat").textContent = t);

async function load() {
  const s = await chrome.storage.local.get(DEFAULTS);
  $("engineUrl").value = s.engineUrl;
  $("fr").checked = s.fr;
  $("en").checked = s.en;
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
  const s = { engineUrl: $("engineUrl").value.trim() || DEFAULTS.engineUrl, fr: $("fr").checked, en: $("en").checked };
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
