#!/usr/bin/env bash
# Lance la reconnaissance vocale (faster-whisper) dans l'environnement Python de ~/safinum-voix.
#   npm run asr                 (modèle « small »)
#   ASR_MODEL=base npm run asr  (plus rapide, moins précis)
# Installation (une fois) : ~/safinum-voix/.venv/bin/pip install faster-whisper
set -euo pipefail
PIPER_HOME="${PIPER_HOME:-$HOME/safinum-voix}"
PY="$PIPER_HOME/.venv/bin/python3"
[ -x "$PY" ] || { echo "Environnement Python introuvable dans $PIPER_HOME"; exit 1; }
"$PY" -c "import faster_whisper" 2>/dev/null || { echo "Installer d'abord : $PIPER_HOME/.venv/bin/pip install faster-whisper"; exit 1; }
exec "$PY" "$(dirname "$0")/asr-server.py"
