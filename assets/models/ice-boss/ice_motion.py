"""Clips of the ice boss. Times are ticks of 1/60 s. The game moves and turns it, the clips do the rest.

It has no legs: it stands on the point of one blade, like a top. So every lean turns round the floor under the blade.
Angles in degrees. lean, hip, head: plus is back. roll, side, tilt: to its right. turn: the whole figure, whirl: only the ring of icicles. yaw, twist, look: plus is to its left.
arm: 0 hangs, 90 out to the side, 170 up. sw: turns an arm that is out to the front. bend: the mitten. up, fwd: metres. wide: size of the ring. slip: 0 to 1, the crown slides over the eyes. tail, wag: the scarf, up and to its left. glow: 0 to 1, light in the ice. eyes: a name.
"""
import math

from mathutils import Quaternion, Vector as V

X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
ease = lambda x: x * x * (3 - 2 * x)
fire = lambda x: 1 - (1 - x) ** 3
fall = lambda x: x * x
hang = lambda x: x
BASE = dict(turn=0, up=0, fwd=0, sq=1, lean=0, roll=0, yaw=0, whirl=0, wide=1, hip=0, side=0, twist=0, head=0, look=0, tilt=0, armL=52, armR=52, swL=0, swR=0, bendL=18, bendR=18, slip=0, tail=-34, curl=6, wag=0, glow=0, size=1, eyes="Proud")
P = lambda **k: {**BASE, **k}
EYES = ("Proud", "Open", "Shut", "Dizzy", "Wide", "Happy", "Puff", "Under")
arms = lambda a, sw=0, bend=10: dict(armL=a, armR=a, swL=sw, swR=sw, bendL=bend, bendR=bend)
REST = 60  # the lean at which the rim of the ring lies on the floor: a top that has fallen
SPIN = (48, 138, 1080)  # the Twirl: from, to, degrees
LIFTED = dict(hip=8, head=-16, **arms(158, 0, -24))  # the big crystal is between the mittens
SIDE = math.radians(62)  # it falls to its right and a little back, so that both cameras see it lie
LIES = dict(lean=REST * math.cos(SIDE), roll=REST * math.sin(SIDE), side=6, hip=-6, head=-4, wide=1, tail=-20, slip=1)
SUNK = dict(up=-.5, eyes="Wide", hip=4, **arms(96, 10, 30))

