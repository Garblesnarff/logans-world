"""Builds every evidence picture and the film in captures/.
  python captures.py FRAMES_DIR [--before DIR]     (needs pillow, node; the film needs ffmpeg)
FRAMES_DIR holds the raw frames. --before holds the first playable frames, rendered at commit 5218071 with the same cameras."""
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageOps

from sheets import OUT, label, sheet

here, raw = Path(__file__).resolve().parent, Path(sys.argv[1])
raw.mkdir(parents=True, exist_ok=True)
LENGTH, PARTS = 47 * 20, 3
jobs = [["stills"], ["way"], ["route"]] + [["film", str(LENGTH * i // PARTS), str(LENGTH * (i + 1) // PARTS)] for i in range(PARTS)]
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
sheet([[label(im("way-down-orbit"), "A: the road curls down"), label(im("way-up-orbit"), "B: the road curls up")], [im("way-down-low"), im("way-up-low")]], "choice.webp", quality=84)
crop = Image.open(raw / "bridge.png").convert("RGB")
small = crop.resize((480, 270), Image.NEAREST)
if (raw / "bridge270.png").exists():
    small = Image.open(raw / "bridge270.png").convert("RGB")
sheet([[label(crop.resize((1280, 720), Image.NEAREST).crop((320, 180, 960, 540)), "640 x 360, nearest upscale"), label(small.resize((1280, 720), Image.NEAREST).crop((320, 180, 960, 540)), "480 x 270, nearest upscale")],
       [label(im("detailFull"), "Full detail"), label(im("detailLow"), "Low detail")]], "resolution.webp", quality=84)
if "--before" in sys.argv:
    old = Path(sys.argv[sys.argv.index("--before") + 1])
    pair = lambda n, new, a, b: [label(Image.open(old / f"{n}.png").convert("RGB").resize((640, 360), Image.LANCZOS), a), label(im(new), b)]
    sheet([pair("through", "through", "Before: nothing waits beyond", "After: a giant curl waits"), pair("arrival", "arrival", "Before: a dark hole, no goal", "After: a lit road, a landmark"), pair("bridgeHigh", "bridgeHigh", "Before: the roll hides the way", "After: a wide window, dressed edges")], "revision.webp", quality=82)
frames = str(raw / "film-%04d.png")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "20", "-i", frames, "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-movflags", "+faststart", OUT / "walkthrough.mp4"], check=True)
part = lambda k, x: f"scale=iw*{k}:ih*{k}:flags=neighbor,crop=638:720:(iw-638)/2+{x}:(ih-720)/2"
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "20", "-start_number", "160", "-t", "20", "-i", frames, "-framerate", "10", "-i", str(raw / "route-%04d.png"),
                "-filter_complex", f"[0]fps=10,{part(3, 0)},pad=642:720:0:0:white[a];[1]{part(4, 0)}[b];[a][b]hstack,format=yuv420p", "-frames:v", "200", "-c:v", "libx264", "-preset", "slow", "-crf", "31", "-movflags", "+faststart", OUT / "resolution.mp4"], check=True)
clip = [Image.open(raw / f"film-{i:04d}.png").convert("RGB").resize((480, 270), Image.BOX) for i in range(48, 208, 4)]
clip[0].save(OUT / "opening.webp", save_all=True, append_images=clip[1:], duration=100, loop=0, quality=45, method=4)
for p in sorted(OUT.iterdir()):
    print(p.name, p.stat().st_size)
