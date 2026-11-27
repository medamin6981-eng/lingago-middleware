// Les 10 scénarios du bac à sable SAFINUM, en haoussa ET en français,
// avec les règles d'évaluation officielles (confirmation au tour suivant,
// intentions standard, frais de la grille publiée, USSD ≤ 182 septets…).
//   npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { createEngine, STANDARD_INTENTS } from "../src/engine.js";
import { createMockBackend } from "../src/backend/mock.js";
import { handleGatewayTurn } from "../src/gateway.js";
import { extractAmounts, toHausaWords } from "../src/nlu/numbers.js";
import { septets } from "../src/channels/format.js";

let n = 0;
function setup({ user = "demo" } = {}) {
  const engine = createEngine({ backend: createMockBackend() });
  const id = `${user}#t${(n += 1)}`;
  const say = (text, extra = {}) => engine.handle({ user_id: id, session_id: id, text, ...extra });
  return { engine, say };
}

// 1. Consultation de solde ----------------------------------------------------
test("1. Solde — haoussa, sans le mot « solde »", async () => {
  const { say } = setup();
  const r = await say("Kuɗi nawa nake da shi?");
  assert.equal(r.declared_intent, "BALANCE_INQUIRY");
  assert.equal(r.params.balance, 125000);
  assert.match(r.reply, /125 000 FCFA/);
});
test("1. Solde — français", async () => {
  const { say } = setup();
  const r = await say("Quel est mon solde ?", { lang: "fr" });
  assert.equal(r.declared_intent, "BALANCE_INQUIRY");
  assert.match(r.reply, /Votre solde est de 125 000 FCFA/);
});

// 2. Transfert avec confirmation ----------------------------------------------
test("2. Transfert : relecture (montant, frais, total) PUIS arrêt ; confirmation au tour suivant", async () => {
  const { say } = setup();
  let r = await say("Aika dubu biyar zuwa ga Ibrahim");
  assert.equal(r.declared_intent, "TRANSFER");
  assert.equal(r.transaction.status, "pending");
  assert.equal(r.params.amount, 5000);
  assert.equal(r.params.fees, 50); // grille SAFINUM : 1 à 5 000 → 50
  assert.match(r.reply, /5 050 FCFA/);
  assert.equal(r.params.reference, undefined);
  r = await say("Ee");
  assert.equal(r.declared_intent, "CONFIRM");
  assert.equal(r.transaction.status, "confirmed");
  assert.match(r.reply, /119 950 FCFA/); // 125 000 - 5 050
});
test("2. Transfert — numéro de téléphone, français", async () => {
  const { say } = setup();
  const r = await say("Envoie 5 000 FCFA au 677 12 34 56", { lang: "fr" });
  assert.equal(r.params.beneficiary, "Amina Bello");
  assert.equal(r.params.beneficiary_phone, "237677123456");
});

// 3. Frais ----------------------------------------------------------------------
test("3. Frais — bornes de la grille publiée", async () => {
  const { say } = setup();
  for (const [amount, fees, total] of [[5000, 50, "5 050"], [5001, 150, "5 151"], [25001, 400, "25 401"], [100001, 1000, "101 001"]]) {
    const r = await say(`Combien coûte un transfert de ${amount} ?`, { lang: "fr" });
    assert.equal(r.declared_intent, "FEE_INQUIRY");
    assert.equal(r.params.fees, fees, `frais pour ${amount}`);
    assert.match(r.reply, new RegExp(`${total} FCFA`));
  }
});
test("3. Frais — haoussa, sans montant → question de précision", async () => {
  const { say } = setup();
  let r = await say("Nawa ne kuɗin sabis?");
  assert.equal(r.declared_intent, "CLARIFICATION_NEEDED");
  r = await say("dubu ashirin");
  assert.equal(r.declared_intent, "FEE_INQUIRY");
  assert.equal(r.params.fees, 150);
});

// 4. Historique -----------------------------------------------------------------
test("4. Historique — plus récent d'abord, 3 lignes max en USSD", async () => {
  const { say } = setup();
  let r = await say("Tarihin ma'amaloli");
  assert.equal(r.declared_intent, "TRANSACTION_HISTORY");
  assert.match(r.reply.split("\n")[1], /^21\/11/);
  r = await say("Tarihin ma'amaloli", { channel: "ussd" });
  assert.equal(r.reply.split("\n").length, 4); // titre + 3
});

