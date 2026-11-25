#!/usr/bin/env python3
"""Lifeline local static server for macOS (localhost only, read-only static files)."""

import argparse
import http.server
import os
import signal
import socketserver
import sys
import urllib.parse
import urllib.request

DEFAULT_PORT = 47331
PORT_PROBE_COUNT = 40
PID_FILE = '/tmp/lifeline-v020-server.pid'

MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
}


def ping_same_lifeline(port: int, expected_root: str) -> bool:
    url = f'http://127.0.0.1:{port}/__lifeline_ping'
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(url, timeout=0.4) as resp:
            body = resp.read().decode('utf-8', errors='ignore').strip()
            return os.path.realpath(body) == expected_root if body else False
    except Exception:
        return False


class ThreadingServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = False


def make_handler(root: str):
    class LifelineHandler(http.server.BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'

        def log_message(self, format, *args):
            return

        def _serve(self, head_only: bool):
            parsed = urllib.parse.urlsplit(self.path)
            req_path = urllib.parse.unquote(parsed.path)
            if req_path == '/__lifeline_ping':
                data = root.encode('utf-8')
                self.send_response(200)
                self.send_header('Content-Type', 'text/plain; charset=utf-8')
                self.send_header('Cache-Control', 'no-store')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                if not head_only:
                    self.wfile.write(data)
                return

            if req_path == '/':
                req_path = '/index.html'

            rel = req_path.lstrip('/')
            parts = [p for p in rel.split('/') if p]
            if any(p.startswith('.') or p == '..' for p in parts):
                self.send_error(404)
                return

            full = os.path.realpath(os.path.join(root, *parts))
            try:
                inside = os.path.commonpath([root, full]) == root
            except ValueError:
                inside = False

            if not inside or not os.path.isfile(full):
                self.send_error(404)
                return

            ext = os.path.splitext(full)[1].lower()
            ctype = MIME_TYPES.get(ext, 'application/octet-stream')
            try:
                with open(full, 'rb') as f:
                    data = f.read()
            except OSError:
                self.send_error(500)
                return

            self.send_response(200)
            self.send_header('Content-Type', ctype)
            self.send_header('Cache-Control', 'no-cache')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            if not head_only:
                self.wfile.write(data)

        def do_GET(self):
            self._serve(False)

        def do_HEAD(self):
            self._serve(True)

    return LifelineHandler


def main():
    parser = argparse.ArgumentParser(description='Lifeline local static server')
    parser.add_argument('--port', type=int, default=DEFAULT_PORT)
    parser.add_argument('--pid-file', default=PID_FILE)
    parser.add_argument('--probe-only', action='store_true')
    args = parser.parse_args()

    root = os.path.realpath(os.path.dirname(os.path.abspath(__file__)))
    pid_file = args.pid_file

    # Check if this exact Lifeline folder is already running on any probed port
    for offset in range(PORT_PROBE_COUNT):
        p = args.port + offset
        if ping_same_lifeline(p, root):
            print(f'REUSE http://localhost:{p}/', flush=True)
            return 0

    if args.probe_only:
        return 1

    server = None
    bound_port = None
    handler = make_handler(root)
    for offset in range(PORT_PROBE_COUNT):
        p = args.port + offset
        try:
            server = ThreadingServer(('127.0.0.1', p), handler)
            bound_port = p
            break
        except OSError:
            continue

    if server is None or bound_port is None:
        print(f'ERROR ports {args.port}-{args.port + PORT_PROBE_COUNT - 1} are busy', file=sys.stderr, flush=True)
        return 1

    my_pid = os.getpid()
    try:
        with open(pid_file, 'w', encoding='utf-8') as f:
            f.write(f'{my_pid}\n{bound_port}\n{root}\n')
    except OSError:
        pass

    def cleanup_pid():
        try:
            if os.path.isfile(pid_file):
                with open(pid_file, 'r', encoding='utf-8') as f:
                    first = f.readline().strip()
                if first == str(my_pid):
                    os.remove(pid_file)
        except OSError:
            pass

    def handle_stop(signum, frame):
        cleanup_pid()
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, handle_stop)
    signal.signal(signal.SIGINT, handle_stop)

    print(f'READY http://localhost:{bound_port}/', flush=True)
    try:
        server.serve_forever()
    except (KeyboardInterrupt, SystemExit):
        pass
    finally:
        server.server_close()
        cleanup_pid()
    return 0


if __name__ == '__main__':
    sys.exit(main())
