"""Builds the evidence in previews/.   python preview/captures.py FRAMES_DIR [--reuse]     (needs pillow, node and ffmpeg)"""
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

here, raw = Path(__file__).resolve().parent, Path(sys.argv[1])
OUT, INK, PAPER = here.parent / "previews", (16, 24, 48), (255, 248, 220)
raw.mkdir(parents=True, exist_ok=True)
if "--reuse" not in sys.argv:
    jobs = [["stills"], ["reduced"], ["film", "0", "2"], ["film", "1", "2"]]
    assert not any([r.wait() for r in [subprocess.Popen(["node", "--no-warnings", here / "capture.mjs", raw, *j]) for j in jobs]])
font = ImageFont.load_default(15)


def label(im, text):
    d = ImageDraw.Draw(im)
    d.rectangle((6, 6, 20 + d.textlength(text, font=font), 28), fill=INK)
    d.text((13, 8), text, fill=PAPER, font=font)
    return im


def im(name, w=640, gray=False):
    i = Image.open(raw / f"{name}.png").convert("RGB")
    i = ImageOps.grayscale(i).convert("RGB") if gray else i
    return i.resize((w, round(i.height * w / i.width)), Image.LANCZOS) if w != i.width else i


def sheet(rows, name, gap=4, quality=82):
    o = Image.new("RGB", (max(sum(i.width + gap for i in r) for r in rows) - gap, sum(r[0].height + gap for r in rows) - gap), INK)
    y = 0
    for r in rows:
        x = 0
        for i in r:
            o.paste(i, (x, y))
            x += i.width + gap
        y += r[0].height + gap
    o.save(OUT / name, "WEBP", quality=quality, method=6)


OUT.mkdir(exist_ok=True)
kinds = [("miss", "Miss"), ("glance", "Glancing shot"), ("hit", "Partner hit"), ("dazed", "Partner hit, dazed")]
for name, gray in (("compare.webp", False), ("compare-grayscale.webp", True)):
    sheet([[label(im(f"{v}-{k}", 480, gray), f"{t}, {v}") for k, t in kinds] for v in ("low", "high", "rear")], name, quality=78)
steps = ["contact + 4", "contact + 11", "dazed", "recovering"]
sheet([[label(im(f"pose-none-{i}", 480), "Before: " + s) for i, s in enumerate(steps)], [label(im(f"pose-hit-{i}", 480), "After: " + s) for i, s in enumerate(steps)]], "before-after.webp")
sheet([[label(im(f"behind-{i}", 480), "Shot from behind, " + s) for i, s in enumerate(steps[:3])]], "behind.webp")
sheet([[label(im(f"fade-true-{i}", 480), "Tree fades, as today") for i in range(3)], [label(im(f"fade-false-{i}", 480), "Tree stays solid") for i in range(3)]], "fade.webp", quality=78)
sheet([[label(im(f"reduced-{i}", 480), "Reduced motion") for i in range(4)]], "reduced-motion.webp", quality=78)
sheet([[im(f"portrait-{i}", 390) for i in range(2)]], "portrait.webp", quality=78)
names = ["No reaction (the game today)", "Miss", "Glancing shot", "Partner hit", "Partner hit, high camera", "Partner hit, from the rear", "Shot from behind the tree, roles swapped"]
film = raw / "seq"
film.mkdir(exist_ok=True)
for f in film.glob("*.png"):
    f.unlink()
for i, f in enumerate(sorted(raw.glob("film-*.png"))):
    label(Image.open(f).convert("RGB").resize((1280, 720), Image.NEAREST), names[int(f.name[5])]).save(film / f"{i:04d}.png", compress_level=1)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", "30", "-i", str(film / "%04d.png"), "-vf", "format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "29", "-movflags", "+faststart", OUT / "reaction.mp4"], check=True)
loop = [Image.open(f).convert("RGB").resize((480, 270), Image.BOX) for f in sorted(raw.glob("film-3-*.png"))[22:78:2]]
loop[0].save(OUT / "hit.webp", save_all=True, append_images=loop[1:], duration=67, loop=0, quality=55, method=4)
for p in sorted(OUT.iterdir()):
    print(p.name, p.stat().st_size)
