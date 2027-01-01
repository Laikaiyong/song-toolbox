"""Uses the installed app as a person would: starts it, makes a song ready to sing, saves a video, closes the window.

python check.py <song file> <folder for pictures>"""

import ctypes
import json
import os
import subprocess
import sys
import time
import urllib.request
import uuid
from pathlib import Path

import psutil

APP = Path(os.environ["LOCALAPPDATA"]) / "Programs" / "Song Toolbox"
DATA = Path(os.environ["LOCALAPPDATA"]) / "Song Toolbox"
song_file, pictures = Path(sys.argv[1]), Path(sys.argv[2])
pictures.mkdir(parents=True, exist_ok=True)


def until(what: str, test, seconds: int):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            if found := test():
                return found
        except TimeoutError:
            print("no answer to", what)
        time.sleep(1)
    print((DATA / "log.txt").read_text(encoding="utf-8", errors="replace")[-4000:])
    raise SystemExit(f"Waited too long for: {what}")


def call(method: str, path: str, body: bytes | None = None, kind: str = "application/json", seconds: int = 60) -> bytes:
    request = urllib.request.Request(f"{address}/api{path}", body, {"Origin": address, "Content-Type": kind}, method=method)
    with urllib.request.urlopen(request, timeout=seconds) as response:
        return response.read()


def windows_of(pids: set[int]) -> list[str]:
    titles = []

    @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    def look(handle, _):
        owner = ctypes.c_ulong()
        ctypes.windll.user32.GetWindowThreadProcessId(ctypes.c_void_p(handle), ctypes.byref(owner))
        if owner.value in pids and ctypes.windll.user32.IsWindowVisible(ctypes.c_void_p(handle)):
            text = ctypes.create_unicode_buffer(200)
            ctypes.windll.user32.GetWindowTextW(ctypes.c_void_p(handle), text, 200)
            titles.append(text.value)
        return True

    ctypes.windll.user32.EnumWindows(look, 0)
    return titles


launcher = psutil.Popen([APP / "python/pythonw.exe", "-I", APP / "app/launcher.pyw"])
port = until("the engine", lambda: (DATA / "port.txt").exists() and (DATA / "port.txt").read_text(), 200)
address = f"http://127.0.0.1:{port}"
print("started on", port, json.loads(call("GET", "/update")))

engine = next(p for p in launcher.children() if p.name() == "python.exe")
window = until("the window", lambda: next((p for p in launcher.children() if p.name() == "msedge.exe"), None), 60)
until("its title", lambda: any("Song Toolbox" in t for t in windows_of({window.pid, *(c.pid for c in window.children(recursive=True))})), 60)
print("window is open")

mark = uuid.uuid4().hex
form = f'--{mark}\r\nContent-Disposition: form-data; name="file"; filename="{song_file.name}"\r\nContent-Type: audio/mpeg\r\n\r\n'.encode() + song_file.read_bytes() + f"\r\n--{mark}--\r\n".encode()
song = json.loads(call("POST", "/songs", form, f"multipart/form-data; boundary={mark}"))["id"]
call("POST", f"/songs/{song}/karaoke")
seen: list[str] = []


def ready():
    now = next(s for s in json.loads(call("GET", "/songs")) if s["id"] == song)
    if now["status"] not in seen:
        seen.append(now["status"])
        print(time.strftime("%H:%M:%S"), now["status"], now.get("error") or "")
    consoles = windows_of({c.pid for c in engine.children(recursive=True)})
    assert not consoles, f"These windows flashed up: {consoles}"
    if now["status"] == "failed":
        raise SystemExit((DATA / "log.txt").read_text(encoding="utf-8", errors="replace")[-4000:])
    return now["status"] == "ready"


until("the karaoke version", ready, 2400)
lyrics = json.loads(call("GET", f"/songs/{song}/lyrics"))
print("words:", " / ".join(" ".join(w["text"] for w in line["words"]) for line in lyrics["lines"]))
assert lyrics["lines"]
print("notes in the tune:", len(json.loads(call("GET", f"/songs/{song}/melody"))))
(pictures / "karaoke.mp4").write_bytes(call("POST", f"/songs/{song}/video", json.dumps({"shape": "wide", "latin": False, "semitones": 2, "rate": 1, "vocals": 0}).encode(), seconds=900))
subprocess.run([APP / "bin/ffmpeg.exe", "-v", "error", "-y", "-ss", "4", "-i", pictures / "karaoke.mp4", "-frames:v", "1", pictures / "karaoke.png"], check=True)
print("video saved")

loaded = {Path(m.path) for m in engine.memory_maps() if Path(m.path).name.lower().startswith(("msvcp140", "vcruntime140", "vcomp140"))}
print("C++ files come from:", sorted({str(p.parent) for p in loaded}))

window.kill()
psutil.wait_procs(window.children(recursive=True) if window.is_running() else [], 5)
launcher.wait(60)
assert not engine.is_running(), "The engine was still running after the window was closed."
print("closing the window stops everything")
