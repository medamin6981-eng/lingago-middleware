// Phrases de réponse du moteur, en français et en haoussa.
//
// RÈGLE D'OR : le moteur ne rédige JAMAIS de phrase libre. Il ne fait que
// remplir ces modèles avec des valeurs déjà vérifiées (montants, noms,
// numéros). Une erreur de sens = « défaut majeur » pour le jury.
//
// haValidated: true  → phrase reprise du lexique validé en présélection
//                       ou relue par le linguiste.
// haValidated: false → PROPOSITION à faire relire (npm run corpus → CSV).
//
// ⚠ Question pour le linguiste : le moteur tutoie au masculin (« ka »).
//   Faut-il une forme neutre/polie, ou détecter « ki » (féminin) ?

import { TEMPLATES_EN } from "./templates.en.js";

export const TEMPLATES = {
  // --- Menu -------------------------------------------------------------
  "menu.title": { fr: "Que voulez-vous faire ?", ha: "Me kake so ka yi?", haValidated: false },
  "opt.balance": { fr: "Mon solde", ha: "Duba ma'aunin asusu", haValidated: false },
  "opt.transfer": { fr: "Envoyer de l'argent", ha: "Aika kuɗi", haValidated: true },
  "opt.fees": { fr: "Frais d'envoi", ha: "Duba kuɗin sabis", haValidated: true },
  "opt.history": { fr: "Historique", ha: "Tarihin ma'amaloli", haValidated: false },
  "opt.airtime": { fr: "Acheter du crédit", ha: "Sayi katin waya", haValidated: false },
  "opt.bill": { fr: "Payer une facture", ha: "Biya bil", haValidated: false },
  "opt.glossary": { fr: "Expliquer un mot", ha: "Bayanin kalmomi", haValidated: false },
  "opt.menu": { fr: "Menu", ha: "Menu", haValidated: false },
  "opt.retry": { fr: "Réessayer (autre montant)", ha: "Sake gwadawa (wani adadi)", haValidated: false },
  "last.failed.insufficient": {
    fr: "Votre dernière opération n'a pas été faite : solde insuffisant ({balance} disponible, {total} demandé).",
    ha: "Ma'amalarka ta ƙarshe ba ta yi nasara ba: kuɗin asusu bai isa ba (kana da {balance}, ana buƙatar {total}).",
    haValidated: false
  },
  "last.failed.limit": {
    fr: "Votre dernière opération n'a pas été faite : le montant dépassait le plafond de {max}.",
    ha: "Ma'amalarka ta ƙarshe ba ta yi nasara ba: adadin ya wuce iyakar {max}.",
    haValidated: false
  },
  "last.failed": { fr: "Votre dernière opération n'a pas abouti.", ha: "Ma'amalarka ta ƙarshe ba ta yi nasara ba.", haValidated: false },
  "opt.more": { fr: "Suite", ha: "Gaba", haValidated: false },
  "opt.language": { fr: "Harshe/Langue/Language", ha: "Harshe/Langue/Language", haValidated: false },
  "lang.choose": { fr: "Zaɓi harshe / Langue / Language:", ha: "Zaɓi harshe / Langue / Language:", haValidated: false },
  "opt.yes": { fr: "Oui, je confirme", ha: "Ee, na tabbatar", haValidated: false },
  "opt.no": { fr: "Non, annuler", ha: "A'a, soke", haValidated: false },

  // --- Solde & historique --------------------------------------------------
  "balance.result": { fr: "Votre solde est de {balance}.", ha: "Kuɗin da ke cikin asusunka: {balance}.", haValidated: false },
  "history.title": { fr: "Vos dernières opérations :", ha: "Ma'amaloli na kwanan nan:", haValidated: true },
  "history.empty": { fr: "Aucune opération récente.", ha: "Babu wata ma'amala ta kwanan nan.", haValidated: false },

  // Types d'opérations de l'historique (type SAFINUM + sens)
  "tx.transfer.out": { fr: "Envoi à", ha: "Aikawa zuwa ga", haValidated: false },
  "tx.transfer.in": { fr: "Reçu de", ha: "Karɓa daga", haValidated: false },
  "tx.bill.out": { fr: "Facture", ha: "Biyan kuɗi", haValidated: false },
  "tx.airtime.out": { fr: "Crédit", ha: "Katin waya", haValidated: false },
  "tx.withdrawal.out": { fr: "Retrait", ha: "Cire kuɗi", haValidated: false },
  "tx.deposit.in": { fr: "Dépôt", ha: "Ajiyar kuɗi", haValidated: false },
  "tx.other": { fr: "Opération", ha: "Ma'amala", haValidated: false },
  "tx.status.pending": { fr: "en attente", ha: "ana jira", haValidated: false },
  "tx.status.cancelled": { fr: "annulée", ha: "an soke", haValidated: false },
  "tx.status.failed": { fr: "échouée", ha: "ba ta yi nasara ba", haValidated: false },

  // --- Transfert -------------------------------------------------------------
  "ask.amount.transfer": { fr: "Quel montant voulez-vous envoyer ?", ha: "Nawa kake so ka aika?", haValidated: false },
  "ask.beneficiary": {
    fr: "À qui voulez-vous envoyer {amount} ? Donnez un nom ou un numéro de téléphone.",
    ha: "Zuwa ga wa kake so ka aika {amount}? Faɗi suna ko lambar waya.",
    haValidated: false
  },
  "ask.amount.which": {
    fr: "J'ai compris plusieurs montants : {list}. Lequel est le bon ?",
    ha: "Na ji adadi fiye da ɗaya: {list}. Wanne ne daidai?",
    haValidated: false
  },
  "ask.beneficiary.which": {
    fr: "Plusieurs bénéficiaires correspondent à « {query} ». Lequel ?",
    ha: "Akwai masu karɓa da yawa masu suna « {query} ». Wane ne?",
    haValidated: false
  },
  "beneficiary.notfound": {
    fr: "Je ne trouve pas « {query} » dans vos bénéficiaires. Donnez son numéro de téléphone.",
    ha: "Ban sami « {query} » cikin masu karɓarka ba. Faɗi lambar wayarsa.",
    haValidated: false
  },
  "beneficiary.new": {
    fr: "Ce bénéficiaire n'a jamais été utilisé sur ce compte. Vérifiez le numéro avant de continuer.",
    ha: "Ba a taɓa amfani da wannan mai karɓa a wannan asusu ba. Tabbatar da lambar kafin ka ci gaba.",
    haValidated: true
  },
  "confirm.transfer": {
    fr: "Vous allez envoyer {amount} à {name} ({phone}). Frais : {fees}. Total à débiter : {total}. Confirmez-vous ?",
    ha: "Za ka aika {amount} zuwa ga {name} ({phone}). Kuɗin sabis: {fees}. Jimlar da za a cire: {total}. Ka tabbatar?",
    haValidated: false
  },
  // Rappel compact d'une opération en attente (USSD : tout doit tenir, total compris)
  "pending.compact.transfer": {
    fr: "En attente : envoi de {amount} à {name}. Frais {fees}, total {total}. Confirmer ?",
    ha: "Ana jira: aika {amount} zuwa {name}. Kuɗin sabis {fees}, jimla {total}. Ka tabbatar?",
    haValidated: false
  },
  "pending.compact.airtime": {
    fr: "En attente : crédit {operator} de {amount} pour le {phone}. Total {total}. Confirmer ?",
    ha: "Ana jira: katin waya {operator} na {amount} don {phone}. Jimla {total}. Ka tabbatar?",
    haValidated: false
  },
  "pending.compact.bill": {
    fr: "En attente : {biller}, {amount}. Frais {fees}, total {total}. Confirmer ?",
    ha: "Ana jira: {biller}, {amount}. Kuɗin sabis {fees}, jimla {total}. Ka tabbatar?",
    haValidated: false
  },
  "pending.reminder": { fr: "Vous avez une opération en attente.", ha: "Kana da ma'amala da ke jira.", haValidated: false },
  "already.done": {
    fr: "Cette opération a déjà été traitée. Aucun nouveau débit n'a été fait.",
    ha: "An riga an yi wannan ma'amala. Ba a sake cire kuɗi ba.",
    haValidated: false
  },
  "beneficiary.unknown.phone": {
    fr: "Le numéro {phone} ne correspond à aucun compte. Vérifiez le numéro.",
    ha: "Lambar {phone} ba ta da asusu. Ka duba lambar.",
    haValidated: false
  },
  "corrected": { fr: "C'est corrigé.", ha: "An gyara.", haValidated: false },
  "transfer.done": {
    fr: "Transfert effectué : {amount} envoyés à {name}. Référence : {ref}. Nouveau solde : {balance}.",
    ha: "An aika kuɗi: {amount} zuwa ga {name}. Lambar shaida: {ref}. Sabon ma'aunin asusu: {balance}.",
    haValidated: false
  },

  // --- Frais -----------------------------------------------------------------
  "fees.ask": {
    fr: "Les frais dépendent du montant et du type de transfert. Quel montant voulez-vous envoyer ?",
    ha: "Kuɗin sabis ya dogara da adadi da nau'in tura kuɗi. Nawa kake so ka aika?",
    haValidated: false
  },
  "fees.quote": {
    fr: "Pour envoyer {amount}, les frais sont de {fees}. Total à débiter : {total}.",
    ha: "Don aika {amount}, kuɗin sabis: {fees}. Jimlar da za a cire: {total}.",
    haValidated: false
  },

  // --- Crédit téléphonique -----------------------------------------------------
  "ask.amount.airtime": { fr: "Quel montant de crédit voulez-vous acheter ?", ha: "Katin waya na nawa kake so ka saya?", haValidated: false },
  "confirm.airtime": {
    fr: "Vous allez acheter {amount} de crédit {operator} pour le {phone}. Frais : {fees}. Total à débiter : {total}. Confirmez-vous ?",
    ha: "Za ka sayi katin waya na {operator} na {amount} don lambar {phone}. Kuɗin sabis: {fees}. Jimlar da za a cire: {total}. Ka tabbatar?",
    haValidated: false
  },
  "ask.operator": { fr: "Pour quel opérateur ?", ha: "Na wane kamfanin waya?", haValidated: false },
  "airtime.done": {
    fr: "Crédit de {amount} envoyé au {phone}. Référence : {ref}. Nouveau solde : {balance}.",
    ha: "An saya katin waya na {amount} don lambar {phone}. Lambar shaida: {ref}. Sabon ma'aunin asusu: {balance}.",
    haValidated: false
  },

  // --- Factures --------------------------------------------------------------
  "ask.biller": { fr: "Quelle facture voulez-vous payer ?", ha: "Wane kuɗi kake so ka biya?", haValidated: false },
  "biller.ENEO": { fr: "Électricité (ENEO)", ha: "Wutar lantarki (ENEO)", haValidated: false },
  "biller.CAMWATER": { fr: "Eau (CAMWATER)", ha: "Ruwa (CAMWATER)", haValidated: false },
  "biller.CANAL": { fr: "Télévision (CANAL+)", ha: "Talabijin (CANAL+)", haValidated: false },
  "biller.CAMTEL": { fr: "Téléphone fixe (CAMTEL)", ha: "Wayar gida (CAMTEL)", haValidated: false },
  "ask.amount.bill": { fr: "Quel montant voulez-vous payer pour {biller} ?", ha: "Nawa za ka biya na {biller}?", haValidated: false },
  "confirm.bill": {
    fr: "Vous allez payer {amount} pour {biller}. Frais : {fees}. Total à débiter : {total}. Confirmez-vous ?",
    ha: "Za ka biya {amount} na {biller}. Kuɗin sabis: {fees}. Jimlar da za a cire: {total}. Ka tabbatar?",
    haValidated: false
  },
  "bill.done": {
    fr: "Facture {biller} payée : {amount}. Référence : {ref}. Nouveau solde : {balance}.",
    ha: "An biya kuɗin {biller}: {amount}. Lambar shaida: {ref}. Sabon ma'aunin asusu: {balance}.",
    haValidated: false
  },

  // --- Fin d'opération, erreurs, sécurité -------------------------------------
  "cancelled": { fr: "Opération annulée. Aucun argent n'a été débité.", ha: "An soke ma'amala. Ba a cire kuɗi ba.", haValidated: false },
  "nothing.to.cancel": { fr: "Il n'y a aucune opération en cours.", ha: "Babu wata ma'amala da ake yi yanzu.", haValidated: false },
  "insufficient": {
    fr: "Solde insuffisant. Votre solde est de {balance}, mais l'opération demande {total} (frais compris). Aucun argent n'a été débité.",
    ha: "Kuɗin asusunka bai isa a yi wannan ma'amala ba. Kana da {balance}, amma ana buƙatar {total} tare da kuɗin sabis. Ba a cire kuɗi ba.",
    haValidated: false
  },
  "amount.max": {
    fr: "Le montant maximum par transfert est de {max}.",
    ha: "Mafi yawan adadi a kowane tura kuɗi: {max}.",
    haValidated: false
  },
  "amount.min": { fr: "Le montant doit être un nombre entier positif.", ha: "Adadin dole ya zama cikakkiyar lamba fiye da sifiri.", haValidated: false },
  "security.pin": {
    fr: "Attention : ne communiquez jamais votre code PIN, même à la banque. Votre message n'a pas été enregistré.",
    ha: "Hattara: kada ka taɓa bayyana lambar sirrinka (PIN) ga kowa, ko da banki ne. Ba a ajiye saƙonka ba.",
    haValidated: false
  },
  "error.backend": {
    fr: "Le service est momentanément indisponible. Réessayez plus tard. Aucun argent n'a été débité.",
    ha: "Sabis ɗin ba ya aiki a yanzu. Ka sake gwadawa nan gaba. Ba a cire kuɗi ba.",
    haValidated: false
  },

  // --- Habillage propre à certains canaux --------------------------------------
  "ivr.press": { fr: "Tapez {key} pour : {label}.", ha: "Danna {key} don: {label}.", haValidated: false },
  "ivr.not_heard": { fr: "Je n'ai pas bien entendu. Répétez, ou tapez un chiffre.", ha: "Ban ji sosai ba. Ka sake faɗa, ko ka danna lamba.", haValidated: false },
  "sms.reply": { fr: "Répondez {key} : {label}", ha: "Amsa {key}: {label}", haValidated: false },

  // --- Divers ------------------------------------------------------------------
  "amount.alone": { fr: "Que voulez-vous faire avec {amount} ?", ha: "Me kake so ka yi da {amount}?", haValidated: false },
  "explain.which": { fr: "Quel mot voulez-vous comprendre ?", ha: "Wace kalma kake so a bayyana maka?", haValidated: false },
  "explain.result": { fr: "{label} : {text}", ha: "{label}: {text}", haValidated: true },
  "lang.changed": { fr: "D'accord, nous continuons en français.", ha: "To, za mu ci gaba da Hausa.", haValidated: false },
  "unknown": {
    fr: "Je n'ai pas compris. Vous pouvez dire par exemple « mon solde » ou « envoyer 5000 à Amina ».",
    ha: "Ban gane ba. Za ka iya cewa misali « ma'aunin asusuna » ko « aika dubu biyar zuwa Amina ».",
    haValidated: false
  }
};

