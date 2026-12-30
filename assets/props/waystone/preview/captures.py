"""Builds the evidence in previews/.   python preview/captures.py FRAMES_DIR [--reuse]     (needs pillow and node)"""
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
OUT, raw = HERE.parent / "previews", Path(sys.argv[1])
raw.mkdir(parents=True, exist_ok=True)
if "--reuse" not in sys.argv:
    jobs = [subprocess.Popen(["node", HERE / "capture.mjs", raw, j]) for j in ("stills", "reduced", "film")]
    if any([j.wait() for j in jobs]):
        sys.exit("capture failed")
font = ImageFont.load_default(17)


def im(name, box=None, scale=1):
    i = Image.open(raw / (name + ".png")).convert("RGB")
    i = i.crop(box) if box else i
    return i.resize((int(i.width * scale), int(i.height * scale)), Image.NEAREST)


def label(i, text):
    d = ImageDraw.Draw(i)
    w = d.textlength(text, font=font)
    d.rectangle((0, 0, w + 16, 26), fill=(15, 31, 77))
    d.text((8, 3), text, (255, 248, 220), font=font)
    return i


def sheet(rows, name, gap=4):
    w, h = rows[0][0].size
    out = Image.new("RGB", (len(rows[0]) * (w + gap) - gap, len(rows) * (h + gap) - gap), (15, 31, 77))
    for y, row in enumerate(rows):
        for x, i in enumerate(row):
            out.paste(i, (x * (w + gap), y * (h + gap)))
    out.save(OUT / name, quality=84, method=6)


VIEW = {"low": "low camera", "high": "high camera"}
sheet([[label(im(f"near-{b}"), t) for b, t in (("plinth", "Before: temporary base"), ("kit", "After: waystone"))]], "before-after.webp")
for n, what in (("one", "1 stone"), ("field", "16 stones")):
    sheet([[label(im(f"{n}-{m}-{b}"), f"{t}, {what}, {VIEW[m]}") for b, t in (("plinth", "Before"), ("kit", "After"))] for m in VIEW], f"{'game-1' if n == 'one' else 'game-16'}.webp")
sheet([[label(im(f"two-{m}-{b}"), f"{t}, {VIEW[m]}") for b, t in (("plinth", "Before"), ("kit", "After"), ("broken", "Broken"))] for m in VIEW], "game-places.webp")
STATES = (("intact", "Intact"), ("empty", "Empty socket"), ("broken", "Broken"))
crop = (190, 130, 430, 265)
sheet([[label(im(f"state-{s}"), t) for s, t in STATES], [label(im(f"back-{s}"), t + ", from behind") for s, t in STATES],
       *([label(im(f"game-{m}-{s}", (200, 130 if m == "low" else 135, 440, 265 if m == "low" else 270), 640 / 240), f"{t}, {VIEW[m]}, enlarged") for s, t in STATES] for m in VIEW)], "states.webp")
sheet([[label(im(f"field-{m}-mix"), f"Intact, empty and broken mixed, {VIEW[m]}") for m in VIEW]], "mixed-16.webp")
sheet([[label(im(f"seed-{d}-{i}", (150, 60, 490, 330)), f"Seed {s}, {d}") for i, s in enumerate((2, 3, 1, 4, 15, 7))] for d in ("intact", "broken")], "seeds.webp")
sheet([[label(im(f"film-1-{t:03}"), f"Tick {t}") for t in (6, 18, 36)], [label(im(f"film-1-{t:03}"), f"Tick {t}") for t in (63, 165, 180)]], "burst.webp")
sheet([[label(im(f"reduced-{t:03}"), f"Reduced motion, tick {t}") for t in (0, 30)], [label(im(f"reduced-{t:03}"), f"Reduced motion, tick {t}") for t in (60, 80)]], "reduced-motion.webp")
names = ["Hit on the cube", "The base breaks", "16 bursts at once"]
film = [label(Image.open(f).convert("RGB"), names[int(f.name[5])]) for f in sorted(raw.glob("film-*.png"))]
film[0].save(OUT / "burst-moving.webp", save_all=True, append_images=film[1:], duration=50, loop=0, quality=50, method=4)
for p in sorted(OUT.iterdir()):
    print(p.name, p.stat().st_size // 1024, "KiB")
