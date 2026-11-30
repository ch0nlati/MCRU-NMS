import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer


class Handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: bytes = b"") -> None:
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/health":
            self._send(200, b'{"status":"ok"}')
        else:
            self._send(404, b'{"error":"not found"}')

    def do_POST(self) -> None:  # noqa: N802
        length = int(self.headers.get("content-length", "0"))
        raw = self.rfile.read(length)
        try:
            payload = json.loads(raw.decode("utf-8"))
            print("ALERT", json.dumps(payload, ensure_ascii=False), flush=True)
        except Exception:
            print("ALERT_RAW", raw.decode("utf-8", "replace"), flush=True)
        self._send(200, b'{"status":"accepted"}')

    def log_message(self, fmt: str, *args) -> None:
        print("HTTP", fmt % args, flush=True)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 9095
    print(f"alert-sink listening on :{port}", flush=True)
    HTTPServer(("0.0.0.0", port), Handler).serve_forever()
