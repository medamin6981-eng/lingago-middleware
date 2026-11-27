// Canaux v2 du bac à sable : SMS (sans session), guichet automatique (écrans), serveur vocal (DTMF + parole).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../src/engine.js";
import { createMockBackend } from "../src/backend/mock.js";
import { handleGatewayTurn } from "../src/gateway.js";
import { septets, smsSegments, toGsm7 } from "../src/channels/format.js";
import { createClipStore } from "../src/tts/clips.js";

let n = 0;
const phone = () => `23769000000${1 + (n++ % 1)}#${n}`;
const base = (over) => ({
  trace_id: `v2-${Math.random()}`,
  team_id: "lingago",
  phone: "237690000001",
  language: null,
  bank_api: { base_url: "https://safinum.cm/api/v1" },
  ...over
});

test("SMS : sans session, mémoire par numéro, GSM-7, 3 segments au plus, confirmation au SMS suivant", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  const p = `demo#sms${Math.random()}`;
  const sms = (text) =>
    handleGatewayTurn(engine, base({ channel: "sms", session_id: null, phone: p, input: { type: "text", text },
      constraints: { max_chars: 160, charset: "gsm7_ucs2", mode: "async", timeout_ms: 10000 } }));
  let { body } = await sms("Aika dubu biyar zuwa Ibrahim");
  assert.equal(body.interpretation.intent, "TRANSFER");
  assert.equal(body.transaction.status, "pending");
  assert.deepEqual(body.response.options, []);
  assert.equal(body.response.text, toGsm7(body.response.text), "aucun caractère hors GSM-7 (sinon UCS-2, 70 caractères)");
  assert.ok(smsSegments(body.response.text) <= 3, `${septets(body.response.text)} septets`);
  assert.match(body.response.text, /5 050/u, "le total reste dans le SMS");
  ({ body } = await sms("1"));
  assert.equal(body.interpretation.intent, "CONFIRM");
  assert.equal(body.transaction.status, "confirmed");
});

test("Serveur vocal : décroché → choix de langue, touches DTMF, texte ≤ 400 caractères", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  const sid = `call-${Math.random()}`;
  const p = `demo#ivr${Math.random()}`;
  const call = (input, extra = {}) =>
    handleGatewayTurn(engine, base({ channel: "ivr", session_id: sid, phone: p, input,
      constraints: { max_chars: 400, charset: "utf8", mode: "voice", timeout_ms: 8000 } }), extra);
  let { body } = await call({ type: "dtmf", text: "" });
  assert.match(body.response.text, /Danna 1 don: Hausa/u);
  assert.ok(body.response.options.length >= 3);
  ({ body } = await call({ type: "dtmf", text: "1" }));
  assert.equal(body.interpretation.language, "hau");
  assert.ok(body.response.text.length <= 400);
  assert.match(body.response.text, /Danna \d don:/u);
  // Parole comprise (reconnaissance simulée) → solde
  const asr = { transcribe: async () => ({ text: "Nawa ne a asusuna?" }) };
  ({ body } = await call({ type: "audio", text: null, audio: { format: "wav", data: "UklGRg==" } }, { asr }));
  assert.equal(body.interpretation.intent, "BALANCE_INQUIRY");
  assert.ok(body.response.text.length <= 400);
});

test("Serveur vocal : parole non comprise ou reconnaissance arrêtée → on redemande, l'appel continue", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  const p = `demo#ivr2${Math.random()}`;
  await handleGatewayTurn(engine, base({ channel: "ivr", session_id: "c2", phone: p, input: { type: "dtmf", text: "" } }));
  await handleGatewayTurn(engine, base({ channel: "ivr", session_id: "c2", phone: p, input: { type: "dtmf", text: "2" } }));
  const { body } = await handleGatewayTurn(engine, base({ channel: "ivr", session_id: "c2", phone: p,
    input: { type: "audio", text: null, audio: { data: "UklGRg==" } } }));
  assert.match(body.response.text, /pas bien entendu/u);
  assert.equal(body.response.end_session, false);
});

