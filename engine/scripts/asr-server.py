"""Serveur de reconnaissance vocale Lingago (faster-whisper, libre et gratuit).

  POST /transcribe?lang=ha   corps : WAV (8 ou 16 kHz)  ->  {"text": "...", "language": "ha"}
  GET  /health

Lancé par « npm run asr ». Modèle : ASR_MODEL (défaut « small » ; « base » plus rapide,
« medium » plus précis mais lent sur un portable). Téléchargé au premier lancement.
"""
import io, json, os, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

from faster_whisper import WhisperModel

MODEL = os.environ.get("ASR_MODEL", "small")
PORT = int(os.environ.get("ASR_PORT", "5001"))
print(f"Chargement du modèle Whisper « {MODEL} »…", flush=True)
model = WhisperModel(MODEL, device="cpu", compute_type="int8")
print(f"Reconnaissance vocale prête sur http://127.0.0.1:{PORT}", flush=True)


class Handler(BaseHTTPRequestHandler):
    def _send(self, status, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if urlparse(self.path).path == "/health":
            return self._send(200, {"model": MODEL})
        self._send(404, {"error": "route inconnue"})

    def do_POST(self):
        url = urlparse(self.path)
        if url.path != "/transcribe":
            return self._send(404, {"error": "route inconnue"})
        lang = (parse_qs(url.query).get("lang") or [None])[0]
        length = int(self.headers.get("content-length", 0))
        if not length or length > 3_000_000:
            return self._send(400, {"error": "audio absent ou trop long"})
        audio = io.BytesIO(self.rfile.read(length))
        t0 = time.time()
        segments, info = model.transcribe(audio, language=lang, beam_size=1, vad_filter=False,
                                          condition_on_previous_text=False)
        text = " ".join(s.text.strip() for s in segments).strip()
        ms = int((time.time() - t0) * 1000)
        print(f"[{info.language}] {ms} ms : {text}", flush=True)
        self._send(200, {"text": text, "language": info.language, "ms": ms})

    def log_message(self, *args):
        pass


ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
