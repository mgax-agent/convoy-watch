#!/usr/bin/env python3
"""Serves public/ and stores battle records and feedback. Standard library only.

GET  /          the game
POST /games     one battle record, saved as games/<id>.json
POST /feedback  one comment on a point, saved as feedback/<id>.json
Settings (environment): HOST (127.0.0.1), PORT (8037), GAMES_DIR (./games),
FEEDBACK_DIR (./feedback)
"""
import json, os, re, tempfile
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
STORES = {
    "games": Path(os.environ.get("GAMES_DIR", ROOT / "games")),
    "feedback": Path(os.environ.get("FEEDBACK_DIR", ROOT / "feedback")),
}
MAX_BYTES = 1_000_000
MAX_FILES = 5000


class Handler(SimpleHTTPRequestHandler):
    timeout = 20

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def reply(self, code, text):
        body = text.encode()
        self.send_response(code)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        self.close_connection = True
        store = STORES.get(self.path.rstrip("/").rsplit("/", 1)[-1])
        if store is None:
            return self.reply(404, "not found")
        # Requiring JSON makes browsers block cross-site posts (no CORS headers here)
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, "json only")
        try:
            size = int(self.headers.get("Content-Length", ""))
        except ValueError:
            return self.reply(411, "length required")
        if not 0 < size <= MAX_BYTES:
            return self.reply(413, "too large")
        try:
            record = json.loads(self.rfile.read(size))
            rid = record["id"]
            if not re.fullmatch(r"g[a-z0-9]{6,30}", rid):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return self.reply(400, "bad record")
        target = store / f"{rid}.json"
        if not target.exists() and sum(1 for _ in store.glob("*.json")) >= MAX_FILES:
            return self.reply(507, "store full")
        fd, tmp = tempfile.mkstemp(dir=store, suffix=".tmp")
        with os.fdopen(fd, "w") as f:
            json.dump(record, f, separators=(",", ":"))
        os.replace(tmp, target)
        self.reply(201, "saved")


if __name__ == "__main__":
    for store in STORES.values():
        store.mkdir(parents=True, exist_ok=True)
    addr = os.environ.get("HOST", "127.0.0.1"), int(os.environ.get("PORT", "8037"))
    print("Convoy Watch on http://%s:%d" % addr, flush=True)
    ThreadingHTTPServer(addr, partial(Handler, directory=str(ROOT / "public"))).serve_forever()
