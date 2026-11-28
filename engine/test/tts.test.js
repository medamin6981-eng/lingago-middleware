// Voix : texte prononçable, assemblage WAV, Piper + enregistrements du linguiste.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { speakable } from "../src/tts/speech.js";
import { createTts, joinWavs, parseWav } from "../src/tts/index.js";
import { createEngine } from "../src/engine.js";
import { createMockBackend } from "../src/backend/mock.js";

/** WAV de test : `ms` millisecondes, 16 bits mono. */
function wav(ms, rate = 22050, value = 0) {
  const data = Buffer.alloc(Math.round((rate * ms) / 1000) * 2);
  for (let i = 0; i < data.length; i += 2) data.writeInt16LE(value, i);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0, "ascii"); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8, "ascii");
  h.write("fmt ", 12, "ascii"); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36, "ascii"); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

test("Texte prononçable : montants en lettres haoussa, numéros chiffre par chiffre", () => {
  assert.equal(
    speakable("Za ka aika 5 000 FCFA zuwa ga Ibrahim Sali (670 11 22 33). Jimlar: 5 050 FCFA.", "ha"),
    "za ka aika dubu biyar sefa zuwa ga ibrahim sali, shida bakwai sifiri ɗaya ɗaya biyu biyu uku uku. jimlar: dubu biyar da hamsin sefa."
  );
  assert.equal(speakable("Danna 1 don: Ee", "ha"), "danna ɗaya don: ee");
  assert.equal(speakable("Total : 5 050 FCFA", "fr"), "Total : 5050 francs CFA");
  assert.match(speakable("Send to 670 11 22 33", "en"), /6 7 0 1 1 2 2 3 3/u);
});

test("Assemblage WAV : durées additionnées + silence ; formats différents refusés", () => {
  const out = parseWav(joinWavs([wav(100), wav(200)], 250));
  assert.equal(out.sampleRate, 22050);
  assert.equal(out.data.length, Math.round(22050 * 0.55) * 2);
  assert.throws(() => joinWavs([wav(100, 22050), wav(100, 16000)]), /Formats audio différents/u);
});

test("Voix : enregistrement du linguiste prioritaire pour une phrase fixe, Piper pour le variable", async () => {
  const calls = [];
  const piper = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    calls.push(JSON.parse(raw));
    res.writeHead(200, { "content-type": "audio/wav" });
    res.end(wav(300));
  });
  await new Promise((r) => piper.listen(0, r));
  const dir = mkdtempSync(join(tmpdir(), "voix-"));
  mkdirSync(join(dir, "ha"));
  writeFileSync(join(dir, "ha", "menu.title.wav"), wav(500, 22050, 7));
  try {
    const tts = createTts({ url: `http://127.0.0.1:${piper.address().port}`, recordingsDir: dir });
    const { wav: out, sources } = await tts.speak({
      lang: "ha",
      parts: [
        { key: "menu.title", text: "Me kake so ka yi?", fixed: true },
        { key: "ivr.press", text: "Danna 1 don: Duba ma'aunin asusu.", fixed: false }
      ]
    });
    assert.deepEqual(sources, ["enregistrement:menu.title", "piper"]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].voice, "ha_NG-murya-medium");
    assert.equal(calls[0].speaker_id, 5); // voix choisie par le linguiste
    assert.equal(calls[0].text, "danna ɗaya don: duba ma'aunin asusu.");
    assert.equal(parseWav(out).data.length, Math.round(22050 * (0.5 + 0.25 + 0.3)) * 2);
    await tts.speak({ lang: "ha", text: "Danna 1 don: Duba ma'aunin asusu." });
    assert.equal(calls.length, 1); // mis en cache
  } finally {
    piper.close();
  }
});

test("Le moteur fournit les morceaux à lire (réponse puis choix)", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  const r = await engine.handle({ user_id: "demo#voix", text: "sannu" });
  assert.equal(r.speech.lang, "ha");
  assert.deepEqual(r.speech.parts[0], { key: "menu.title", text: "Me kake so ka yi?", fixed: true });
  assert.match(r.speech.parts[1].text, /^Danna 1 don: /u);
});

test("Voix : Piper éteint → erreur propre, le moteur n'est pas affecté", async () => {
  const tts = createTts({ url: "http://127.0.0.1:9", timeoutMs: 500 });
  await assert.rejects(() => tts.speak({ lang: "ha", text: "Sannu" }));
  assert.match((await tts.health()).piper, /injoignable/u);
});