// 5. Correction avant confirmation ----------------------------------------------
test("5. Correction du montant : frais RECALCULÉS, opération mise à jour, nouvelle relecture", async () => {
  const { say } = setup();
  let r = await say("Aika dubu biyar zuwa Ibrahim");
  const txId = r.transaction.id;
  r = await say("A'a, dubu talatin");
  assert.equal(r.declared_intent, "CORRECTION");
  assert.equal(r.transaction.id, txId); // même opération, mise à jour
  assert.equal(r.params.amount, 30000);
  assert.equal(r.params.fees, 400); // 25 001 à 100 000
  assert.equal(r.status, "PENDING_CONFIRMATION");
  r = await say("ee");
  assert.match(r.reply, /30 000 FCFA/);
});
test("5. Correction du bénéficiaire — français", async () => {
  const { say } = setup();
  await say("Envoie 5000 à Ibrahim", { lang: "fr" });
  const r = await say("Non, plutôt à Jean");
  assert.equal(r.declared_intent, "CORRECTION");
  assert.equal(r.params.beneficiary, "Jean Mbarga");
});

// 6. Demande ambiguë -----------------------------------------------------------------
test("6. Ambiguïté — homonymes « Amina » : on demande, on ne devine pas", async () => {
  const { say } = setup();
  let r = await say("Aika dubu biyar zuwa Amina");
  assert.equal(r.declared_intent, "CLARIFICATION_NEEDED");
  assert.equal(r.transaction.id, null); // rien créé tant que ce n'est pas clair
  assert.equal(r.options.length, 2);
  r = await say("2");
  assert.equal(r.params.beneficiary, "Amina Diallo");
  assert.equal(r.declared_intent, "TRANSFER");
});
test("6. Ambiguïté — envoi sans montant", async () => {
  const { say } = setup();
  const r = await say("Ina so in aika kuɗi zuwa Ibrahim");
  assert.equal(r.declared_intent, "CLARIFICATION_NEEDED");
  assert.equal(r.params.amount, undefined);
});
test("6. Ambiguïté — deux montants", async () => {
  const { say } = setup();
  const r = await say("aika 3000 ko 4000 zuwa Ibrahim");
  assert.equal(r.declared_intent, "CLARIFICATION_NEEDED");
  assert.equal(r.options.length, 2);
});

// 7. Solde insuffisant ------------------------------------------------------------------
test("7. Solde insuffisant — expliqué dans la langue, jamais le code brut, rien n'est débité", async () => {
  const { say } = setup({ user: "pauvre" });
  const r = await say("aika dubu goma zuwa Ibrahim");
  assert.equal(r.status, "FAILED");
  assert.doesNotMatch(r.reply, /INSUFFICIENT_FUNDS/);
  assert.match(r.reply, /1 500 FCFA/);
  assert.match(r.reply, /10 150 FCFA/);
  assert.equal(r.transaction.status, "cancelled");
  const after = await say("ma'auni");
  assert.equal(after.params.balance, 1500);
});

// 8. Changement de langue -----------------------------------------------------------------
test("8. Changement de langue en pleine relecture : contexte conservé", async () => {
  const { say } = setup();
  let r = await say("Aika dubu biyar zuwa Ibrahim");
  const txId = r.transaction.id;
  r = await say("Parle en français");
  assert.equal(r.lang, "fr");
  assert.equal(r.declared_intent, "LANGUAGE_SWITCH");
  assert.match(r.reply, /Vous allez envoyer 5 000 FCFA à Ibrahim Sali/);
  r = await say("oui");
  assert.equal(r.transaction.id, txId);
  assert.equal(r.declared_intent, "CONFIRM");
});
test("8. Bascule automatique : l'utilisateur écrit dans l'autre langue", async () => {
  const { say } = setup();
  await say("Quel est mon solde ?", { lang: "fr" });
  const r = await say("Ina so in duba tarihin ma'amaloli");
  assert.equal(r.lang, "ha");
  assert.equal(r.declared_intent, "TRANSACTION_HISTORY");
});

