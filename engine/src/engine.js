// Moteur linguistique Safinum : UNE instance partagée par tous les canaux.
//
//   message (n'importe quel canal)
//     → compréhension (nlu/)            : intention + paramètres
//     → dialogue (ce fichier)           : clarifier, corriger, confirmer, exécuter
//     → backend (mock ou SAFINUM)       : seule source des montants, soldes, frais
//     → réponse (nlg/templates.js)      : phrases validées, valeurs recopiées
//     → habillage (channels/format.js)  : USSD, SMS, GAB, voix…
//
// Cycle d'une opération (règles SAFINUM) :
//   tour N   : POST /transactions (en attente) + frais + solde → relecture, on rend la parole
//   tour N+1 : « oui » → /confirm   ·   « non » → /cancel   ·   correction → /update + nouvelle relecture
//
// Garanties :
//   • aucune opération confirmée dans le tour qui l'a créée ;
//   • les montants viennent du texte de l'utilisateur ou du backend, jamais d'une IA ;
//   • chaque réponse dit si ses phrases haoussa sont validées par le linguiste.

import { performance } from "node:perf_hooks";
import { randomUUID } from "node:crypto";
import { understand, LANGS } from "./nlu/index.js";
import { normalize } from "./nlu/normalize.js";
import { formatAmount } from "./nlu/numbers.js";
import { render } from "./nlg/templates.js";
import { GLOSSARY, GLOSSARY_ORDER, explain } from "./nlg/glossary.js";
import { formatForChannel } from "./channels/format.js";
import { BackendError, normalizePhone, displayPhone, operatorFromPhone } from "./backend/common.js";
import { runTurn, turnContext } from "./context.js";
import { loadSessions, saveSessionsSoon } from "./persistence.js";

const PIN_RE = /(?:\bpin\b|code\s+secret|mot\s+de\s+passe|lambar\s+sirri|kalmar\s+sirri)/iu;
const PIN_DIGITS_RE = /(?<!\d)\d{4,6}(?!\d)/u;

const TX_KIND = { TRANSFER: "transfer", BUY_AIRTIME: "airtime", PAY_BILL: "bill" };
const KIND_INTENT = { transfer: "TRANSFER", airtime: "BUY_AIRTIME", bill: "PAY_BILL" };
const CONTEXT_TTL_MS = 30 * 60 * 1000; // « contexte récent » : 30 minutes

// Intentions officielles SAFINUM (contrat de la passerelle).
export const STANDARD_INTENTS = [
  "BALANCE_INQUIRY", "TRANSFER", "FEE_INQUIRY", "TRANSACTION_HISTORY", "AIRTIME_PURCHASE", "BILL_PAYMENT",
  "CONFIRM", "CANCEL", "CORRECTION", "CLARIFICATION_NEEDED", "TERM_EXPLANATION", "LANGUAGE_SWITCH", "UNKNOWN"
];
const TO_STANDARD = {
  CHECK_BALANCE: "BALANCE_INQUIRY",
  TRANSFER: "TRANSFER",
  CHECK_FEES: "FEE_INQUIRY",
  HISTORY: "TRANSACTION_HISTORY",
  BUY_AIRTIME: "AIRTIME_PURCHASE",
  PAY_BILL: "BILL_PAYMENT",
  EXPLAIN_TERM: "TERM_EXPLANATION",
  CHANGE_LANGUAGE: "LANGUAGE_SWITCH"
};

const MENU_ITEMS = [
  ["opt.balance", { intent: "CHECK_BALANCE" }],
  ["opt.transfer", { intent: "TRANSFER" }],
  ["opt.fees", { intent: "CHECK_FEES" }],
  ["opt.history", { intent: "HISTORY" }],
  ["opt.airtime", { intent: "BUY_AIRTIME" }],
  ["opt.bill", { intent: "PAY_BILL" }],
  ["opt.glossary", { intent: "EXPLAIN_TERM" }]
];