KEYS = {
    # It cannot stand still: it circles on its point. Then it throws the scarf back and puts its nose in the air.
    "Idle": [(0, P(), None), (40, P(whirl=90, look=20, tilt=5, twist=10, side=3), ease), (64, P(whirl=150, look=14, tilt=3), ease), (84, P(whirl=200, sq=.96, head=-8, twist=-10, armR=70, swR=84, bendR=50, eyes="Shut"), ease), (100, P(whirl=240, sq=1.03, head=14, twist=12, hip=5, armR=100, swR=-30, bendR=-20, tail=20, curl=16, eyes="Proud"), fire), (120, P(whirl=284, head=11, look=-16, twist=6, hip=4, armR=70, swR=-16, tail=-16, curl=10), ease), (160, P(whirl=360), ease)],
    # Long strokes, as on skates: it lies into one curve, then into the other.
    "Glide": [(0, P(lean=-9, roll=-15, yaw=12, twist=-10, side=8, armL=40, armR=92, swL=-20, swR=24, head=8, tail=2, wag=10), None), (18, P(whirl=90, lean=-12, yaw=0, sq=1.03, armL=70, armR=70, head=10, tail=8), ease), (36, P(whirl=180, lean=-9, roll=15, yaw=-12, twist=10, side=-8, armL=92, armR=40, swL=24, swR=-20, head=8, tail=2, wag=-10), ease), (54, P(whirl=270, lean=-12, yaw=0, sq=1.03, armL=70, armR=70, head=10, tail=8), ease), (72, P(whirl=360, lean=-9, roll=-15, yaw=12, twist=-10, side=8, armL=40, armR=92, swL=-20, swR=24, head=8, tail=2, wag=10), ease)],
    "TurnL": [(0, P(), None), (7, P(whirl=-20, twist=-26, look=40, sq=.95, armL=70, armR=70, swL=-30, swR=40), ease), (18, P(whirl=170, twist=18, look=30, roll=-12, sq=1.05, up=.12, armL=100, armR=30, wag=-24, tail=0), ease), (27, P(whirl=310, twist=12, look=6, roll=5, sq=.95, armL=64, armR=64, wag=-12), fall), (36, P(whirl=360), ease)],
    # The crystal grows between its mittens, it jumps, and it smashes the crystal into the floor.
    "Freeze": [(0, P(), None), (14, P(whirl=60, sq=.9, hip=-14, head=-14, glow=.3, eyes="Proud", **arms(28, 60, 40)), ease), (34, P(whirl=360, sq=1.04, glow=.8, wide=1.06, eyes="Puff", tail=-10, **LIFTED), ease), (46, P(whirl=640, sq=.92, glow=1, wide=1.1, eyes="Puff", tail=-16, **LIFTED), ease), (54, P(whirl=900, up=1.15, sq=1.08, lean=6, glow=1, wide=.94, eyes="Shut", tail=-60, **{**LIFTED, "hip": 18}), fire),
               (60, P(whirl=1080, up=0, sq=.8, hip=-34, head=14, glow=1, wide=1.2, eyes="Shut", tail=46, curl=20, **arms(30, 74, 0)), fall), (66, P(whirl=1180, sq=.84, hip=-32, head=18, glow=.7, wide=1.16, eyes="Wide", tail=20, curl=14, **arms(34, 70, 0)), ease), (84, P(whirl=1300, sq=1.06, hip=8, head=14, glow=.2, eyes="Happy", tail=-10, **arms(104, 0, -30)), ease), (108, P(whirl=1390, sq=1.0, hip=5, head=12, eyes="Happy", roll=3, **arms(96, 0, -30)), ease), (130, P(whirl=1440), ease)],
    # It winds itself up like a spring, and off it goes. It is the first to be dizzy.
    "Twirl": [(0, P(), None), (16, P(twist=-50, look=-20, sq=.95, hip=-6, glow=.2, swL=70, swR=-60, armL=84, armR=84, wag=30, tail=-10, eyes="Happy"), ease), (34, P(twist=-96, look=34, sq=.88, roll=6, hip=-10, glow=.7, swL=88, swR=-70, armL=92, armR=92, wag=44, tail=0, eyes="Proud"), ease), (48, P(twist=-108, look=40, sq=.84, roll=7, hip=-12, glow=1, swL=92, swR=-74, armL=94, armR=94, wag=48, tail=4, eyes="Proud"), ease),
              (58, P(sq=1.08, glow=.8, wide=1.16, tail=34, curl=8, wag=-30, eyes="Happy", **arms(96, -16, -12)), fire), (112, P(sq=1.06, glow=.6, wide=1.16, tail=30, curl=8, wag=-30, eyes="Happy", **arms(98, -12, -12)), hang), (126, P(sq=.97, wide=1, tail=10, wag=-20, eyes="Wide", **arms(110, 0, 20)), ease), (138, P(tail=-20, wag=-30, eyes="Dizzy", tilt=12, **arms(84, 0, 20)), ease), (154, P(side=8, tilt=-16, eyes="Dizzy", **arms(74, 0, 30)), ease), (170, P(side=-7, tilt=14, eyes="Dizzy", **arms(66, 0, 20)), ease), (180, P(eyes="Shut", tilt=-4), ease), (190, P(), ease)],
    # It pulls back, points at the place, and shoots over the floor. Then it stands across and brakes in a cloud of snow.
    "Slide": [(0, P(), None), (16, P(fwd=-.3, lean=14, hip=-10, twist=-20, armR=92, swR=86, bendR=0, armL=70, swL=-50, glow=.3, eyes="Proud"), ease), (38, P(fwd=-.5, lean=20, hip=-18, sq=.9, twist=-24, armR=92, swR=86, bendR=0, armL=90, swL=-60, glow=.8, wag=10, eyes="Proud"), ease), (44, P(fwd=-.55, lean=22, hip=-20, sq=.86, twist=-10, glow=1, **arms(80, -50, 0)), ease),
              (52, P(lean=-32, hip=-16, head=34, sq=1.05, glow=.8, tail=52, curl=-6, eyes="Happy", **arms(74, -66, -10)), fire), (72, P(lean=-30, hip=-16, head=34, sq=1.04, glow=.5, tail=48, curl=-4, eyes="Happy", **arms(74, -66, -10)), hang), (80, P(yaw=70, lean=6, roll=22, look=-40, twist=-20, sq=.92, tail=10, wag=40, eyes="Shut", **arms(104, 0, 0)), ease), (94, P(yaw=62, lean=2, roll=10, look=-40, twist=-20, tail=-20, eyes="Happy", **arms(70, 0, 20)), ease), (110, P(), ease)],
    "Hurt": [(0, P(), None), (4, P(fwd=-.12, lean=17, hip=14, head=8, sq=.94, eyes="Wide", tail=20, slip=.25, **arms(122, 0, -20)), fire), (12, P(lean=-9, roll=8, hip=-10, head=-10, eyes="Shut", slip=.1, **arms(88, 30, 10)), ease), (22, P(lean=5, roll=-6, hip=4, eyes="Puff", **arms(70, 0, 20)), ease), (34, P(), ease)],
    "Healed": [(0, P(), None), (18, P(whirl=120, hip=10, head=10, eyes="Shut", glow=.5, **arms(44, 76, 70)), ease), (30, P(whirl=300, sq=.86, hip=-6, eyes="Happy", glow=.8, **arms(30, 40, 30)), ease), (42, P(whirl=620, up=.34, sq=1.06, hip=8, head=12, eyes="Happy", glow=.6, tail=-60, wide=1.08, **arms(156, 0, -10)), fire), (54, P(whirl=920, sq=.86, head=4, eyes="Happy", glow=.3, tail=20, wide=1.1, **arms(100, 0, 0)), fall), (66, P(whirl=1030, sq=1.04, hip=6, head=10, eyes="Proud", **arms(84, 0, 20)), ease), (84, P(whirl=1080), ease)],
    # It tries to drill itself out. The mixture winds up like a rubber band and turns it back. Once to the left, once to the right.
    "Stuck": [(0, P(**SUNK, roll=5, look=10), None), (10, P(**SUNK, roll=-3, look=-14), ease), (30, P(up=-.16, turn=150, whirl=60, sq=1.1, hip=8, head=12, eyes="Puff", wide=.96, **arms(160, 0, -10)), ease), (36, P(up=-.12, turn=166, whirl=66, sq=1.12, hip=8, head=12, eyes="Puff", wide=.96, **arms(166, 0, -10)), ease), (45, P(**{**SUNK, "up": -.58, "sq": .88, "eyes": "Dizzy"}, turn=-16, roll=4, wide=1.1), fall), (50, P(**{**SUNK, "eyes": "Dizzy"}, roll=-5, look=-10), ease),
              (60, P(**SUNK, roll=3, look=14), ease), (80, P(up=-.16, turn=-150, whirl=-60, sq=1.1, hip=8, head=12, eyes="Puff", wide=.96, **arms(160, 0, -10)), ease), (86, P(up=-.12, turn=-166, whirl=-66, sq=1.12, hip=8, head=12, eyes="Puff", wide=.96, **arms(166, 0, -10)), ease), (95, P(**{**SUNK, "up": -.58, "sq": .88, "eyes": "Dizzy"}, turn=16, roll=-4, wide=1.1), fall), (100, P(**SUNK, roll=5, look=10), ease)],
    # A top that runs out of speed: the circles grow, it falls on its rim, and the crown slides over its eyes.
    "Defeat": [(0, P(eyes="Wide", **arms(96, 0, 10)), None), (30, P(whirl=300, eyes="Wide", **arms(112, 0, 0)), hang), (60, P(whirl=520, eyes="Dizzy", **arms(100, 0, 20)), hang), (92, P(whirl=680, eyes="Dizzy", **arms(120, 0, 0)), hang), (104, P(whirl=720, **{**LIES, "slip": 0, "hip": 8, "side": 10, "sq": .94}, eyes="Shut", **arms(128, 0, -10)), fall), (112, P(whirl=720, **{**LIES, "slip": .15, "roll": REST * math.sin(SIDE) - 5}, eyes="Wide", **arms(70, 0, 20)), ease), (118, P(whirl=720, **{**LIES, "slip": .2}, eyes="Wide", **arms(60, 20, 20)), fall), (126, P(whirl=720, **LIES, eyes="Under", **arms(58, 30, 20)), fall), (150, P(whirl=720, **LIES, eyes="Under", **arms(58, 30, 20)), ease)],
    # It rolls on its rim from one side to the other and laughs. It pushes the crown up, waves, and the crown falls down again.
    "Beaten": [(0, P(**LIES, eyes="Under", **arms(58, 30, 20)), None), (12, P(**{**LIES, "hip": -4, "head": 6}, eyes="Under", sq=1.03, **arms(74, 30, 20)), ease), (24, P(**{**LIES, "hip": -16, "head": -12}, eyes="Under", sq=.97, **arms(58, 30, 20)), ease), (34, P(**{**LIES, "hip": -6, "head": 4}, eyes="Under", armL=60, swL=30, armR=150, swR=30, bendR=60), ease), (42, P(**{**LIES, "slip": .1, "head": 6}, eyes="Happy", armL=60, swL=30, armR=164, swR=30, bendR=40), fire), (52, P(**{**LIES, "slip": .1}, eyes="Happy", tilt=-8, armL=60, swL=30, armR=130, bendR=40), ease), (60, P(**{**LIES, "slip": .1}, eyes="Happy", tilt=-10, armL=60, swL=30, armR=146, bendR=-50), ease), (68, P(**{**LIES, "slip": .1}, eyes="Happy", tilt=-8, armL=60, swL=30, armR=130, bendR=40), ease), (76, P(**{**LIES, "slip": .1}, eyes="Happy", tilt=-10, armL=60, swL=30, armR=146, bendR=-50), ease), (84, P(**LIES, eyes="Wide", armL=60, swL=30, armR=100, bendR=20), fall), (100, P(**LIES, eyes="Under", **arms(58, 30, 20)), ease)],
    "Exit": [(0, P(), None), (16, P(sq=.84, twist=-40, hip=-8, eyes="Happy", **arms(80, 60, 20)), ease), (90, P(turn=2160, whirl=720, up=1.4, sq=1.25, wide=.7, eyes="Happy", tail=30, size=0, **arms(168, 0, 0)), fall)],
    "Return": [(0, P(up=8, turn=-1080, sq=1.1, wide=.8, eyes="Happy", tail=-80, **arms(168, 0, 0)), None), (34, P(up=0, turn=-360, sq=1.06, wide=.9, eyes="Happy", tail=-80, **arms(160, 0, 0)), fall), (40, P(turn=-240, sq=.78, hip=-16, wide=1.2, glow=.8, eyes="Shut", tail=30, **arms(100, 0, 0)), fire), (58, P(turn=0, sq=1.08, hip=10, head=12, wide=1.05, glow=.5, eyes="Proud", tail=-10, **arms(140, 0, -20)), ease), (76, P(sq=1.05, hip=9, head=11, glow=.3, eyes="Proud", tail=-20, **arms(136, 0, -20)), ease), (96, P(), ease)],
}
FLIP = {"turn": -1, "whirl": -1, "yaw": -1, "twist": -1, "look": -1, "roll": -1, "side": -1, "tilt": -1, "wag": -1}


