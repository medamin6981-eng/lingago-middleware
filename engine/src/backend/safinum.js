// Connecteur vers le backend financier simulé SAFINUM.
//
// 🚧 À COMPLÉTER dès réception de la documentation (mardi 24/11).
// Il doit exposer EXACTEMENT la même interface que backend/mock.js :
// le reste du moteur ne change pas.
//
// Lancement : SAFINUM_BASE_URL=https://... SAFINUM_TOKEN=... BACKEND=safinum npm start

import { BackendError } from "./mock.js";

export function createSafinumBackend({
  baseUrl = process.env.SAFINUM_BASE_URL,
  token = process.env.SAFINUM_TOKEN,
  timeoutMs = 8000
} = {}) {
  if (!baseUrl) throw new Error("SAFINUM_BASE_URL manquant");

  async function call(method, path, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(new URL(path, baseUrl), {
        method,
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {})
        },
        body: body ? JSON.stringify(body) : undefined
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        // TODO : adapter aux codes d'erreur réels de SAFINUM.
        const code = /insufficient|insuffisant/iu.test(JSON.stringify(data)) ? "INSUFFICIENT_FUNDS" : "UNAVAILABLE";
        throw new BackendError(code, data?.message ?? `HTTP ${response.status}`, data);
      }
      return data;
    } catch (error) {
      if (error instanceof BackendError) throw error;
      throw new BackendError("UNAVAILABLE", error.message);
    } finally {
      clearTimeout(timer);
    }
  }

  const todo = (name) => () => {
    throw new BackendError("UNAVAILABLE", `${name} : connecteur SAFINUM pas encore implémenté`);
  };

  return {
    name: "safinum",
    limits: { min: 100, max: 500000 }, // TODO : valeurs réelles
    call, // exposé pour les essais pendant l'intégration
    getAccount: todo("getAccount"),
    getBalance: todo("getBalance"),
    getHistory: todo("getHistory"),
    listBeneficiaries: todo("listBeneficiaries"),
    quoteFees: todo("quoteFees"),
    transfer: todo("transfer"),
    buyAirtime: todo("buyAirtime"),
    getBill: todo("getBill"),
    payBill: todo("payBill")
  };
}