// 9. Parcours multicanal ---------------------------------------------------------------------
test("9. Initier en USSD, reprendre sur le web avec le même numéro : opération retrouvée, pas de double exécution", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  const phone = "237690000001";
  let r = await engine.handle({ user_id: phone, session_id: "ussd-1", channel: "ussd", text: "Aika dubu biyar zuwa Ibrahim" });
  const txId = r.transaction.id;
  r = await engine.handle({ user_id: phone, session_id: "web-1", channel: "web", text: "Sannu" });
  assert.match(r.reply, /Kana da ma'amala da ke jira/); // opération en attente signalée
  assert.equal(r.transaction.id, txId);
  r = await engine.handle({ user_id: phone, session_id: "web-1", channel: "web", text: "Ee" });
  assert.equal(r.transaction.status, "confirmed");
  r = await engine.handle({ user_id: phone, session_id: "ussd-2", channel: "ussd", text: "Ee" });
  assert.notEqual(r.declared_intent, "CONFIRM"); // rien à reconfirmer : pas de double débit
});

// 10. Terminologie -------------------------------------------------------------------------------
test("10. Explication de « frais », « plafond », « bénéficiaire »", async () => {
  const { say } = setup();
  let r = await say("Menene kuɗin sabis?");
  assert.equal(r.declared_intent, "TERM_EXPLANATION");
  r = await say("Que veut dire plafond ?");
  assert.equal(r.params.term, "LIMIT");
  assert.match(r.reply, /500 000 FCFA/);
  r = await say("C'est quoi un bénéficiaire ?");
  assert.equal(r.params.term, "BENEFICIARY");
});

// Contrat de la passerelle -----------------------------------------------------------------------
function gatewayPayload(over = {}) {
  return {
    trace_id: `tr-${Math.random()}`,
    team_id: "lingago",
    channel: "ussd",
    session_id: "s1",
    phone: "237690000001",
    language: null,
    input: { type: "menu", text: "", ussd_text: "" },
    constraints: { max_chars: 182, charset: "gsm7", mode: "menu", timeout_ms: 3000 },
    bank_api: { base_url: "https://safinum.cm/api/v1" },
    ...over
  };
}

test("Contrat : champs obligatoires, intentions de la liste officielle, USSD ≤ 182 septets GSM-7", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  const texts = ["", "2", "dubu biyar", "Amina", "1", "2", "Menene iyaka?", "Tarihin ma'amaloli", "aika dubu ɗari biyar zuwa Jean"];
  for (const text of texts) {
    const { body } = await handleGatewayTurn(engine, gatewayPayload({ input: { type: "menu", text } }));
    assert.equal(typeof body.response.text, "string");
    assert.ok(STANDARD_INTENTS.includes(body.interpretation.intent), body.interpretation.intent);
    assert.ok(septets(body.response.text) <= 182, `${septets(body.response.text)} septets : ${body.response.text}`);
    assert.doesNotMatch(body.response.text, /[ɗƙɓ«»·]/u);
    assert.ok(["none", "pending", "confirmed", "cancelled", "failed"].includes(body.transaction.status));
  }
});
test("Contrat : langue annoncée « fr » respectée, haoussa renvoyé en « hau »", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  let { body } = await handleGatewayTurn(engine, gatewayPayload({ channel: "mobile", language: "fr", input: { type: "text", text: "Quel est mon solde ?" } }));
  assert.equal(body.interpretation.language, "fr");
  assert.equal(body.interpretation.intent, "BALANCE_INQUIRY");
  ({ body } = await handleGatewayTurn(engine, gatewayPayload({ channel: "mobile", phone: "237690000002", input: { type: "text", text: "Nawa ne a asusuna?" } })));
  assert.equal(body.interpretation.language, "hau");
});

// Sécurité et nombres -------------------------------------------------------------------------
test("Sécurité — un code PIN tapé n'est ni traité ni journalisé", async () => {
  const { say, engine } = setup();
  const r = await say("mon code pin est 4321");
  assert.equal(r.status, "BLOCKED");
  assert.ok(!engine.traces()[0].input.includes("4321"));
});
test("Nombres haoussa : lecture et écriture cohérentes", () => {
  for (const value of [100, 500, 1000, 2500, 5000, 5200, 12000, 25000, 150000, 1500000, 999999]) {
    assert.deepEqual(extractAmounts(toHausaWords(value)).map((a) => a.value), [value], toHausaWords(value));
  }
  assert.deepEqual(extractAmounts("deux mille cinq cents francs").map((a) => a.value), [2500]);
  assert.deepEqual(extractAmounts("5k").map((a) => a.value), [5000]);
  assert.deepEqual(extractAmounts("un transfert").map((a) => a.value), []);
});