def other_way(p):
    q = {k: v * FLIP.get(k, 1) if not isinstance(v, str) else v for k, v in p.items()}
    for k in ("arm", "sw", "bend"):
        q[k + "L"], q[k + "R"] = p[k + "R"], p[k + "L"]
    return q


KEYS["TurnR"] = [(t, other_way(p), c) for t, p, c in KEYS["TurnL"]]
CLIPS = ("Idle", "Glide", "TurnL", "TurnR", "Freeze", "Twirl", "Slide", "Hurt", "Healed", "Stuck", "Defeat", "Beaten", "Exit", "Return")
LOOPS = ("Idle", "Glide", "Stuck", "Beaten")
CUES = {"Idle": {"scarf": 92}, "Glide": {"strokeL": 0, "strokeR": 36}, "TurnL": {"land": 27}, "TurnR": {"land": 27}, "Freeze": {"tell": 0, "crystal": 14, "jump": 47, "slam": 60, "iced": 90, "recovered": 130},
        "Twirl": {"tell": 0, "spin": 48, "caught": 66, "letGo": 112, "dizzy": 138, "recovered": 190}, "Slide": {"tell": 0, "go": 44, "brake": 74, "recovered": 110}, "Hurt": {"hit": 0, "recovered": 34}, "Healed": {"start": 0, "glow": 18, "jump": 31, "land": 54}, "Stuck": {"pull": 10, "splash": 45, "pull2": 60, "splash2": 95},
        "Defeat": {"wobble": 0, "fall": 104, "crown": 126}, "Beaten": {"laugh": 12, "crownUp": 42, "wave": 60, "wave2": 76, "crownDown": 84}, "Exit": {"spin": 16, "gone": 90}, "Return": {"land": 34, "pose": 58, "recovered": 96}}


