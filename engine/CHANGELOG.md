# Historique — équipe Lingago

| Version | Date | Apport |
|---|---|---|
| Présélection | nov. 2026 | Extension Chrome : traduction d'une page en haoussa (dictionnaire + MyMemory), montants protégés, survol du texte d'origine, commande vocale |
| V1 | 24/11 | Moteur linguistique : compréhension haoussa/français, dialogue à états, réponses validées, démo 6 canaux |
| V2–V3 | 25/11 | Branchement au bac à sable : passerelle `/middleware`, API bancaire réelle (X-Team-Key, X-Trace-Id) |
| V4–V5 | 25/11 | Mobile et web : traduction des écrans (`ui_translation`), placeholders et longueurs contrôlés |
| V6 | 26/11 | Écran d'accueil réel à 100 %, statuts SAFINUM, filtres de l'historique, glossaire USSD paginé |
| V7 | 26/11 | Écran de choix de langue USSD, langue retenue par numéro ; continuité multicanale (opération en attente, dernier échec), sessions persistantes |
| V8 | 26/11 | Anglais, troisième langue (USSD et écrans de l'appli) |
| V9 | 27/11 | Voix : Piper haoussa (voix n°5 choisie par le linguiste) + enregistrements du linguiste |
| V9.1–V9.2 | 27/11 | Prononciation (minuscules, montants, heures) ; extension « Lingago Hausa » pour la lecture vocale du bac à sable |
| V9.3 | 27/11 | Audit : tunnel public cloisonné, numéros masqués dans les journaux, en-têtes de sécurité, documentation |
| V10 | 27/11 | Canaux v2 : SMS (sans session, 3 segments GSM-7), guichet automatique (écrans atm_*), serveur vocal (DTMF, parole via Whisper local, notre voix en MP3 dans response.audio) |
| V10.1–V10.2 | 27/11 | Voix sans signes inconnus ; guichet automatique traduit (47 textes, haoussa et anglais) ; spécification OpenAPI 3 |
| V11 | 28/11 | Surligneur de lecture (page de démo, événements word/sentence de l'extension, option sur les pages du bac à sable) ; import des enregistrements du linguiste (zip ou dossier, volume harmonisé) gardés en mémoire et reconnus aussi par leur texte ; synthèse des morceaux en parallèle ; audit final |
| V11.1 | 28/11 | Page « Attribuer les voix » (/voix) : enregistrements WhatsApp du linguiste pré-attribués (ordre d'envoi et durée, ou Whisper), doublons écartés, validation à l'oreille puis conversion immédiate |
