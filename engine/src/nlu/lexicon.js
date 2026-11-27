// Lexique de compréhension (intentions, oui/non, langues).
//
// ✏️  Fichier de DONNÉES : c'est ici que l'équipe et le linguiste ajoutent
// les façons de dire les choses. Écrire les expressions simplement : les
// lettres ɗ/ƙ/ɓ, les accents et les apostrophes sont ignorés à la comparaison
// (« ma'auni », « maauni » et « ma’auni » sont équivalents).
//
// Chaque expression a un poids : 3 = très spécifique, 1 = indice faible.

export const INTENT_KEYWORDS = {
  CHECK_BALANCE: {
    ha: [
      ["ma'auni", 3], ["ma'aunin asusu", 3], ["kudin da ke cikin asusu", 3], ["kudin da ke asusu", 3],
      ["nawa ne a asusu", 3], ["nawa nake da shi", 3], ["kudi nawa nake da", 3], ["duba asusu", 2],
      ["asusuna", 1], ["kudina", 1]
    ],
    fr: [
      ["solde", 3], ["combien j'ai", 3], ["combien il me reste", 3], ["consulter mon compte", 2],
      ["mon compte", 1], ["argent disponible", 2]
    ]
  },
  TRANSFER: {
    ha: [["aika", 3], ["aikawa", 3], ["tura", 3], ["turawa", 3], ["tura kudi", 3], ["aika kudi", 3]],
    fr: [
      ["envoyer", 3], ["envoie", 3], ["envoi", 2], ["transferer", 3], ["transfert", 2], ["virement", 3],
      ["virer", 3], ["faire un transfert", 3]
    ]
  },
  CHECK_FEES: {
    ha: [["kudin sabis", 4], ["kudin aiki", 4], ["nawa ne kudin", 3], ["nawa za a cire", 3], ["caji", 2]],
    fr: [["frais", 4], ["combien ca coute", 4], ["coute", 4], ["cout", 3], ["coutent", 4], ["commission", 3], ["tarif", 3], ["prix", 3]]
  },
  HISTORY: {
    ha: [["tarihi", 3], ["tarihin ma'amaloli", 4], ["ma'amaloli", 3], ["ma'amala na baya", 3]],
    fr: [["historique", 4], ["dernieres transactions", 4], ["transactions", 2], ["operations", 2], ["releve", 3]]
  },
  BUY_AIRTIME: {
    ha: [["katin waya", 4], ["sayi kati", 4], ["kati", 2], ["kiredit", 3]],
    fr: [["credit", 3], ["recharge", 3], ["recharger", 3], ["unites", 3], ["airtime", 3]]
  },
  PAY_BILL: {
    ha: [["biyan kudin wuta", 4], ["kudin wuta", 3], ["wutar lantarki", 3], ["kudin ruwa", 3], ["biya", 2], ["biyan", 2]],
    fr: [["facture", 4], ["payer", 2], ["paiement", 2], ["electricite", 3], ["eau", 1]]
  },
  MENU: {
    ha: [["sannu", 2], ["barka", 2], ["taimako", 3], ["me zan iya", 3], ["menu", 3]],
    fr: [["bonjour", 2], ["salut", 2], ["bonsoir", 2], ["menu", 3], ["aide", 3], ["accueil", 3]]
  }
};

// Fournisseurs de factures reconnus (valeur = identifiant transmis au backend).
export const BILLERS = [
  { id: "ENEO", words: ["eneo", "wuta", "wutar lantarki", "lantarki", "electricite", "courant"] },
  { id: "CAMWATER", words: ["camwater", "ruwa", "eau"] },
  { id: "CANAL", words: ["canal", "canal+", "television", "talabijin"] },
  { id: "CAMTEL", words: ["camtel", "wayar gida", "telephone fixe", "fixe"] }
];

// Opérateurs pour le crédit téléphonique.
export const OPERATORS = [
  { id: "MTN", words: ["mtn"] },
  { id: "ORANGE", words: ["orange"] },
  { id: "CAMTEL", words: ["camtel"] }
];

// Mode de transfert.
export const METHODS = [
  { id: "MOBILE_MONEY", words: ["mobile money", "momo", "orange money", "om", "mtn", "kudin waya"] },
  { id: "INTERNAL", words: ["safinum", "compte safinum", "asusun safinum"] },
  { id: "OTHER_BANK", words: ["autre banque", "wata banki", "wani banki", "banque"] }
];

// Questions « qu'est-ce que … ? » → explication d'un terme.
export const EXPLAIN_MARKERS = {
  ha: ["menene", "mene ne", "me ake nufi", "me ne", "bayyana min", "ma'anar", "mece ce", "yi min bayani"],
  fr: ["c'est quoi", "qu'est-ce que", "qu'est ce que", "que veut dire", "que signifie", "signifie", "explique", "expliquez", "definition", "ca veut dire"]
};

