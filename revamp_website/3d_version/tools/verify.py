"""Checks after the render. python verify.py <frames_square> <master.mp4> <events.json> <t0.png> <t16.png>

- t = 0 and t = 16 screenshots pixel-identical
- exactly 960 frames, 16.000 s; audio exactly 768000 samples, the same length as the video
- the seam frame difference in the same range as its neighbours
- beat offsets of the final audio under 10 ms
- no WebGL context loss in the render log; the orb present in every frame
"""
import json, os, re, subprocess, sys
import numpy as np
import imageio_ffmpeg
from PIL import Image

FF = imageio_ffmpeg.get_ffmpeg_exe()
frames, master, events, t0p, t16p = sys.argv[1:6]
ok = True
def report(name, passed, detail):
    global ok
    ok &= passed
    print(f"[{'PASS' if passed else 'FAIL'}] {name}: {detail}")

a, b = np.asarray(Image.open(t0p).convert("RGB")), np.asarray(Image.open(t16p).convert("RGB"))
report("t=0 vs t=16", np.array_equal(a, b), f"max pixel difference {int(np.abs(a.astype(int) - b.astype(int)).max())}")

info = subprocess.run([FF, "-hide_banner", "-i", master, "-map", "0:v", "-f", "null", "-"], capture_output=True, text=True).stderr
nframes = int(re.findall(r"frame=\s*(\d+)", info)[-1])
report("video frames", nframes == 960, f"{nframes} frames = {nframes / 60:.3f} s")
pcm = subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-i", master, "-map", "0:a", "-f", "s16le", "-ac", "1", "-ar", "48000", "-"], capture_output=True).stdout
x = np.frombuffer(pcm, dtype="<i2").astype(float) / 32768
report("audio length", len(x) == 768000, f"{len(x)} samples = {len(x) / 48000:.3f} s (video {nframes / 60:.3f} s)")

meta = json.load(open(os.path.join(frames, "render.json")))
def frame(i):
    if meta["blur"]:
        p = [np.asarray(Image.open(os.path.join(frames, f"{2 * i + k:05d}.png")).convert("RGB"), dtype=float) for k in (0, 1)]
        return (p[0] + p[1]) / 2
    return np.asarray(Image.open(os.path.join(frames, f"{i:05d}.png")).convert("RGB"), dtype=float)
idx = [956, 957, 958, 959, 0, 1, 2, 3]
fr = {i: frame(i) for i in idx}
diffs = [np.abs(fr[idx[k + 1]] - fr[idx[k]]).mean() for k in range(len(idx) - 1)]
seam = diffs[3]; others = diffs[:3] + diffs[4:]
report("seam difference", seam <= max(others) * 1.5 + 0.05, f"959→0: {seam:.3f}; neighbours {', '.join(f'{d:.3f}' for d in others)}")

ev = json.load(open(events))
beat_events = sorted({t for t in ev["clicks"] + [tt for tt, _ in ev["taps"]] + ev["type"] + ev["check"] if abs(t * 2 - round(t * 2)) < 1e-6})
envl = np.abs(x)
offs = []
for t in beat_events:
    c = int(t * 48000); w = int(0.03 * 48000)
    seg = envl[max(0, c - w):c + w]
    offs.append((np.argmax(seg) + max(0, c - w) - c) / 48)
worst = max(abs(o) for o in offs)
report("beat offsets", worst < 10, f"{len(offs)} on-beat sounds, worst {worst:.2f} ms")

report("WebGL context", not any("context" in e.lower() for e in meta["errors"]), f"render log errors: {meta['errors'] or 'none'}")

missing = []
for i in range(960):
    f = os.path.join(frames, f"{(2 * i if meta['blur'] else i):05d}.png")
    im = np.asarray(Image.open(f).convert("RGB").reduce(4), dtype=int)
    r, g, bb = im[..., 0], im[..., 1], im[..., 2]
    warm = (r > 170) & (r - bb > 70) & (g > 110)
    if warm.sum() < 20: missing.append(i)
report("orb in every frame", not missing, f"{960 - len(missing)}/960 frames" + (f"; missing {missing[:10]}" if missing else ""))
print("ALL PASS" if ok else "SOME CHECKS FAILED")