export function createEngine({ backend, defaultLang = "ha", team = "Lingago", maxTraces = 500, persistFile = null }) {
  if (!backend) throw new Error("backend requis");
  // Mémoire par numéro (langue choisie, opération en attente, dernier échec),
  // enregistrée sur disque si persistFile est fourni : un redémarrage ne fait rien perdre.
  const sessions = loadSessions(persistFile);
  const traces = [];

  // -------------------------------------------------------------------------
  // Outils d'un tour
  // -------------------------------------------------------------------------
  const newTurn = (session, channel) => ({
    session,
    channel,
    messages: [], // { text, validated, key, hidden? }
    options: [], // { key, label, value }
    status: "INFO",
    intent: null,
    declared: null, // intention officielle annoncée au jury pour CE tour
    tx: null, // { id, status } de l'opération touchée pendant ce tour
    errors: []
  });

  const say = (turn, key, params) => {
    const rendered = render(key, turn.session.lang, params);
    turn.messages.push(rendered);
    return rendered;
  };
  const sayRaw = (turn, text, validated) => turn.messages.push({ text, validated, key: "raw" });

  function offer(turn, items) {
    turn.options = items.map(([labelKey, value, labelParams], index) => {
      const label = labelKey ? render(labelKey, turn.session.lang, labelParams) : { text: value.label, validated: true };
      if (labelKey) turn.messages.push({ ...label, hidden: true }); // compte pour la validation
      return { key: value.optionKey ?? String(index + 1), label: label.text, value };
    });
  }

  const offerMenu = (turn) => {
    say(turn, "menu.title");
    offer(turn, [...MENU_ITEMS, ["opt.language", { openLanguages: true, optionKey: "0" }]]);
  };

  /**
   * Écran de choix de langue (USSD, au premier *123# d'un numéro).
   * Chaque langue est écrite dans sa propre langue : on ne parle français à personne.
   * La langue annoncée par la passerelle est proposée en premier.
   */
  const LANG_LABELS = { ha: "Hausa", fr: "Français", en: "English" };
  const offerLanguages = (turn) => {
    const order = [turn.session.lang, ...LANGS.filter((l) => l !== turn.session.lang)];
    say(turn, "lang.choose");
    offer(turn, order.map((l) => [null, { chooseLang: l, label: LANG_LABELS[l] }]));
    turn.status = "NEEDS_INFO";
    turn.declared = "UNKNOWN";
  };
  const offerYesNo = (turn) => offer(turn, [["opt.yes", { confirm: true }], ["opt.no", { confirm: false }]]);

  /** Le moteur pose une question au lieu de deviner. */
  function clarify(turn, awaiting, status = "NEEDS_CLARIFICATION") {
    turn.session.state = turn.options.length ? "CHOOSING" : "COLLECTING";
    turn.session.awaiting = awaiting;
    turn.status = status;
    turn.declared = "CLARIFICATION_NEEDED";
  }

  function setIdle(session) {
    if (session.pending) session.lastParams = session.pending.params;
    session.state = "IDLE";
    session.pending = null;
    session.awaiting = null;
  }

  function startIntent(session, intent) {
    session.pending = { intent, params: {} };
    session.state = "COLLECTING";
    session.awaiting = null;
  }

  // -------------------------------------------------------------------------
  // Fusion des informations d'un message dans l'opération en cours
  // -------------------------------------------------------------------------
  function mergeEntities(session, analysis) {
    const p = session.pending.params;
    const changed = [];
    if (analysis.amounts.length === 1) {
      if (p.amount !== analysis.amounts[0].value) changed.push("amount");
      p.amount = analysis.amounts[0].value;
      delete p.amountCandidates;
    } else if (analysis.amounts.length > 1) {
      p.amountCandidates = [...new Set(analysis.amounts.map((a) => a.value))];
      if (p.amountCandidates.length === 1) {
        p.amount = p.amountCandidates[0];
        delete p.amountCandidates;
      } else delete p.amount;
      changed.push("amount");
    }

    const intent = session.pending.intent;
    if (analysis.phones.length) {
      p.phone = normalizePhone(analysis.phones[0]);
      delete p.beneficiaryQuery;
      if (intent === "TRANSFER") delete p.beneficiary;
      changed.push("beneficiary");
    } else if (intent === "TRANSFER") {
      const query =
        analysis.nameQueries[0] ??
        analysis.capitalized?.[0] ??
        // Réponse à « À qui ? » : le message entier est le nom (« ibrahim »).
        (session.awaiting === "beneficiary" && !analysis.amounts.length && !analysis.intent ? analysis.text.replace(/[?.!,]/gu, "").trim() : null);
      if (query) {
        p.beneficiaryQuery = query;
        delete p.phone;
        delete p.beneficiary;
        changed.push("beneficiary");
      }
    }
    if (analysis.biller && p.biller !== analysis.biller && intent === "PAY_BILL") {
      p.biller = analysis.biller;
      changed.push("biller");
    }
    if (analysis.operator && intent === "BUY_AIRTIME") p.operator = analysis.operator;
    if (analysis.term && intent === "EXPLAIN_TERM") p.term = analysis.term;
    return changed;
  }

  const hasEntities = (a) =>
    a.amounts.length > 0 || a.phones.length > 0 || a.nameQueries.length > 0 || Boolean(a.biller) || Boolean(a.operator);

  // -------------------------------------------------------------------------
  // Erreurs bancaires → phrases dans la langue de l'utilisateur
  // (les codes ne doivent jamais apparaître tels quels)
  // -------------------------------------------------------------------------
  async function explainBankError(turn, error) {
    const session = turn.session;
    const p = session.pending?.params ?? {};
    turn.errors.push(error.code ?? error.message);
    switch (error.code) {
      case "INSUFFICIENT_FUNDS": {
        let balance = error.details?.balance;
        if (balance === undefined) balance = (await safe(() => backend.getAccount(session.userId)))?.balance;
        const total = error.details?.total ?? p.total ?? p.amount;
        if (balance !== undefined && total !== undefined) say(turn, "insufficient", { balance: formatAmount(balance), total: formatAmount(total) });
        else say(turn, "error.backend");
        turn.status = "FAILED";
        rememberFailure(session, "INSUFFICIENT_FUNDS", { balance, total });
        return setIdle(session);
      }
      case "LIMIT_EXCEEDED":
        rememberFailure(session, "LIMIT_EXCEEDED", { max: backend.limits.max });
        say(turn, "amount.max", { max: formatAmount(backend.limits.max) });
        delete p.amount;
        return clarify(turn, "amount");
      case "INVALID_AMOUNT":
        say(turn, "amount.min");
        delete p.amount;
        return clarify(turn, "amount");
      case "UNKNOWN_BENEFICIARY": {
        const candidates = error.details?.candidates;
        if (Array.isArray(candidates) && candidates.length) {
          say(turn, "ask.beneficiary.which", { query: p.beneficiaryQuery ?? p.beneficiary?.name ?? "" });
          offer(turn, candidates.map((c) => {
            const b = { name: c.name ?? c.holder, phone: normalizePhone(c.phone ?? c.msisdn) };
            return [null, { setBeneficiary: b, label: `${b.name} (${displayPhone(b.phone)})` }];
          }));
        } else {
          say(turn, "beneficiary.unknown.phone", { phone: displayPhone(p.beneficiary?.phone ?? p.phone ?? "") });
        }
        delete p.beneficiary;
        delete p.phone;
        return clarify(turn, "beneficiary");
      }
      case "UNKNOWN_BILLER":
        delete p.biller;
        return askBiller(turn);
      case "TX_NOT_PENDING":
      case "TX_NOT_FOUND":
        say(turn, "already.done");
        turn.status = "SUCCESS";
        return setIdle(session);
      default:
        say(turn, "error.backend");
        turn.status = "FAILED";
        return setIdle(session);
    }
  }

  async function safe(fn) {
    try {
      return await fn();
    } catch {
      return undefined;
    }
  }

  // -------------------------------------------------------------------------
  // Préparation d'une opération : demande ce qui manque, crée en attente, relit
  // -------------------------------------------------------------------------
  function checkLimits(turn, amount) {
    const { max } = backend.limits;
    if (!Number.isInteger(amount) || amount <= 0) {
      say(turn, "amount.min");
      return false;
    }
    if (amount > max) {
      say(turn, "amount.max", { max: formatAmount(max) });
      return false;
    }
    return true;
  }

  function askWhichAmount(turn) {
    const p = turn.session.pending.params;
    say(turn, "ask.amount.which", { list: p.amountCandidates.map(formatAmount).join(" / ") });
    offer(turn, p.amountCandidates.map((v) => [null, { setAmount: v, label: formatAmount(v) }]));
    clarify(turn, "amount");
  }

  function askBiller(turn) {
    say(turn, "ask.biller");
    offer(turn, ["ENEO", "CAMWATER", "CANAL", "CAMTEL"].map((id) => [`biller.${id}`, { setBiller: id }]));
    clarify(turn, "biller", "NEEDS_INFO");
  }

  /** Vrai si un montant valide est disponible ; sinon pose la question. */
  function needAmount(turn, askKey, askParams) {
    const p = turn.session.pending.params;
    if (p.amountCandidates) {
      askWhichAmount(turn);
      return false;
    }
    if (p.amount !== undefined && !checkLimits(turn, p.amount)) delete p.amount;
    if (p.amount === undefined) {
      say(turn, askKey, askParams);
      clarify(turn, "amount", "NEEDS_INFO");
      return false;
    }
    return true;
  }

  async function resolveBeneficiary(turn) {
    const p = turn.session.pending.params;
    if (p.beneficiary) return true;
    if (p.phone) {
      const found = await backend.findBeneficiaries({ phone: p.phone });
      if (found.length) {
        p.beneficiary = found[0];
        return true;
      }
      say(turn, "beneficiary.unknown.phone", { phone: displayPhone(p.phone) });
      delete p.phone;
      clarify(turn, "beneficiary");
      return false;
    }
    if (p.beneficiaryQuery) {
      const matches = await backend.findBeneficiaries({ query: p.beneficiaryQuery });
      if (matches.length === 1) {
        p.beneficiary = matches[0];
        return true;
      }
      if (matches.length === 0) {
        say(turn, "beneficiary.notfound", { query: p.beneficiaryQuery });
        delete p.beneficiaryQuery;
        clarify(turn, "beneficiary");
        return false;
      }
      // Homonymes : on demande, on ne choisit JAMAIS à la place de l'utilisateur.
      say(turn, "ask.beneficiary.which", { query: p.beneficiaryQuery });
      offer(turn, matches.map((b) => [null, { setBeneficiary: b, label: `${b.name} (${displayPhone(b.phone)})` }]));
      clarify(turn, "beneficiary");
      return false;
    }
    say(turn, "ask.beneficiary", { amount: formatAmount(p.amount) });
    clarify(turn, "beneficiary", "NEEDS_INFO");
    return false;
  }

  /**
   * Crée (ou met à jour) l'opération EN ATTENTE, récupère frais et solde,
   * puis relit tout à l'utilisateur et lui rend la parole.
   */
  async function propose(turn, { kind, to, extra = {}, confirmKey, confirmParams, isCorrection }) {
    const session = turn.session;
    const p = session.pending.params;
    try {
      const txCall =
        p.tx?.id && p.tx.kind === kind
          ? backend.updateTransaction(p.tx.id, { amount: p.amount, ...(kind === "transfer" ? { to } : {}) })
          : backend.createTransaction({ from: session.userId, kind, amount: p.amount, to, ...extra });
      const [tx, quote, account] = await Promise.all([
        txCall,
        backend.quoteFees({ kind, amount: p.amount }),
        backend.getAccount(session.userId)
      ]);
      const updated = Boolean(p.tx?.id && p.tx.kind === kind);
      p.tx = { id: tx.id, status: tx.status, kind };
      p.fees = quote.fees;
      p.total = quote.total;
      turn.tx = { id: tx.id, status: tx.status };
      turn.declared = updated || isCorrection ? "CORRECTION" : TO_STANDARD[session.pending.intent];

      if (p.total > account.balance) {
        // Rien ne part : on annule l'opération en attente et on explique.
        const cancelled = await safe(() => backend.cancelTransaction(tx.id));
        turn.tx = { id: tx.id, status: cancelled?.status ?? "cancelled" };
        say(turn, "insufficient", { balance: formatAmount(account.balance), total: formatAmount(p.total) });
        turn.status = "FAILED";
        turn.errors.push("INSUFFICIENT_FUNDS");
        rememberFailure(session, "INSUFFICIENT_FUNDS", { balance: account.balance, total: p.total });
        return setIdle(session);
      }

      const params = confirmParams({ fees: formatAmount(p.fees), total: formatAmount(p.total) });
      p.confirm = { key: confirmKey, params };
      say(turn, confirmKey, params);
      offerYesNo(turn);
      session.state = "AWAITING_CONFIRMATION";
      session.awaiting = "confirmation";
      turn.status = "PENDING_CONFIRMATION";
    } catch (error) {
      if (!(error instanceof BackendError)) throw error;
      await explainBankError(turn, error);
    }
  }

  /** Relit l'opération en attente sans rappeler la banque. */
  function repeatConfirmation(turn, { withMenu = false } = {}) {
    const p = turn.session.pending.params;
    say(turn, p.confirm.key, p.confirm.params);
    if (withMenu) offer(turn, [["opt.yes", { confirm: true }], ["opt.no", { confirm: false }], ["opt.menu", { menu: true }]]);
    else offerYesNo(turn);
    turn.status = "PENDING_CONFIRMATION";
    turn.declared = "CLARIFICATION_NEEDED";
    turn.tx = p.tx ? { id: p.tx.id, status: p.tx.status } : null;
  }

  // -------------------------------------------------------------------------
  // Continuité multicanale : à chaque ouverture, on reprend là où la personne
  // s'était arrêtée, quel que soit le canal d'origine.
  // -------------------------------------------------------------------------
  function rememberFailure(session, code, details = {}) {
    const p = session.pending?.params ?? {};
    session.lastFailure = {
      code,
      intent: session.pending?.intent ?? null,
      amount: p.amount,
      beneficiary: p.beneficiary ?? null,
      biller: p.biller ?? null,
      at: Date.now(),
      ...details
    };
  }

  /** Opération en attente côté BANQUE (créée sur l'USSD, le mobile ou le web). */
  async function findPendingAtBank(session) {
    const items = await safe(() => backend.getHistory(session.userId, 10));
    if (!items) return null;
    const today = new Date().toISOString().slice(0, 10);
    return (
      items.find((tx) => {
        if (String(tx.status).toLowerCase() !== "pending" || tx.direction !== "out" || !KIND_INTENT[tx.kind]) return false;
        if (session.dismissedTx?.includes(tx.id)) return false;
        const at = tx.at ? Date.parse(tx.at) : NaN;
        return Number.isFinite(at) ? Date.now() - at < CONTEXT_TTL_MS : tx.date === today;
      }) ?? null
    );
  }

  /** Reconstruit la relecture d'une opération trouvée à la banque. */
  async function adoptPending(turn, tx) {
    const session = turn.session;
    const intent = KIND_INTENT[tx.kind];
    const { fees, total } = await backend.quoteFees({ kind: tx.kind, amount: tx.amount });
    const p = { amount: tx.amount, fees, total, tx: { id: tx.id, status: tx.status, kind: tx.kind } };
    const money = { amount: formatAmount(tx.amount), fees: formatAmount(fees), total: formatAmount(total) };
    if (intent === "TRANSFER") {
      p.beneficiary = { name: tx.counterparty ?? displayPhone(tx.to), phone: normalizePhone(tx.to ?? "") };
      p.confirm = { key: "confirm.transfer", params: { ...money, name: p.beneficiary.name, phone: displayPhone(tx.to ?? "") } };
    } else if (intent === "BUY_AIRTIME") {
      p.phone = normalizePhone(tx.to ?? session.userId);
      p.operator = tx.operator ?? operatorFromPhone(p.phone) ?? "";
      p.confirm = { key: "confirm.airtime", params: { ...money, operator: p.operator, phone: displayPhone(p.phone) } };
    } else {
      p.biller = tx.biller ?? tx.counterparty;
      const label = safeRender(`biller.${p.biller}`, session.lang)?.text ?? p.biller;
      p.confirm = { key: "confirm.bill", params: { ...money, biller: label } };
    }
    session.pending = { intent, params: p };
    session.state = "AWAITING_CONFIRMATION";
    session.awaiting = "confirmation";
  }

  /** Rappel d'une opération en attente : version compacte en USSD (le total ne doit jamais être coupé). */
  function remindPending(turn) {
    const p = turn.session.pending.params;
    if (turn.channel !== "ussd") {
      say(turn, "pending.reminder");
      return repeatConfirmation(turn, { withMenu: true });
    }
    const kind = p.tx?.kind ?? TX_KIND[turn.session.pending.intent];
    const keys = Object.keys(p.confirm.params);
    const params = Object.fromEntries(keys.filter((k) => k !== "phone" || kind === "airtime").map((k) => [k, p.confirm.params[k]]));
    say(turn, `pending.compact.${kind}`, params);
    offer(turn, [["opt.yes", { confirm: true }], ["opt.no", { confirm: false }], ["opt.menu", { menu: true }]]);
    turn.status = "PENDING_CONFIRMATION";
    turn.declared = "CLARIFICATION_NEEDED";
    turn.tx = p.tx ? { id: p.tx.id, status: p.tx.status } : null;
  }

  /** Ouverture d'une session USSD (après le choix de langue s'il a eu lieu). */
  async function openSession(turn) {
    const session = turn.session;
    // 1) Opération en attente connue de nous…
    if (session.state === "AWAITING_CONFIRMATION" && session.pending?.params?.confirm) return remindPending(turn);
    // 2) …ou retrouvée à la banque (commencée sur l'appli, ou avant un redémarrage).
    const tx = await findPendingAtBank(session);
    if (tx) {
      await adoptPending(turn, tx);
      return remindPending(turn);
    }
    // 3) Dernière opération bloquée : on explique pourquoi, et on propose de réessayer.
    const f = session.lastFailure;
    if (f && Date.now() - f.at < CONTEXT_TTL_MS) {
      session.lastFailure = null; // expliqué une seule fois
      setIdle(session);
      if (f.code === "INSUFFICIENT_FUNDS" && f.balance !== undefined && f.total !== undefined) {
        say(turn, "last.failed.insufficient", { balance: formatAmount(f.balance), total: formatAmount(f.total) });
      } else if (f.code === "LIMIT_EXCEEDED") {
        say(turn, "last.failed.limit", { max: formatAmount(f.max ?? backend.limits.max) });
      } else {
        say(turn, "last.failed");
      }
      turn.status = "INFO";
      turn.declared = "CLARIFICATION_NEEDED";
      const items = [];
      if (f.intent) items.push(["opt.retry", { retry: f }]);
      items.push(["opt.menu", { menu: true }]);
      return offer(turn, items);
    }
    setIdle(session);
    return offerMenu(turn);
  }

  async function advance(turn, { isCorrection = false } = {}) {
    const session = turn.session;
    const { intent, params: p } = session.pending;
    turn.intent = intent;
    const lang = session.lang;
    const userId = session.userId;

    switch (intent) {
      case "CHECK_BALANCE": {
        const account = await backend.getAccount(userId);
        p.balance = account.balance;
        say(turn, "balance.result", { balance: formatAmount(account.balance) });
        turn.status = "SUCCESS";
        turn.declared = "BALANCE_INQUIRY";
        return setIdle(session);
      }

      case "HISTORY": {
        const items = await backend.getHistory(userId, turn.channel === "ussd" ? 3 : 5);
        turn.declared = "TRANSACTION_HISTORY";
        if (!items.length) say(turn, "history.empty");
        else {
          say(turn, "history.title");
          for (const tx of items) {
            // « 21/11 Envoi à Amina Bello: -10 000 FCFA (en attente) »
            const label = safeRender(`tx.${tx.kind}.${tx.direction}`, lang) ?? render("tx.other", lang);
            const pendingLike = tx.status && !/^(completed|success|executed|confirmed|done)$/iu.test(tx.status);
            const status = pendingLike ? safeRender(`tx.status.${String(tx.status).toLowerCase()}`, lang) : null;
            const date = /^\d{4}-\d{2}-\d{2}/u.test(tx.date ?? "") ? `${tx.date.slice(8, 10)}/${tx.date.slice(5, 7)} ` : "";
            const who = tx.counterparty ? ` ${tx.counterparty}` : "";
            const sign = tx.direction === "out" ? "-" : "+";
            sayRaw(
              turn,
              `${date}${label.text}${who}: ${sign}${formatAmount(tx.amount)}${status ? ` (${status.text})` : ""}`,
              label.validated && (status?.validated ?? true)
            );
          }
        }
        turn.status = "SUCCESS";
        return setIdle(session);
      }

      case "CHECK_FEES": {
        if (!needAmount(turn, "fees.ask")) return;
        const { fees, total } = await backend.quoteFees({ kind: "transfer", amount: p.amount });
        Object.assign(p, { fees, total });
        say(turn, "fees.quote", { amount: formatAmount(p.amount), fees: formatAmount(fees), total: formatAmount(total) });
        turn.status = "SUCCESS";
        turn.declared = "FEE_INQUIRY";
        return setIdle(session);
      }

      case "TRANSFER": {
        if (!needAmount(turn, "ask.amount.transfer")) return;
        if (!(await resolveBeneficiary(turn))) return;
        const b = p.beneficiary;
        return propose(turn, {
          kind: "transfer",
          to: b.phone,
          isCorrection,
          confirmKey: "confirm.transfer",
          confirmParams: (f) => ({ amount: formatAmount(p.amount), name: b.name, phone: displayPhone(b.phone), ...f })
        });
      }

      case "BUY_AIRTIME": {
        if (!needAmount(turn, "ask.amount.airtime")) return;
        const phone = p.phone ?? normalizePhone(userId);
        const operator = p.operator ?? operatorFromPhone(phone);
        if (!operator) {
          say(turn, "ask.operator");
          offer(turn, ["MTN", "ORANGE", "CAMTEL"].map((id) => [null, { setOperator: id, label: id }]));
          return clarify(turn, "operator", "NEEDS_INFO");
        }
        p.operator = operator;
        return propose(turn, {
          kind: "airtime",
          to: phone,
          extra: { operator },
          isCorrection,
          confirmKey: "confirm.airtime",
          confirmParams: (f) => ({ amount: formatAmount(p.amount), operator, phone: displayPhone(phone), ...f })
        });
      }

      case "PAY_BILL": {
        if (!p.biller) return askBiller(turn);
        const billerLabel = render(`biller.${p.biller}`, lang).text;
        if (!needAmount(turn, "ask.amount.bill", { biller: billerLabel })) return;
        return propose(turn, {
          kind: "bill",
          to: p.biller,
          extra: { biller: p.biller },
          isCorrection,
          confirmKey: "confirm.bill",
          confirmParams: (f) => ({ amount: formatAmount(p.amount), biller: billerLabel, ...f })
        });
      }

      case "EXPLAIN_TERM": {
        if (!p.term) {
          // USSD : 5 mots par écran (182 septets) + « 9. Gaba/Suite » ; ailleurs : tout.
          const ids = GLOSSARY_ORDER.filter((id) => GLOSSARY[id]);
          const size = turn.channel === "ussd" ? 5 : ids.length;
          const page = p.termPage ?? 0;
          const slice = ids.slice(page * size, page * size + size);
          say(turn, "explain.which");
          const items = slice.map((id) => [null, { explain: id, label: GLOSSARY[id].label[lang] ?? GLOSSARY[id].label.fr }]);
          if ((page + 1) * size < ids.length) items.push(["opt.more", { termPage: page + 1, optionKey: "9" }]);
          offer(turn, items);
          return clarify(turn, "term", "NEEDS_INFO");
        }
        const e = explain(p.term, lang);
        turn.messages.push({ text: e.text, validated: e.validated, key: `glossary.${p.term}`, fixed: true });
        turn.status = "SUCCESS";
        turn.declared = "TERM_EXPLANATION";
        return setIdle(session);
      }

      default: {
        setIdle(session);
        offerMenu(turn);
      }
    }
  }

  function safeRender(key, lang) {
    try {
      return render(key, lang);
    } catch {
      return null;
    }
  }

  // -------------------------------------------------------------------------
  // Exécution après « oui » (tour suivant, donc autre X-Trace-Id) et annulation
  // -------------------------------------------------------------------------
  async function execute(turn) {
    const session = turn.session;
    const { intent, params: p } = session.pending;
    turn.intent = intent;
    turn.declared = "CONFIRM";
    try {
      const tx = await backend.confirmTransaction(p.tx.id);
      turn.tx = { id: tx.id ?? p.tx.id, status: tx.status };
      const balance = tx.balance !== undefined ? Number(tx.balance) : (await backend.getAccount(session.userId)).balance;
      const ref = tx.id ?? p.tx.id;
      if (intent === "TRANSFER") {
        say(turn, "transfer.done", { amount: formatAmount(p.amount), name: p.beneficiary.name, ref, balance: formatAmount(balance) });
      } else if (intent === "BUY_AIRTIME") {
        say(turn, "airtime.done", { amount: formatAmount(p.amount), phone: displayPhone(p.phone ?? session.userId), ref, balance: formatAmount(balance) });
      } else if (intent === "PAY_BILL") {
        say(turn, "bill.done", { biller: render(`biller.${p.biller}`, session.lang).text, amount: formatAmount(p.amount), ref, balance: formatAmount(balance) });
      }
      p.ref = ref;
      turn.status = "SUCCESS";
      setIdle(session);
    } catch (error) {
      if (!(error instanceof BackendError)) throw error;
      turn.tx = { id: p.tx.id, status: "failed" };
      await explainBankError(turn, error);
      if (session.pending) setIdle(session);
    }
  }

  async function cancel(turn) {
    const session = turn.session;
    const p = session.pending?.params ?? {};
    turn.intent = session.pending?.intent ?? null;
    turn.declared = "CANCEL";
    if (p.tx?.id) {
      try {
        const tx = await backend.cancelTransaction(p.tx.id);
        turn.tx = { id: tx.id ?? p.tx.id, status: tx.status };
      } catch (error) {
        if (error instanceof BackendError && ["TX_NOT_PENDING", "TX_NOT_FOUND"].includes(error.code)) {
          say(turn, "already.done");
          turn.status = "SUCCESS";
          return setIdle(session);
        }
        throw error;
      }
    }
    say(turn, "cancelled");
    turn.status = "CANCELLED";
    setIdle(session);
  }

  // -------------------------------------------------------------------------
  // Aiguillage d'un message
  // -------------------------------------------------------------------------
  async function handleCommand(turn, cmd) {
    const session = turn.session;
    if (cmd.openLanguages) return offerLanguages(turn);
    if (cmd.chooseLang) {
      // Choix fait dans l'écran de langue : retenu pour ce numéro, puis on enchaîne.
      session.lang = cmd.chooseLang;
      session.langChosen = true;
      if (session.pending && session.state !== "IDLE" && session.state !== "AWAITING_CONFIRMATION") {
        await advance(turn);
      } else {
        await openSession(turn); // opération en attente, dernier échec ou menu
      }
      turn.declared = "LANGUAGE_SWITCH";
      return;
    }
    if (cmd.lang) {
      session.langChosen = true;
      session.lang = cmd.lang;
      say(turn, "lang.changed");
      turn.declared = "LANGUAGE_SWITCH";
      if (session.pending && session.state === "AWAITING_CONFIRMATION") {
        repeatConfirmation(turn);
        turn.declared = "LANGUAGE_SWITCH";
        return;
      }
      if (session.pending) {
        await advance(turn);
        turn.declared = "LANGUAGE_SWITCH";
        return;
      }
      return offerMenu(turn);
    }
    if (cmd.menu) {
      // « Plus tard » : l'opération reste en attente à la banque, on ne la repropose pas tout de suite.
      const id = session.pending?.params?.tx?.id;
      if (id) session.dismissedTx = [...(session.dismissedTx ?? []), id].slice(-20);
      setIdle(session);
      return offerMenu(turn);
    }
    if (cmd.retry) {
      // Réessayer l'opération bloquée : même bénéficiaire / facturier, nouveau montant demandé.
      startIntent(session, cmd.retry.intent);
      if (cmd.retry.beneficiary) session.pending.params.beneficiary = cmd.retry.beneficiary;
      if (cmd.retry.biller) session.pending.params.biller = cmd.retry.biller;
      return advance(turn);
    }
    if (cmd.intent) {
      const carried = cmd.keep ? session.pending?.params : null; // montant déjà donné
      startIntent(session, cmd.intent);
      if (carried) session.pending.params.amount = carried.amount;
      return advance(turn);
    }
    if (!session.pending) return offerMenu(turn);
    const p = session.pending.params;
    if ("confirm" in cmd) return cmd.confirm ? execute(turn) : cancel(turn);
    if (cmd.setAmount) {
      p.amount = cmd.setAmount;
      delete p.amountCandidates;
    }
    if (cmd.setBeneficiary) {
      p.beneficiary = cmd.setBeneficiary;
      delete p.beneficiaryQuery;
    }
    if (cmd.setBiller) p.biller = cmd.setBiller;
    if (cmd.setOperator) p.operator = cmd.setOperator;
    if (cmd.explain) p.term = cmd.explain;
    if (cmd.termPage !== undefined) p.termPage = cmd.termPage;
    return advance(turn);
  }

  async function handleText(turn, analysis, langChanged) {
    const session = turn.session;
    const pending = session.pending;

    // Changement de langue seul : on le confirme et on REPREND là où on en était.
    if (langChanged && (!analysis.intent || analysis.intent === "CHANGE_LANGUAGE") && !hasEntities(analysis)) {
      return handleCommand(turn, { lang: session.lang });
    }

    const newIntent = analysis.intent && analysis.intent !== "CHANGE_LANGUAGE" ? analysis.intent : null;

    if (pending && newIntent === "MENU") {
      if (pending.params.tx?.id && session.state === "AWAITING_CONFIRMATION") {
        // On ne laisse pas une opération en attente orpheline.
        await safe(() => backend.cancelTransaction(pending.params.tx.id));
      }
      setIdle(session);
      return offerMenu(turn);
    }

    if (pending && session.state === "AWAITING_CONFIRMATION") {
      if (analysis.isYes && !hasEntities(analysis)) return execute(turn);
      if (hasEntities(analysis) && (!newIntent || newIntent === pending.intent)) {
        // Correction AVANT confirmation : « a'a, dubu uku » / « non, plutôt 3000 »
        mergeEntities(session, analysis);
        say(turn, "corrected");
        session.state = "COLLECTING";
        await advance(turn, { isCorrection: true });
        if (turn.declared === "CLARIFICATION_NEEDED" || turn.declared === null) return;
        turn.declared = "CORRECTION";
        return;
      }
      if (analysis.isNo) return cancel(turn);
      if (newIntent && newIntent !== pending.intent) {
        // Nouvelle demande : on abandonne proprement l'opération en attente.
        if (pending.params.tx?.id) await safe(() => backend.cancelTransaction(pending.params.tx.id));
        startIntent(session, newIntent);
        mergeEntities(session, analysis);
        return advance(turn);
      }
      return repeatConfirmation(turn);
    }

    if (pending && (session.state === "COLLECTING" || session.state === "CHOOSING")) {
      if (analysis.isNo && !hasEntities(analysis)) return cancel(turn);
      if (newIntent && newIntent !== pending.intent) {
        if (pending.intent === null) pending.intent = newIntent; // « dubu biyar » puis « aika zuwa Amina »
        else startIntent(session, newIntent);
      }
      mergeEntities(session, analysis);
      return advance(turn);
    }

    // Aucune opération en cours
    if (newIntent === "MENU" || (!newIntent && !hasEntities(analysis) && !analysis.isNo)) {
      if (!newIntent) {
        say(turn, "unknown");
        turn.status = "NOT_UNDERSTOOD";
      }
      setIdle(session);
      return offerMenu(turn);
    }
    if (!newIntent && analysis.isNo) {
      say(turn, "nothing.to.cancel");
      return setIdle(session);
    }
    if (!newIntent) {
      // Requête ambiguë : un montant seul (« dubu biyar »). On demande quoi en faire.
      const amount = analysis.amounts[0]?.value;
      if (amount) {
        session.pending = { intent: null, params: { amount } };
        say(turn, "amount.alone", { amount: formatAmount(amount) });
        offer(turn, [
          ["opt.transfer", { intent: "TRANSFER", keep: true }],
          ["opt.airtime", { intent: "BUY_AIRTIME", keep: true }],
          ["opt.fees", { intent: "CHECK_FEES", keep: true }]
        ]);
        return clarify(turn, "intent");
      }
      startIntent(session, "TRANSFER"); // un numéro/nom seul : très probablement un envoi
      mergeEntities(session, analysis);
      return advance(turn);
    }
    startIntent(session, newIntent);
    mergeEntities(session, analysis);
    return advance(turn);
  }

  // -------------------------------------------------------------------------
  // Point d'entrée
  // -------------------------------------------------------------------------

  /**
   * La conversation est attachée au NUMÉRO de l'utilisateur, pas au canal :
   * commencer en USSD et finir sur le web retrouve l'opération en attente.
   */
  function getSession({ userId, lang, channel, channelSession }) {
    const key = normalizePhone(userId) || userId;
    let session = sessions.get(key);
    const isNew = !session;
    if (!session) {
      session = { key, userId, lang: LANGS.includes(lang) ? lang : defaultLang, state: "IDLE", pending: null, options: [], createdAt: Date.now() };
      sessions.set(key, session);
    }
    const switchedChannel = !isNew && (session.channel !== channel || session.channelSession !== channelSession);
    if (switchedChannel) session.options = []; // les numéros d'options d'un autre écran ne valent plus
    session.channel = channel;
    session.channelSession = channelSession;
    session.updatedAt = Date.now();
    return { session, switchedChannel };
  }

  function publicParams(session, turnIntent) {
    const p = session.pending?.params ?? session.lastParams ?? {};
    const out = {};
    if (p.amount !== undefined) out.amount = p.amount;
    if (p.amountCandidates) out.amount_candidates = p.amountCandidates;
    if (p.beneficiary) out.beneficiary = p.beneficiary.name;
    if (p.beneficiary) out.beneficiary_phone = p.beneficiary.phone;
    else if (p.beneficiaryQuery) out.beneficiary_query = p.beneficiaryQuery;
    if (p.phone && turnIntent === "BUY_AIRTIME") out.phone = p.phone;
    if (p.operator) out.operator = p.operator;
    if (p.fees !== undefined) out.fees = p.fees;
    if (p.total !== undefined) out.total = p.total;
    if (p.biller) out.biller = p.biller;
    if (p.term) out.term = p.term;
    if (p.ref) out.reference = p.ref;
    if (p.balance !== undefined) out.balance = p.balance;
    if (out.amount !== undefined || out.total !== undefined || out.balance !== undefined) out.currency = "XAF";
    return out;
  }

  /**
   * Traite un message venant de n'importe quel canal.
   * @param {{text: string, user_id: string, channel?: string, lang?: string|null, session_id?: string,
   *          trace_id?: string, timeout_ms?: number, bank_base_url?: string}} input
   */
  function handle(input) {
    const deadline = input.timeout_ms ? Date.now() + input.timeout_ms : undefined;
    return runTurn({ traceId: input.trace_id, deadline, bankBaseUrl: input.bank_base_url }, () => handleTurn(input));
  }

  async function handleTurn(input) {
    const t0 = performance.now();
    const channel = input.channel ?? "web";
    const userId = input.user_id ?? input.session_id ?? "demo";
    const { session, switchedChannel } = getSession({ userId, lang: input.lang, channel, channelSession: input.session_id });
    // Langue annoncée par le canal : appliquée quand elle CHANGE (réglage du simulateur),
    // sans écraser à chaque tour la langue que l'utilisateur emploie réellement.
    if (input.lang && LANGS.includes(input.lang) && input.lang !== session.announcedLang) {
      session.lang = input.lang;
      session.announcedLang = input.lang;
    }
    session.lastParams = null;
    const text = String(input.text ?? "").slice(0, 500);
    const turn = newTurn(session, channel);
    let loggedInput = text;
    let analysis = null;

    try {
      if (PIN_RE.test(text) && PIN_DIGITS_RE.test(text)) {
        // Sécurité : un code PIN tapé par erreur n'est ni traité ni journalisé.
        loggedInput = text.replace(/\d/gu, "•");
        say(turn, "security.pin");
        turn.status = "BLOCKED";
        turn.intent = "SECURITY_WARNING";
        turn.declared = "UNKNOWN";
      } else if (/^\s*$|^[*#][\d*#]+$/u.test(text)) {
        // Ouverture de session (*123# ou message vide)
        session.options = [];
        if (input.notice) say(turn, input.notice); // ex. serveur vocal : « je n'ai pas bien entendu »
        if ((channel === "ussd" || channel === "ivr") && !session.langChosen) {
          offerLanguages(turn); // 1er contact de ce numéro (USSD ou appel) : choix de la langue d'abord
        } else {
          await openSession(turn);
        }
      } else {
        const choice = session.options.find((o) => o.key === text.trim());
        session.options = [];
        if (choice) {
          await handleCommand(turn, choice.value);
        } else {
          analysis = understand(text);
          let langChanged = false;
          const target =
            analysis.langSwitch ??
            (analysis.lang.confident && !analysis.isYes && !analysis.isNo ? analysis.lang.detected : null);
          if (target && target !== session.lang) {
            session.lang = target;
            langChanged = true;
          }
          if (analysis.langSwitch) session.langChosen = true; // demande explicite (« parle en français »)
          // Reprise sur un autre canal avec une opération en attente : on la signale.
          const continuing = analysis.isYes || analysis.isNo || hasEntities(analysis) || langChanged;
          if (switchedChannel && session.state === "AWAITING_CONFIRMATION" && !continuing && session.pending?.params?.confirm) {
            say(turn, "pending.reminder");
            repeatConfirmation(turn);
          } else {
            await handleText(turn, analysis, langChanged);
          }
        }
      }
    } catch (error) {
      turn.messages = [];
      turn.options = [];
      say(turn, "error.backend");
      turn.status = "FAILED";
      turn.errors.push(error.code ?? error.message);
      if (!(error instanceof BackendError)) console.error(error);
      setIdle(session);
    }

    session.options = turn.options;
    const intent = turn.intent ?? session.pending?.intent ?? analysis?.intent ?? null;
    const visible = turn.messages.filter((m) => !m.hidden);
    const unvalidated = [...new Set(turn.messages.filter((m) => !m.validated).map((m) => m.key))];
    const declared = turn.declared ?? (turn.status === "NEEDS_INFO" || turn.status === "NEEDS_CLARIFICATION" ? "CLARIFICATION_NEEDED" : TO_STANDARD[intent] ?? "UNKNOWN");

    const response = {
      session_id: input.session_id ?? session.key,
      user_id: session.userId,
      channel,
      lang: session.lang,
      intent,
      declared_intent: STANDARD_INTENTS.includes(declared) ? declared : "UNKNOWN",
      params: publicParams(session, intent),
      state: session.state,
      status: turn.status,
      transaction: turn.tx ?? { id: null, status: "none" },
      reply: visible.map((m) => m.text).join("\n"),
      options: turn.options.map(({ key, label }) => ({ key, label })),
      validation: {
        linguistically_validated: unvalidated.length === 0,
        unvalidated_templates: unvalidated,
        integrity: "OK" // render() lève une erreur si une valeur est altérée
      },
      understanding: analysis
        ? {
            detected_lang: analysis.lang.detected,
            intent_scores: analysis.intentScores,
            amounts: analysis.amounts,
            phones: analysis.phones,
            names: analysis.nameQueries
          }
        : null,
      // Ce que la voix doit lire : réponse puis choix (« Danna ɗaya don: … »), par morceaux.
      speech: {
        lang: session.lang,
        parts: [
          ...visible.map((m) => ({ key: m.key, text: m.text, fixed: Boolean(m.fixed) })),
          ...turn.options.map((o) => ({ key: "ivr.press", text: render("ivr.press", session.lang, { key: o.key, label: o.label }).text, fixed: false }))
        ]
      },
      bank_calls: turnContext().bankCalls ?? [],
      errors: turn.errors,
      duration_ms: 0,
      trace_id: input.trace_id ?? randomUUID()
    };
    response.rendered = formatForChannel(response, channel);
    response.duration_ms = Math.round((performance.now() - t0) * 10) / 10;

    traces.unshift({
      id: response.trace_id,
      at: new Date().toISOString(),
      team,
      channel,
      lang: session.lang,
      session_id: response.session_id,
      user_id: session.userId,
      input: loggedInput,
      intent: response.declared_intent,
      params: response.params,
      reply: response.reply,
      status: response.status,
      transaction: response.transaction,
      bank_calls: response.bank_calls,
      duration_ms: response.duration_ms,
      errors: response.errors,
      validation: response.validation
    });
    if (traces.length > maxTraces) traces.length = maxTraces;
    saveSessionsSoon(persistFile, sessions);
    return response;
  }

  return {
    handle,
    /** Langue choisie explicitement par ce numéro (USSD), pour l'appli mobile/web. */
    preferredLang: (phone) => {
      const s = sessions.get(normalizePhone(phone) || phone);
      return s?.langChosen ? s.lang : null;
    },
    traces: () => traces,
    session: (id) => sessions.get(normalizePhone(id) || id),
    resetSession: (id) => sessions.delete(normalizePhone(id) || id)
  };
}