export const YES_WORDS = {
  ha: ["ee", "i", "eh", "to", "na amince", "na tabbatar", "tabbatar", "amince", "haka ne", "yi"],
  fr: ["oui", "ouais", "ok", "okay", "d'accord", "je confirme", "confirmer", "confirme", "valider", "valide", "vas-y"]
};

export const NO_WORDS = {
  ha: ["a'a", "aa", "soke", "fasa", "bari", "kar", "kada"],
  fr: ["non", "annuler", "annule", "stop", "laisse tomber", "arrete"]
};

// Marqueurs d'une correction (« non, plutôt 3000 »).
export const CORRECTION_MARKERS = {
  ha: ["a'a", "maimakon", "gyara", "canza", "ba haka ba", "ina nufin"],
  fr: ["plutot", "non", "corrige", "corriger", "change", "changer", "je voulais dire", "en fait", "pas", "modifier"]
};

// Bascule de langue. Clé = code langue cible.
export const LANGUAGE_SWITCH = {
  ha: ["hausa", "haoussa", "da hausa", "cikin hausa", "en haoussa", "en hausa", "harshen hausa"],
  fr: ["faransanci", "da faransanci", "en francais", "francais", "french", "cikin faransanci"]
};

// Mots qui trahissent la langue d'un message (hors oui/non, trop courts).
export const LANGUAGE_MARKERS = {
  ha: [
    "ina", "so", "zuwa", "nawa", "aika", "tura", "kudi", "kudin", "asusu", "asusuna", "duba", "menene",
    "yaya", "don allah", "kuma", "wannan", "ka", "ki", "ni", "nake", "zan", "sannu", "barka",
    "ma'auni", "tarihi", "kati", "biya", "ba", "ne", "min", "mani", "wa", "ga", "daga"
  ],
  fr: [
    "je", "veux", "voudrais", "mon", "ma", "mes", "le", "la", "les", "du", "des", "une", "envoyer",
    "solde", "frais", "combien", "quel", "quelle", "est", "pour", "vers", "bonjour", "c'est", "quoi",
    "argent", "compte", "historique", "facture", "credit", "payer", "s'il", "plait", "avec", "mais"
  ]
};

// ---------------------------------------------------------------------------
// Anglais (Cameroun bilingue)
// ---------------------------------------------------------------------------
Object.assign(INTENT_KEYWORDS.CHECK_BALANCE, {
  en: [["balance", 3], ["my balance", 3], ["check balance", 3], ["how much do i have", 3], ["how much money do i have", 3], ["my account", 1]]
});
Object.assign(INTENT_KEYWORDS.TRANSFER, { en: [["send", 3], ["send money", 3], ["transfer", 3]] });
Object.assign(INTENT_KEYWORDS.CHECK_FEES, {
  en: [["fee", 4], ["fees", 4], ["charges", 3], ["how much does it cost", 4], ["cost", 3], ["costs", 3]]
});
Object.assign(INTENT_KEYWORDS.HISTORY, {
  en: [["history", 4], ["transactions", 2], ["statement", 3], ["recent transactions", 4], ["last transactions", 4]]
});
Object.assign(INTENT_KEYWORDS.BUY_AIRTIME, { en: [["airtime", 4], ["top up", 4], ["credit", 3], ["recharge", 3]] });
Object.assign(INTENT_KEYWORDS.PAY_BILL, { en: [["bill", 4], ["pay my bill", 4], ["electricity", 3], ["water bill", 3], ["pay", 2]] });
Object.assign(INTENT_KEYWORDS.MENU, { en: [["hello", 2], ["hi", 2], ["menu", 3], ["help", 3], ["start", 2]] });

BILLERS.find((b) => b.id === "ENEO").words.push("electricity", "power", "light");
BILLERS.find((b) => b.id === "CAMWATER").words.push("water");
BILLERS.find((b) => b.id === "CANAL").words.push("tv");
BILLERS.find((b) => b.id === "CAMTEL").words.push("landline");

EXPLAIN_MARKERS.en = ["what is", "what does", "what's", "whats", "what are", "explain", "meaning of", "define", "means"];
YES_WORDS.en = ["yes", "yeah", "yep", "ok", "okay", "confirm", "sure", "go ahead"];
NO_WORDS.en = ["no", "nope", "cancel", "stop", "don't", "do not"];
CORRECTION_MARKERS.en = ["instead", "rather", "no", "change", "correct", "i meant", "actually", "not"];
LANGUAGE_SWITCH.en = ["english", "in english", "anglais", "en anglais", "turanci", "da turanci", "cikin turanci"];
LANGUAGE_MARKERS.en = [
  "i", "want", "my", "the", "to", "send", "balance", "fee", "fees", "how", "much", "what", "is", "please",
  "account", "money", "pay", "bill", "airtime", "history", "transactions", "from", "for", "do", "does",
  "you", "me", "have", "check", "show", "can", "would", "like"
];
