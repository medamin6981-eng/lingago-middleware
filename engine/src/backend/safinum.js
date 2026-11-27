// Connecteur vers l'API bancaire simulée SAFINUM (https://safinum.cm/api/v1).
//
// Règles de la documentation officielle, respectées ici :
//   • chaque appel porte X-Team-Key ET le X-Trace-Id du tour (sinon NO_BANK_CALL) ;
//   • POST /transactions crée une opération EN ATTENTE, rien n'est débité ;
//   • POST /transactions/{id}/confirm est le seul endroit où l'argent bouge ;
//   • le délai du canal (3 s en USSD) comprend nos appels bancaires.
//
// ⚠ Les noms de champs des réponses ne sont pas tous documentés : la lecture est
//   volontairement tolérante (plusieurs noms possibles). Lancer `npm run probe`
//   pour voir les réponses réelles et ajuster si besoin.
//
// Variables : SAFINUM_TEAM_KEY (obligatoire), SAFINUM_BANK_URL (facultatif)

import { BackendError, normalizePhone, LIMITS } from "./common.js";
import { turnContext } from "../context.js";

const DEFAULT_BASE = "https://safinum.cm/api/v1";

const HTTP_CODES = { 401: "UNAUTHORIZED", 404: "TX_NOT_FOUND", 409: "TX_NOT_PENDING", 422: "INVALID_REQUEST" };

const first = (...values) => values.find((v) => v !== undefined && v !== null && v !== "");
const unwrap = (body) => (body && typeof body === "object" && "data" in body && !Array.isArray(body) ? body.data : body);
const asList = (body) => {
  const b = unwrap(body);
  if (Array.isArray(b)) return b;
  return first(b?.items, b?.transactions, b?.beneficiaries, b?.results, b?.billers) ?? [];
};

function mapTx(raw) {
  const t = unwrap(raw) ?? {};
  const amount = Number(first(t.amount, t.montant, 0));
  const fees = Number(first(t.fees, t.fee, t.frais, t.charges, 0));
  return {
    id: first(t.id, t.transaction_id, t.reference, t.ref),
    status: first(t.status, t.state, "pending"),
    kind: first(t.type, t.kind),
    from: t.from,
    to: first(t.to?.phone, t.to),
    to_name: first(t.to_name, t.beneficiary_name, t.beneficiary?.name, t.to?.name, t.counterparty?.name),
    amount,
    fees,
    total: Number(first(t.total, amount + fees)),
    balance: first(t.balance, t.balance_after, t.new_balance, t.account?.balance),
    raw: t
  };
}

