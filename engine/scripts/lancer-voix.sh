#!/usr/bin/env bash
# Lance le serveur vocal Piper installé dans ~/safinum-voix (phases 1 à 4).
#   npm run voix
# Dossier différent : PIPER_HOME=/chemin npm run voix
set -euo pipefail

PIPER_HOME="${PIPER_HOME:-$HOME/safinum-voix}"
PY="$PIPER_HOME/.venv/bin/python3"
[ -x "$PY" ] || { echo "Piper introuvable dans $PIPER_HOME (voir la feuille de route, phases 1 à 2)"; exit 1; }

echo "Serveur vocal Piper sur http://127.0.0.1:5000 (voix haoussa : ${TTS_VOICE_HA:-ha_NG-murya-medium})"
exec "$PY" -m piper.http_server -m "${TTS_VOICE_HA:-ha_NG-murya-medium}" --data-dir "$PIPER_HOME/voices" --host 127.0.0.1 --port 5000
