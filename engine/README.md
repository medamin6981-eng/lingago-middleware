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

## Brancher sur le bac à sable SAFINUM (https://safinum.cm/sandbox/docs)

Ici, notre moteur est la « boîte du milieu » : la passerelle SAFINUM **nous appelle** à chaque tour sur `POST /middleware`, puis nous appelons l'API bancaire.

```bash
cd engine
cp .env.example .env                 # puis coller la clé sbx_… dans SAFINUM_TEAM_KEY
npm run probe -- 2376XXXXXXXX        # vérifie la clé et montre les réponses brutes de l'API
npm start                            # BACKEND=safinum (lu dans .env)
cloudflared tunnel --url http://localhost:3000     # dans un 2e terminal → URL https publique
npm run register -- https://xxxx.trycloudflare.com # déclare /middleware pour ussd, mobile, web
```

Ensuite, ouvrir https://safinum.cm/sandbox/ussd (ou mobile, web), choisir l'équipe et un compte de test, laisser la langue sur « non précisée », et écrire en haoussa.
Le panneau « Diagnostics » montre ce que verra le jury.
Le terminal affiche chaque tour : intention, statut, opération et nombre d'appels bancaires.
`GET /v1/gateway-log` affiche les messages bruts reçus de la passerelle.

**À refaire à chaque nouvelle URL de tunnel :** `npm run register -- <nouvelle URL>`. Pendant l'évaluation, la configuration est gelée (`CONFIG_LOCKED`) : déclarez l'URL définitive avant.

Règles officielles respectées par le moteur :

| Règle SAFINUM | Comment |
|---|---|
| `X-Team-Key` + `X-Trace-Id` sur chaque appel bancaire | `backend/safinum.js` + `context.js` (le trace_id du tour suit tous les appels) |
| Pas de confirmation dans le tour qui initie | Tour N : `POST /transactions` (en attente) + relecture. Tour N+1 : `/confirm` |
| Correction avant confirmation | `POST /transactions/{id}/update`, frais recalculés, nouvelle relecture, intention `CORRECTION` |
| Intentions de la liste officielle uniquement | `STANDARD_INTENTS` dans `engine.js` |
| USSD : 182 septets, GSM-7 | `channels/format.js` : ɗ→d, ƙ→k, ɓ→b, comptage en septets, coupe propre |
| Ambiguïté = `CLARIFICATION_NEEDED`, jamais deviner | Homonymes, montant manquant, deux montants |
| Codes d'erreur jamais affichés tels quels | `explainBankError()` traduit chaque code |
| Multicanal : même numéro | La conversation est rattachée au **numéro**, pas au canal : l'opération en attente est retrouvée |
| Délai par canal (3 s USSD) | Budget partagé entre nos appels bancaires (`deadline`), appels en parallèle |

## Continuité multicanale (V7)

La mémoire est rattachée au **numéro**, et enregistrée dans `engine/data/sessions.json` : elle survit à un redémarrage.

- **Langue** : la langue choisie sur l'USSD s'applique à l'appli mobile et web quand la passerelle n'en annonce pas.
- **Opération en attente** : à l'ouverture de l'USSD, le moteur la cherche dans notre mémoire **puis à la banque**, ce qui couvre une opération commencée sur l'appli. Il la relit en version compacte (total jamais coupé) et propose `1. Confirmer / 2. Annuler / 3. Menu`. Si elle a déjà été exécutée ailleurs, la banque répond `TX_NOT_PENDING` : pas de double débit.
- **Dernier échec** (solde insuffisant, plafond) : expliqué une fois au retour, dans les 30 minutes, avec « Réessayer (autre montant) », qui garde le même bénéficiaire.

## Voix (V9) : Piper + enregistrements du linguiste

```bash
npm run voix          # terminal 4 : serveur vocal Piper (installé dans ~/safinum-voix)
npm start             # terminal 1 : le moteur appelle Piper sur http://127.0.0.1:5000
```