export function createSafinumBackend({
  teamKey = process.env.SAFINUM_TEAM_KEY,
  baseUrl = process.env.SAFINUM_BANK_URL
} = {}) {
  if (!teamKey) throw new Error("SAFINUM_TEAM_KEY manquant (voir engine/.env.example)");

  async function call(method, path, body) {
    const ctx = turnContext();
    const base = String(first(ctx.bankBaseUrl, baseUrl, DEFAULT_BASE)).replace(/\/+$/u, "");
    const url = `${base}/${path.replace(/^\/+/u, "")}`;
    // Le délai du canal est partagé par tous nos appels du tour.
    const remaining = ctx.deadline ? ctx.deadline - Date.now() - 200 : 4000;
    const timeout = Math.max(300, Math.min(4000, remaining));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const t0 = Date.now();
    let status = 0;
    let data = null;
    try {
      const response = await fetch(url, {
        method,
        signal: controller.signal,
        headers: {
          "X-Team-Key": teamKey,
          ...(ctx.traceId ? { "X-Trace-Id": ctx.traceId } : {}),
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {})
        },
        body: body ? JSON.stringify(body) : undefined
      });
      status = response.status;
      data = await response.json().catch(() => null);
      if (!response.ok) {
        const err = data?.error;
        const code = first(err?.code, data?.code, typeof err === "string" ? err : undefined, HTTP_CODES[status], "UNAVAILABLE");
        throw new BackendError(code, first(err?.message, data?.message, `HTTP ${status}`), {
          candidates: first(err?.candidates, data?.candidates),
          ...(err?.details ?? data?.details ?? {})
        });
      }
      return data;
    } catch (error) {
      if (error instanceof BackendError) throw error;
      if (error.name === "AbortError") throw new BackendError("TIMEOUT", `Délai dépassé (${timeout} ms) sur ${path}`);
      throw new BackendError("UNAVAILABLE", error.message);
    } finally {
      clearTimeout(timer);
      ctx.bankCalls?.push({ method, path, status, ms: Date.now() - t0 });
      if (process.env.DEBUG_BANK) console.log(`[banque] ${method} ${path} → ${status} (${Date.now() - t0} ms)`, JSON.stringify(data)?.slice(0, 400));
    }
  }

  return {
    name: "safinum",
    limits: LIMITS,
    call, // exposé pour scripts/probe-safinum.js

    async getAccount(phone) {
      const n = normalizePhone(phone);
      const a = unwrap(await call("GET", `accounts/${n}`)) ?? {};
      return {
        phone: first(a.phone, n),
        holder: first(a.holder, a.name, a.account_holder, a.full_name, a.owner),
        balance: Number(first(a.balance, a.available_balance, a.solde)),
        currency: first(a.currency, "XAF")
      };
    },

    async getHistory(phone, limit = 5) {
      const n = normalizePhone(phone);
      const list = asList(await call("GET", `accounts/${n}/transactions?limit=${Math.min(50, limit)}`));
      return list.slice(0, limit).map((raw) => {
        const t = mapTx(raw);
        const out = first(raw.direction, normalizePhone(t.from) === n ? "out" : "in");
        return {
          id: t.id,
          date: String(first(raw.created_at, raw.date, raw.timestamp, raw.executed_at, "")).slice(0, 10),
          kind: t.kind,
          direction: out === "debit" ? "out" : out === "credit" ? "in" : out,
          amount: Math.abs(t.amount),
          counterparty: first(raw.counterparty_name, raw.counterparty?.name, out === "out" ? t.to_name ?? t.to : raw.from_name ?? t.from),
          to: t.to,
          at: first(raw.created_at, raw.timestamp, raw.updated_at),
          biller: first(raw.biller, raw.biller_code),
          operator: raw.operator,
          status: t.status
        };
      });
    },

    async findBeneficiaries({ query, phone }) {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (phone) params.set("phone", normalizePhone(phone));
      const list = asList(await call("GET", `beneficiaries?${params}`));
      return list.map((b) => ({
        name: first(b.name, b.holder, b.full_name, b.account_holder),
        phone: normalizePhone(first(b.phone, b.msisdn, b.number, b.account))
      }));
    },

    async quoteFees({ kind = "transfer", amount }) {
      const f = unwrap(await call("GET", `fees?type=${encodeURIComponent(kind)}&amount=${amount}`)) ?? {};
      const fees = Number(first(f.fees, f.fee, f.frais, 0));
      return { fees, total: Number(first(f.total, amount + fees)) };
    },

    async createTransaction({ from, kind, amount, to, biller, operator }) {
      const body = { type: kind, from: normalizePhone(from), amount };
      if (kind === "transfer") body.to = normalizePhone(to);
      // Doc : l'opérateur est déduit du préfixe de « to » ; un operator contradictoire est refusé.
      if (kind === "airtime") body.to = normalizePhone(to ?? from);
      if (kind === "bill") body.biller = biller;
      return mapTx(await call("POST", "transactions", body));
    },

    async updateTransaction(id, { amount, to }) {
      const body = {};
      if (amount !== undefined) body.amount = amount;
      if (to !== undefined) body.to = normalizePhone(to);
      return mapTx(await call("POST", `transactions/${encodeURIComponent(id)}/update`, body));
    },

    async confirmTransaction(id) {
      return mapTx(await call("POST", `transactions/${encodeURIComponent(id)}/confirm`));
    },

    async cancelTransaction(id) {
      return mapTx(await call("POST", `transactions/${encodeURIComponent(id)}/cancel`));
    }
  };
}
