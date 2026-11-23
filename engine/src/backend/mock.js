// Faux backend financier, en mémoire, pour travailler AVANT de recevoir
// l'environnement SAFINUM. Même interface que backend/safinum.js :
// le moteur ne voit pas la différence.
//
// Toutes les valeurs sont des entiers en FCFA.

export class BackendError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.code = code; // INSUFFICIENT_FUNDS | LIMIT | NOT_FOUND | UNAVAILABLE
    this.details = details;
  }
}

const FEES = {
  INTERNAL: () => 0,
  MOBILE_MONEY: (amount) => Math.min(2500, Math.max(100, Math.round(amount * 0.01))),
  OTHER_BANK: () => 500,
  AIRTIME: () => 0,
  BILL: () => 100
};

let refCounter = 1000;
const newRef = (prefix) => `${prefix}-${new Date().getFullYear()}-${(refCounter += 1)}`;

export function createMockBackend() {
  const accounts = new Map([
    ["demo", { id: "demo", holder: "Moussa Abdoulaye", phone: "690000001", balance: 125000 }],
    ["pauvre", { id: "pauvre", holder: "Hadiza Oumarou", phone: "690000002", balance: 1500 }]
  ]);

  const beneficiaries = [
    { id: "b1", name: "Amina Bello", phone: "677123456", method: "MOBILE_MONEY", used: true },
    { id: "b2", name: "Amina Diallo", phone: "699887766", method: "INTERNAL", used: true },
    { id: "b3", name: "Jean Mbarga", phone: "655443322", method: "OTHER_BANK", used: true },
    { id: "b4", name: "Ibrahim Sali", phone: "670112233", method: "MOBILE_MONEY", used: true }
  ];

  const history = new Map([
    [
      "demo",
      [
        { date: "2026-11-21", type: "TRANSFER_IN", amount: 25000, counterparty: "Ibrahim Sali", ref: "TX-2026-0991" },
        { date: "2026-11-19", type: "BILL", amount: -18450, counterparty: "ENEO", ref: "TX-2026-0984" },
        { date: "2026-11-15", type: "MERCHANT", amount: -7500, counterparty: "Boutique Garoua", ref: "TX-2026-0970" },
        { date: "2026-11-01", type: "SALARY", amount: 150000, counterparty: "Employeur", ref: "TX-2026-0901" },
        { date: "2026-10-28", type: "TRANSFER_OUT", amount: -10000, counterparty: "Amina Bello", ref: "TX-2026-0888" }
      ]
    ],
    ["pauvre", []]
  ]);

  const bills = new Map([
    ["demo:ENEO", { amount: 18450, period: "2026-11" }],
    ["demo:CAMWATER", { amount: 7200, period: "2026-11" }],
    ["pauvre:ENEO", { amount: 9800, period: "2026-11" }]
  ]);

  const account = (userId) => {
    const found = accounts.get(userId);
    if (!found) throw new BackendError("NOT_FOUND", `Compte inconnu : ${userId}`);
    return found;
  };

  function debit(userId, total, entry) {
    const acc = account(userId);
    if (total > acc.balance) {
      throw new BackendError("INSUFFICIENT_FUNDS", "Solde insuffisant", { balance: acc.balance, total });
    }
    acc.balance -= total;
    const ref = newRef("TX");
    history.get(userId)?.unshift({ date: new Date().toISOString().slice(0, 10), ref, ...entry });
    return { ref, balance: acc.balance };
  }

  return {
    name: "mock",
    limits: { min: 100, max: 500000 },

    async getAccount(userId) {
      const { holder, phone, balance } = account(userId);
      return { id: userId, holder, phone, balance };
    },
    async getBalance(userId) {
      return { balance: account(userId).balance };
    },
    async getHistory(userId, limit = 5) {
      account(userId);
      return (history.get(userId) ?? []).slice(0, limit);
    },
    async listBeneficiaries(userId) {
      account(userId);
      return beneficiaries.map((b) => ({ ...b }));
    },
    async quoteFees({ amount, kind = "TRANSFER", method = "MOBILE_MONEY" }) {
      const rule = kind === "TRANSFER" ? FEES[method] : FEES[kind];
      const fees = rule ? rule(amount) : 0;
      return { fees, total: amount + fees };
    },
    async transfer({ userId, amount, beneficiary }) {
      const { fees, total } = await this.quoteFees({ amount, method: beneficiary.method });
      const result = debit(userId, total, { type: "TRANSFER_OUT", amount: -total, counterparty: beneficiary.name });
      return { ...result, fees, total };
    },
    async buyAirtime({ userId, amount, phone }) {
      const { fees, total } = await this.quoteFees({ amount, kind: "AIRTIME" });
      const result = debit(userId, total, { type: "AIRTIME", amount: -total, counterparty: phone });
      return { ...result, fees, total };
    },
    async getBill({ userId, biller }) {
      account(userId);
      return bills.get(`${userId}:${biller}`) ?? null;
    },
    async payBill({ userId, biller }) {
      const bill = bills.get(`${userId}:${biller}`);
      if (!bill) throw new BackendError("NOT_FOUND", "Aucune facture");
      const { fees, total } = await this.quoteFees({ amount: bill.amount, kind: "BILL" });
      const result = debit(userId, total, { type: "BILL", amount: -total, counterparty: biller });
      bills.delete(`${userId}:${biller}`);
      return { ...result, amount: bill.amount, fees, total };
    }
  };
}