def circle(p, size, a):
    """Lean in a direction that goes round."""
    p["lean"] += size * math.cos(a)
    p["roll"] += size * math.sin(a)


def frame(clip, t):
    keys = KEYS[clip]
    for (t0, a, _), (t1, b, curve) in zip(keys, keys[1:]):
        if t <= t1:
            x = curve((t - t0) / (t1 - t0))
            p = {k: (b if t == t1 else a)[k] if isinstance(a[k], str) else a[k] + (b[k] - a[k]) * x for k in a}
            break
    if clip == "Idle":
        circle(p, 3.2 * math.sin(math.pi * t / 160) ** 2, math.tau * t / 80)
        if 30 <= t < 36:
            p["eyes"] = "Shut"
    if clip in ("Freeze", "Twirl") and 30 <= t < 47:  # the force shakes in it
        p["roll"] += 1.5 * math.sin(math.tau * t / 6)
    if clip == "Twirl":
        a, b, whole = SPIN
        p["turn"] = whole * ease(max(0, min(1, (t - a) / (b - a))))
        if t > 138:
            circle(p, 11 * math.sin(math.pi * (t - 138) / 52), math.tau * (t - 138) / 26)
    if clip == "Defeat" and t < 104:
        f = t / 104
        p["turn"] = 1440 * (1 - (1 - min(1, t / 96)) ** 1.7)
        circle(p, (4 + 27 * f ** 1.5) * min(1, t / 8) * (1 - ease(max(0, (t - 92) / 12))), math.tau * (3.4 * f ** 1.35))
    if clip == "Beaten":  # it rolls on the rim
        a = SIDE + math.radians(20 * math.sin(math.tau * t / 100))
        p["lean"], p["roll"] = REST * math.cos(a), REST * math.sin(a)
        p["whirl"] = -30 * math.sin(math.tau * t / 100)
    return p