test("haoussa : texte envoyé à Piper en minuscules (pas de majuscules inconnues)", async () => {
  const { speakable } = await import("../src/tts/speech.js");
  const out = speakable("Za ka aika 5 000 FCFA zuwa Ibrahim Sali. Ka tabbatar?", "ha");
  assert.equal(out, out.toLowerCase());
  assert.match(out, /ibrahim sali/);
});

test("haoussa : montants collés (8150 FCFA) et heures (13:12) bien lus", async () => {
  const { speakable } = await import("../src/tts/speech.js");
  assert.equal(speakable("-8150 FCFA", "ha"), "-dubu takwas da ɗari da hamsin sefa");
  assert.doesNotMatch(speakable("26/11 13:12", "ha"), /:/u);
});

test("haoussa : parenthèses, barres, tirets et accents français retirés (inconnus de la voix)", async () => {
  const { speakable } = await import("../src/tts/speech.js");
  const out = speakable("Zaɓi harshe / Langue / Language: Français – Ibrahim Sali (670 11 22 33).", "ha");
  assert.doesNotMatch(out, /[()/–̀-ͯ]/u);
  assert.match(out, /francais/u);
  assert.match(out, /ɓ/u, "les lettres haoussa restent");
});

test("Surligneur : chronologie des mots — ordre, bornes, montant compté comme un seul mot", async () => {
  const { buildTimeline, wordsOf } = await import("../src/tts/timeline.js");
  const words = wordsOf("Za ka aika 5 000 FCFA zuwa Ibrahim.", "ha");
  assert.deepEqual(words.map((w) => w.text), ["Za", "ka", "aika", "5 000 FCFA", "zuwa", "Ibrahim."]);
  const w = words.find((x) => x.text === "5 000 FCFA");
  assert.ok(w.weight > words.find((x) => x.text === "aika").weight, "le montant se prononce plus longtemps");
  const tl = buildTimeline([{ text: "Me kake so ka yi?" }, { text: "Danna 1 don: Ee" }], [1.5, 1.2], 0.25, "ha");
  assert.equal(tl.duration, 2.95);
  assert.equal(tl.parts[1].start, 1.75);
  for (const p of tl.parts) {
    let prev = p.start;
    for (const x of p.words) {
      assert.ok(x.t0 >= prev - 1e-9 && x.t1 > x.t0 && x.t1 <= p.end + 1e-9);
      prev = x.t1;
    }
  }
});

test("Voix du linguiste : trouvée par sa clé ET par son texte exact, gardée en mémoire", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { createRecordings } = await import("../src/tts/recordings.js");
  const { render } = await import("../src/nlg/templates.js");
  const dir = mkdtempSync(join(tmpdir(), "voix-"));
  mkdirSync(join(dir, "ha"));
  const wav = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(40)]);
  writeFileSync(join(dir, "ha", "menu.title.wav"), wav);
  const rec = createRecordings(dir);
  assert.equal(rec.find("ha", { key: "menu.title", fixed: true, text: "x" }).key, "menu.title");
  const phrase = render("menu.title", "ha").text;
  assert.equal(rec.find("ha", { text: phrase.toUpperCase() + " " }).key, "menu.title", "texte reconnu sans la clé");
  assert.equal(rec.find("ha", { text: "Aika dubu biyar" }), null);
  assert.equal(rec.find("fr", { key: "menu.title", fixed: true, text: "x" }), null);
  assert.deepEqual(rec.summary(), { ha: 1, fr: 0, en: 0 });
});

test("Voix à attribuer : ordre d'envoi WhatsApp, alignement sur le script, transcription", async () => {
  const { sendOrder, alignByOrder, matchTranscript, scriptRows } = await import("../src/tts/inbox.js");
  const a = sendOrder("WhatsApp Audio 2026-11-28 at 00.14.51 (2).ogg");
  const b = sendOrder("WhatsApp Audio 2026-11-28 at 00.14.51.ogg");
  assert.equal(a[0], b[0]);
  assert.ok(a[1] > b[1]);
  const rows = scriptRows(new URL("../voix", import.meta.url).pathname, "ha");
  assert.ok(rows.length >= 30 && rows[0].key === "menu.title");
  // phrases courtes puis longue : l'alignement suit le script
  const guess = alignByOrder([{ seconds: 2.4 }, { seconds: 2.6 }, { seconds: 10.8 }], rows);
  assert.deepEqual(guess.map((g) => g.key), ["menu.title", "ask.amount.transfer", "fees.ask"]);
  // transcription approximative (sans lettres crochetées) → bonne phrase
  assert.equal(matchTranscript("an soke ma amala ba a cire kudi ba", rows).key, "cancelled");
  assert.equal(matchTranscript("bonjour tout le monde", rows), null);
});
