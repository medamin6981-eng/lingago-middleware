// Contexte d'un tour de dialogue, accessible partout sans le passer en paramètre.
//
// Sert surtout au connecteur SAFINUM : chaque appel bancaire d'un tour doit
// porter le X-Trace-Id reçu de la passerelle (sinon le jury voit NO_BANK_CALL),
// et respecter le délai du canal (3 s en USSD, appels bancaires compris).

import { AsyncLocalStorage } from "node:async_hooks";

const storage = new AsyncLocalStorage();

/** Exécute fn() dans un contexte de tour. */
export function runTurn(context, fn) {
  return storage.run({ bankCalls: [], ...context }, fn);
}

/** Contexte du tour en cours (ou objet vide hors tour). */
export function turnContext() {
  return storage.getStore() ?? { bankCalls: [] };
}
