// Les 10 scénarios standardisés du jury (§7 du document de la finale),
// en haoussa ET en français, + cohérence entre canaux.
//   npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine } from "../src/engine.js";
import { createMockBackend } from "../src/backend/mock.js";
import { extractAmounts, toHausaWords } from "../src/nlu/numbers.js";
import { CHANNELS } from "../src/channels/format.js";

let n = 0;
function setup(opts = {}) {
  const engine = createEngine({ backend: createMockBackend(), ...opts });
  const sid = `t${(n += 1)}`;
  const say = (text, extra = {}) => engine.handle({ session_id: sid, text, ...extra });
  return { engine, say };
}

// 1. Consultation du solde ---------------------------------------------------
test("1. Solde — haoussa", async () => {
  const { say } = setup();
  const r = await say("Ina so in duba ma'aunin asusuna");
  assert.equal(r.intent, "CHECK_BALANCE");
  assert.equal(r.params.balance, 125000);
  assert.match(r.reply, /125 000 FCFA/);
});
test("1. Solde — français", async () => {
  const { say } = setup();
  const r = await say("Quel est mon solde ?", { lang: "fr" });
  assert.equal(r.intent, "CHECK_BALANCE");
  assert.match(r.reply, /Votre solde est de 125 000 FCFA/);
});

// 2. Transfert d'argent ------------------------------------------------------
test("2. Transfert — montant en lettres haoussa + bénéficiaire, puis confirmation", async () => {
  const { say } = setup();
  let r = await say("Aika dubu biyar zuwa ga Ibrahim");
  assert.equal(r.intent, "TRANSFER");
  assert.equal(r.status, "PENDING_CONFIRMATION");
  assert.deepEqual(r.params.beneficiary, { name: "Ibrahim Sali", phone: "670112233" });
  assert.equal(r.params.amount, 5000);
  r = await say("Ee");
  assert.equal(r.status, "SUCCESS");
  assert.ok(r.params.reference);
  assert.match(r.reply, /119 900 FCFA/); // 125 000 - 5 000 - 100 de frais
});
test("2. Transfert — numéro de téléphone, français", async () => {
  const { say } = setup();
  const r = await say("Envoie 5 000 FCFA au 677 12 34 56", { lang: "fr" });
  assert.equal(r.params.amount, 5000);
  assert.equal(r.params.beneficiary.phone, "677123456");
});
test("2. Aucune exécution sans confirmation", async () => {
  const { say, engine } = setup();
  await say("aika 5000 zuwa Ibrahim");
  const traces = engine.traces();
  assert.equal(traces[0].status, "PENDING_CONFIRMATION");
  assert.equal(traces[0].params.reference, undefined);
});

// 3. Consultation des frais ---------------------------------------------------
test("3. Frais — haoussa, mode précisé", async () => {
  const { say } = setup();
  const r = await say("Nawa ne kuɗin sabis na aika dubu goma ta Mobile Money?");
  assert.equal(r.intent, "CHECK_FEES");
  assert.match(r.reply, /10 000 FCFA/);
  assert.match(r.reply, /100 FCFA/);
  assert.match(r.reply, /10 100 FCFA/);
});
test("3. Frais — français, sans montant → le moteur demande le montant", async () => {
  const { say } = setup();
  let r = await say("Quels sont les frais ?", { lang: "fr" });
  assert.equal(r.status, "NEEDS_INFO");
  r = await say("20000");
  assert.equal(r.intent, "CHECK_FEES");
  assert.match(r.reply, /20 000 FCFA/);
});

// 4. Historique ----------------------------------------------------------------
test("4. Historique", async () => {
  const { say } = setup();
  const r = await say("Tarihin ma'amaloli");
  assert.equal(r.intent, "HISTORY");
  assert.match(r.reply, /\+25 000 FCFA/);
  assert.match(r.reply, /Albashin da aka karɓa/);
});

// 5. Correction d'une requête ---------------------------------------------------
test("5. Correction du montant avant exécution — haoussa", async () => {
  const { say } = setup();
  await say("Aika dubu biyar zuwa Ibrahim");
  let r = await say("A'a, dubu uku");
  assert.equal(r.params.amount, 3000);
  assert.equal(r.status, "PENDING_CONFIRMATION");
  r = await say("ee");
  assert.match(r.reply, /3 000 FCFA/);
});
test("5. Correction du bénéficiaire — français", async () => {
  const { say } = setup();
  await say("Envoie 5000 à Ibrahim", { lang: "fr" });
  const r = await say("Non, plutôt à Jean");
  assert.equal(r.params.beneficiary.name, "Jean Mbarga");
  assert.equal(r.params.method, "OTHER_BANK"); // le mode suit le nouveau bénéficiaire
  assert.equal(r.status, "PENDING_CONFIRMATION");
});

// 6. Requête ambiguë ---------------------------------------------------------------
test("6. Ambiguïté — deux bénéficiaires « Amina »", async () => {
  const { say } = setup();
  let r = await say("Aika dubu biyar zuwa Amina");
  assert.equal(r.status, "NEEDS_CLARIFICATION");
  assert.equal(r.options.length, 2);
  r = await say("2");
  assert.equal(r.params.beneficiary.name, "Amina Diallo");
});
test("6. Ambiguïté — deux montants", async () => {
  const { say } = setup();
  const r = await say("aika 3000 ko 4000 zuwa Ibrahim");
  assert.equal(r.status, "NEEDS_CLARIFICATION");
  assert.equal(r.options.length, 2);
});
test("6. Ambiguïté — montant seul", async () => {
  const { say } = setup();
  const r = await say("dubu biyar");
  assert.equal(r.status, "NEEDS_CLARIFICATION");
  assert.ok(r.options.length >= 2);
});

