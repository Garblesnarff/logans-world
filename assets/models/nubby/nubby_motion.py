"""Clips of Nubby. Times are ticks of 1/60 s. The game moves him over the floor, the clips do the rest.

turn: the whole figure. up: metres. Angles in degrees. lean and nod: minus is forward. aL, aR: arm forward (0 hangs, 90 straight ahead, 180 up). oL, oR: arm out to the side.
eL, eR: how far the arm reaches out, in metres. lL, lR: leg forward. kL, kR: leg up, in metres. tail: up and down. wag: left and right.
eyes, mouth: names of the pictures. They change at once, never by degrees.
"""
import math

from mathutils import Quaternion, Vector as V

X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
ease = lambda x: x * x * (3 - 2 * x)
fire = lambda x: 1 - (1 - x) ** 3
fall = lambda x: x * x
hang = lambda x: x  # straight
BASE = dict(turn=0, up=0, sq=1, lean=0, roll=0, yaw=0, nod=0, tilt=0, look=0, aL=6, aR=6, oL=20, oR=20, eL=0, eR=0, fL=1, fR=1, lL=0, lR=0, kL=0, kR=0, tail=0, wag=0, coin=1, ear=0, eyes="Open", mouth="Grin")
P = lambda **k: {**BASE, **k}
EYES, MOUTHS = ("Open", "Happy", "Scared", "Fierce"), ("Grin", "Oh", "Grit", "Wobble")
FLOOR = -4.6 / 26  # how far the hips go down when he sits
SITS = dict(up=FLOOR, lL=82, lR=82, lean=6, tail=-12)
COWER = dict(up=-.05, sq=.86, lean=-4, nod=4, aL=166, aR=166, oL=2, oR=2, eL=-.04, eR=-.04, eyes="Scared", mouth="Wobble", ear=44, tail=-55, kL=.05, kR=.05)  # he ducks and holds his head: nothing can hit him there
GUARD = dict(aL=70, aR=70, oL=4, oR=4, eyes="Fierce", mouth="Grin", lean=-6)

