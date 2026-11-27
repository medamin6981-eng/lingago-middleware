// Faux backend, en mémoire, qui imite l'API bancaire SAFINUM
// (mêmes règles : transaction en attente, confirmation séparée, grille de frais,
// codes d'erreur). Sert aux tests et à la démo hors ligne.

import { BackendError, normalizePhone, FEE_RULES, LIMITS } from "./common.js";

export { BackendError } from "./common.js";

let txCounter = 1000;

export function createMockBackend() {
  const accounts = new Map(
    [
      { phone: "237690000001", holder: "Moussa Abdoulaye", balance: 125000 },
      { phone: "237690000002", holder: "Hadiza Oumarou", balance: 1500 },
      { phone: "237677123456", holder: "Amina Bello", balance: 40000 },
      { phone: "237699887766", holder: "Amina Diallo", balance: 22000 },
      { phone: "237655443322", holder: "Jean Mbarga", balance: 60000 },
      { phone: "237670112233", holder: "Ibrahim Sali", balance: 18000 }
    ].map((a) => [a.phone, { currency: "XAF", ...a }])
  );
  // Raccourcis pour la console et la page de démo.
  const aliases = { demo: "237690000001", pauvre: "237690000002" };
  // « demo#web » : même compte, conversation séparée (page de démo).
  const resolve = (id) => {
    const base = String(id).split("#")[0];
    return normalizePhone(aliases[base] ?? base);
  };

  const transactions = [
    { id: "TRX-0991", type: "transfer", from: "237670112233", to: "237690000001", amount: 25000, fees: 150, status: "confirmed", date: "2026-11-21" },
    { id: "TRX-0984", type: "bill", from: "237690000001", to: "ENEO", amount: 18450, fees: 100, status: "confirmed", date: "2026-11-19" },
    { id: "TRX-0970", type: "airtime", from: "237690000001", to: "237690000001", amount: 2000, fees: 0, status: "confirmed", date: "2026-11-15" },
    { id: "TRX-0888", type: "transfer", from: "237690000001", to: "237677123456", amount: 10000, fees: 150, status: "confirmed", date: "2026-10-28" }
  ];

  const account = (id) => {
    const found = accounts.get(resolve(id));
    if (!found) throw new BackendError("UNKNOWN_ACCOUNT", "Compte introuvable");
    return found;
  };
  const nameOf = (phone) => accounts.get(phone)?.holder ?? phone;
  const findTx = (id) => {
    const tx = transactions.find((t) => t.id === id);
    if (!tx) throw new BackendError("TX_NOT_FOUND", "Transaction introuvable");
    return tx;
  };
  const checkAmount = (amount) => {
    if (!Number.isInteger(amount) || amount <= 0) throw new BackendError("INVALID_AMOUNT", "Montant invalide");
    if (amount > LIMITS.max) throw new BackendError("LIMIT_EXCEEDED", "Plafond dépassé");
  };
  const publicTx = (tx) => ({ ...tx, total: tx.amount + tx.fees, to_name: nameOf(tx.to) });

  return {
    name: "mock",
    limits: LIMITS,

    async getAccount(id) {
      const { phone, holder, balance, currency } = account(id);
      return { phone, holder, balance, currency };
    },

    async getHistory(id, limit = 5) {
      const phone = account(id).phone;
      return transactions
        .map((t, i) => ({ t, i }))
        .filter(({ t }) => t.from === phone || t.to === phone)
        .sort((a, b) => b.t.date.localeCompare(a.t.date) || b.i - a.i) // plus récentes d'abord
        .map(({ t }) => t)
        .slice(0, limit)
        .map((t) => ({
          id: t.id,
          date: t.date,
          kind: t.type,
          direction: t.from === phone ? "out" : "in",
          amount: t.amount,
          counterparty: t.from === phone ? nameOf(t.to) : nameOf(t.from),
          to: t.to,
          at: t.at,
          biller: t.type === "bill" ? t.to : undefined,
          operator: t.operator,
          status: t.status
        }));
    },

    async findBeneficiaries({ query, phone }) {
      if (phone) {
        const n = normalizePhone(phone);
        return accounts.has(n) ? [{ name: nameOf(n), phone: n }] : [];
      }
      const words = String(query ?? "").toLowerCase().split(/\s+/u).filter(Boolean);
      return [...accounts.values()]
        .filter((a) => words.every((w) => a.holder.toLowerCase().split(" ").includes(w)))
        .map((a) => ({ name: a.holder, phone: a.phone }));
    },

    async quoteFees({ kind = "transfer", amount }) {
      checkAmount(amount);
      const fees = FEE_RULES[kind](amount);
      return { fees, total: amount + fees };
    },

    async createTransaction({ from, kind, amount, to, biller, operator }) {
      checkAmount(amount);
      const source = account(from).phone;
      let target = to;
      if (kind === "transfer") {
        target = normalizePhone(to);
        if (!accounts.has(target)) throw new BackendError("UNKNOWN_BENEFICIARY", "Bénéficiaire introuvable");
      }
      if (kind === "bill") {
        if (!["ENEO", "CAMWATER", "CANAL", "CAMTEL"].includes(biller)) throw new BackendError("UNKNOWN_BILLER", "Facturier inconnu");
        target = biller;
      }
      if (kind === "airtime") target = normalizePhone(to ?? source);
      const tx = {
        id: `TRX-${(txCounter += 1)}`,
        type: kind,
        from: source,
        to: target,
        operator,
        amount,
        fees: FEE_RULES[kind](amount),
        status: "pending",
        date: new Date().toISOString().slice(0, 10),
        at: new Date().toISOString()
      };
      transactions.push(tx);
      return publicTx(tx);
    },

    async updateTransaction(id, { amount, to }) {
      const tx = findTx(id);
      if (tx.status !== "pending") throw new BackendError("TX_NOT_PENDING", "Transaction plus en attente");
      if (amount !== undefined) {
        checkAmount(amount);
        tx.amount = amount;
        tx.fees = FEE_RULES[tx.type](amount);
      }
      if (to !== undefined) {
        const target = normalizePhone(to);
        if (!accounts.has(target)) throw new BackendError("UNKNOWN_BENEFICIARY", "Bénéficiaire introuvable");
        tx.to = target;
      }
      return publicTx(tx);
    },

    async confirmTransaction(id) {
      const tx = findTx(id);
      if (tx.status !== "pending") throw new BackendError("TX_NOT_PENDING", "Transaction plus en attente");
      const src = account(tx.from);
      const total = tx.amount + tx.fees;
      if (total > src.balance) {
        throw new BackendError("INSUFFICIENT_FUNDS", "Solde insuffisant", { balance: src.balance, total });
      }
      src.balance -= total;
      if (tx.type === "transfer") account(tx.to).balance += tx.amount;
      tx.status = "confirmed";
      return { ...publicTx(tx), balance: src.balance };
    },

    async cancelTransaction(id) {
      const tx = findTx(id);
      if (tx.status !== "pending") throw new BackendError("TX_NOT_PENDING", "Transaction plus en attente");
      tx.status = "cancelled";
      return publicTx(tx);
    }
  };
}
