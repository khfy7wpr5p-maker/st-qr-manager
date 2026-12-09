"""Run the IndexedDB acceptance suite on a disposable loopback origin."""
import argparse
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import subprocess
import tempfile
import time
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
MODULES = {"/browser/storage.mjs", "/src/storage.mjs", "/src/vault.mjs"}
MODULES.update({"/browser/roster.mjs", "/src/roster.mjs", "/src/expiry.mjs", "/src/organizer.mjs"})
MODULES.update({"/src/qr-image.mjs", "/src/qr-dialog.mjs", "/sw.js", "/browser/qr.mjs"})
MODULES.update({"/src/list.mjs", "/src/list-store.mjs", "/browser/list.mjs"})
STATIC = {"/src/defter.html": "text/html","/index.html": "text/html", "/organizer.css": "text/css"}
PAGE = rb"""<!doctype html><meta charset="utf-8"><title>QR storage tests</title>
<script type="module">
try {
  const {run, checkReopen} = await import('/browser/storage.mjs');
  if (location.search === '?reopen') {
    await checkReopen();
    const {checkRosterRestart} = await import('/browser/roster.mjs');
    await checkRosterRestart();
    await (await import("/browser/list.mjs")).checkListRestart();
  }
  else {
    await run();
    const {runRoster} = await import('/browser/roster.mjs');
    await runRoster();
    await (await import("/browser/list.mjs")).testList();
  }
  await fetch('/pass', {method:'POST'});
} catch (error) {
  await fetch('/fail', {method:'POST', body:String(error) + '\n' + (error.stack || '')});
}
</script>"""


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if getattr(self.server, "app_offline", False) and (path in STATIC or path.startswith("/src/") or path == "/sw.js"):
            self.send_error(503)
            return
        if path == "/":
            body, mime = PAGE, "text/html"
        elif path in STATIC and (ROOT / path[1:]).is_file():
            body, mime = (ROOT / path[1:]).read_bytes(), STATIC[path]
        elif path in MODULES and (ROOT / path[1:]).is_file():
            body, mime = (ROOT / path[1:]).read_bytes(), "text/javascript"
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", mime)
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path in ("/test-offline", "/test-online"):
            self.server.app_offline = self.path == "/test-offline"
            self.send_response(204)
            self.end_headers()
            return
        if self.path not in ("/step", "/pass", "/fail"):
            self.send_error(404)
            return
        size = min(int(self.headers.get("Content-Length", 0)), 8192)
        message = self.rfile.read(size).decode("utf-8", errors="replace")
        if message:
            print(message, flush=True)
        if self.path != "/step":
            self.server.result = self.path
        self.send_response(204)
        self.end_headers()

    def log_message(self, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", default="google-chrome")
    parser.add_argument("--webkitgtk", action="store_true")
    args = parser.parse_args()
    with HTTPServer(("127.0.0.1", 0), Handler) as server, tempfile.TemporaryDirectory() as profile:
        server.timeout = 0.5
        url = f"http://127.0.0.1:{server.server_port}/"
        env = os.environ.copy()
        if args.webkitgtk:
            for key in ("XDG_DATA_HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME"):
                env[key] = str(Path(profile) / key)
        flags = [] if args.webkitgtk else [
            "--headless", "--disable-gpu", "--disable-dev-shm-usage", f"--user-data-dir={profile}"
        ]
        for phase in ("", "?reopen"):
            server.result = None
            process = subprocess.Popen([args.browser, *flags, url + phase], env=env)
            try:
                deadline = time.monotonic() + 100
                while server.result is None and process.poll() is None and time.monotonic() < deadline:
                    server.handle_request()
                if server.result != "/pass":
                    raise SystemExit(f"Browser suite failed ({server.result or 'no result'})")
            finally:
                if process.poll() is None:
                    process.terminate()
                    try:
                        process.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait()


if __name__ == "__main__":
    main()
