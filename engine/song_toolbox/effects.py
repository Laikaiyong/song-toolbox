"""Reverb and echo for a singer's voice or a whole song.

Each one is a short sound that the music is multiplied with. The app plays the same two sounds
through the browser, so a saved file matches what the user heard.
"""

import functools
import io

import numpy as np

from .render import RATE

REVERB_SECONDS = 1.9
ECHO_GAP = 0.27
ECHO_FADE = 0.45
ECHOES = 5
# How much louder a tail is than its source. The reverb only rings from 250 to 5000 Hz, where songs are loudest.
REVERB_POWER = 4.7
ECHO_POWER = 2


@functools.cache
def reverb() -> np.ndarray:
    from scipy.signal import butter, sosfilt

    time = np.arange(round(REVERB_SECONDS * RATE)) / RATE
    noise = np.random.default_rng(7).standard_normal((2, len(time))) * 10 ** (-3 * time / REVERB_SECONDS)
    # A real room swallows high notes, and low ones only make the voice muddy.
    tail = sosfilt(butter(2, [250, 5000], "bandpass", fs=RATE, output="sos"), noise)
    gap = np.zeros((2, round(0.02 * RATE)))
    tail = np.concatenate([gap, tail], axis=1)
    return (tail / np.sqrt((tail**2).sum(axis=1, keepdims=True))).astype(np.float32)


@functools.cache
def echo() -> np.ndarray:
    gap = round(ECHO_GAP * RATE)
    out = np.zeros((2, gap * ECHOES + 1), np.float32)
    for n in range(1, ECHOES + 1):
        out[:, gap * n] = ECHO_FADE ** (n - 1)
    return out


SHAPES = {"reverb": reverb, "echo": echo}


def add(voice: np.ndarray, **amounts: float) -> np.ndarray:
    """The voice with its tails, as long as the voice was."""
    from scipy.signal import oaconvolve

    out = voice.astype(np.float32)
    for name, amount in amounts.items():
        if amount:
            out = out + oaconvolve(voice, SHAPES[name](), axes=1)[:, : voice.shape[1]].astype(np.float32) * amount
    return out * level(**amounts)


def level(reverb: float = 0, echo: float = 0) -> float:
    """Tails add loudness, and a loud song would crackle. This keeps it as loud as before. `effects.ts` has the same sum."""
    return (1 + REVERB_POWER * reverb**2 + ECHO_POWER * echo**2) ** -0.5


def as_wav(name: str) -> bytes:
    import soundfile as sf

    file = io.BytesIO()
    sf.write(file, SHAPES[name]().T, RATE, format="WAV", subtype="FLOAT")
    return file.getvalue()