// Anglais (Cameroun bilingue) : fichier séparé, mêmes clés.
for (const [key, en] of Object.entries(TEMPLATES_EN)) if (TEMPLATES[key]) TEMPLATES[key].en = en;

/**
 * Remplit un modèle. Lève une erreur si une valeur fournie n'apparaît pas
 * à l'identique dans le résultat (contrôle d'intégrité des montants/noms).
 */
export function render(key, lang, params = {}) {
  const template = TEMPLATES[key];
  if (!template) throw new Error(`Modèle inconnu : ${key}`);
  const source = template[lang] ?? template.fr;
  const text = source.replace(/\{(\w+)\}/gu, (placeholder, name) =>
    name in params ? String(params[name]) : placeholder
  );
  for (const [name, value] of Object.entries(params)) {
    if (source.includes(`{${name}}`) && !text.includes(String(value))) {
      throw new Error(`Intégrité : la valeur « ${name} » manque dans ${key}`);
    }
  }
  if (/\{\w+\}/u.test(text)) throw new Error(`Valeur manquante dans ${key} : ${text}`);
  // Seul le haoussa passe par la relecture du linguiste ; français et anglais sont rédigés par l'équipe.
  // fixed = phrase sans valeur variable : elle peut être remplacée par un enregistrement du linguiste.
  return { text, validated: lang !== "ha" || template.haValidated === true, key, fixed: !/\{\w+\}/u.test(source) };
}
