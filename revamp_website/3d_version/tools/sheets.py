"""Tile beat frames into per-bar contact sheets: rows = beats, columns = on-beat, +0.3 s."""
import sys, pathlib
from PIL import Image, ImageDraw
d = pathlib.Path(sys.argv[1]); th = int(sys.argv[2]) if len(sys.argv) > 2 else 360
for bar in range(8):
    tiles = []
    for b in range(4):
        t = bar * 2 + b * 0.5
        tiles.append([d / f"t{t:.3f}.png", d / f"t{t + 0.3:.3f}.png"])
    im0 = Image.open(tiles[0][0]); w = int(im0.width * th / im0.height)
    sheet = Image.new("RGB", (w * 4 + 50, th * 2 + 30), "white")
    dr = ImageDraw.Draw(sheet)
    for b, pair in enumerate(tiles):
        for r, p in enumerate(pair):
            sheet.paste(Image.open(p).convert("RGB").resize((w, th)), (b * (w + 10) + 10, r * (th + 10) + 10))
    sheet.save(d / f"bar{bar + 1}.png")
print("sheets in", d)
