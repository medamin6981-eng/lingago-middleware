# Enregistrements du linguiste

Un fichier par phrase fixe : `voix/<langue>/<clé>.wav` (ex. `voix/ha/menu.title.wav`),
WAV PCM 16 bits, mono, 22 050 Hz (comme Piper). La liste des phrases et leur clé :
`script-enregistrement-ha.csv` (régénérer avec `npm run voix:script`).

## Importer
    npm run voix:convertir -- ~/Téléchargements/enregistrements       # dossier
    npm run voix:convertir -- ~/Téléchargements/voix-linguiste.zip    # ou archive zip

Noms acceptés : la clé (`menu.title.m4a`) ou le numéro de ligne du script (`1.m4a`, `01 - menu.mp3`).
Formats : m4a, mp3, ogg, opus, aac, amr, wav, flac… Silences retirés, volume harmonisé à −18 LUFS.
Le rapport indique les fichiers non reconnus et la couverture du script.

## Utilisation par le moteur
- Fichiers gardés en mémoire, dossier relu tout seul quand on en ajoute (pas de redémarrage).
- Utilisés pour un morceau « fixe » d'une réponse (par sa clé) **et** dès qu'un texte lu est
  exactement la phrase enregistrée (extension « Lingago Hausa », serveur vocal).
- Les montants, noms et numéros restent lus par Piper ; le tout forme un seul audio.
- État : `http://localhost:3000/v1/tts/health` → `enregistrements: { ha: <nombre> }`.
