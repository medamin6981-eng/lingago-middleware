// Moteur linguistique Safinum : UNE instance partagée par tous les canaux.
//
//   message (n'importe quel canal)
//     → compréhension (nlu/)            : intention + paramètres
//     → dialogue (ce fichier)           : clarifier, corriger, confirmer, exécuter
//     → backend (mock ou SAFINUM)       : seule source des montants, soldes, frais
//     → réponse (nlg/templates.js)      : phrases validées, valeurs recopiées
//     → habillage (channels/format.js)  : USSD, SMS, GAB, voix…
//
// Garanties :
//   • aucune opération n'est exécutée sans confirmation explicite ;
//   • les montants viennent du texte de l'utilisateur ou du backend, jamais d'une IA ;
//   • chaque réponse dit si toutes ses phrases haoussa sont validées par le linguiste.

import { performance } from "node:perf_hooks";
import { randomUUID } from "node:crypto";
import { understand, LANGS } from "./nlu/index.js";
import { normalize } from "./nlu/normalize.js";
import { formatAmount } from "./nlu/numbers.js";
import { render } from "./nlg/templates.js";
import { GLOSSARY, explain } from "./nlg/glossary.js";
import { formatForChannel } from "./channels/format.js";
import { BackendError } from "./backend/mock.js";

const TRANSACTIONAL = new Set(["TRANSFER", "BUY_AIRTIME", "PAY_BILL"]);
const PIN_RE = /(?:\bpin\b|code\s+secret|mot\s+de\s+passe|lambar\s+sirri|kalmar\s+sirri)/iu;
const PIN_DIGITS_RE = /(?<!\d)\d{4,6}(?!\d)/u;

const MENU_ITEMS = [
  ["opt.balance", { intent: "CHECK_BALANCE" }],
  ["opt.transfer", { intent: "TRANSFER" }],
  ["opt.fees", { intent: "CHECK_FEES" }],
  ["opt.history", { intent: "HISTORY" }],
  ["opt.airtime", { intent: "BUY_AIRTIME" }],
  ["opt.bill", { intent: "PAY_BILL" }],
  ["opt.glossary", { intent: "EXPLAIN_TERM" }]
];