test("Serveur vocal : nos propres fichiers audio (response.audio) derrière cloudflared, pas derrière ngrok", async () => {
  const tts = { health: async () => ({ piper: "ok" }), speak: async () => ({ wav: Buffer.from("RIFF") }) };
  const store = createClipStore({ tts, convert: async () => Buffer.from("ID3-mp3") });
  const r = { speech: { lang: "ha", parts: [{ key: "menu.title", text: "Barka", fixed: true }] } };
  assert.equal(await store.offer(r, { proto: "https", host: "tipper-elliptic-stardust.ngrok-free.dev" }), null);
  const audio = await store.offer(r, { proto: "https", host: "abc.trycloudflare.com" });
  assert.match(audio[0].url, /^https:\/\/abc\.trycloudflare\.com\/ivr-audio\/[a-f0-9]{16}\.mp3$/u);
  const id = audio[0].url.match(/([a-f0-9]{16})\.mp3$/u)[1];
  assert.equal(String(await store.get(id)), "ID3-mp3");

  const engine = createEngine({ backend: createMockBackend() });
  const { body } = await handleGatewayTurn(engine, base({ channel: "ivr", session_id: "c3", phone: `demo#a${Math.random()}`, input: { type: "dtmf", text: "" } }),
    { ivrAudio: (turn) => store.offer(turn, { proto: "https", host: "abc.trycloudflare.com" }) });
  assert.equal(body.response.audio.length, 1);
  assert.ok(body.response.text, "le texte reste obligatoire");
});

test("Guichet : écrans traduits (contrat ui_translation), toutes les clés rendues, placeholders intacts", async () => {
  const strings = {
    "atm.welcome": { text: "Bienvenue", max_chars: 40 },
    "atm.confirm_amount": { text: "Montant : {amount}", max_chars: 40 },
    "atm.key_withdraw": { text: "Retrait", max_chars: 18 }
  };
  const { body } = await handleGatewayTurn(null, { channel: "atm", type: "ui_translation", language: "hau", screen: "atm_confirm", strings });
  assert.deepEqual(Object.keys(body.strings).sort(), Object.keys(strings).sort());
  assert.match(body.strings["atm.confirm_amount"], /\{amount\}/u);
  for (const [k, v] of Object.entries(strings)) assert.ok(body.strings[k].length <= v.max_chars, k);
});

test("Guichet : les 20 textes réels du simulateur traduits en haoussa et en anglais, sans dépassement", async () => {
  const src = {
    "atm.another": ["Une autre opération ?", 40], "atm.available": ["Service disponible 24h/24", 40],
    "atm.balance_title": ["Solde disponible", 40], "atm.bank": ["Banque Safinum", 40],
    "atm.cancel_hint": ["Touche rouge : annuler", 40], "atm.goodbye": ["Merci et à bientôt", 40],
    "atm.insert_card": ["Insérez votre carte", 40], "atm.key_balance": ["Solde", 18],
    "atm.key_exit": ["Rendre la carte", 18], "atm.key_no": ["Non", 18], "atm.key_statement": ["Mini-relevé", 18],
    "atm.key_withdraw": ["Retrait", 18], "atm.key_yes": ["Oui", 18], "atm.menu_title": ["Choisissez une opération", 40],
    "atm.pin_confirm": ["Puis appuyez sur la touche verte", 40], "atm.pin_hide": ["Cachez le clavier avec votre main", 40],
    "atm.pin_title": ["Saisissez votre code secret", 40], "atm.please_wait": ["Veuillez patienter", 40],
    "atm.take_card": ["Reprenez votre carte", 40], "atm.welcome": ["Bienvenue", 40],
    "atm.other_rule": ["Multiples de {step}, {max} au plus", 40], "atm.error_max": ["Montant au-delà de 200 000 FCFA", 40]
  };
  const strings = Object.fromEntries(Object.entries(src).map(([k, [text, max_chars]]) => [k, { text, max_chars }]));
  for (const language of ["hau", "en"]) {
    const { body } = await handleGatewayTurn(null, { channel: "atm", type: "ui_translation", language, screen: "atm_menu", strings });
    for (const [k, [text, max]] of Object.entries(src)) {
      assert.notEqual(body.strings[k], text, `${language} ${k} non traduit`);
      assert.ok(body.strings[k].length <= max, `${language} ${k} trop long : ${body.strings[k]}`);
    }
    assert.match(body.strings["atm.other_rule"], /\{step\}.*\{max\}/u);
    assert.match(body.strings["atm.error_max"], /200 000/u);
  }
});
