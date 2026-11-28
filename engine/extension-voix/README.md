# Extension « Lingago — Voix haoussa »

Le bac à sable lit les écrans avec les voix **du navigateur** (`speechSynthesis`). Aucun navigateur
n'a de voix haoussa : il se rabat sur « Google français ». Cette extension **ajoute au navigateur
une voix haoussa**, « Lingago Hausa » (langue `ha`), servie par notre moteur (Piper, voix n°5,
montants en lettres, enregistrements du linguiste). On ne modifie aucune page : la page choisit
d'elle-même la voix `ha` disponible.

## Installer (Chrome, Edge, Brave… — Linux, Windows, Mac)
1. Ouvrir `chrome://extensions`
2. Activer **Mode développeur** (en haut à droite)
3. **Charger l'extension non empaquetée** → choisir ce dossier `extension-voix`
4. Recharger la page du bac à sable (F5)

## Régler
Clic droit sur l'icône de l'extension → **Options** :
- adresse du moteur : `http://localhost:3000` sur notre ordinateur,
  `https://tipper-elliptic-stardust.ngrok-free.dev` sur un autre ordinateur ;
- bouton « Tester la voix haoussa » ;
- option : voix française et anglaise Piper.

Prérequis : `npm start` (moteur) et `npm run voix` (Piper) lancés.

## Surligneur (V11)
- Événements `word` et `sentence` : position exacte, dans le texte lu, du mot prononcé.
- Option « Surligner le mot lu sur les pages du bac à sable » (désactivée par défaut) : Chrome
  demande l'accès à safinum.cm ; le mot lu est surligné par un calque de couleur, sans modifier
  le texte de la page. Décocher l'option retire l'accès.
- Après mise à jour de l'extension : chrome://extensions → ⟳ sur la carte « Lingago — Voix haoussa ».