def calm(clip, t):
    """Reduced motion: the same poses at the same ticks. Nothing spins, shakes or flies, and there is less of everything else."""
    p, q = frame(clip, t), dict(BASE)
    for k, share in dict(lean=.35, roll=.15, yaw=.5, hip=.7, side=.3, twist=.6, head=.6, look=.7, tilt=.4, armL=.8, armR=.8, swL=.8, swR=.8, bendL=.5, bendR=.5, tail=.4, curl=.5, wag=.3, wide=1, fwd=.5, sq=.3, glow=1, slip=1).items():
        q[k] = BASE[k] + (p[k] - BASE[k]) * share
    if clip == "Defeat":
        f = ease(max(0, min(1, (t - 92) / 26)))
        q |= {k: f * LIES[k] for k in ("lean", "roll", "side")} | {"hip": q["hip"] * (1 - f) + p["hip"] * f}
    if clip == "Beaten":
        q |= {k: LIES[k] for k in ("lean", "roll", "side")} | {"hip": p["hip"]}
    if clip == "Stuck":
        q["up"] = -.5 + .5 * (p["up"] + .5)
        q["twist"] = p["turn"] * .2
    if clip == "Twirl" and 48 <= t <= 126:
        q["wag"] = 0
    q["size"] = 1 if clip not in ("Exit", "Return") else 1 - ease(max(0, min(1, (t - 30) / 55))) if clip == "Exit" else ease(min(1, t / 34))
    return q | {"eyes": p["eyes"]}


