"""Render the website's synthesized study sounds (frontend/js/audio.js) to WAV files for the app.

The website builds these with the Web Audio API at play time. Native apps play files, so the same notes,
waveforms, timings and gains are rendered once here. Run from mobile/:  python scripts/generate-sounds.py
Output: assets/sounds/*.wav (16-bit mono, 44.1 kHz). The timer click reuses frontend/public/audio.
"""
import math
import random
import shutil
import struct
import wave
from pathlib import Path

RATE = 44100
OUT = Path(__file__).resolve().parents[1] / 'assets' / 'sounds'


def envelope(t, duration, volume, attack=0.012):
    """Linear ramp to `volume`, then exponential decay to 0.001 at `duration` (Web Audio ramps)."""
    if t < 0 or t > duration:
        return 0.0
    if t < attack:
        return 0.001 + (volume - 0.001) * t / attack
    return volume * (0.001 / volume) ** ((t - attack) / max(duration - attack, 1e-6))


def wave_value(kind, phase):
    if kind == 'sine':
        return math.sin(2 * math.pi * phase)
    # Triangle in [-1, 1].
    return 4 * abs(phase - math.floor(phase + 0.5)) - 1


def tones(notes, kind, interval, duration, volume, delay=0.0):
    total = delay + interval * (len(notes) - 1) + duration + 0.02
    samples = [0.0] * int(total * RATE)
    for index, pitch in enumerate(notes):
        start = delay + index * interval
        for n in range(int(duration * RATE)):
            t = n / RATE
            samples[int(start * RATE) + n] += envelope(t, duration, volume) * wave_value(kind, pitch * t)
    return samples


def page_turn(duration=0.16):
    """Decaying white noise through a ~1.8 kHz band-pass (Q 0.5), as playPageTurn builds it."""
    random.seed(7)
    w0 = 2 * math.pi * 1800 / RATE
    alpha = math.sin(w0) / (2 * 0.5)
    b0, b2 = alpha, -alpha
    a0, a1, a2 = 1 + alpha, -2 * math.cos(w0), 1 - alpha
    x1 = x2 = y1 = y2 = 0.0
    count = int(duration * RATE)
    out = []
    for n in range(count):
        x = (random.random() * 2 - 1) * (1 - n / count)
        y = (b0 * x + b2 * x2 - a1 * y1 - a2 * y2) / a0
        x2, x1, y2, y1 = x1, x, y1, y
        t = n / RATE
        gain = 0.001 + (0.12 - 0.001) * t / 0.025 if t < 0.025 else 0.12 * (0.001 / 0.12) ** ((t - 0.025) / (duration - 0.025))
        out.append(y * gain * 2.5)
    return out


def chat_pop(duration=0.085):
    out, phase = [], 0.0
    for n in range(int(duration * RATE)):
        t = n / RATE
        freq = 680 * (335 / 680) ** min(1.0, t / 0.065)
        phase += freq / RATE
        out.append(envelope(t, duration, 0.032, attack=0.009) * math.sin(2 * math.pi * phase))
    return out


def write(name, samples, boost=4.0):
    """Gains match the website's relative levels; `boost` lifts them to a usable file level."""
    OUT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT / name), 'wb') as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(RATE)
        file.writeframes(b''.join(struct.pack('<h', max(-32767, min(32767, int(value * boost * 32767)))) for value in samples))


if __name__ == '__main__':
    write('correct.wav', tones([659.25, 880, 1108.73], 'sine', 0.065, 0.2, 0.12))
    write('wrong.wav', tones([246.94, 185], 'triangle', 0.09, 0.14, 0.12))
    write('lock.wav', tones([520], 'sine', 0, 0.09, 0.055))
    write('chat-pop.wav', chat_pop(), boost=10.0)
    write('page-turn.wav', page_turn())
    # Pomodoro completion: the website has no completion sound (it relies on the alert); the app reuses the
    # correct-answer chime, slower, so phase changes are audible in the foreground.
    write('complete.wav', tones([659.25, 880, 1108.73, 1318.51], 'sine', 0.12, 0.35, 0.12))
    source = Path(__file__).resolve().parents[2] / 'frontend' / 'public' / 'audio' / 'creamy-keyboard.mp3'
    shutil.copyfile(source, OUT / 'timer-press.mp3')
    print('Wrote', sorted(item.name for item in OUT.iterdir()))
