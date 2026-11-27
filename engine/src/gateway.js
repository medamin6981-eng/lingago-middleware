// Adaptateur « passerelle SAFINUM » : traduit le contrat officiel
// (docs : https://safinum.cm/sandbox/docs) vers notre moteur, et retour.
//
// Reçu :  { trace_id, team_id, channel, session_id, phone, language,
//           input: { type, text, ussd_text }, constraints: { max_chars, charset, mode, timeout_ms },
//           bank_api: { base_url } }
// Rendu : { response: { text, end_session, options },
//           interpretation: { intent, parameters, language },
//           transaction: { id, status } }

import { handleUiTranslation } from "./ui/translate.js";

const LANG_IN = { fr: "fr", hau: "ha", ha: "ha", en: "en", eng: "en" }; // codes du bac à sable → codes internes
const LANG_OUT = { ha: process.env.LANG_CODE_HA ?? "hau", fr: "fr", en: "en" };

// Garde les derniers messages reçus, pour découvrir les formats non documentés.
export const gatewayLog = [];

/** Contrat de la passerelle → appel du moteur → contrat de la passerelle. */
export async function handleGatewayTurn(engine, payload) {
  gatewayLog.unshift({ at: new Date().toISOString(), payload });
  if (gatewayLog.length > 50) gatewayLog.length = 50;

  // Mobile et web : traduction des écrans de l'application (pas de conversation).
  if (payload.type === "ui_translation" || (payload.strings && typeof payload.strings === "object")) {
    // Langue non annoncée : on reprend celle que ce numéro a choisie sur l'USSD.
    const remembered = payload.language == null ? engine?.preferredLang?.(payload.phone) : null;
    const effective = remembered ? { ...payload, language: LANG_OUT[remembered] } : payload;
    const { body, stats } = handleUiTranslation(effective);
    if (remembered) stats.remembered = remembered;
    return { body, ui: stats };
  }

  const channel = payload.channel ?? "web";
  const input = payload.input ?? {};
  const text = typeof input.text === "string" ? input.text : typeof input === "string" ? input : "";
  // Marge de 300 ms sous le délai du canal pour sérialiser et répondre.
  const timeout = payload.constraints?.timeout_ms ? Math.max(500, payload.constraints.timeout_ms - 300) : undefined;

  const r = await engine.handle({
    text,
    channel,
    user_id: payload.phone ?? payload.session_id,
    session_id: payload.session_id,
    lang: LANG_IN[payload.language] ?? null, // null = détection par notre couche
    trace_id: payload.trace_id,
    timeout_ms: timeout,
    bank_base_url: payload.bank_api?.base_url
  });

  const isUssd = channel === "ussd";
  return {
    body: {
      response: {
        // USSD : le texte contient déjà le menu numéroté, en GSM-7, ≤ 182 septets.
        text: isUssd ? r.rendered.text : [r.reply, ...r.options.map((o) => `${o.key}. ${o.label}`)].join("\n"),
        end_session: isUssd ? r.rendered.end_session : false,
        options: isUssd ? [] : r.options.map((o) => ({ key: o.key, label: o.label }))
      },
      interpretation: {
        intent: r.declared_intent,
        parameters: r.params,
        language: LANG_OUT[r.lang] ?? r.lang
      },
      transaction: r.transaction?.id ? { id: r.transaction.id, status: r.transaction.status } : { id: null, status: "none" }
    },
    engine: r
  };
}