LOW = [V((0, .08 * y, .08 * z)) for y, z in ((-4, 0), (4, 0), (-6, 2), (7, 2))] + [V((1.62 * math.sin(k * math.tau / 24), 1.62 * math.cos(k * math.tau / 24), 1.03)) for k in range(24)]  # the blade and the rim of the ring


def nodes(p, at):
    """at: places of the joints, in metres. Returns {node: (place, turn, scale)}."""
    r, tiny = math.radians, .0001
    one = lambda s: V((s, s, s))
    thin = p["sq"] ** -.5
    out = {"Figure": (V((0, p["fwd"], p["up"])), Quaternion(Z, r(p["turn"])), one(max(tiny, p["size"])))}
    lie, size = Quaternion(Y, r(p["roll"])) @ Quaternion(X, r(p["lean"])) @ Quaternion(Z, r(p["yaw"])), V((thin, thin, p["sq"]))
    lift = -min((lie @ V([a * b for a, b in zip(q, size)])).z for q in LOW)  # however it leans, its lowest point is on the floor
    out["Body"] = (at["Body"] + V((0, 0, .04 + lift)), lie, size)
    out["Skirt"] = (at["Skirt"], Quaternion(Z, r(p["whirl"])), V((p["wide"], p["wide"], 1)))
    out["Chest"] = (at["Chest"], Quaternion(Z, r(p["twist"])) @ Quaternion(Y, r(p["side"])) @ Quaternion(X, r(p["hip"])), one(1))
    out["Head"] = (at["Head"], Quaternion(Z, r(p["look"] - p["twist"] * .55)) @ Quaternion(Y, r(p["tilt"])) @ Quaternion(X, r(p["head"])), one(1))
    s = p["slip"]
    out["Crown"] = (at["Crown"] + V((0, .12 * s, -.45 * s)), Quaternion(X, r(-10 * s)) @ Quaternion(Y, r(6 * s)), one(1))
    for tag, s in (("L", -1), ("R", 1)):
        out["Arm" + tag] = (at["Arm" + tag], Quaternion(Z, r(s * p["sw" + tag])) @ Quaternion(Y, r(-s * p["arm" + tag])), one(1))
        out["Hand" + tag] = (at["Hand" + tag], Quaternion(Y, r(-s * p["bend" + tag])), one(1))
    for k in range(3):
        out[f"Tail{k}"] = (at[f"Tail{k}"], Quaternion(Z, r(-p["wag"] * (1 if k else .6))) @ Quaternion(X, r(-(p["tail"] if k == 0 else p["curl"]))), one(1))
    for n in EYES:
        out["Eyes" + n] = (at["Eyes"], Quaternion(), one((1.28 if n == "Dizzy" else 1) if p["eyes"] == n else tiny))
    out["Frost"] = (V((0, 0, 0)), Quaternion(), V((max(tiny, p["glow"]), 1, 1)))  # no picture: ice-boss.js reads the light from its scale
    return out
