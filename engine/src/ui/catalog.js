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
  "common.loading": "Ana lodawa",

  // Barre du haut et barre latérale (web)
  "shell.greeting": "Sannu {name}",
  "shell.logout": "Fita",
  "shell.secure": "Haɗi mai tsaro",

  // Accueil
  "home.balance_label": "Kuɗin da ke cikin asusu", // validé (« Solde disponible »)
  "home.account": "Asusu {phone}",
  "home.quick_actions": "Me kake so ka yi?",
  "home.action_transfer": { ha: "Aika kuɗi", short: "Aika" }, // validé
  "home.action_bill": { ha: "Biya bil", short: "Bil" },
  "home.action_airtime": { ha: "Sayi katin waya", short: "Katin waya" },
  "home.action_history": "Ma'amaloli na",
  "home.recent": "Ma'amaloli na kwanan nan", // validé (« Transactions récentes »)
  "home.see_all": { ha: "Duba duka", short: "Duka" },
  "home.empty": "Babu wata ma'amala tukuna.",

  // Envoyer
  "transfer.title": "Aika kuɗi",
  "transfer.saved": "Masu karɓa na",
  "transfer.to_label": "Mai karɓa", // validé (« Bénéficiaire »)
  "transfer.to_hint": "Lambar waya ko suna",
  "transfer.amount_label": "Adadi",
  "transfer.amount_hint": "Har zuwa {max} a kowace ma'amala",
  "transfer.fee_preview": "Kuɗin sabis: {fee} · Jimla: {total}",

  // Bulles d'aide : pour quelqu'un qui n'a jamais eu de compte bancaire
  "help.beneficiary":
    "Mai karɓa shi ne mutumin da zai karɓi kuɗin da ka aika. Ka tabbata sunansa da lambar wayarsa daidai ne kafin ka ci gaba.",
  "help.limit":
    "Iyakar kuɗi ita ce mafi yawan adadin da za ka iya aika a ma'amala ɗaya. Ba za a karɓi adadin da ya fi haka ba.",
  "help.fee":
    "Kuɗin sabis su ne ƙarin kuɗin da ake cirewa idan ka aika kuɗi. Jimlar da za a cire daga asusunka = adadin da ka aika + kuɗin sabis.",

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
  "receipt.transaction": "Ma'amala",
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
  "history.filter": "Tace",
  "history.filter_all": "Duka",
  "history.filter_out": { ha: "Kuɗin fita", short: "Fita" },
  "history.filter_in": { ha: "Kuɗin shiga", short: "Shiga" },

  // Libellés d'opérations (textes réels : « Reçu de {name} », « Envoi à {name} »…)
  "tx.transfer_in": "Karɓa daga {name}",
  "tx.transfer_out": "Aikawa zuwa {name}",
  "tx.airtime": "Katin waya {operator}",
  "tx.bill": "Bil {biller}",
  "tx.withdrawal": "Cire kuɗi",
  // Pastilles de statut (16 caractères max)
  "tx.status.pending": "Ana jira",
  "tx.status.confirmed": "An kammala",
  "tx.status.cancelled": "An soke",
  "tx.status.failed": "Bai yi nasara ba",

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

// Guichet automatique (canal « atm », écrans atm_*) — V10.2.
// Écran de 40 colonnes, touches latérales de 18 caractères. À faire valider par le linguiste.
Object.assign(UI_HA, {
  "atm.bank": "Bankin Safinum",
  "atm.welcome": "Barka da zuwa",
  "atm.insert_card": "Saka katinka",
  "atm.available": "Sabis a buɗe awa 24 kowace rana",
  "atm.pin_title": "Shigar da lambar sirrinka",
  "atm.pin_hide": "Rufe maɓallan da hannunka",
  "atm.pin_confirm": "Sannan ka danna maɓallin kore",
  "atm.menu_title": "Zaɓi abin da kake son yi",
  "atm.key_withdraw": "Cire kuɗi",
  "atm.key_balance": "Ma'aunin asusu",
  "atm.key_statement": "Ma'amaloli",
  "atm.key_exit": "Karɓi katinka",
  "atm.key_other": "Wani adadi",
  "atm.key_back": "Koma baya",
  "atm.key_confirm": "Tabbatar",
  "atm.key_cancel": "Soke",
  "atm.key_yes": "Ee",
  "atm.key_no": "A'a",
  "atm.key_done": "Na gama",
  "atm.key_receipt_yes": "Ee, rasit",
  "atm.key_receipt_no": "A'a, babu rasit",
  "atm.amount_title": "Nawa kake son cirewa?",
  "atm.amount_rule": "Rubanyi kawai",
  "atm.other_title": "Shigar da adadin kuɗi",
  "atm.other_rule": "Rubanyin {step}, har zuwa {max}",
  "atm.confirm_title": "Tabbatar da cire kuɗi",
  "atm.confirm_amount": "Adadi: {amount}",
  "atm.confirm_fee": "Kuɗin sabis: {fee}",
  "atm.confirm_total": "Jimla: {total}",
  "atm.take_cash": "Karɓi kuɗinka",
  "atm.count_cash": "Ka ƙirga kuɗinka",
  "atm.balance_title": "Kuɗin da ke cikin asusu",
  "atm.another": "Wani aiki kuma?",
  "atm.statement_title": "Ma'amaloli na kwanan nan",
  "atm.statement_empty": "Babu ma'amala tukuna",
  "atm.receipt_question": "Kana son rasit?",
  "atm.receipt_title": "Rasit",
  "atm.receipt_ref": "Lambar shaida: {ref}",
  "atm.receipt_thanks": "Mun gode da amfani da mu",
  "atm.take_card": "Karɓi katinka",
  "atm.goodbye": "Mun gode, sai an jima",
  "atm.please_wait": "Don Allah ka jira",
  "atm.cancel_hint": "Maɓallin ja: soke",
  "atm.error_step": "Wannan adadin bai dace ba",
  "atm.error_max": "Ya wuce iyaka",
  "atm.error_funds": "Kuɗin asusunka bai isa ba",
  "atm.error_generic": "An samu matsala. Ka sake gwadawa."
});
