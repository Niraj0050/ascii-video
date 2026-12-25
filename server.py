"""Local server for ASCII Studio with YouTube / Instagram / social link support.

Run:
    python server.py
Then open:
    http://127.0.0.1:8765

Notes:
- Serves the static website (index.html, style.css, app.js, ffmpeg-worker.js).
- Exposes GET /api/status so the frontend knows local link fetching is available.
- Exposes GET /api/fetch?url=<URL> using yt-dlp on your own IP to fetch a
  browser-ready MP4 (<=720p, cached in your OS temp folder — never in this repo).
- Exposes GET /api/video/<id> with HTTP Range support for smooth seeking/trimming.
"""

import hashlib
import json
import mimetypes
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HOST = "127.0.0.1"
PORT = 8765
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
CACHE_DIR = os.path.join(tempfile.gettempdir(), "ascii_studio_cache")
MAX_CACHED_FILES = 12

os.makedirs(CACHE_DIR, exist_ok=True)
_download_locks = {}
_locks_guard = threading.Lock()


def get_lock(key):
    with _locks_guard:
        if key not in _download_locks:
            _download_locks[key] = threading.Lock()
        return _download_locks[key]


def prune_cache():
    try:
        files = [
            os.path.join(CACHE_DIR, f)
            for f in os.listdir(CACHE_DIR)
            if f.endswith((".mp4", ".webm", ".mov", ".mkv"))
        ]
        if len(files) <= MAX_CACHED_FILES:
            return
        files.sort(key=lambda p: os.path.getmtime(p))
        for old in files[: len(files) - MAX_CACHED_FILES]:
            try:
                os.remove(old)
            except OSError:
                pass
    except OSError:
        pass


def has_yt_dlp():
    try:
        res = subprocess.run(
            [sys.executable, "-m", "yt_dlp", "--version"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        return res.returncode == 0
    except Exception:
        return False


def find_cached_file(cache_id):
    for f in os.listdir(CACHE_DIR):
        if f.startswith(cache_id + ".") and not f.endswith((".part", ".ytdl", ".temp")):
            path = os.path.join(CACHE_DIR, f)
            if os.path.isfile(path) and os.path.getsize(path) > 0:
                return path, f
    return None, None


def download_video(url):
    """Downloads a <=720p browser-friendly video using yt-dlp and returns (cache_id, filename, title)."""
    url = url.strip()
    if not re.match(r"^https?://", url, re.I):
        raise ValueError("URL must start with http:// or https://")

    cache_id = hashlib.sha256(url.encode("utf-8")).hexdigest()[:16]
    lock = get_lock(cache_id)

    with lock:
        existing_path, existing_name = find_cached_file(cache_id)
        if existing_path:
            os.utime(existing_path, None)
            return cache_id, existing_name, ""

        out_tmpl = os.path.join(CACHE_DIR, f"{cache_id}.%(ext)s")
        # Prefer single-file H.264 MP4 <= 720p so no ffmpeg merge is required & Chrome plays it natively
        fmt = (
            "best[ext=mp4][vcodec^=avc1][height<=720]/"
            "best[ext=mp4][vcodec^=avc1]/"
            "best[ext=mp4][height<=720]/"
            "best[ext=mp4]/"
            "best[ext=webm][height<=720]/"
            "best"
        )
        cmd = [
            sys.executable,
            "-m",
            "yt_dlp",
            "--no-playlist",
            "--no-warnings",
            "--restrict-filenames",
            "-f",
            fmt,
            "--print",
            "after_move:title",
            "-o",
            out_tmpl,
            url,
        ]
        res = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=180,
        )
        if res.returncode != 0:
            err = (res.stderr or res.stdout or "yt-dlp failed").strip()
            last_line = err.splitlines()[-1] if err else "Download failed"
            raise RuntimeError(last_line)

        found_path, found_name = find_cached_file(cache_id)
        if not found_path:
            raise RuntimeError("Download finished, but output video file was not found.")

        title = (res.stdout or "").strip().splitlines()
        title_str = title[-1].strip() if title else ""
        prune_cache()
        return cache_id, found_name, title_str


class AsciiStudioHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def send_json(self, status, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/status":
            self.send_json(
                200,
                {
                    "ok": True,
                    "ytdlp": has_yt_dlp(),
                    "cacheDir": CACHE_DIR,
                },
            )
            return

        if parsed.path == "/api/fetch":
            params = parse_qs(parsed.query)
            url = (params.get("url") or [""])[0].strip()
            if not url:
                self.send_json(400, {"error": "Missing 'url' query parameter."})
                return
            if not has_yt_dlp():
                self.send_json(
                    500,
                    {"error": "yt-dlp is not installed. Run: uv pip install yt-dlp"},
                )
                return
            try:
                t0 = time.time()
                cache_id, filename, title = download_video(url)
                self.send_json(
                    200,
                    {
                        "id": cache_id,
                        "filename": filename,
                        "title": title,
                        "videoUrl": f"/api/video/{filename}",
                        "elapsed": round(time.time() - t0, 1),
                    },
                )
            except subprocess.TimeoutExpired:
                self.send_json(504, {"error": "Download timed out (video may be too long)."})
            except Exception as exc:
                self.send_json(500, {"error": str(exc)})
            return

        if parsed.path.startswith("/api/video/"):
            filename = os.path.basename(parsed.path[len("/api/video/") :])
            full_path = os.path.join(CACHE_DIR, filename)
            if not os.path.isfile(full_path):
                self.send_json(404, {"error": "Cached video not found."})
                return
            self.serve_video_with_range(full_path)
            return

        super().do_GET()

    def serve_video_with_range(self, file_path):
        file_size = os.path.getsize(file_path)
        content_type = mimetypes.guess_type(file_path)[0] or "video/mp4"
        range_header = self.headers.get("Range")

        start = 0
        end = file_size - 1
        status = 200

        if range_header and range_header.startswith("bytes="):
            m = re.match(r"bytes=(\d*)-(\d*)", range_header)
            if m:
                if m.group(1):
                    start = int(m.group(1))
                if m.group(2):
                    end = min(int(m.group(2)), file_size - 1)
                if start >= file_size or start > end:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{file_size}")
                    self.end_headers()
                    return
                status = 206

        length = end - start + 1
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
        self.end_headers()

        try:
            with open(file_path, "rb") as f:
                f.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = f.read(min(64 * 1024, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, format, *args):
        if "/api/" in (args[0] if args else ""):
            super().log_message(format, *args)


def main():
    ytdlp_ok = has_yt_dlp()
    print(f"ASCII Studio local server: http://{HOST}:{PORT}")
    print(f"YouTube / Instagram (yt-dlp): {'READY' if ytdlp_ok else 'NOT INSTALLED'}")
    print(f"Temp video cache: {CACHE_DIR}")
    print("Press Ctrl+C to stop.")
    server = ThreadingHTTPServer((HOST, PORT), AsciiStudioHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
