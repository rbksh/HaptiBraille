"""UI sounds for the 16 s HaptiBraille loop. No music, nothing downloaded.

Everything goes into a circular buffer of exactly 16 s at 48 kHz (tails wrap to the start), so the
loop is seamless by construction. Each sound is placed by its measured peak on its event time.
Pitched sounds use chord tones of the bar they sit in (A, F#m, D, E, twice).
Normalised to -14 LUFS integrated with true peak <= -1 dBTP, measured on three concatenated loops.

python audio.py events.json out.wav
"""
import json, sys
import numpy as np
import pyloudnorm as pyln
from scipy.signal import resample_poly, butter, sosfilt
from scipy.ndimage import minimum_filter1d

SR, L = 48000, 16.0
N = int(SR * L)
rng = np.random.default_rng(7)          # fixed seed: the same file every time
buf = np.zeros(N)

BARS = [("A", [57, 61, 64]), ("F#m", [54, 57, 61]), ("D", [50, 54, 57]), ("E", [52, 56, 59])] * 2
def midi(m): return 440.0 * 2 ** ((m - 69) / 12)
def chord_tone(t, idx, octave=2):
    tones = BARS[int(t // 2) % 8][1]
    return midi(tones[idx % len(tones)] + 12 * (octave + idx // len(tones)))

def env(n, a, d):
    t = np.arange(n) / SR
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) / d)
def tt(dur): return np.arange(int(dur * SR)) / SR
def bp(x, lo, hi):
    return sosfilt(butter(2, [lo, hi], btype="band", fs=SR, output="sos"), x)

# ------------------------------------------------------------------ sounds
def click():
    n = int(0.03 * SR)
    return (bp(rng.standard_normal(n), 1800, 6000) * env(n, 0.0005, 0.004) * 0.9
            + np.sin(2 * np.pi * 2400 * tt(0.03)) * env(n, 0.0005, 0.006) * 0.35)
def tock(f):
    n = int(0.12 * SR)
    return np.sin(2 * np.pi * f * tt(0.12)) * env(n, 0.001, 0.03) * 0.5 + bp(rng.standard_normal(n), 600, 2500) * env(n, 0.0005, 0.005) * 0.2
def blip(f, dur=0.16, level=0.35):
    n = int(dur * SR); x = tt(dur)
    return (np.sin(2 * np.pi * f * x) + 0.25 * np.sin(2 * np.pi * 2 * f * x)) * env(n, 0.002, dur / 4) * level
def buzz(strength, dur):
    """A vibration motor: a rough low tone with a fast attack."""
    n = int((dur + 0.05) * SR); x = tt(dur + 0.05)
    f = 172
    sig = np.sign(np.sin(2 * np.pi * f * x)) * 0.5 + np.sin(2 * np.pi * f * x)
    sig = bp(sig, 90, 1400)
    e = np.minimum(1, x / 0.003) * np.where(x < dur, 1, np.exp(-(x - dur) / 0.012))
    return sig * e * 0.55 * strength
def swoosh(dur=0.32, up=True, level=0.22):
    n = int(dur * SR); x = tt(dur)
    noise = rng.standard_normal(n)
    lo, hi = (300, 2600) if up else (2600, 300)
    out = np.zeros(n); seg = 512
    for i in range(0, n, seg):
        u = i / n; fc = lo * (hi / lo) ** u
        out[i:i + seg] = bp(noise[i:i + seg], max(80, fc * 0.6), min(20000, fc * 1.6))
    shape = np.sin(np.pi * np.clip(x / dur, 0, 1)) ** 2
    return out * shape * level
def thump(f=70, dur=0.25, level=0.6):
    n = int(dur * SR); x = tt(dur)
    fr = f * (1 + 1.5 * np.exp(-x / 0.02))
    return np.sin(2 * np.pi * np.cumsum(fr) / SR) * env(n, 0.002, 0.07) * level
def key():
    n = int(0.05 * SR)
    return bp(rng.standard_normal(n), 2000, 8000) * env(n, 0.0004, 0.006) * 0.5 + thump(180, 0.05, 0.15)[:n]
def chime(t, idx, level):
    f = chord_tone(t, idx, 3); dur = 0.9; n = int(dur * SR); x = tt(dur)
    s = sum(a * np.sin(2 * np.pi * f * m * x) * np.exp(-x / (0.35 / m)) for m, a in [(1, 1), (2.01, 0.35), (3.02, 0.12)])
    return s * env(n, 0.002, 0.5) * level

# ------------------------------------------------------------------ placement
def place(sig, t):
    """Put sig so that its measured peak lands on t, wrapping around the loop."""
    peak = int(np.argmax(np.abs(sig)))
    start = int(round(t * SR)) - peak
    idx = (start + np.arange(len(sig))) % N
    np.add.at(buf, idx, sig)

ev = json.load(open(sys.argv[1]))
for t in ev["clicks"]: place(click(), t)
for t in ev["hover"]: place(tock(chord_tone(t, 1, 3)) * 0.6, t)
for t in ev["appear"]: place(blip(chord_tone(t, 2, 3), 0.14, 0.16), t)
for t in ev["swoosh"]: place(swoosh(0.3, up=(t != 15.0), level=0.2), t)
for t, k in ev["taps"]: place(buzz(k, 0.04 if k >= 0.9 else (0.025 if k > 0.5 else 0.015)), t)
for t in ev["type"]: place(key(), t)
for t in ev["chime"]:
    place(chime(t, 0, 0.42), t); place(chime(t, 2, 0.26), t + 0.125)
for t in ev["rise"]: place(thump(120, 0.18, 0.35), t)
for t in ev["push"]: place(swoosh(0.45, True, 0.12), t)
for t0, t1 in [ev["grab"]]:
    place(tock(chord_tone(t0, 0, 2)) * 0.7, t0)
    place(swoosh(0.5, False, 0.24), t1)
for t in ev["spin"]: pass
for t in ev["ring"]:
    for i in range(9):  # progress blips while the ring fills
        place(blip(chord_tone(t, i, 3), 0.1, 0.12), t + 0.09 * i)
for t in ev["unlock"]:
    place(chime(t, 0, 0.36), t); place(chime(t, 1, 0.24), t + 0.12); place(chime(t, 2, 0.16), t + 0.24)
for t in ev["check"]: place(click() * 0.6, t); place(blip(chord_tone(t, 2, 4), 0.2, 0.2), t)
for t in ev["settle"]: place(thump(chord_tone(t, 0, 0), 0.5, 0.35), t)
place(thump(60, 0.35, 0.5), 15.0)   # the toast collapses into the orb

# ------------------------------------------------------------------ loudness and true peak, on three loops
three = np.tile(buf, 3)
meter = pyln.Meter(SR)
def tp(x): return np.max(np.abs(resample_poly(x, 4, 1)))
ceiling = 10 ** (-1.0 / 20)
target = -14.0
for _ in range(8):
    gain = 10 ** ((target - meter.integrated_loudness(three)) / 20)
    three *= gain
    os = np.abs(resample_poly(three, 4, 1))
    need = np.minimum(1, (ceiling * 0.98) / np.maximum(os, 1e-9))
    g = need.reshape(-1, 4).min(axis=1)
    # look-ahead / release smoothing of the gain curve
    g = minimum_filter1d(g, size=int(0.008 * SR), mode="wrap")
    rel = np.exp(-1 / (0.06 * SR)); out = np.empty_like(g); cur = 1.0
    for i in range(len(g)):
        cur = g[i] if g[i] < cur else g[i] + (cur - g[i]) * rel
        out[i] = cur
    three *= out
    got = meter.integrated_loudness(three)
    if abs(got + 14.0) < 0.1: break
    target += (-14.0 - got)   # overshoot a little; the limiter takes some back
loud = meter.integrated_loudness(three)
mid = three[N:2 * N]
print(f"integrated {loud:.2f} LUFS, true peak {20 * np.log10(tp(three)):.2f} dBTP, samples {len(mid)}")

import wave
pcm = (np.clip(mid, -1, 1) * 32767).astype("<i2")
with wave.open(sys.argv[2], "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
