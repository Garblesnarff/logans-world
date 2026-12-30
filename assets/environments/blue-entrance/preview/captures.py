"""Builds every evidence picture and the film in captures/.
  python captures.py FRAMES_DIR [--before DIR]     (needs pillow and node)
FRAMES_DIR holds the raw frames. --before holds "capture.mjs descent" frames of the kit before issue 53, commit d563e34."""
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageOps

from sheets import OUT, label, sheet

here, raw = Path(__file__).resolve().parent, Path(sys.argv[1])
raw.mkdir(parents=True, exist_ok=True)
LENGTH, PARTS = 47 * 8, 2
jobs = [["stills"], ["descent"], ["crossing", "0", "132"]] + [["film", str(LENGTH * i // PARTS), str(LENGTH * (i + 1) // PARTS)] for i in range(PARTS)]
if "--reuse" not in sys.argv:
    runs = [subprocess.Popen(["node", "--no-warnings", here / "capture.mjs", raw, *j]) for j in jobs]
    assert not any([r.wait() for r in runs])

im = lambda n, w=640: (lambda i: i.resize((w, round(i.height * w / i.width)), Image.LANCZOS if w < i.width else Image.NEAREST))(Image.open(raw / f"{n}.png").convert("RGB"))
gray = lambda i: ImageOps.grayscale(i).convert("RGB")
sheet([[im("hero", 960)]], "hero.webp", quality=88)
states = ["Dormant", "Awakening", "Opening: it stretches", "Opening: it flares", "Opening: the road slides in", "Open", "Closing: the warning", "Closing"]
cells = [label(im(f"state{i}", 480), s) for i, s in enumerate(states)]
sheet([cells[:4], cells[4:]], "states.webp", quality=80)
sheet([[gray(im(f"state{i}", 480)) for i in (0, 3, 5)], [gray(im(n, 480)) for n in ("approach", "bridge", "arrival")]], "grayscale.webp", quality=78)
sheet([[im(f"portrait{i}", 390) for i in range(3)]], "portrait.webp", quality=80)
sheet([[label(im("behind", 480), "From behind"), label(im("close", 480), "Close"), label(im("split", 480), "Party split")],
       [label(im("bridgeHigh", 480), "High camera, on the bridge"), label(im("arrivalHigh", 480), "High camera, inside"), label(im("reverse", 480), "Way back")]], "angles.webp", quality=80)
crop = Image.open(raw / "bridge.png").convert("RGB")
small = crop.resize((480, 270), Image.NEAREST)
if (raw / "bridge270.png").exists():
    small = Image.open(raw / "bridge270.png").convert("RGB")
sheet([[label(crop.resize((1280, 720), Image.NEAREST).crop((320, 180, 960, 540)), "640 x 360, nearest upscale"), label(small.resize((1280, 720), Image.NEAREST).crop((320, 180, 960, 540)), "480 x 270, nearest upscale")],
       [label(im("detailFull"), "Full detail"), label(im("detailLow"), "Low detail")]], "resolution.webp", quality=84)
sheet([[label(im("side"), "The path falls from the threshold"), label(im("home"), "The way home goes up")], [label(im("lag-low"), "One hero behind, low camera"), label(im("lag-high"), "One hero behind, high camera")]], "slope.webp", quality=80)
if "--before" in sys.argv:
    old = Path(sys.argv[sys.argv.index("--before") + 1])
    then = lambda n, w: (lambda i: i.resize((w, round(i.height * w / i.width)), Image.LANCZOS))(Image.open(old / f"{n}.png").convert("RGB"))
    for view, w in (("low", 480), ("high", 480), ("portrait", 260)):
        spots = [("step", "first steps"), ("middle", "halfway"), ("landing", "below")]
        rows = [[label(then(f"{n}-{view}", w), "Before: " + t) for n, t in spots], [label(im(f"{n}-{view}", w), "Now: " + t) for n, t in spots]]
        sheet([rows[0] + rows[1]] if view == "portrait" else rows, f"descent-{view}.webp", quality=80)
for name, w, ms, q in (("film", 480, 125, 36), ("crossing", 560, 83, 45)):  # the repository ignores mp4
    clip = [Image.open(f).convert("RGB").resize((w, w * 9 // 16), Image.LANCZOS) for f in sorted(raw.glob(name + "-*.png"))]
    clip[0].save(OUT / ("walkthrough.webp" if name == "film" else "crossing.webp"), save_all=True, append_images=clip[1:], duration=ms, loop=0, quality=q, method=4)
for p in sorted(OUT.iterdir()):
    print(p.name, p.stat().st_size)
