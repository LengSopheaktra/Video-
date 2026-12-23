import http.server
import socketserver
import json
import os
import sys
import uuid
import shutil
import tempfile
import subprocess
import urllib.parse
import threading
import webbrowser

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
OPEN_BROWSER = "--open" in sys.argv[1:]
PORT = int(ARGS[0]) if ARGS else 8765
ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT_DIR)

JOBS = {}

def has_ffmpeg():
    return shutil.which("ffmpeg") is not None

def mix_sfx_into_mov(video_mov, sfx_events, duration, out_mov):
    valid = []
    for ev in (sfx_events or []):
        rel = ev.get("file", "")
        full = os.path.normpath(os.path.join(ROOT_DIR, rel))
        if full.startswith(ROOT_DIR) and os.path.isfile(full):
            valid.append((full, max(0.0, float(ev.get("time", 0))), float(ev.get("vol", 0.6))))
    if not valid:
        shutil.move(video_mov, out_mov)
        return

    cmd = ["ffmpeg", "-y", "-i", video_mov]
    for full, _, _ in valid:
        cmd.extend(["-i", full])

    filters = []
    amix_inputs = []
    for i, (_, t_sec, vol) in enumerate(valid, start=1):
        ms = int(round(t_sec * 1000))
        lbl = f"a{i}"
        filters.append(f"[{i}:a]volume={vol:.3f},adelay={ms}|{ms}[{lbl}]")
        amix_inputs.append(f"[{lbl}]")

    filter_str = ";".join(filters) + f";{''.join(amix_inputs)}amix=inputs={len(valid)}:normalize=0,apad,atrim=0:{duration:.3f}[aout]"
    cmd.extend([
        "-filter_complex", filter_str,
        "-map", "0:v",
        "-map", "[aout]",
        "-c:v", "copy",
        "-c:a", "pcm_s16le",
        "-shortest",
        out_mov
    ])
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if res.returncode != 0 or not os.path.isfile(out_mov):
        shutil.move(video_mov, out_mov)
    else:
        try:
            os.remove(video_mov)
        except OSError:
            pass


class StudioHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def log_message(self, fmt, *args):
        if "/api/render/frame" in (args[0] if args else ""):
            return
        super().log_message(fmt, *args)

    def _send_json(self, code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/api/ping"):
            self._send_json(200, {"ok": True, "ffmpeg": has_ffmpeg()})
            return
        super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(parsed.query)
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length) if length > 0 else b""

        if parsed.path == "/api/render/start":
            if not has_ffmpeg():
                self._send_json(500, {"ok": False, "error": "FFmpeg not found"})
                return
            cfg = json.loads(body.decode("utf-8") or "{}")
            w = max(16, int(cfg.get("width", 1080)))
            h = max(16, int(cfg.get("height", 1920)))
            if w % 2 == 1: w += 1
            if h % 2 == 1: h += 1
            fps = int(cfg.get("fps", 30))
            duration = float(cfg.get("duration", 4.0))
            sfx_events = cfg.get("sfxEvents", [])

            job_id = uuid.uuid4().hex
            tmp_dir = tempfile.mkdtemp(prefix="khmer_studio_")
            raw_mov = os.path.join(tmp_dir, "raw_alpha.mov")

            cmd = [
                "ffmpeg", "-y",
                "-f", "rawvideo",
                "-pix_fmt", "rgba",
                "-s", f"{w}x{h}",
                "-r", str(fps),
                "-i", "pipe:0",
                "-c:v", "prores_ks",
                "-profile:v", "4444",
                "-pix_fmt", "yuva444p10le",
                "-vendor", "apl0",
                raw_mov
            ]
            proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            JOBS[job_id] = {
                "proc": proc,
                "tmp_dir": tmp_dir,
                "raw_mov": raw_mov,
                "width": w,
                "height": h,
                "fps": fps,
                "duration": duration,
                "sfx_events": sfx_events
            }
            self._send_json(200, {"ok": True, "jobId": job_id, "width": w, "height": h})
            return

        if parsed.path == "/api/render/frame":
            job_id = (qs.get("jobId") or [""])[0]
            job = JOBS.get(job_id)
            if not job:
                self._send_json(404, {"ok": False, "error": "Unknown jobId"})
                return
            try:
                job["proc"].stdin.write(body)
                self._send_json(200, {"ok": True})
            except Exception as exc:
                self._send_json(500, {"ok": False, "error": str(exc)})
            return

        if parsed.path == "/api/render/finish":
            job_id = (qs.get("jobId") or [""])[0]
            job = JOBS.pop(job_id, None)
            if not job:
                self._send_json(404, {"ok": False, "error": "Unknown jobId"})
                return
            proc = job["proc"]
            try:
                proc.stdin.close()
            except Exception:
                pass
            _, err = proc.communicate()
            if proc.returncode != 0 or not os.path.isfile(job["raw_mov"]):
                shutil.rmtree(job["tmp_dir"], ignore_errors=True)
                self._send_json(500, {"ok": False, "error": err.decode("utf-8", errors="ignore")[-400:]})
                return

            final_mov = os.path.join(job["tmp_dir"], "final_alpha.mov")
            mix_sfx_into_mov(job["raw_mov"], job["sfx_events"], job["duration"], final_mov)

            with open(final_mov, "rb") as f:
                mov_bytes = f.read()
            shutil.rmtree(job["tmp_dir"], ignore_errors=True)

            self.send_response(200)
            self.send_header("Content-Type", "video/quicktime")
            self.send_header("Content-Length", str(len(mov_bytes)))
            self.end_headers()
            self.wfile.write(mov_bytes)
            return

        self._send_json(404, {"ok": False, "error": "Not found"})


class ThreadedServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    print(f"Khmer Studio Server running at http://localhost:{PORT} (FFmpeg Alpha MOV Ready: {has_ffmpeg()})")
    with ThreadedServer(("", PORT), StudioHandler) as httpd:
        if OPEN_BROWSER:
            threading.Timer(0.25, lambda: webbrowser.open(f"http://localhost:{PORT}")).start()
        httpd.serve_forever()