// 7. Solde insuffisant ---------------------------------------------------------------
test("7. Solde insuffisant — explication, rien n'est débité", async () => {
  const { say } = setup();
  const r = await say("aika dubu goma zuwa Ibrahim", { user_id: "pauvre" });
  assert.equal(r.status, "FAILED");
  assert.deepEqual(r.errors, ["INSUFFICIENT_FUNDS"]);
  assert.match(r.reply, /1 500 FCFA/);
  assert.match(r.reply, /10 100 FCFA/);
  const after = await say("ma'auni");
  assert.equal(after.params.balance, 1500);
});

// 8. Changement de langue ----------------------------------------------------------
test("8. Changement de langue au milieu d'un transfert : l'opération continue", async () => {
  const { say } = setup();
  await say("Aika dubu biyar");
  let r = await say("Parle en français");
  assert.equal(r.lang, "fr");
  assert.equal(r.intent, "TRANSFER");
  assert.match(r.reply, /À qui voulez-vous envoyer 5 000 FCFA/);
  r = await say("Ibrahim");
  assert.equal(r.status, "PENDING_CONFIRMATION");
  assert.match(r.reply, /Confirmez-vous/);
});
test("8. Bascule automatique : l'utilisateur écrit dans l'autre langue", async () => {
  const { say } = setup();
  await say("Quel est mon solde ?", { lang: "fr" });
  const r = await say("Ina so in duba tarihin ma'amaloli");
  assert.equal(r.lang, "ha");
  assert.equal(r.intent, "HISTORY");
});

// 9. Interaction multicanale ---------------------------------------------------------
test("9. Même requête sur les 6 canaux → même intention, mêmes paramètres", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  const results = [];
  for (const channel of CHANNELS) {
    results.push(await engine.handle({ session_id: `multi-${channel}`, channel, text: "Aika dubu biyar zuwa ga Ibrahim Sali" }));
  }
  for (const r of results) {
    assert.equal(r.intent, "TRANSFER");
    assert.deepEqual(r.params, results[0].params);
    assert.equal(r.reply, results[0].reply);
  }
  const ussd = results.find((r) => r.channel === "ussd");
  assert.equal(ussd.rendered.mode, "CON");
  assert.ok(!ussd.rendered.overflow, `USSD trop long : ${ussd.rendered.length}`);
  assert.doesNotMatch(ussd.rendered.text, /[ɗƙɓ]/u); // compatible téléphones basiques
  const ivr = results.find((r) => r.channel === "ivr");
  assert.match(ivr.rendered.speech, /dubu biyar/);
});
test("9. Parcours USSD complet par menus numérotés", async () => {
  const { say } = setup();
  const opts = { channel: "ussd" };
  let r = await say("*123#", opts);
  assert.ok(r.options.length >= 7);
  r = await say("2", opts); // Aika kuɗi
  r = await say("dubu biyar", opts);
  r = await say("670112233", opts);
  assert.equal(r.status, "PENDING_CONFIRMATION");
  r = await say("1", opts);
  assert.equal(r.status, "SUCCESS");
  assert.equal(r.rendered.mode, "END");
});

// 10. Terminologie financière ---------------------------------------------------------
test("10. Explication d'un terme — haoussa et français", async () => {
  const { say } = setup();
  let r = await say("Menene kuɗin sabis?");
  assert.equal(r.intent, "EXPLAIN_TERM");
  assert.equal(r.params.term, "FEES");
  r = await say("C'est quoi le code PIN ?");
  assert.equal(r.params.term, "PIN");
  assert.match(r.reply, /Ne le communiquez jamais/);
});

// Sécurité -----------------------------------------------------------------------------
test("Sécurité — un code PIN tapé n'est ni traité ni journalisé", async () => {
  const { say, engine } = setup();
  const r = await say("mon code pin est 4321");
  assert.equal(r.status, "BLOCKED");
  assert.ok(!engine.traces()[0].input.includes("4321"));
});
test("Sécurité — chaque réponse signale les phrases non validées par le linguiste", async () => {
  const { say } = setup();
  const r = await say("ma'auni");
  assert.equal(typeof r.validation.linguistically_validated, "boolean");
  assert.ok(Array.isArray(r.validation.unvalidated_templates));
});

// Nombres --------------------------------------------------------------------------------
test("Nombres haoussa : lecture et écriture cohérentes", () => {
  for (const value of [100, 500, 1000, 2500, 5000, 5200, 12000, 25000, 150000, 1500000, 999999]) {
    assert.deepEqual(extractAmounts(toHausaWords(value)).map((a) => a.value), [value], toHausaWords(value));
  }
  assert.deepEqual(extractAmounts("deux mille cinq cents francs").map((a) => a.value), [2500]);
  assert.deepEqual(extractAmounts("5k").map((a) => a.value), [5000]);
  assert.deepEqual(extractAmounts("un transfert").map((a) => a.value), []);
});