KEYS = {
    "Idle": [(0, P(), None), (30, P(sq=.965, wag=16, oL=25, oR=25, ear=5), ease), (60, P(wag=0), ease), (90, P(sq=1.03, wag=-16, oL=17, oR=17, ear=-4), ease), (120, P(), ease)],
    # A proud little march: big fists, short legs.
    "Walk": [(0, P(lL=34, lR=-34, aL=-32, aR=38, lean=-4, tilt=3), None), (6, P(up=.055, kL=.02, kR=.05, aL=0, aR=4, lean=-4, ear=-6), ease), (12, P(lL=-34, lR=34, aL=38, aR=-32, lean=-4, tilt=-3), ease), (18, P(up=.055, kL=.05, kR=.02, aL=4, aR=0, lean=-4, ear=-6), ease), (24, P(lL=34, lR=-34, aL=-32, aR=38, lean=-4, tilt=3), ease)],
    # He is late: arms straight back, ears back, feet almost too fast.
    "Run": [(0, P(lL=62, lR=-58, aL=-74, aR=-60, oL=30, oR=30, lean=-20, nod=12, ear=26, up=.02, tail=20, mouth="Oh"), None), (4, P(up=.12, kL=.04, kR=.07, aL=-68, aR=-68, oL=34, oR=34, lean=-20, nod=12, ear=16, tail=30, mouth="Oh"), ease), (8, P(lL=-58, lR=62, aL=-60, aR=-74, oL=30, oR=30, lean=-20, nod=12, ear=26, up=.02, tail=20, mouth="Oh"), ease), (12, P(up=.12, kL=.07, kR=.04, aL=-68, aR=-68, oL=34, oR=34, lean=-20, nod=12, ear=16, tail=30, mouth="Oh"), ease), (16, P(lL=62, lR=-58, aL=-74, aR=-60, oL=30, oR=30, lean=-20, nod=12, ear=26, up=.02, tail=20, mouth="Oh"), ease)],
    # The right fist grows a little and turns like a wheel before it flies.
    "Punch": [(0, P(), None), (6, P(**{**GUARD, "aR": -50, "eR": .02, "yaw": -34, "lean": 6, "sq": .90, "fR": 1.15, "lR": -22, "lL": 16}), ease), (13, P(**{**GUARD, "aR": -72, "eR": .06, "yaw": -46, "lean": 9, "sq": .86, "fR": 1.3, "lR": -28, "lL": 20}), ease),
              (16, P(**{**GUARD, "aR": 112, "eR": .30, "oR": 6, "aL": -30, "oL": 30, "yaw": 24, "lean": -20, "sq": 1.05, "fR": 1.4, "lL": 38, "lR": -40, "mouth": "Grit", "tail": 22}), fire), (21, P(**{**GUARD, "aR": 110, "eR": .27, "oR": 6, "aL": -30, "oL": 30, "yaw": 22, "lean": -18, "fR": 1.35, "lL": 38, "lR": -40, "mouth": "Grit", "tail": 14}), ease),
              (30, P(aR=40, oR=10, yaw=8, lean=-4, eyes="Happy"), ease), (38, P(eyes="Happy"), ease)],
    # A full turn on one toe. The coin flies off his tail, and a new one grows there.
    "Drop": [(0, P(), None), (9, P(sq=.76, turn=-38, oL=38, oR=38, tail=-20, wag=-26, eyes="Happy"), ease), (18, P(up=.26, sq=1.10, turn=142, oL=78, oR=78, aL=0, aR=0, tail=-46, wag=0, eyes="Happy"), fire), (26, P(up=.10, sq=1.05, turn=322, oL=70, oR=70, tail=-46, eyes="Happy"), hang), (29, P(sq=.80, turn=360, oL=48, oR=48, tail=-10, eyes="Happy"), fall), (30, P(sq=.80, turn=360, oL=48, oR=48, coin=.02, tail=-8, eyes="Happy"), hang), (38, P(sq=1.05, turn=360, coin=1.35, tail=8, eyes="Happy"), fire), (48, P(turn=360), ease)],
    "Cheer": [(0, P(sq=.84, aL=150, aR=150, oL=34, oR=34, eL=.10, eR=.10, eyes="Happy"), None), (7, P(up=.24, sq=1.14, aL=178, aR=178, oL=42, oR=42, eL=.10, eR=.10, eyes="Happy", ear=-20, lL=20, lR=-20, tail=16), fire), (14, P(up=.27, sq=1.06, aL=172, aR=172, oL=50, oR=50, eL=.10, eR=.10, eyes="Happy", ear=-26, lL=-20, lR=20, tail=22, roll=6), ease), (22, P(sq=.80, aL=150, aR=150, oL=34, oR=34, eL=.10, eR=.10, eyes="Happy", ear=12), fall),
              (30, P(up=.24, sq=1.14, aL=178, aR=178, oL=42, oR=42, eL=.10, eR=.10, eyes="Happy", ear=-20, lL=-20, lR=20, tail=16), fire), (37, P(up=.27, sq=1.06, aL=172, aR=172, oL=50, oR=50, eL=.10, eR=.10, eyes="Happy", ear=-26, lL=20, lR=-20, tail=22, roll=-6), ease), (45, P(sq=.80, aL=150, aR=150, oL=34, oR=34, eL=.10, eR=.10, eyes="Happy", ear=12), fall), (50, P(sq=.84, aL=150, aR=150, oL=34, oR=34, eL=.10, eR=.10, eyes="Happy"), ease)],
    "Scared": [(0, P(**COWER), None), (24, P(**{**COWER, "sq": .81}), ease), (48, P(**COWER), ease)],
    # He sits on the floor, his feet swing and his head goes with the pickaxe.
    "Sit": [(0, P(**SITS, aL=-14, aR=-14, oL=42, oR=42), None), (30, P(**{**SITS, "lL": 92, "lR": 74}, aL=-14, aR=-14, oL=42, oR=42, tilt=9, wag=18, nod=-5), ease), (60, P(**SITS, aL=-14, aR=-14, oL=42, oR=42, nod=4), ease), (90, P(**{**SITS, "lL": 74, "lR": 92}, aL=-14, aR=-14, oL=42, oR=42, tilt=-9, wag=-18, nod=-5), ease), (120, P(**SITS, aL=-14, aR=-14, oL=42, oR=42), ease)],
    # Reduced motion: no jump, no spin, no shake.
    "IdleCalm": [(0, P(), None), (60, P(sq=.985), ease), (120, P(), ease)],
    "WalkCalm": [(0, P(lL=20, lR=-20, aL=-10, aR=14), None), (12, P(lL=-20, lR=20, aL=14, aR=-10), ease), (24, P(lL=20, lR=-20, aL=-10, aR=14), ease)],
    "RunCalm": [(0, P(lL=30, lR=-30, aL=-40, aR=-40, lean=-10, ear=14, mouth="Oh"), None), (8, P(lL=-30, lR=30, aL=-40, aR=-40, lean=-10, ear=14, mouth="Oh"), ease), (16, P(lL=30, lR=-30, aL=-40, aR=-40, lean=-10, ear=14, mouth="Oh"), ease)],
    "PunchCalm": [(0, P(), None), (13, P(aR=-30, eyes="Fierce", yaw=-14, fR=1.1), ease), (16, P(aR=90, eR=.26, oR=-8, yaw=10, eyes="Fierce", fR=1.2), ease), (24, P(aR=88, eR=.22, oR=-8, yaw=10, eyes="Fierce", fR=1.15), ease), (38, P(eyes="Happy"), ease)],
    "DropCalm": [(0, P(), None), (18, P(oL=36, oR=36, tail=-24, eyes="Happy"), ease), (29, P(oL=36, oR=36, tail=-24, eyes="Happy"), hang), (30, P(oL=34, oR=34, tail=-22, coin=.02, eyes="Happy"), hang), (38, P(coin=1, eyes="Happy"), ease), (48, P(), ease)],
    "CheerCalm": [(0, P(aL=165, aR=165, oL=40, oR=40, eL=.10, eR=.10, eyes="Happy"), None), (25, P(aL=172, aR=172, oL=46, oR=46, eL=.10, eR=.10, eyes="Happy"), ease), (50, P(aL=165, aR=165, oL=40, oR=40, eL=.10, eR=.10, eyes="Happy"), ease)],
    "ScaredCalm": [(0, P(**COWER), None), (24, P(**{**COWER, "sq": .845}), ease), (48, P(**COWER), ease)],
    "SitCalm": [(0, P(**SITS, aL=-14, aR=-14, oL=42, oR=42), None), (60, P(**SITS, aL=-14, aR=-14, oL=42, oR=42, tilt=4), ease), (120, P(**SITS, aL=-14, aR=-14, oL=42, oR=42), ease)],
}
CLIPS = ("Idle", "Walk", "Run", "Punch", "Drop", "Cheer", "Scared", "Sit")
LOOPS = ("Idle", "Walk", "Run", "Cheer", "Scared", "Sit")