- `POST /v1/tts` avec `{ lang, parts }` ou `{ lang, text }` renvoie un **WAV**. Chaque réponse du moteur contient `speech`, prêt à envoyer.
- Avant la lecture, le moteur prépare le texte : les **montants en lettres** (*5 000 FCFA → dubu biyar sefa*), car la voix haoussa a été entraînée sans chiffres, et les **numéros chiffre par chiffre**.
- **Voix hybride** : pour une phrase fixe, le moteur utilise `voix/<langue>/<clé>.wav` s'il existe (voix du linguiste), sinon Piper. Les morceaux sont assemblés en un seul audio.
- Liste des phrases à enregistrer : `npm run voix:script`, puis `voix/script-enregistrement-ha.csv`.
- Import des enregistrements du linguiste (dossier ou zip, m4a, mp3…) : `npm run voix:convertir -- <dossier ou zip>` (nécessite `ffmpeg`) — voir `voix/README.md`.
- Diagnostic : `GET /v1/tts/health`. Si Piper est éteint, le moteur continue de fonctionner, simplement sans voix.
- Licence de la voix Murya (adab-tech) : **CC-BY-NC-SA 4.0**, usage non commercial. La voix enregistrée par le linguiste vous appartient.
- Hors contrat SAFINUM : leur passerelle n'accepte que du texte. La voix sert notre page de démo et les futurs partenaires (serveur vocal).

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
| `src/backend/` | `safinum.js` (API bancaire réelle, X-Team-Key + X-Trace-Id) et `mock.js` (démo hors ligne), même interface |
| `src/gateway.js` | Contrat de la passerelle SAFINUM : tours USSD/mobile/web et écrans `ui_translation` |
| `src/context.js` | Contexte d'un tour (trace, échéance, appels bancaires), propagé sans paramètre |
| `src/persistence.js` | Sessions sauvegardées sur disque (reprise après redémarrage, 24 h) |
| `src/ui/` | Catalogues des écrans de l'appli (haoussa, anglais) + contrôle des `{placeholders}` |
| `src/tts/` | Voix : texte prononçable, Piper, enregistrements du linguiste |
| `src/security.js` | Cloisonnement du tunnel public, masquage des numéros, en-têtes de sécurité |
| `extension-voix/` | Extension navigateur qui ajoute la voix « Lingago Hausa » |

## Garanties de sécurité (à mettre en avant devant le jury)

1. **Aucune exécution sans « oui » explicite.** Chaque transfert, achat ou paiement passe par un récapitulatif (montant, bénéficiaire, frais, total).
2. **Montants jamais inventés.** Ils sont lus dans le texte de l'utilisateur ou viennent du backend. `render()` refuse toute réponse où une valeur a été altérée.
3. **Aucune phrase rédigée librement.** Les réponses viennent uniquement des modèles relus par le linguiste.
4. **Transparence linguistique.** Chaque réponse indique `validation.linguistically_validated` et liste les phrases pas encore relues.
5. **Code PIN.** Un message contenant un PIN déclenche un avertissement et n'est pas journalisé : les chiffres sont masqués.
6. **Solde insuffisant.** Il est détecté avant la confirmation, et rien n'est débité.
7. **Création et confirmation séparées.** Une opération est créée « en attente » ; elle n'est confirmée qu'au tour suivant, sur un « oui » explicite (jamais dans la même trace).
8. **Traçabilité.** Chaque appel bancaire porte la clé d'équipe et le `X-Trace-Id` du tour ; chaque tour est journalisé (intention, paramètres, appels, durée).
9. **Tunnel cloisonné.** Par l'adresse publique, seules la passerelle (`/middleware`), la voix et l'état de santé répondent ; traces, journal et page de démo restent locaux (403). `EXPOSE_DEBUG=1` pour les rouvrir.
10. **Secrets et journaux.** La clé d'équipe reste dans `.env` (jamais commité) ; les numéros sont masqués dans le terminal (`2376•••••914`).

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