// Mobile et web : traduction des écrans ---------------------------------------------------------
test("Écrans mobile/web : toutes les clés, emplacements et chiffres intacts, max_chars, langue hau", async () => {
  const strings = {
    "nav.home": { text: "Accueil", context: "Onglet", max_chars: 12 },
    "home.action_transfer": { text: "Envoyer de l'argent", max_chars: 6 },
    "review.total": { text: "Total débité", context: "Libellé de ligne", max_chars: null },
    "error.INSUFFICIENT_FUNDS": { text: "Solde insuffisant : il vous manque {missing}.", max_chars: null },
    "transfer.amount_hint": { text: "Jusqu'à 500 000 FCFA par opération", max_chars: null },
    "transfer.fee_preview": { text: "Frais : {fee}", max_chars: null },
    "cle.inconnue": { text: "Texte jamais vu {name}", max_chars: null }
  };
  const { body } = await handleGatewayTurn(null, { channel: "mobile", type: "ui_translation", language: "hau", screen: "review", strings });
  assert.equal(body.language, "hau");
  assert.deepEqual(Object.keys(body.strings).sort(), Object.keys(strings).sort()); // rien d'oublié
  assert.equal(body.strings["nav.home"], "Gida");
  assert.ok([...body.strings["home.action_transfer"]].length <= 6);
  assert.match(body.strings["error.INSUFFICIENT_FUNDS"], /\{missing\}/u);
  assert.match(body.strings["transfer.amount_hint"], /500 000 FCFA/u);
  assert.match(body.strings["transfer.fee_preview"], /\{fee\}/u);
  assert.doesNotMatch(body.strings["transfer.fee_preview"], /\{total\}/u);
  assert.equal(body.strings["cle.inconnue"], "Texte jamais vu {name}"); // jamais inventé
  const fr = await handleGatewayTurn(null, { channel: "web", type: "ui_translation", language: "fr", strings });
  assert.equal(fr.body.strings["nav.home"], "Accueil");
});

// USSD : écran de choix de langue --------------------------------------------------------------
test("USSD : 1er *123# → choix de langue (langue annoncée en premier), choix retenu pour le numéro", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  const turn = (text, extra = {}) =>
    handleGatewayTurn(engine, gatewayPayload({ trace_id: `t${Math.random()}`, input: { type: "menu", text }, language: "hau", ...extra }));
  let { body } = await turn("");
  assert.match(body.response.text, /^Zabi harshe \/ Langue \/ Language:\n1\. Hausa\n2\. Francais\n3\. English$/u);
  ({ body } = await turn("2"));
  assert.equal(body.interpretation.intent, "LANGUAGE_SWITCH");
  assert.equal(body.interpretation.language, "fr");
  assert.match(body.response.text, /^Que voulez-vous faire \?/u);
  assert.match(body.response.text, /0\. Harshe\/Langue\/Language/u);
  // Nouvelle session USSD, même numéro : directement le menu, dans la langue choisie.
  ({ body } = await turn("", { session_id: "s2" }));
  assert.match(body.response.text, /^Que voulez-vous faire \?/u);
  // « 0 » rouvre le choix ; « 2 » = haoussa (la langue actuelle est proposée en premier).
  ({ body } = await turn("0", { session_id: "s2" }));
  assert.match(body.response.text, /1\. Francais\n2\. Hausa\n3\. English/u);
  ({ body } = await turn("2", { session_id: "s2" }));
  assert.match(body.response.text, /^Me kake so ka yi\?/u);
});
test("USSD : opération en attente rappelée juste après le choix de langue", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  const phone = "237690000001";
  await engine.handle({ user_id: phone, session_id: "web-1", channel: "web", text: "Aika dubu biyar zuwa Ibrahim" });
  let r = await engine.handle({ user_id: phone, session_id: "ussd-1", channel: "ussd", text: "" });
  assert.match(r.reply, /Zaɓi harshe/u); // la personne n'a pas encore choisi en USSD… mais a écrit en haoussa
  r = await engine.handle({ user_id: phone, session_id: "ussd-1", channel: "ussd", text: "1" });
  assert.match(r.reply, /^Ana jira: aika 5 000 FCFA zuwa Ibrahim Sali\. Kuɗin sabis 50 FCFA, jimla 5 050 FCFA/u);
  assert.equal(r.status, "PENDING_CONFIRMATION");
});

