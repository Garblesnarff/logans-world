"""Assemble captures/ from rendered frames.   python captures.py   (pillow, Node, Playwright)"""
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "captures"
OUT.mkdir(exist_ok=True)
INK, PAPER = (24, 32, 40), (255, 248, 220)


def label(im, text):
    d = ImageDraw.Draw(im)
    d.rectangle((6, 6, 16 + d.textlength(text), 24), fill=INK)
    d.text((11, 9), text, fill=PAPER)
    return im


def sheet(rows, name, gap=4):
    w = sum(i.width for i in rows[0]) + gap * (len(rows[0]) - 1)
    o = Image.new("RGB", (w, sum(r[0].height for r in rows) + gap * (len(rows) - 1)), INK)
    y = 0
    for r in rows:
        x = 0
        for im in r:
            o.paste(im, (x, y))
            x += im.width + gap
        y += r[0].height + gap
    o.save(OUT / name, "WEBP", quality=88, method=6)


with tempfile.TemporaryDirectory() as d:
    subprocess.run(["node", str(HERE / "capture.mjs"), d], check=True)
    pic = lambda n: Image.open(Path(d) / f"{n}.png").convert("RGB")
    pair = lambda n, t: [label(pic(f"meadow-{n}"), "Before: " + t), label(pic(f"windfall-{n}"), "After: " + t)]
    sheet([pair("low", "low lock"), pair("high", "high lock"), pair("flight", "spell in flight, low lock")], "compare-locks.webp")
    sheet([pair("terrace", "windup, low lock"), pair("rear", "casting from behind"), pair("bridge", "bridge crossing")], "compare-cast.webp")
    sheet([pair("close", "close orbit"), pair("wide", "wide orbit"), pair("back", "back of the banks")], "compare-orbit.webp")
    sheet([pair("portrait", "390 x 844")], "compare-portrait.webp")
    pic("windfall-terrace").resize((1280, 720), Image.NEAREST).save(OUT / "hero.webp", "WEBP", quality=90, method=6)
    names = ("calm", "windup 40%", "windup 97%", "aim lost, 0.1 s", "aim lost, 0.4 s", "recovery")
    crops = [label(pic(f"mood-{i}").convert("L").convert("RGB").crop((130, 20, 510, 340)), n) for i, n in enumerate(names)]
    sheet([crops[:3], crops[3:]], "moods-grayscale.webp")
    for name, ms, q in (("cast", 67, 55), ("confuse", 67, 55), ("orbit", 200, 45)):
        frames = [Image.open(p).convert("RGB") for p in sorted(Path(d).glob(f"{name}-*.png"))]
        frames[0].save(OUT / f"{name}.webp", save_all=True, append_images=frames[1:], duration=ms, loop=0, quality=q, method=4)
for f in sorted(OUT.iterdir()):
    print(f.name, f.stat().st_size)
