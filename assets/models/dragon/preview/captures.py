"""Raw pictures to the sheets in captures/: python captures.py RAW [OLD]. OLD: raw pictures "review" of the kit before #123, for the before and after sheets"""
import io
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

raw, out = Path(sys.argv[1]), Path(__file__).resolve().parent.parent / "captures"
FONT = ImageFont.load_default(15)


def tile(file, text, width, crop=None):
    im = Image.open(raw / (file + ".png")).convert("RGB")
    if crop:
        im = im.crop(crop)
    im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, d.textlength(text, FONT) + 12, 23), fill=(16, 20, 48))
    d.text((6, 2), text, fill="white", font=FONT)
    return im


def sheet(name, rows, quality=80):
    w, h = max(sum(im.width + 4 for im in r) for r in rows) - 4, sum(r[0].height + 4 for r in rows) - 4
    page, y = Image.new("RGB", (w, h), (10, 12, 30)), 0
    for r in rows:
        x = 0
        for im in r:
            page.paste(im, (x, y))
            x += im.width + 4
        y += r[0].height + 4
    page.save(out / (name + ".webp"), quality=quality, method=5)
    print(name, round((out / (name + ".webp")).stat().st_size / 1024), "KB")


both = lambda items, width=480: [[tile(f"{f}-{m}", f"{m.capitalize()} camera: {t}", width) for f, t in items] for m in ("low", "high")]
sheet("scale", both([("front", "front"), ("side", "side"), ("behind", "from behind")]))
sheet("portrait", [[tile(f"{f}-{m}", f"{m.capitalize()}: {t}", 300) for f, t in (("tall", "idle"), ("tallfire", "tell of the fire")) for m in ("low", "high")]])
sheet("tells-fire", both([("breath20", "tick 20, breath in"), ("breath50", "tick 50, full"), ("breath92", "tick 92, fire"), ("breathback", "tick 50, behind")], 400))
sheet("tells-tail", both([("tail30", "tick 30, tail up"), ("tail42", "tick 42, he turns away"), ("tail54", "tick 54, sweep"), ("tailback", "tick 30, behind")], 400))
sheet("mixture", [[tile(f"{f}-low", t, 480, (640, 30, 1280, 390)) for f, t in r] for r in ([("lava", "1. Lava"), ("pouring", "2. Water flies in"), ("mixing", "3. Steam")], [("stuck", "4. It holds him"), ("puff", "5. No fire: only a puff"), ("beaten", "6. He laughs")])] + [[tile("stuck-high", "High camera: stuck", 480), tile("healing-low", "The tree sends hearts", 480), tile("healing-high", "High camera: hearts", 480)]])
sheet("choose-colour", [[tile("colour-" + f, t, 420) for f, t in (("a", "A. Blue-green (in the model)"), ("b", "B. Green"), ("c", "C. Purple"))]])
SAY = {"TurnL": "Turn"}
for name, kind in (("clips", "clip"), ("reduced-motion", "calm")):
    pairs = [("Idle", "Stomp"), ("TurnL", "Breath"), ("Tail", "Hurt"), ("Healed", "Stuck"), ("Defeat", "Beaten"), ("Exit", "Return")]
    sheet(name, [[tile(f"{kind}-{c}-{i}", SAY.get(c, c), 180) for c in pair for i in range(4)] for pair in pairs], 74)
if len(sys.argv) > 2:  # issue #123: the same call and the same tick on the old kit and on the new one
    old = Path(sys.argv[2]).resolve()

    def pair(name, items, width=440, crop=None):
        sheet(name, [[tile(str(old / f"review-{f}") if k else f"review-{f}", ("BEFORE. " if k else "AFTER. ") + t, width, crop) for f, t in items] for k in (1, 0)])

    pair("review-tail", [("tail44", "Reduced motion, tick 44"), ("tail50", "Tick 50"), ("tail57", "Tick 57"), ("tail63", "Tick 63")], crop=(240, 0, 800, 315))
    pair("review-fire", [("fire100", "Tick 100"), ("fire115", "Tick 115"), ("fire118", "Tick 118, fire still falls"), ("fire127", "Tick 127")], crop=(240, 0, 800, 315))
    pair("review-goo", [("goo1", "Stuck"), ("goo2", "then Hurt"), ("goo3", "then Defeat"), ("goo4", "Defeat, tick 126")], crop=(440, 0, 960, 292))
    pair("review-behind", [("behind20-low", "Low camera, tick 20"), ("behind50-low", "Low camera, tick 50"), ("behind20-high", "High camera, tick 20"), ("behind50-high", "High camera, tick 50")], crop=(240, 0, 800, 315))
    sheet("review-scale", [[tile(str(old / f) if k else f, ("BEFORE. " if k else "AFTER. ") + t, w) for f, t, w in (("front-high", "High camera", 640), ("tall-low", "Low, portrait", 202), ("tall-high", "High, portrait", 202))] for k in (1, 0)])
film = [Image.open(p).convert("RGB") for p in sorted(raw.glob("film-*.png"))]


def encode(q):  # all qualities at the same time, then the best one that fits
    buffer = io.BytesIO()
    film[0].save(buffer, "WEBP", save_all=True, append_images=film[1:], duration=133, loop=0, quality=q, method=4, kmin=400, kmax=500)
    return q, buffer.getvalue()


with ThreadPoolExecutor(4) as pool:
    q, data = max((x for x in pool.map(encode, (50, 42, 35, 31, 28, 25, 22, 19, 16, 13, 10)) if len(x[1]) < 590 * 1024), key=lambda x: x[0])
(out / "moving.webp").write_bytes(data)
print("moving", len(film), "frames, quality", q, round(len(data) / 1024), "KB. All:", round(sum(f.stat().st_size for f in out.iterdir()) / 1024), "KB")