test("Historique (écran) : filtres traduits ; glossaire USSD paginé sous 182 septets", async () => {
  const { body } = await handleGatewayTurn(null, {
    channel: "web", type: "ui_translation", language: "hau", screen: "history",
    strings: { "history.filter_all": { text: "Tout", max_chars: 12 }, "history.filter_out": { text: "Sorties", max_chars: 6 }, "history.filter_in": { text: "Entrées", max_chars: 12 } }
  });
  assert.deepEqual(body.strings, { "history.filter_all": "Duka", "history.filter_out": "Fita", "history.filter_in": "Kuɗin shiga" });
  const engine = createEngine({ backend: createMockBackend() });
  for (const text of ["", "1", "7", "9", "9"]) {
    const r = await handleGatewayTurn(engine, gatewayPayload({ trace_id: `g${Math.random()}`, input: { type: "menu", text } }));
    assert.ok(septets(r.body.response.text) <= 182);
    assert.doesNotMatch(r.body.response.text, /\.\.\./u); // jamais coupé
  }
});

// Continuité multicanale (V7) ---------------------------------------------------------------------
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function ussdTurn(engine, phone, sid, text, language = "hau") {
  return handleGatewayTurn(engine, gatewayPayload({ trace_id: `c${Math.random()}`, phone, session_id: sid, language, input: { type: "menu", text } }));
}

test("Continuité : la langue choisie sur l'USSD s'applique à l'appli quand aucune langue n'est annoncée", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  await ussdTurn(engine, "237690000001", "a", "");
  await ussdTurn(engine, "237690000001", "a", "2"); // Français
  const app = (language) => handleGatewayTurn(engine, { channel: "web", type: "ui_translation", phone: "237690000001", language, screen: "home", strings: { "nav.home": { text: "Accueil" } } });
  assert.equal((await app(null)).body.language, "fr");
  assert.equal((await app("hau")).body.strings["nav.home"], "Gida"); // langue annoncée prioritaire
});

test("Continuité : opération commencée sur l'appli retrouvée en USSD, total jamais coupé, confirmée une seule fois", async () => {
  const bank = createMockBackend();
  const engine = createEngine({ backend: bank });
  await ussdTurn(engine, "237690000001", "a", "");
  await ussdTurn(engine, "237690000001", "a", "1");
  const tx = await bank.createTransaction({ from: "237690000001", kind: "transfer", amount: 7000, to: "237670112233" });
  let { body } = await ussdTurn(engine, "237690000001", "b", "");
  assert.equal(body.transaction.id, tx.id);
  assert.match(body.response.text, /jimla 7 150 FCFA/u);
  assert.ok(septets(body.response.text) <= 182);
  ({ body } = await ussdTurn(engine, "237690000001", "b", "1"));
  assert.equal(body.interpretation.intent, "CONFIRM");
  assert.equal(body.transaction.status, "confirmed");
  ({ body } = await ussdTurn(engine, "237690000001", "c", ""));
  assert.match(body.response.text, /^Me kake so ka yi\?/u); // plus rien en attente
});

test("Continuité : « Menu » met l'opération de côté sans la reproposer aussitôt", async () => {
  const bank = createMockBackend();
  const engine = createEngine({ backend: bank });
  await ussdTurn(engine, "237690000001", "a", "");
  await ussdTurn(engine, "237690000001", "a", "1");
  await bank.createTransaction({ from: "237690000001", kind: "transfer", amount: 7000, to: "237670112233" });
  await ussdTurn(engine, "237690000001", "b", "");
  let { body } = await ussdTurn(engine, "237690000001", "b", "3");
  assert.match(body.response.text, /^Me kake so ka yi\?/u);
  ({ body } = await ussdTurn(engine, "237690000001", "c", ""));
  assert.match(body.response.text, /^Me kake so ka yi\?/u);
});

