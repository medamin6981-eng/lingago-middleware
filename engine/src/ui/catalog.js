// Traductions haoussa des écrans de l'application SAFINUM (mobile et web),
// par CLÉ de texte (clés relevées dans le simulateur : 6 écrans).
//
// ⚠ PROPOSITIONS à faire relire par le linguiste (sauf mention « validé »).
// Les emplacements {…} sont vérifiés à l'exécution contre le texte français
// reçu : s'il en manque un, ui/translate.js le rajoute ou se replie.
//
// Forme : clé → texte, ou { ha, short } quand une version courte est utile
// (onglets et boutons ont un max_chars).

export const UI_HA = {
  // Navigation et commun
  "nav.home": "Gida",
  "nav.transfer": "Aika",
  "nav.pay": "Biya",
  "nav.history": "Tarihi",
  "common.back": "Koma",
  "common.continue": "Ci gaba", // validé (présélection)
  "common.cancel": "Soke",
  "common.listen": "Saurara",
  "common.stop_listening": "Daina saurare",

  // Accueil
  "home.balance_label": "Kuɗin da ke cikin asusu", // validé (« Solde disponible »)
  "home.account": "Asusu",
  "home.quick_actions": { ha: "Ayyuka masu sauri", short: "Ayyuka" },
  "home.action_transfer": { ha: "Aika kuɗi", short: "Aika" }, // validé
  "home.action_bill": { ha: "Biyan bil", short: "Bil" },
  "home.action_airtime": { ha: "Katin waya", short: "Kati" },
  "home.action_history": "Tarihi",
  "home.recent": "Ma'amaloli na kwanan nan", // validé (« Transactions récentes »)
  "home.see_all": { ha: "Duba duka", short: "Duka" },
  "home.empty": "Babu ma'amala tukuna.",

  // Envoyer
  "transfer.title": "Aika kuɗi",
  "transfer.saved": "Masu karɓa na",
  "transfer.to_label": "Mai karɓa", // validé (« Bénéficiaire »)
  "transfer.to_hint": "Lambar waya ko suna",
  "transfer.amount_label": "Adadi",
  "transfer.amount_hint": "Har zuwa {max} a kowace ma'amala",
  "transfer.fee_preview": "Kuɗin sabis: {fee} · Jimla: {total}",

  // Bulles d'aide : pour quelqu'un qui n'a jamais eu de compte bancaire
  "help.beneficiary": "Mai karɓa shi ne mutumin da zai karɓi kuɗin da ka aika.",
  "help.limit": "Iyakar kuɗi ita ce mafi yawan adadin da za ka iya aika a lokaci ɗaya.",
  "help.fee": "Kuɗin sabis su ne ƙarin kuɗin da ake cirewa idan ka yi ma'amala, kamar tura kuɗi.",

  // Payer
  "pay.title": "Biyan kuɗi",
  "pay.tab_bill": { ha: "Biyan bil", short: "Bil" },
  "pay.tab_airtime": { ha: "Katin waya", short: "Kati" },
  "pay.biller_label": "Kamfanin da za a biya",
  "pay.phone_label": "Lambar waya",
  "pay.phone_hint": "Bar shi babu komai don lambarka",
  "pay.operator_detected": "Kamfanin waya: {operator}",
  "pay.operator_label": "Kamfanin waya",
  "pay.amount_label": "Adadi",

  // Relecture
  "review.title": "Duba kafin ka tabbatar",
  "review.to": "Mai karɓa",
  "review.service": "Sabis",
  "review.amount": "Adadi",
  "review.fee": "Kuɗin sabis", // validé
  "review.total": "Jimlar da za a cire", // validé
  "review.balance_after": "Ma'auni bayan ma'amala",
  "review.warning": "Tabbatar da bayanan kafin ka ci gaba. Ba za a iya mayar da kuɗin ba.",
  "review.confirm": { ha: "Na tabbatar", short: "Tabbatar" },
  "review.edit": "Gyara",

  // Reçu
  "receipt.success": "An yi nasara",
  "receipt.cancelled": "An soke ma'amala",
  "receipt.reference": "Lambar shaida",
  "receipt.new_balance": "Sabon ma'aunin asusu",
  "receipt.done": "Gama",
  "receipt.transfer": "An aika kuɗi", // validé
  "receipt.airtime": "An saya katin waya",
  "receipt.bill": "An biya bil",
  "receipt.withdrawal": "An cire kuɗi",

  // Historique
  "history.title": "Tarihin ma'amaloli",
  "history.empty": "Babu ma'amala tukuna.",
  "history.col_date": "Kwanan wata",
  "history.col_label": "Bayani",
  "history.col_status": "Matsayi",
  "history.col_amount": "Adadi",

  // Libellés d'opérations
  "tx.transfer_in": "Kuɗin da aka karɓa", // validé (« Transfert reçu »)
  "tx.transfer_out": "Kuɗin da aka aika",
  "tx.airtime": "Katin waya",
  "tx.bill": "Biyan bil",
  "tx.withdrawal": "Cire kuɗi",

  // Facturiers (noms propres conservés)
  "biller.ENEO": "ENEO (wutar lantarki)",
  "biller.CAMWATER": "CAMWATER (ruwa)",
  "biller.CANAL": "CANAL+ (talabijin)",
  "biller.CAMTEL": "CAMTEL (wayar gida)",

  // Erreurs : jamais le code brut, toujours une explication
  "error.INSUFFICIENT_FUNDS": "Kuɗin asusunka bai isa ba: kana buƙatar ƙarin {missing}.",
  "error.AMBIGUOUS_BENEFICIARY": "Akwai masu karɓa da yawa da wannan suna. Zaɓi ɗaya daga cikin jerin.",
  "error.UNKNOWN_BENEFICIARY": "Ba a sami wannan mai karɓa ba. Ka duba lambar ko sunan.",
  "error.LIMIT_EXCEEDED": "Adadin ya wuce iyakar kuɗi da aka yarda a ma'amala ɗaya.",
  "error.INVALID_AMOUNT": "Adadin ba daidai ba ne. Rubuta cikakkiyar lamba fiye da sifiri.",
  "error.UNKNOWN_BILLER": "Ba a san wannan kamfani ba.",
  "error.TX_NOT_PENDING": "An riga an kammala wannan ma'amala.",
  "error.TX_NOT_FOUND": "Ba a sami wannan ma'amala ba.",
  "error.UNKNOWN_ACCOUNT": "Ba a sami wannan asusu ba.",
  "error.GENERIC": "An samu matsala. Ka sake gwadawa."
};
