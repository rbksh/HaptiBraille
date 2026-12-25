"""Encode the rendered frames and the audio.

python encode.py <frames_square> <frames_vertical> <film.wav> <out_dir>
Writes: haptibraille-training-master.mp4 (crf 12), haptibraille-training.mp4 (share, < 30 MB),
haptibraille-training-vertical.mp4 (1080x1920), haptibraille-training-poster.png.
"""
import json, os, subprocess, sys
import imageio_ffmpeg
from PIL import Image

FF = imageio_ffmpeg.get_ffmpeg_exe()
sq, vt, wav, out = sys.argv[1:5]
os.makedirs(out, exist_ok=True)

def video_in(frames):
    meta = json.load(open(os.path.join(frames, "render.json")))
    if meta["blur"]:
        # pairs of subframes 1/240 s apart: average each pair, keep one per pair
        return (["-framerate", "120", "-i", os.path.join(frames, "%05d.png")],
                "tmix=frames=2:weights='1 1',select='mod(n\\,2)',setpts=N/(60*TB),", meta)
    return (["-framerate", "60", "-i", os.path.join(frames, "%05d.png")], "", meta)

def encode(frames, dst, crf, preset="slow"):
    vin, vf, meta = video_in(frames)
    cmd = [FF, "-y", "-hide_banner", "-loglevel", "error", *vin, "-i", wav,
           "-vf", vf + "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
           "-c:v", "libx264", "-preset", preset, "-crf", str(crf),
           "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
           "-r", "60", "-c:a", "aac", "-b:a", "256k", "-t", "16", "-movflags", "+faststart", dst]
    subprocess.run(cmd, check=True)
    return os.path.getsize(dst) / 1e6

if __name__ == "__main__":
    m = encode(sq, os.path.join(out, "haptibraille-training-master.mp4"), 12)
    print(f"master {m:.1f} MB")
    crf = 20
    while True:
        s = encode(sq, os.path.join(out, "haptibraille-training.mp4"), crf)
        print(f"share crf {crf}: {s:.1f} MB")
        if s < 30 or crf >= 30: break
        crf += 2
    if os.path.isdir(vt):
        v = encode(vt, os.path.join(out, "haptibraille-training-vertical.mp4"), crf)
        print(f"vertical crf {crf}: {v:.1f} MB")
    # poster: the embossed cell settled on its hero angle (t = 11.9 s)
    meta = json.load(open(os.path.join(sq, "render.json")))
    i = round(11.9 * 60)
    a = Image.open(os.path.join(sq, f"{(2 * i if meta['blur'] else i):05d}.png")).convert("RGB")
    a.save(os.path.join(out, "haptibraille-training-poster.png"))
    print("poster written")
