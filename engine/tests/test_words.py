"""The phone page, the Mac app and the Windows launcher carry copies of the translations."""

import subprocess
import sys
from pathlib import Path


def test_every_language_is_complete_and_handed_out():
    script = Path(__file__).resolve().parents[2] / "packaging" / "words.py"
    done = subprocess.run([sys.executable, str(script), "--check"], capture_output=True, text=True)
    assert done.returncode == 0, done.stderr
