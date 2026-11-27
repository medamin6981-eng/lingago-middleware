// Glossaire financier : scénario « Compréhension de la terminologie financière ».
//
// ⚠ Toutes les explications haoussa sont des PROPOSITIONS (haValidated: false)
//   à faire relire par le linguiste. Passer haValidated à true après relecture.

export const GLOSSARY = {
  BALANCE: {
    synonyms: { fr: ["solde", "solde disponible"], ha: ["ma'auni", "ma'aunin asusu", "kudin da ke cikin asusu"] },
    label: { fr: "Solde", ha: "Ma'aunin asusu" },
    fr: "Le solde est la somme d'argent disponible sur votre compte en ce moment.",
    ha: "Ma'aunin asusu shi ne adadin kuɗin da ke cikin asusunka a yanzu.",
    haValidated: false
  },
  FEES: {
    synonyms: { fr: ["frais", "commission", "frais de transfert"], ha: ["kudin sabis", "kudin aiki", "caji"] },
    label: { fr: "Frais", ha: "Kuɗin sabis" },
    fr: "Les frais sont la somme que la banque prélève en plus pour réaliser une opération, comme un transfert.",
    ha: "Kuɗin sabis su ne ƙarin kuɗin da banki ke cirewa idan ka yi ma'amala, kamar tura kuɗi.",
    haValidated: false
  },
  BENEFICIARY: {
    synonyms: { fr: ["beneficiaire", "destinataire"], ha: ["mai karba"] },
    label: { fr: "Bénéficiaire", ha: "Mai karɓa" },
    fr: "Le bénéficiaire est la personne qui va recevoir l'argent que vous envoyez.",
    ha: "Mai karɓa shi ne mutumin da zai karɓi kuɗin da ka aika.",
    haValidated: false
  },
  TRANSFER: {
    synonyms: { fr: ["transfert", "virement"], ha: ["tura kudi", "aika kudi"] },
    label: { fr: "Transfert", ha: "Tura kuɗi" },
    fr: "Un transfert consiste à envoyer de l'argent de votre compte vers le compte ou le numéro de téléphone d'une autre personne.",
    ha: "Tura kuɗi yana nufin aika kuɗi daga asusunka zuwa asusun wani ko zuwa lambar wayarsa.",
    haValidated: false
  },
  PIN: {
    synonyms: { fr: ["code pin", "pin", "code secret", "mot de passe"], ha: ["lambar sirri", "pin", "kalmar sirri"] },
    label: { fr: "Code PIN", ha: "Lambar sirri (PIN)" },
    fr: "Le code PIN est un code secret que vous seul connaissez. Ne le communiquez jamais à personne, même à un agent de la banque.",
    ha: "Lambar sirri (PIN) lamba ce ta sirri da kai kaɗai ka sani. Kada ka taɓa bayyana ta ga kowa, ko da ma'aikacin banki ne.",
    haValidated: false
  },
  TOTAL: {
    synonyms: { fr: ["total", "total a debiter", "total debite"], ha: ["jimla", "jimlar da za a cire"] },
    label: { fr: "Total débité", ha: "Jimlar da za a cire" },
    fr: "Le total débité est la somme qui sort de votre compte : le montant envoyé plus les frais.",
    ha: "Jimlar da za a cire ita ce kuɗin da zai fita daga asusunka: adadin da ka aika tare da kuɗin sabis.",
    haValidated: false
  },
  HISTORY: {
    synonyms: { fr: ["historique", "releve"], ha: ["tarihi", "tarihin ma'amaloli"] },
    label: { fr: "Historique", ha: "Tarihin ma'amaloli" },
    fr: "L'historique est la liste de tout l'argent que vous avez envoyé, reçu ou payé.",
    ha: "Tarihin ma'amaloli jerin duk kuɗin da ka aika, ka karɓa ko ka biya ne.",
    haValidated: false
  },
  INSUFFICIENT_FUNDS: {
    synonyms: { fr: ["solde insuffisant", "fonds insuffisants"], ha: ["kudi bai isa ba", "kudin asusu bai isa ba"] },
    label: { fr: "Solde insuffisant", ha: "Kuɗin asusu bai isa ba" },
    fr: "Solde insuffisant veut dire que l'argent de votre compte est inférieur au montant demandé, frais compris.",
    ha: "Kuɗin asusu bai isa ba yana nufin kuɗin da ke cikin asusunka sun yi ƙasa da adadin da ake buƙata, tare da kuɗin sabis.",
    haValidated: false
  },
  REFERENCE: {
    synonyms: { fr: ["reference", "numero de reference"], ha: ["lambar shaida"] },
    label: { fr: "Référence", ha: "Lambar shaida" },
    fr: "La référence est un numéro qui identifie votre opération. Gardez-la en cas de réclamation.",
    ha: "Lambar shaida lamba ce da ke nuna ma'amalarka. Ka ajiye ta idan akwai matsala.",
    haValidated: false
  },
  LIMIT: {
    synonyms: { fr: ["plafond", "limite", "montant maximum"], ha: ["iyaka", "iyakar kudi"] },
    label: { fr: "Plafond", ha: "Iyakar kuɗi" },
    fr: "Le plafond est le montant le plus élevé que vous pouvez envoyer ou payer en une seule opération : 500 000 FCFA.",
    ha: "Iyakar kuɗi ita ce mafi yawan adadin da za ka iya aika ko biya a ma'amala ɗaya: 500 000 FCFA.",
    haValidated: false
  },
  MOBILE_MONEY: {
    synonyms: { fr: ["mobile money", "momo", "orange money"], ha: ["kudin waya"] },
    label: { fr: "Mobile Money", ha: "Kuɗin waya" },
    fr: "Le Mobile Money permet de garder et d'envoyer de l'argent avec votre numéro de téléphone.",
    ha: "Kuɗin waya hanya ce ta ajiye da tura kuɗi ta amfani da lambar wayarka.",
    haValidated: false
  }
};

