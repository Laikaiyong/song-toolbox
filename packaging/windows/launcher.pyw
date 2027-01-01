"""Starts the engine without a console window and shows its page in an Edge window of its own."""

import ctypes
import os
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
DATA = Path(os.environ["LOCALAPPDATA"]) / "Song Toolbox"
LOG, PORT_FILE = DATA / "log.txt", DATA / "port.txt"
ALREADY_EXISTS = 183
START_SECONDS = 180
CHINESE = {
    "Song Toolbox did not start. The file that opens next shows what went wrong.": ("Song Toolbox 没有启动。接下来打开的文件会显示原因。", "Song Toolbox 沒有啟動。接下來開啟的檔案會顯示原因。"),
    "Song Toolbox is open in your browser. Press OK when you are done, to stop it.": ("Song Toolbox 已在浏览器中打开。用完后按“确定”来停止它。", "Song Toolbox 已在瀏覽器中開啟。用完後按「確定」來停止它。"),
}


def say(text: str) -> None:
    language = ctypes.windll.kernel32.GetUserDefaultUILanguage()
    if language & 0x3FF == 4:
        text = CHINESE[text][language in (0x404, 0xC04, 0x1404)]
    ctypes.windll.user32.MessageBoxW(None, text, "Song Toolbox", 0x40)


def free_port() -> int:
    """4870 when it is free, so the page keeps the same address and its saved choices."""
    for port in (4870, 0):
        with socket.socket() as probe:
            try:
                probe.bind(("127.0.0.1", port))
            except OSError:
                continue
            return probe.getsockname()[1]
    return 4870


def start_engine(port: int) -> subprocess.Popen:
    environment = {
        **os.environ,
        "PATH": f"{HERE / 'bin'};{os.environ['PATH']}",
        "SONG_TOOLBOX_PORT": str(port),
        "SONG_TOOLBOX_NO_BROWSER": "1",
        "SONG_TOOLBOX_CHILD": "1",
        "NUMBA_CACHE_DIR": str(DATA / "cache"),
    }
    with LOG.open("wb") as log:
        # The engine gets a hidden console. FFmpeg shares it, so no black windows flash by.
        return subprocess.Popen(
            [HERE / "python" / "python.exe", "-I", "-B", "-X", "utf8", "-c", "from song_toolbox.app import main; main()"],
            env=environment, stdin=subprocess.DEVNULL, stdout=log, stderr=log, creationflags=subprocess.CREATE_NO_WINDOW,
        )


def answers(address: str) -> bool:
    try:
        with urllib.request.urlopen(f"{address}/api/settings", timeout=5) as response:
            return response.status == 200
    except OSError:
        return False


def edge() -> Path | None:
    places = (os.environ.get(name) for name in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"))
    return next((p for place in places if place and (p := Path(place) / "Microsoft/Edge/Application/msedge.exe").exists()), None)


def show(address: str) -> None:
    """Returns when the user closes the window."""
    browser = edge()
    if not browser:
        webbrowser.open(address)
        say("Song Toolbox is open in your browser. Press OK when you are done, to stop it.")
        return
    # With a profile of its own, Edge stays one process that ends with its last window.
    subprocess.run([browser, f"--app={address}", f"--user-data-dir={DATA / 'window'}", "--no-first-run", "--no-default-browser-check", "--window-size=1360,900"])


def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateMutexW(None, False, "SongToolbox")
    if ctypes.get_last_error() == ALREADY_EXISTS:
        if PORT_FILE.exists():
            show(f"http://127.0.0.1:{PORT_FILE.read_text()}")
        return

    port = free_port()
    address = f"http://127.0.0.1:{port}"
    engine = start_engine(port)
    until = time.monotonic() + START_SECONDS
    while not answers(address):
        if engine.poll() is not None or time.monotonic() > until:
            engine.kill()
            say("Song Toolbox did not start. The file that opens next shows what went wrong.")
            os.startfile(LOG)
            sys.exit(1)
        time.sleep(0.3)
    PORT_FILE.write_text(str(port))
    try:
        show(address)
    finally:
        PORT_FILE.unlink(missing_ok=True)
        engine.terminate()
        engine.wait(10)


main()
