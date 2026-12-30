"""Small helpers for the evidence sheets."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "captures"
INK, PAPER = (16, 24, 48), (255, 248, 220)


def label(im, text):
    f = ImageFont.load_default(15)
    d = ImageDraw.Draw(im)
    d.rectangle((6, 6, 20 + d.textlength(text, font=f), 28), fill=INK)
    d.text((13, 8), text, fill=PAPER, font=f)
    return im


def sheet(rows, name, gap=4, quality=86):
    o = Image.new("RGB", (max(sum(i.width + gap for i in r) for r in rows) - gap, sum(r[0].height + gap for r in rows) - gap), INK)
    y = 0
    for r in rows:
        x = 0
        for im in r:
            o.paste(im, (x, y))
            x += im.width + gap
        y += r[0].height + gap
    OUT.mkdir(exist_ok=True)
    o.save(OUT / name, "WEBP", quality=quality, method=6)
    print(name, (OUT / name).stat().st_size)