export function createEngine({ backend, defaultLang = "ha", team = "Lingago", maxTraces = 500 }) {
  if (!backend) throw new Error("backend requis");
  const sessions = new Map();
  const traces = [];

  // -------------------------------------------------------------------------
  // Contexte d'un tour de dialogue
  // -------------------------------------------------------------------------
  function newTurn(session) {
    return {
      session,
      messages: [], // { text, validated, key }
      options: [], // { key, label, value }
      status: "INFO",
      intent: null,
      errors: []
    };
  }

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
      return { key: String(index + 1), label: label.text, value };
    });
  }

  const offerMenu = (turn) => {
    say(turn, "menu.title");
    const other = LANGS.find((l) => l !== turn.session.lang);
    offer(turn, [...MENU_ITEMS, [`opt.lang.${other}`, { lang: other }]]);
  };

  const offerYesNo = (turn) => offer(turn, [["opt.yes", { confirm: true }], ["opt.no", { confirm: false }]]);

  // En haoussa le libellé est en milieu de phrase : « ta kuɗin waya ».
  const methodLabel = (lang, method) => {
    const text = render(`method.${method}`, lang).text;
    return lang === "ha" ? text.charAt(0).toLowerCase() + text.slice(1) : text;
  };

  function setIdle(session) {
    if (session.pending) session.lastParams = session.pending.params;
    session.state = "IDLE";
    session.pending = null;
  }

  // -------------------------------------------------------------------------
  // Fusion des informations d'un message dans l'opération en cours
  // -------------------------------------------------------------------------
  async function mergeEntities(session, analysis) {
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
    if (analysis.phones.length) {
      p.phone = analysis.phones[0];
      delete p.beneficiaryQuery;
      delete p.beneficiary;
      changed.push("beneficiary");
    } else if (analysis.nameQueries.length) {
      p.beneficiaryQuery = analysis.nameQueries[0];
      delete p.phone;
      delete p.beneficiary;
      changed.push("beneficiary");
    } else if (session.pending.intent === "TRANSFER" && !p.beneficiary) {
      // « aika 5000 Amina » (sans « zuwa ») : on cherche un nom connu dans le message.
      const contacts = await backend.listBeneficiaries(session.userId);
      const hit = analysis.words.find((w) =>
        contacts.some((c) => normalize(c.name).split(" ").includes(w))
      );
      if (hit) {
        p.beneficiaryQuery = hit;
        changed.push("beneficiary");
      }
    }
    if (analysis.method && p.methodExplicit !== analysis.method) {
      p.methodExplicit = analysis.method;
      changed.push("method");
    }
    if (analysis.biller && p.biller !== analysis.biller) {
      p.biller = analysis.biller;
      changed.push("biller");
    }
    if (analysis.term && session.pending.intent === "EXPLAIN_TERM") p.term = analysis.term;
    return changed;
  }

  const hasEntities = (a) =>
    a.amounts.length > 0 || a.phones.length > 0 || a.nameQueries.length > 0 || Boolean(a.method) || Boolean(a.biller);

  // -------------------------------------------------------------------------
  // Avancement d'une opération : demande ce qui manque, puis confirme
  // -------------------------------------------------------------------------
  function checkLimits(turn, amount) {
    const { min, max } = backend.limits ?? { min: 1, max: Infinity };
    if (amount < min) return say(turn, "amount.min", { min: formatAmount(min) }) && false;
    if (amount > max) return say(turn, "amount.max", { max: formatAmount(max) }) && false;
    return true;
  }

  async function ensureFunds(turn, total) {
    const { balance } = await backend.getBalance(turn.session.userId);
    if (total <= balance) return true;
    say(turn, "insufficient", { balance: formatAmount(balance), total: formatAmount(total) });
    turn.status = "FAILED";
    turn.errors.push("INSUFFICIENT_FUNDS");
    setIdle(turn.session);
    return false;
  }

  function askAmount(turn, key) {
    turn.session.state = "COLLECTING";
    turn.status = "NEEDS_INFO";
    say(turn, key);
  }

  function askWhichAmount(turn) {
    const p = turn.session.pending.params;
    turn.session.state = "CHOOSING";
    turn.status = "NEEDS_CLARIFICATION";
    say(turn, "ask.amount.which", { list: p.amountCandidates.map(formatAmount).join(" / ") });
    offer(turn, p.amountCandidates.map((v) => [null, { setAmount: v, label: formatAmount(v) }]));
  }

  async function resolveBeneficiary(turn) {
    const session = turn.session;
    const p = session.pending.params;
    if (p.beneficiary) return true;

    const contacts = await backend.listBeneficiaries(session.userId);
    if (p.phone) {
      const known = contacts.find((c) => c.phone === p.phone);
      p.beneficiary = known ?? { id: null, name: p.phone, phone: p.phone, method: p.methodExplicit ?? "MOBILE_MONEY", used: false };
      return true;
    }
    if (p.beneficiaryQuery) {
      const queryWords = normalize(p.beneficiaryQuery).split(" ");
      const matches = contacts.filter((c) => {
        const nameWords = normalize(c.name).split(" ");
        return queryWords.every((w) => nameWords.includes(w));
      });
      if (matches.length === 1) {
        p.beneficiary = matches[0];
        return true;
      }
      session.state = "COLLECTING";
      turn.status = "NEEDS_CLARIFICATION";
      if (matches.length === 0) {
        say(turn, "beneficiary.notfound", { query: p.beneficiaryQuery });
        delete p.beneficiaryQuery;
        return false;
      }
      session.state = "CHOOSING";
      say(turn, "ask.beneficiary.which", { query: p.beneficiaryQuery });
      offer(turn, matches.map((c) => [null, { setBeneficiary: c.id, label: `${c.name} (${c.phone})` }]));
      return false;
    }
    session.state = "COLLECTING";
    turn.status = "NEEDS_INFO";
    say(turn, "ask.beneficiary", { amount: formatAmount(p.amount) });
    return false;
  }

  async function advance(turn) {
    const session = turn.session;
    const { intent, params: p } = session.pending;
    turn.intent = intent;
    const lang = session.lang;
    const userId = session.userId;

    switch (intent) {
      case "CHECK_BALANCE": {
        const { balance } = await backend.getBalance(userId);
        p.balance = balance;
        say(turn, "balance.result", { balance: formatAmount(balance) });
        turn.status = "SUCCESS";
        setIdle(session);
        return;
      }

      case "HISTORY": {
        const items = await backend.getHistory(userId, 5);
        if (!items.length) say(turn, "history.empty");
        else {
          say(turn, "history.title");
          for (const tx of items) {
            const label = render(`tx.${tx.type}`, lang);
            const sign = tx.amount > 0 ? "+" : "-";
            const date = tx.date.slice(8, 10) + "/" + tx.date.slice(5, 7);
            sayRaw(turn, `${date} · ${label.text} · ${sign}${formatAmount(Math.abs(tx.amount))}`, label.validated);
          }
        }
        turn.status = "SUCCESS";
        setIdle(session);
        return;
      }

      case "CHECK_FEES": {
        if (p.amountCandidates) return askWhichAmount(turn);
        if (!p.amount) return askAmount(turn, "fees.ask");
        const methods = p.methodExplicit ? [p.methodExplicit] : ["INTERNAL", "MOBILE_MONEY", "OTHER_BANK"];
        for (const method of methods) {
          const { fees, total } = await backend.quoteFees({ amount: p.amount, method });
          const params = { amount: formatAmount(p.amount), method: methodLabel(lang, method), total: formatAmount(total) };
          if (fees === 0) say(turn, "fees.quote.free", params);
          else say(turn, "fees.quote", { ...params, fees: formatAmount(fees) });
        }
        turn.status = "SUCCESS";
        setIdle(session);
        return;
      }

      case "TRANSFER": {
        if (p.amountCandidates) return askWhichAmount(turn);
        if (!p.amount) return askAmount(turn, "ask.amount.transfer");
        if (!checkLimits(turn, p.amount)) {
          delete p.amount;
          return askAmount(turn, "ask.amount.transfer");
        }
        if (!(await resolveBeneficiary(turn))) return;
        const b = p.beneficiary;
        const method = p.methodExplicit ?? b.method;
        p.method = method;
        const { fees, total } = await backend.quoteFees({ amount: p.amount, method });
        Object.assign(p, { fees, total });
        if (!(await ensureFunds(turn, total))) return;
        if (!b.used) say(turn, "beneficiary.new");
        say(turn, "confirm.transfer", {
          amount: formatAmount(p.amount),
          name: b.name,
          phone: b.phone,
          method: methodLabel(lang, method),
          fees: formatAmount(fees),
          total: formatAmount(total)
        });
        offerYesNo(turn);
        session.state = "AWAITING_CONFIRMATION";
        turn.status = "PENDING_CONFIRMATION";
        return;
      }

      case "BUY_AIRTIME": {
        if (p.amountCandidates) return askWhichAmount(turn);
        if (!p.amount) return askAmount(turn, "ask.amount.airtime");
        if (!checkLimits(turn, p.amount)) {
          delete p.amount;
          return askAmount(turn, "ask.amount.airtime");
        }
        if (!p.phone) p.phone = (await backend.getAccount(userId)).phone;
        const { fees, total } = await backend.quoteFees({ amount: p.amount, kind: "AIRTIME" });
        Object.assign(p, { fees, total });
        if (!(await ensureFunds(turn, total))) return;
        say(turn, "confirm.airtime", { amount: formatAmount(p.amount), phone: p.phone });
        offerYesNo(turn);
        session.state = "AWAITING_CONFIRMATION";
        turn.status = "PENDING_CONFIRMATION";
        return;
      }

      case "PAY_BILL": {
        if (!p.biller) {
          session.state = "CHOOSING";
          turn.status = "NEEDS_INFO";
          say(turn, "ask.biller");
          offer(turn, ["ENEO", "CAMWATER", "CANAL"].map((id) => [`biller.${id}`, { setBiller: id }]));
          return;
        }
        const billerLabel = render(`biller.${p.biller}`, lang).text;
        const bill = await backend.getBill({ userId, biller: p.biller });
        if (!bill) {
          say(turn, "bill.none", { biller: billerLabel });
          turn.status = "SUCCESS";
          setIdle(session);
          return;
        }
        const { fees, total } = await backend.quoteFees({ amount: bill.amount, kind: "BILL" });
        Object.assign(p, { amount: bill.amount, fees, total });
        if (!(await ensureFunds(turn, total))) return;
        say(turn, "confirm.bill", {
          biller: billerLabel,
          amount: formatAmount(bill.amount),
          fees: formatAmount(fees),
          total: formatAmount(total)
        });
        offerYesNo(turn);
        session.state = "AWAITING_CONFIRMATION";
        turn.status = "PENDING_CONFIRMATION";
        return;
      }

      case "EXPLAIN_TERM": {
        if (!p.term) {
          session.state = "CHOOSING";
          turn.status = "NEEDS_INFO";
          say(turn, "explain.which");
          offer(
            turn,
            Object.entries(GLOSSARY).map(([id, entry]) => [null, { explain: id, label: entry.label[lang] ?? entry.label.fr }])
          );
          return;
        }
        const e = explain(p.term, lang);
        turn.messages.push({ text: e.text, validated: e.validated, key: `glossary.${p.term}` });
        turn.status = "SUCCESS";
        setIdle(session);
        return;
      }

      default: {
        setIdle(session);
        offerMenu(turn);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Exécution après « oui »
  // -------------------------------------------------------------------------
  async function execute(turn) {
    const session = turn.session;
    const { intent, params: p } = session.pending;
    turn.intent = intent;
    try {
      if (intent === "TRANSFER") {
        const r = await backend.transfer({ userId: session.userId, amount: p.amount, beneficiary: { ...p.beneficiary, method: p.method } });
        say(turn, "transfer.done", { amount: formatAmount(p.amount), name: p.beneficiary.name, ref: r.ref, balance: formatAmount(r.balance) });
        p.ref = r.ref;
      } else if (intent === "BUY_AIRTIME") {
        const r = await backend.buyAirtime({ userId: session.userId, amount: p.amount, phone: p.phone });
        say(turn, "airtime.done", { amount: formatAmount(p.amount), phone: p.phone, ref: r.ref, balance: formatAmount(r.balance) });
        p.ref = r.ref;
      } else if (intent === "PAY_BILL") {
        const r = await backend.payBill({ userId: session.userId, biller: p.biller });
        say(turn, "bill.done", {
          biller: render(`biller.${p.biller}`, session.lang).text,
          amount: formatAmount(r.amount),
          ref: r.ref,
          balance: formatAmount(r.balance)
        });
        p.ref = r.ref;
      }
      turn.status = "SUCCESS";
    } catch (error) {
      if (error instanceof BackendError && error.code === "INSUFFICIENT_FUNDS") {
        say(turn, "insufficient", { balance: formatAmount(error.details.balance), total: formatAmount(error.details.total) });
      } else {
        say(turn, "error.backend");
      }
      turn.status = "FAILED";
      turn.errors.push(error.code ?? error.message);
    }
    setIdle(session);
  }

  // -------------------------------------------------------------------------
  // Point d'entrée
  // -------------------------------------------------------------------------
  function getSession(id, { userId, lang, channel }) {
    let session = sessions.get(id);
    if (!session) {
      session = {
        id,
        userId: userId ?? "demo",
        lang: LANGS.includes(lang) ? lang : defaultLang,
        state: "IDLE",
        pending: null,
        options: [],
        channel,
        createdAt: Date.now()
      };
      sessions.set(id, session);
    }
    session.channel = channel;
    session.updatedAt = Date.now();
    return session;
  }

  function startIntent(session, intent) {
    session.pending = { intent, params: {} };
    session.state = "COLLECTING";
  }

  async function handleCommand(turn, cmd) {
    const session = turn.session;
    if (cmd.lang) {
      session.lang = cmd.lang;
      say(turn, "lang.changed");
      if (session.pending) return advance(turn);
      return offerMenu(turn);
    }
    if (cmd.intent) {
      const carried = cmd.keep ? session.pending?.params : null; // montant déjà donné
      startIntent(session, cmd.intent);
      if (carried) Object.assign(session.pending.params, carried);
      return advance(turn);
    }
    if (!session.pending) return offerMenu(turn);
    const p = session.pending.params;
    if ("confirm" in cmd) {
      if (cmd.confirm) return execute(turn);
      turn.intent = session.pending.intent;
      say(turn, "cancelled");
      turn.status = "CANCELLED";
      return setIdle(session);
    }
    if (cmd.setAmount) {
      p.amount = cmd.setAmount;
      delete p.amountCandidates;
    }
    if (cmd.setBeneficiary) {
      const contacts = await backend.listBeneficiaries(session.userId);
      p.beneficiary = contacts.find((c) => c.id === cmd.setBeneficiary);
      delete p.beneficiaryQuery;
    }
    if (cmd.setBiller) p.biller = cmd.setBiller;
    if (cmd.explain) p.term = cmd.explain;
    return advance(turn);
  }

  async function handleText(turn, analysis, langChanged) {
    const session = turn.session;
    const pending = session.pending;

    // Simple changement de langue : on le confirme et on REPREND là où on en était.
    if (langChanged && (!analysis.intent || analysis.intent === "CHANGE_LANGUAGE") && !hasEntities(analysis)) {
      say(turn, "lang.changed");
      if (pending) return advance(turn);
      return offerMenu(turn);
    }

    const newIntent = analysis.intent && !["CHANGE_LANGUAGE"].includes(analysis.intent) ? analysis.intent : null;

    if (pending && newIntent === "MENU") {
      setIdle(session);
      return offerMenu(turn);
    }

    if (pending && session.state === "AWAITING_CONFIRMATION") {
      if (analysis.isYes && !hasEntities(analysis)) return execute(turn);
      if (hasEntities(analysis) && (!newIntent || newIntent === pending.intent)) {
        // Correction avant exécution : « a'a, dubu uku » / « non, plutôt 3000 »
        await mergeEntities(session, analysis);
        say(turn, "corrected");
        session.state = "COLLECTING";
        return advance(turn);
      }
      if (analysis.isNo) return handleCommand(turn, { confirm: false });
      if (newIntent && newIntent !== pending.intent) {
        startIntent(session, newIntent);
        await mergeEntities(session, analysis);
        return advance(turn);
      }
      return advance(turn); // repose la question de confirmation
    }

    if (pending && (session.state === "COLLECTING" || session.state === "CHOOSING")) {
      if (analysis.isNo && !hasEntities(analysis)) return handleCommand(turn, { confirm: false });
      if (newIntent && newIntent !== pending.intent) {
        if (pending.intent === null) pending.intent = newIntent; // « dubu biyar » puis « aika zuwa Amina »
        else startIntent(session, newIntent);
      }
      await mergeEntities(session, analysis);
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
        session.state = "CHOOSING";
        turn.status = "NEEDS_CLARIFICATION";
        say(turn, "amount.alone", { amount: formatAmount(amount) });
        offer(turn, [
          ["opt.transfer", { intent: "TRANSFER", keep: true }],
          ["opt.airtime", { intent: "BUY_AIRTIME", keep: true }],
          ["opt.fees", { intent: "CHECK_FEES", keep: true }]
        ]);
        return;
      }
      startIntent(session, "TRANSFER"); // un numéro/nom seul : très probablement un envoi
      await mergeEntities(session, analysis);
      return advance(turn);
    }
    startIntent(session, newIntent);
    await mergeEntities(session, analysis);
    return advance(turn);
  }

  function publicParams(session, turnIntent) {
    const p = session.pending?.params ?? session.lastParams ?? {};
    const out = {};
    if (p.amount !== undefined) out.amount = p.amount;
    if (p.amountCandidates) out.amount_candidates = p.amountCandidates;
    if (p.beneficiary) out.beneficiary = { name: p.beneficiary.name, phone: p.beneficiary.phone };
    else if (p.beneficiaryQuery) out.beneficiary_query = p.beneficiaryQuery;
    if (p.phone && turnIntent === "BUY_AIRTIME") out.phone = p.phone;
    if (p.method ?? p.methodExplicit) out.method = p.method ?? p.methodExplicit;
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
   * @param {{session_id: string, text: string, channel?: string, lang?: string, user_id?: string}} input
   */
  async function handle(input) {
    const t0 = performance.now();
    const channel = input.channel ?? "web";
    const sessionId = input.session_id ?? randomUUID();
    const session = getSession(sessionId, { userId: input.user_id, lang: input.lang, channel });
    const text = String(input.text ?? "").slice(0, 500);
    const turn = newTurn(session);
    session.lastParams = null;
    let loggedInput = text;
    let analysis = null;

    try {
      // 0) Sécurité : un code PIN tapé par erreur n'est ni traité ni journalisé.
      if (PIN_RE.test(text) && PIN_DIGITS_RE.test(text)) {
        loggedInput = text.replace(/\d/gu, "•");
        say(turn, "security.pin");
        turn.status = "BLOCKED";
        turn.intent = "SECURITY_WARNING";
        setIdle(session);
      } else if (/^\s*$|^[*#][\d*#]+$/u.test(text)) {
        // 1) Code USSD (*123#) ou message vide : menu principal
        session.options = [];
        setIdle(session);
        offerMenu(turn);
      } else {
        // 2) Choix d'une option numérotée (USSD, GAB, boutons…)
        const choice = session.options.find((o) => o.key === text.trim());
        session.options = [];
        if (choice) {
          await handleCommand(turn, choice.value);
        } else {
          // 3) Texte libre
          analysis = understand(text);
          let langChanged = false;
          const target =
            analysis.langSwitch ??
            (analysis.lang.confident && !analysis.isYes && !analysis.isNo ? analysis.lang.detected : null);
          if (target && target !== session.lang) {
            session.lang = target;
            langChanged = true;
          }
          await handleText(turn, analysis, langChanged);
        }
      }
    } catch (error) {
      turn.messages = [];
      turn.options = [];
      say(turn, "error.backend");
      turn.status = "FAILED";
      turn.errors.push(error.code ?? error.message);
      setIdle(session);
    }

    session.options = turn.options;
    const intent = turn.intent ?? session.pending?.intent ?? analysis?.intent ?? null;
    const visible = turn.messages.filter((m) => !m.hidden);
    const unvalidated = [...new Set(turn.messages.filter((m) => !m.validated).map((m) => m.key))];

    const response = {
      session_id: session.id,
      channel,
      lang: session.lang,
      intent,
      params: publicParams(session, intent),
      state: session.state,
      status: turn.status,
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
      errors: turn.errors,
      duration_ms: 0,
      trace_id: randomUUID()
    };
    response.rendered = formatForChannel(response, channel);
    response.duration_ms = Math.round((performance.now() - t0) * 10) / 10;

    traces.unshift({
      id: response.trace_id,
      at: new Date().toISOString(),
      team,
      channel,
      lang: session.lang,
      session_id: session.id,
      input: loggedInput,
      intent: response.intent,
      params: response.params,
      reply: response.reply,
      status: response.status,
      duration_ms: response.duration_ms,
      errors: response.errors,
      validation: response.validation
    });
    if (traces.length > maxTraces) traces.length = maxTraces;
    return response;
  }

  return {
    handle,
    traces: () => traces,
    session: (id) => sessions.get(id),
    resetSession: (id) => sessions.delete(id)
  };
}