- [ ] **Valider le haoussa auprès des organisateurs.** Il n'est pas dans la liste du bac à sable. Faut-il passer par « non précisée », et la valeur `hau` est-elle acceptée ?
- [ ] `npm run probe` avec la vraie clé, puis ajuster les noms de champs dans `backend/safinum.js` si besoin (corps de `POST /transactions` pour crédit et facture, valeurs de `status`).
- [ ] Observer le format réel des messages **mobile** et **web** (`mode: ui_translation`) dans `GET /v1/gateway-log`.
- [ ] Relecture linguistique : `corpus-linguiste.csv`, puis `haValidated: true`.
- [ ] SMS, GAB et serveur vocal : documentés par SAFINUM mais « pas encore servis » (v2).

## Voix dans le bac à sable (V9.2)

Le panneau « Lecture vocale » du bac à sable utilise les voix du navigateur. Le dossier
`extension-voix/` est une extension Chrome qui ajoute la voix **« Lingago Hausa »** (langue `ha`) :
la page la choisit automatiquement pour le haoussa, à la place de « Google français ».
Installation : voir `extension-voix/README.md`.

## Canaux v2 : SMS, guichet automatique (GAB), serveur vocal (V10)

| Canal | Ce que fait Lingago |
|---|---|
| `sms` | Chaque SMS arrive seul (`session_id: null`) : la mémoire est tenue **par numéro** (opération à confirmer au SMS suivant). Réponse immédiate (200), GSM-7 uniquement, **3 segments au plus** (les phrases d'introduction sautent d'abord, le récapitulatif reste entier). |
| `atm` | Même contrat que mobile/web (`ui_translation`), écrans `atm_*` : 40 colonnes, touches de 18 caractères, placeholders contrôlés. |
| `ivr` | Décroché → choix de langue (« Danna 1 don: Hausa… »), puis menus au clavier (DTMF) **ou à la voix** : la parole (WAV base64) est transcrite par Whisper en local (`npm run asr`). Texte ≤ 400 caractères ; en plus, `response.audio` pointe vers **notre** voix (MP3 Piper n°5 + phrases du linguiste) servie sur `/ivr-audio/…`. |

Déclarer les 6 canaux : `npm run register -- https://<adresse-publique>`.
Notre audio de serveur vocal n'est pas lisible derrière ngrok gratuit (page d'avertissement) : pour l'entendre côté jury, déclarer `ivr` avec une adresse cloudflared (`npm run register -- https://xxx.trycloudflare.com ivr`). Sinon le simulateur lit le texte (aucune pénalité).
Reconnaissance vocale (une fois) : `~/safinum-voix/.venv/bin/pip install faster-whisper`, puis `npm run asr` (modèle `small`, téléchargé au premier lancement ; `ASR_MODEL=base` plus rapide). État : `http://localhost:3000/v1/asr/health`.

## Surligneur de lecture et voix du linguiste (V11)

- **Page de démo** : pendant la lecture (🔊 Saurara), la phrase lue est éclairée et le mot prononcé surligné ; second clic = arrêt.
  `POST /v1/tts` avec `"format": "json"` renvoie l'audio **et** la chronologie des mots (durée exacte de chaque morceau, mots répartis selon leur longueur prononcée).
- **Extension « Lingago Hausa »** : envoie les événements standard `word` et `sentence` (position du mot lu) à toute page qui lit avec la voix.
  Option **désactivée par défaut** : surligner le mot lu sur les pages du bac à sable (API CSS Custom Highlight : aucun texte de la page modifié).
- **Voix du linguiste** : `npm run voix:convertir -- <dossier ou zip>` ; utilisées automatiquement, gardées en mémoire.
  Fichiers au nom muet (notes vocales WhatsApp) : page **http://localhost:3000/voix** pour les écouter, vérifier la phrase pré-attribuée et valider.
