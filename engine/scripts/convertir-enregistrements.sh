#!/usr/bin/env bash
# Convertit les enregistrements du linguiste (m4a, mp3, ogg, wav…) au format de Piper :
# WAV PCM 16 bits, mono, 22 050 Hz, avec les silences de début et de fin retirés.
#
#   npm run voix:convertir -- ~/Téléchargements/enregistrements        (langue : ha)
#   npm run voix:convertir -- ~/Téléchargements/recordings fr
#
# Chaque fichier doit porter le nom de sa clé : menu.title.m4a → voix/ha/menu.title.wav
set -euo pipefail

SRC="${1:?Usage : npm run voix:convertir -- <dossier> [langue]}"
LANG_CODE="${2:-ha}"
DEST="$(cd "$(dirname "$0")/.." && pwd)/voix/${LANG_CODE}"

command -v ffmpeg >/dev/null || { echo "ffmpeg manquant : sudo apt install -y ffmpeg"; exit 1; }
mkdir -p "$DEST"

count=0
shopt -s nullglob nocaseglob
for f in "$SRC"/*.{wav,m4a,mp3,ogg,opus,aac,webm,3gp}; do
  name="$(basename "${f%.*}")"
  ffmpeg -loglevel error -y -i "$f" \
    -af "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse" \
    -ar 22050 -ac 1 -sample_fmt s16 "$DEST/$name.wav"
  echo "✔ $name.wav"
  count=$((count + 1))
done
echo "$count fichier(s) converti(s) dans $DEST"