// Anglais : synonymes compris, libellé, explication.
const EN = {
  BALANCE: [["balance", "account balance"], "Balance", "Your balance is the money available in your account right now."],
  FEES: [["fee", "fees", "charges"], "Fees", "Fees are the extra amount the bank takes to carry out an operation, such as a transfer."],
  BENEFICIARY: [["beneficiary", "recipient", "payee"], "Recipient", "The recipient is the person who will receive the money you send."],
  TRANSFER: [["transfer", "money transfer"], "Transfer", "A transfer means sending money from your account to another person's account or phone number."],
  PIN: [["pin", "pin code", "secret code", "password"], "PIN code", "Your PIN is a secret code that only you know. Never share it with anyone, not even a bank agent."],
  TOTAL: [["total", "total debited"], "Total debited", "The total debited is the money that leaves your account: the amount sent plus the fees."],
  HISTORY: [["history", "statement"], "History", "Your history is the list of all the money you have sent, received or paid."],
  INSUFFICIENT_FUNDS: [["insufficient balance", "insufficient funds"], "Insufficient balance", "Insufficient balance means the money in your account is lower than the amount needed, fees included."],
  REFERENCE: [["reference", "reference number"], "Reference", "The reference is a number that identifies your operation. Keep it in case of a complaint."],
  LIMIT: [["limit", "maximum amount", "ceiling"], "Limit", "The limit is the highest amount you can send or pay in a single operation: 500 000 FCFA."],
  MOBILE_MONEY: [["mobile money", "momo"], "Mobile Money", "Mobile Money lets you keep and send money with your phone number."]
};
for (const [id, [synonyms, label, text]] of Object.entries(EN)) {
  if (!GLOSSARY[id]) continue;
  GLOSSARY[id].synonyms.en = synonyms;
  GLOSSARY[id].label.en = label;
  GLOSSARY[id].en = text;
}

// Ordre de présentation (les plus utiles d'abord ; l'USSD les affiche par pages).
export const GLOSSARY_ORDER = ["FEES", "LIMIT", "BENEFICIARY", "BALANCE", "TOTAL", "INSUFFICIENT_FUNDS", "PIN", "REFERENCE", "TRANSFER", "HISTORY", "MOBILE_MONEY"];

export function explain(termId, lang) {
  const entry = GLOSSARY[termId];
  if (!entry) return null;
  return {
    label: entry.label[lang] ?? entry.label.fr,
    text: entry[lang] ?? entry.fr,
    validated: lang !== "ha" || entry.haValidated === true
  };
}
