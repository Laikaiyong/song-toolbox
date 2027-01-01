"""Hands the translations in web/src/i18n to the parts that cannot read them there: the phone page,
the Mac menus and permission questions, and the Windows launcher.

python packaging/words.py          writes those files
python packaging/words.py --check  stops if they are out of date, or a translation is not complete
"""

import json
import plistlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PHONE = [
    "Unknown artist", "Pick a song", "Your name", "Find a song", "Not in the list?", "Paste a YouTube, Vimeo or SoundCloud link",
    "Sing this link", "Find karaoke on YouTube", "Waiting to sing", "The computer is not answering. Check that you are on the same Wi-Fi.",
    "This link has expired. Scan the code again.", "Sing", "No song matches.", "No karaoke songs yet.", "Write your name first.",
    "Added to the queue:", "Your song", "Someone", "Nobody yet. Go first.", "The queue is full. Sing a few songs first.",
    "That YouTube link does not point to one video.", "That Vimeo link does not point to one video.",
    "That SoundCloud link does not point to one track.", "Open that short SoundCloud link first, then copy the full address.",
    "Paste a link from YouTube, Vimeo or SoundCloud.", "That link was not found. It may be private or removed.",
    "That service did not answer. Try again.", "That song has no karaoke version yet.",
]
MAC = [
    "Starting Song Toolbox…", "Song Toolbox stopped working",
    "Your songs are safe. Open Song Toolbox again. If this keeps happening, the log file shows what went wrong.",
    "Quit", "Show log file", "About Song Toolbox", "Hide Song Toolbox", "Quit Song Toolbox", "Edit", "Undo", "Redo", "Cut", "Copy", "Paste",
    "Select All", "Window", "Minimise", "Full Screen", "Close",
]
WINDOWS = [
    "Song Toolbox did not start. The file that opens next shows what went wrong.",
    "Song Toolbox is open in your browser. Press OK when you are done, to stop it.",
]


def holes(text: str) -> list[str]:
    return sorted(re.findall(r"\{\d\}", text))


def made() -> dict[Path, str]:
    languages = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted((ROOT / "web/src/i18n").glob("*.json"))}
    wanted = languages["zh-Hans"]
    for code, words in languages.items():
        wrong = [k for k in wanted if k not in words or holes(words[k]) != holes(k) or not words[k].strip()] + [k for k in words if k not in wanted]
        if wrong:
            sys.exit(f"{code}: {len(wrong)} texts are missing, extra, or have other {{0}} marks: {wrong[:5]}")

    def some(texts: list[str]) -> str:
        return json.dumps({code: {text: words[text] for text in texts} for code, words in languages.items()}, ensure_ascii=False, indent=1) + "\n"

    mac = ROOT / "packaging/mac"
    plist = plistlib.loads((mac / "Info.plist").read_bytes())
    questions = {name: text for name, text in plist.items() if name.endswith("UsageDescription")}
    files = {ROOT / "engine/song_toolbox/party_words.json": some(PHONE), mac / "words.json": some(MAC), ROOT / "packaging/windows/words.json": some(WINDOWS)}
    for code, words in languages.items():
        files[mac / f"{code}.lproj/InfoPlist.strings"] = "".join(f"{name} = {json.dumps(words[text], ensure_ascii=False)};\n" for name, text in questions.items())
    if set(plist["CFBundleLocalizations"]) != {"en", *languages}:
        sys.exit("CFBundleLocalizations in Info.plist does not list the same languages.")
    return files


if __name__ == "__main__":
    files = made()
    if "--check" in sys.argv:
        old = [str(p.relative_to(ROOT)) for p, text in files.items() if not p.exists() or p.read_text(encoding="utf-8") != text]
        sys.exit(f"Run packaging/words.py, these are out of date: {old}" if old else 0)
    for path, text in files.items():
        path.parent.mkdir(exist_ok=True)
        path.write_text(text, encoding="utf-8")