def frame(clip, t):
    keys = KEYS[clip]
    for (t0, a, _), (t1, b, curve) in zip(keys, keys[1:]):
        if t <= t1:
            x = curve((t - t0) / (t1 - t0))
            p = {k: (b if t == t1 else a)[k] if isinstance(a[k], str) else a[k] + (b[k] - a[k]) * x for k in a}
            break
    if clip in ("Idle", "IdleCalm") and 72 <= t < 77 or clip in ("Sit", "SitCalm") and 40 <= t < 45:
        p["eyes"] = "Happy"  # blink
    if clip == "Idle" and 14 <= t < 60:
        p["look"] += 26 * math.sin(math.pi * (t - 14) / 46)
    if clip == "Scared":
        p["roll"] += 2.6 * math.sin(math.tau * t / 6)
        p["wag"] += 9 * math.sin(math.tau * t / 8)
    if clip in ("Drop", "DropCalm") and 24 <= t < 30:
        p["coin"] = .02  # the coin cue: the coin of the tail is gone on the tick on which the thrown one appears
    if clip == "Cheer":
        p["wag"] += 24 * math.sin(math.tau * t / 25)
    return p


def nodes(p, at):
    """at: places of the joints, in metres. Returns {node: (place, turn, scale)}."""
    r, tiny = math.radians, .0001
    one = lambda s: V((s, s, s))
    wide = p["sq"] ** -.5
    q = Quaternion(Z, r(p["yaw"])) @ Quaternion(Y, r(p["roll"])) @ Quaternion(X, r(p["lean"]))
    out = {"Figure": (V((0, 0, 0)), Quaternion(Z, r(p["turn"])), one(1)), "Body": (at["Body"] + V((0, 0, p["up"])), q, V((wide, wide, p["sq"])))}
    out["Head"] = (at["Head"], Quaternion(Z, r(p["look"])) @ Quaternion(Y, r(p["tilt"])) @ Quaternion(X, r(p["nod"])), V((1 / wide, 1 / wide, 1 / p["sq"])) * (1 + (p["sq"] - 1) * .3))
    for tag, s in (("L", -1), ("R", 1)):
        swing = Quaternion(X, r(p["a" + tag]))
        reach = swing @ V((0, 0, -p["e" + tag]))
        out["Arm" + tag] = (at["Arm" + tag] + reach, swing @ Quaternion(Y, r(-s * p["o" + tag])), one(p["f" + tag]))
        out["Leg" + tag] = (at["Leg" + tag] + V((0, 0, p["k" + tag] + min(0, p["up"]) + max(0, p["up"] - .06))), Quaternion(X, r(p["l" + tag])), one(1))
        out["Ear" + tag] = (at["Ear" + tag], Quaternion(Z, r(s * -p["ear"])) @ Quaternion(Y, r(s * abs(p["ear"]) * .5)), one(1))
    out["Tail"] = (at["Tail"], Quaternion(Z, r(p["wag"])) @ Quaternion(X, r(-p["tail"])), one(1))
    out["TailCoin"] = (at["TailCoin"], Quaternion(Z, r(40)), one(max(tiny, p["coin"])))
    for n in EYES:
        out["Eyes" + n] = (at["Eyes"], Quaternion(), one(1 if p["eyes"] == n else tiny))
    for n in MOUTHS:
        out["Mouth" + n] = (at["Mouth"], Quaternion(), one(1 if p["mouth"] == n else tiny))
    return out