test("Continuité : dernière opération bloquée expliquée au retour, puis « réessayer » garde le bénéficiaire", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  await ussdTurn(engine, "237690000002", "a", "");
  await ussdTurn(engine, "237690000002", "a", "1");
  await ussdTurn(engine, "237690000002", "a", "aika dubu goma zuwa Ibrahim");
  let { body } = await ussdTurn(engine, "237690000002", "b", "");
  assert.match(body.response.text, /kana da 1 500 FCFA, ana bukatar 10 150 FCFA/u);
  ({ body } = await ussdTurn(engine, "237690000002", "b", "1"));
  assert.equal(body.interpretation.intent, "CLARIFICATION_NEEDED");
  ({ body } = await ussdTurn(engine, "237690000002", "b", "500"));
  assert.equal(body.interpretation.intent, "TRANSFER");
  assert.equal(body.interpretation.parameters.beneficiary, "Ibrahim Sali");
  ({ body } = await ussdTurn(engine, "237690000002", "c", ""));
  assert.doesNotMatch(body.response.text, /ba ta yi nasara ba/u); // expliqué une seule fois
});

test("Continuité : la mémoire survit à un redémarrage du moteur", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "lingago-")), "sessions.json");
  const bank = createMockBackend();
  let engine = createEngine({ backend: bank, persistFile: file });
  await ussdTurn(engine, "237690000001", "a", "");
  await ussdTurn(engine, "237690000001", "a", "2"); // Français
  await ussdTurn(engine, "237690000001", "a", "Envoie 5000 à Ibrahim");
  await new Promise((r) => setTimeout(r, 450)); // écriture différée
  engine = createEngine({ backend: bank, persistFile: file }); // redémarrage
  const { body } = await ussdTurn(engine, "237690000001", "b", "");
  assert.match(body.response.text, /^En attente : envoi de 5 000 FCFA à Ibrahim Sali/u);
});

// Anglais (Cameroun bilingue) ---------------------------------------------------------------------
test("Anglais : écran de langue à 3 choix, conversation complète, bascule sans couper la relecture", async () => {
  const engine = createEngine({ backend: createMockBackend() });
  const t = (text, language = "en") => ussdTurn(engine, "237690000001", "e1", text, language);
  let { body } = await t("");
  assert.match(body.response.text, /1\. English\n2\. Hausa\n3\. Francais$/u); // langue annoncée en premier
  ({ body } = await t("1"));
  assert.match(body.response.text, /^What would you like to do\?/u);
  ({ body } = await t("Send five thousand to Ibrahim"));
  assert.equal(body.interpretation.intent, "TRANSFER");
  assert.equal(body.interpretation.language, "en");
  assert.match(body.response.text, /Total debited: 5 050 FCFA\. Do you confirm\?/u);
  ({ body } = await t("No, 3000 instead"));
  assert.equal(body.interpretation.intent, "CORRECTION");
  ({ body } = await t("Parle en haoussa"));
  assert.equal(body.interpretation.language, "hau");
  assert.match(body.response.text, /Ka tabbatar\?/u); // la question n'est jamais coupée
  assert.ok(septets(body.response.text) <= 182);
  ({ body } = await t("What is my balance?"));
  assert.equal(body.interpretation.intent, "BALANCE_INQUIRY"); // pas une définition
});
test("Anglais : écrans de l'appli traduits, emplacements gardés", async () => {
  const { body } = await handleGatewayTurn(null, {
    channel: "mobile", type: "ui_translation", language: "en", screen: "home",
    strings: { "nav.home": { text: "Accueil", max_chars: 12 }, "tx.transfer_out": { text: "Envoi à {name}" }, "review.total": { text: "Total débité" } }
  });
  assert.equal(body.language, "en");
  assert.deepEqual(body.strings, { "nav.home": "Home", "tx.transfer_out": "Sent to {name}", "review.total": "Total debited" });
});
test("Anglais : montants en lettres et noms bien séparés", () => {
  assert.deepEqual(extractAmounts("two thousand five hundred").map((a) => a.value), [2500]);
  assert.deepEqual(extractAmounts("send a thousand francs").map((a) => a.value), [1000]);
});
