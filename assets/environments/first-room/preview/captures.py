"""Raw pictures to the sheets in captures/: python captures.py RAW MOVING"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

raw, moving = Path(sys.argv[1]), Path(sys.argv[2])
out = Path(__file__).resolve().parent.parent / "captures"
out.mkdir(exist_ok=True)
font = ImageFont.load_default(15)


def sheet(name, rows, w=560, quality=72):
    h = w * 9 // 16
    im = Image.new("RGB", (max(len(r) for r in rows) * (w + 4) - 4, len(rows) * (h + 4) - 4), (5, 10, 28))
    d = ImageDraw.Draw(im)
    for y, row in enumerate(rows):
        for x, (f, text) in enumerate(row):
            im.paste(Image.open(f if isinstance(f, Path) else raw / (f + ".png")).convert("RGB").resize((w, h), Image.LANCZOS), (x * (w + 4), y * (h + 4)))
            at = (x * (w + 4) + 6, y * (h + 4) + 6)
            box = d.textbbox(at, text, font=font)
            d.rectangle((box[0] - 5, box[1] - 4, box[2] + 5, box[3] + 4), fill=(11, 21, 54))
            d.text(at, text, fill="white", font=font)
    im.save(out / (name + ".webp"), quality=quality, method=6)


Image.open(raw / "hero.png").convert("RGB").save(out / "hero.webp", quality=82, method=6)
both = lambda f, t: [(f + "-low", t + ", low camera"), (f + "-high", t + ", high camera")]



def tall(name, row, w=300, quality=72):
    h = w * 844 // 390
    im = Image.new("RGB", (len(row) * (w + 4) - 4, h), (5, 10, 28))
    d = ImageDraw.Draw(im)
    for x, (f, text) in enumerate(row):
        im.paste(Image.open(raw / (f + ".png")).convert("RGB").resize((w, h), Image.LANCZOS), (x * (w + 4), 0))
        d.rectangle((x * (w + 4), 0, x * (w + 4) + w, 24), fill=(11, 21, 54))
        d.text((x * (w + 4) + 6, 4), text, fill="white", font=ImageFont.load_default(13))
    im.save(out / (name + ".webp"), quality=quality, method=6)


STATES = (("asleep", "Asleep"), ("awake", "Awake"), ("chosen", "Chosen: the leader is there"), ("first", "Entering: the first hero"), ("flash", "Entering: the flash"), ("beaten", "Beaten"))
sheet("portals", [[("foot-low", "From the foot of the stairs, low camera"), ("foot-high", "High camera")]], 640, 76)
tall("portrait", [("tall-low", "Game camera, 390 x 844"), ("tall-look", "With layout.portals.look"), ("tall-look-high", "The same, high camera"), ("tall-mid", "Both on the mat"), ("cover-tall", "Behind rubble of 1.0 m")])
KINDS = (("tree", "Tree"), ("dragon", "Dragon"), ("ice", "Ice"))
tall("far-portrait", [(f"{p}-{k}-{s}", f"{t}, {c}") for k, t in KINDS for p, s, c in (("far", "tallhigh", "high camera"), ("soon", "tall", "low camera"))], 220)
sheet("soon", [[(f"soon-{k}-{m}", f"{t}: more comes soon, {m} camera") for k, t in KINDS] for m in ("low", "high")], 420, 66)
sheet("one-hero", [[(f"sign-{n}-{s}-{m}", f"{t}, {m} camera") for n, s, t in ((2, "awake", "Two heroes"), (2, "chosen", "Two: the other one blinks"), (1, "awake", "One hero"), (1, "chosen", "One hero: all are here"))] for m in ("low", "high")], 420, 70)
tall("one-hero-portrait", [(f"sign-{n}-{s}-tall", t) for n, s, t in ((2, "awake", "Two heroes"), (2, "chosen", "Two, chosen"), (1, "awake", "One hero"), (1, "chosen", "One, chosen"))], 220)
sheet("states", [[(f"state-{k}-{m}", t if m == "low" else t.split(":")[0] + ", high") for k, t in STATES[a:a + 3]] for a in (0, 3) for m in ("low", "high")], 420, 68)
sheet("far-sides", [[(f"far-{k}-{m}", t + (", high camera" if m == "high" else "")) for k, t in (("tree", "Behind the tree portal"), ("dragon", "Behind the dragon portal"), ("ice", "Behind the ice portal"))] for m in ("low", "high")], 420, 66)
sheet("marks", [[("marks-close-0", "No boss beaten: only wall"), ("marks-close-1", "One boss beaten"), ("marks-close-3", "All three beaten")], [("marks-0-low", "No mark, low camera"), ("marks-1-low", "One mark"), ("marks-3-low", "Three marks")], [("marks-0-high", "No mark, high camera"), ("marks-1-high", "One mark"), ("marks-3-high", "Three marks")]], 420, 68)
sheet("arrival", [both("arrival", "Arrival"), [("join-down", "Joined to the real blue stairs"), ("back", "Looking back")]], 460, 66)
sheet("pillars", [both("intact", "Intact"), both("collapsed", "Collapsed"), both("cover", "Heroes behind rubble")], 460, 66)
sheet("seam", [both("seam", "Ore"), [("seam-close", "Ore, close")]], 460, 66)
sheet("door", [both("found", "Found"), both("open", "Open")], 460, 66)
sheet("reduced-motion", [[("still-" + k, "Reduced motion. " + t.split(":")[0]) for k, t in STATES[a:a + 3]] for a in (0, 3)] + [[("reduced-0", "Door: at once"), ("reduced-1", "0.4 s: the slab fades"), ("reduced-2", "1 s: open")]], 400, 62)
film = [Image.open(p).convert("RGB").resize((400, 225), Image.LANCZOS) for p in sorted(moving.glob("*.png"))]
for q in range(46, 8, -4):
    film[0].save(out / "room-moving.webp", save_all=True, append_images=film[1:], duration=100, loop=0, quality=q, method=4)
    if (out / "room-moving.webp").stat().st_size <= 580 * 1024:
        break
for p in sorted(out.iterdir()):
    print(p.name, p.stat().st_size // 1024, "KB")
