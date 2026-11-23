# Moteur linguistique Safinum (finale SAFINUM Innovate Challenge 2026)

Une **seule couche linguistique** (haoussa et français) que tous les canaux partagent : web, mobile, USSD, SMS, GAB et serveur vocal.
Le moteur comprend une requête financière, demande ce qui manque, fait confirmer, exécute sur le backend, puis répond dans la langue de l'utilisateur, avec le même sens sur tous les canaux.

Il n'utilise que du JavaScript natif (Node.js ≥ 18). **Il n'y a aucune dépendance et aucun service payant.**

## Démarrer

```bash
cd engine
npm start            # API + page de démo sur http://localhost:3000
npm test             # les 10 scénarios du jury (haoussa + français + multicanal)
npm run chat         # discuter dans le terminal  (--channel ussd --lang fr --user pauvre)
npm run corpus       # génère corpus-linguiste.csv à faire relire
```

La page http://localhost:3000 affiche les 6 canaux côte à côte. Ils utilisent le même moteur et le même compte, et le journal en bas reprend le format du tableau de bord du jury.

## Architecture

```
 Web   Mobile   USSD   SMS   GAB   IVR        ← adaptateurs (fins, un par canal)
   └──────┴──────┴──────┴─────┴─────┘
                  │ POST /v1/message
        ┌─────────▼──────────┐
        │ nlu/      compréhension : langue, intention, montants, numéros, noms
        │ engine.js dialogue    : clarifier, corriger, confirmer, exécuter
        │ nlg/      réponses    : modèles validés + glossaire
        │ channels/ habillage   : menu USSD, SMS, écran GAB, voix
        └─────────┬──────────┘
                  ▼
        backend/mock.js  →  backend/safinum.js (dès réception de la doc)
```

| Dossier | Rôle |
|---|---|
| `src/nlu/lexicon.js` | **Données** : les façons de dire chaque intention (à enrichir avec le linguiste) |
| `src/nlu/numbers.js` | Montants en chiffres, en haoussa (`dubu biyar` = 5 000) et en français |
| `src/nlu/index.js` | Analyse d'un message (déterministe, explicable) |
| `src/engine.js` | Dialogue à états : `IDLE → COLLECTING / CHOOSING → AWAITING_CONFIRMATION → IDLE` |
| `src/nlg/templates.js` | **Toutes** les phrases de réponse fr/ha, avec l'indicateur `haValidated` |
| `src/nlg/glossary.js` | Explications des termes financiers |
| `src/channels/format.js` | Mise en forme par canal (USSD ≤ 182 caractères, lettres ɗ/ƙ/ɓ remplacées pour les téléphones basiques) |
| `src/backend/` | `mock.js` (démo) et `safinum.js` (à compléter), avec la même interface |

## Garanties de sécurité (à mettre en avant devant le jury)

1. **Aucune exécution sans « oui » explicite.** Chaque transfert, achat ou paiement passe par un récapitulatif (montant, bénéficiaire, frais, total).
2. **Montants jamais inventés.** Ils sont lus dans le texte de l'utilisateur ou viennent du backend. `render()` refuse toute réponse où une valeur a été altérée.
3. **Aucune phrase rédigée librement.** Les réponses viennent uniquement des modèles relus par le linguiste.
4. **Transparence linguistique.** Chaque réponse indique `validation.linguistically_validated` et liste les phrases pas encore relues.
5. **Code PIN.** Un message contenant un PIN déclenche un avertissement et n'est pas journalisé : les chiffres sont masqués.
6. **Solde insuffisant.** Il est détecté avant la confirmation, et rien n'est débité.

## Contrat d'API (pour les adaptateurs de canal)

```http
POST /v1/message
{ "session_id": "jury-ussd-1", "channel": "ussd", "text": "Aika dubu biyar zuwa Amina", "lang": "ha", "user_id": "demo" }
```

`channel` ∈ `web | mobile | ussd | sms | atm | ivr`. `lang` n'est lu qu'à la création de la session. Ensuite, le moteur suit la langue de l'utilisateur, ou la bascule demandée.

Réponse (extrait) :

```json
{
  "intent": "TRANSFER",
  "params": { "amount": 5000, "beneficiary": { "name": "Amina Bello", "phone": "677123456" }, "method": "MOBILE_MONEY", "fees": 100, "total": 5100, "currency": "XAF" },
  "state": "AWAITING_CONFIRMATION",
  "status": "PENDING_CONFIRMATION",
  "reply": "Za ka aika 5 000 FCFA zuwa ga Amina Bello (677123456) ta kuɗin waya. …",
  "options": [{ "key": "1", "label": "Ee, na tabbatar" }, { "key": "2", "label": "A'a, soke" }],
  "validation": { "linguistically_validated": false, "unvalidated_templates": ["confirm.transfer"], "integrity": "OK" },
  "rendered": { "mode": "CON", "text": "… version prête pour le canal …" },
  "duration_ms": 3.8
}
```

Pour un nouveau canal, l'adaptateur envoie le texte de l'utilisateur, ou le numéro d'une option, puis affiche `rendered`. **Aucune logique financière ni linguistique ne se trouve dans l'adaptateur.**

Autres routes : `GET /v1/traces`, `DELETE /v1/sessions/:id`, `GET /v1/capabilities`, `GET /v1/health`.

## Reste à faire

- [ ] **Connecteur SAFINUM** (`backend/safinum.js`), dès réception de la doc le 24/11.
- [ ] **Adaptateurs** vers les simulateurs SAFINUM : web (réutiliser l'extension ?), mobile, USSD, puis SMS et GAB.
- [ ] **Relecture linguistique** : envoyer `corpus-linguiste.csv`, reporter les corrections, passer `haValidated: true`.
- [ ] Questions au linguiste : formes féminines (`ka` / `ki`), graphie sans ɗ/ƙ/ɓ sur USSD/SMS, « dubu ashirin da biyar », mots du marché pour les montants.
- [ ] Envoi des traces au tableau de bord du jury, selon le format SAFINUM.
- [ ] Voix (IVR) : reconnaissance avec Whisper, synthèse avec MMS-TTS haoussa (`facebook/mms-tts-hau`), tous deux open source. À faire seulement s'il reste du temps.
