"""Clips of the dragon. Times are ticks of 1/60 s. The game moves and turns him, the clips do the rest.

Angles in degrees. lean, neck, head: plus is back and up. roll, tilt: to his right. turn: the whole figure. yaw, look: plus is to his left. jaw: how far open. up, fwd: metres.
armL, armR: 0 hangs, 90 straight ahead, 170 up. outL, outR: away from the body. legL, legR: forward. liftL, liftR: metres. wing: raises the arms of the wings. sweep: how far they point back. fold: 0 wide open, 100 closed. up1, bend1: more of wing and fold for his right wing only.
tail: up and down at the root. curl: each piece up. wag: each piece to his left. belly, throat, mouth: 0 to 1, the light of the fire in him. eyes: a name.
"""
import math

from mathutils import Quaternion, Vector as V

X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
ease = lambda x: x * x * (3 - 2 * x)
fire = lambda x: 1 - (1 - x) ** 3
fall = lambda x: x * x
hang = lambda x: x
SIZE = .88  # up, fwd and lift were made for a dragon of 4.5 m
BASE = dict(turn=0, up=0, fwd=0, sq=1, lean=4, roll=0, yaw=0, neck=0, head=-6, look=0, tilt=0, jaw=4, armL=20, armR=20, outL=8, outR=8, legL=0, legR=0, liftL=0, liftR=0, wing=14, sweep=38, fold=62, up1=0, bend1=0, tail=-4, curl=4, wag=5, belly=0, throat=0, mouth=0, eyes="Proud")
P = lambda **k: {**BASE, **k}
EYES = ("Proud", "Open", "Shut", "Dizzy", "Wide", "Happy")
WIDE = dict(wing=34, sweep=14, fold=2)
FULL = dict(lean=20, neck=8, head=20, armL=60, armR=60, outL=30, outR=30, tail=8, curl=8, belly=1, throat=.6, jaw=2, sq=1.0, **{**WIDE, "wing": 20})
BLOW = dict(lean=-16, neck=-24, head=-2, fwd=.25, jaw=38, armL=-20, armR=-20, outL=34, outR=34, tail=12, curl=6, belly=1, throat=1, mouth=1, wing=30, sweep=34, fold=14)
PEEK = dict(yaw=-26, look=-58, tilt=8, head=-2, lean=-6, tail=16, curl=7, eyes="Happy", armL=44, armR=10, wing=-14, sweep=64, fold=96)
SUNK = dict(up=-.78, eyes="Wide", jaw=16, head=2, armL=70, armR=70, outL=60, outR=60, wing=20, fold=44, tail=16, curl=10, sq=.93)
PULL = dict(up=-.30, eyes="Shut", jaw=3, head=12, lean=12, armL=165, armR=165, outL=16, outR=16, wing=50, sweep=20, fold=4, tail=2, curl=2, sq=1.14)
SITS = dict(up=-.52, lean=14, legL=78, legR=78, neck=-4, tail=2, curl=5, wing=2, sweep=52, fold=78, armL=30, armR=30, outL=24, outR=24)

KEYS = {
    # He breathes, looks at one hero, makes himself big with a shake of the wings, and looks at the other hero.
    "Idle": [(0, P(), None), (28, P(sq=1.03, wag=-10, lean=6, wing=18, look=16), ease), (52, P(sq=.985, wag=-4, look=20, tilt=5), ease), (72, P(sq=.95, wing=6, fold=76, look=4, armL=30, armR=30), ease), (86, P(sq=1.07, lean=13, head=2, wing=32, fold=26, sweep=26, armL=44, armR=44, outL=30, outR=30, curl=9), ease), (100, P(sq=1.06, lean=12, head=0, wing=29, fold=30, sweep=26, armL=42, armR=42, outL=28, outR=28, curl=9), ease), (120, P(wag=12, look=-18, tilt=-5, wing=16), ease), (140, P(), ease)],
    # Heavy steps. The whole body falls on the foot that comes down, and the tail swings to the other side.
    "Stomp": [(0, P(legL=40, legR=-38, yaw=10, roll=-9, lean=-2, head=-2, wag=16, armL=0, armR=48, sq=.93, up=-.03, wing=8), None), (5, P(legL=30, legR=-28, yaw=8, roll=-10, lean=0, head=-9, wag=14, armL=4, armR=42, sq=.96, up=0, wing=12), ease), (16, P(up=.16, liftR=.5, legL=-2, legR=16, roll=-13, tilt=6, armL=22, armR=22, wing=26, sq=1.05, lean=7), ease), (28, P(legL=-38, legR=40, yaw=-10, roll=9, lean=-2, head=-2, wag=-16, armL=48, armR=0, sq=.93, up=-.03, wing=8), fall),
              (33, P(legL=-28, legR=30, yaw=-8, roll=10, lean=0, head=-9, wag=-14, armL=42, armR=4, sq=.96, up=0, wing=12), ease), (44, P(up=.16, liftL=.5, legL=16, legR=-2, roll=13, tilt=-6, armL=22, armR=22, wing=26, sq=1.05, lean=7), ease), (56, P(legL=40, legR=-38, yaw=10, roll=-9, lean=-2, head=-2, wag=16, armL=0, armR=48, sq=.93, up=-.03, wing=8), fall)],
    "TurnL": [(0, P(), None), (8, P(look=48, tilt=-6, yaw=6, wag=-14, sq=.97), ease), (16, P(look=36, yaw=12, liftL=.42, legL=16, roll=9, up=.1, wag=-22, wing=26, sq=1.04), ease), (24, P(look=18, yaw=2, wag=-16, sq=.94, roll=-4), fall), (32, P(look=8, yaw=-4, liftR=.42, legR=16, roll=-9, up=.1, wag=4, wing=24, sq=1.04), ease), (40, P(), fall)],
    "Breath": [(0, P(), None), (12, P(sq=.93, lean=-8, head=-16, neck=-8, wing=6, fold=80, jaw=0, belly=.3, eyes="Proud"), ease), (40, P(**FULL, eyes="Shut"), ease), (54, P(**{**FULL, "sq": 1.03, "throat": 1, "lean": 23}, eyes="Shut"), ease), (60, P(**BLOW, look=22, eyes="Proud"), fire), (106, P(**BLOW, look=-22, eyes="Proud"), hang), (116, P(lean=4, neck=0, head=6, jaw=10, belly=.2, wing=20, fold=40, eyes="Open"), ease),
               (126, P(sq=.95, head=10, jaw=0, eyes="Shut"), ease), (131, P(sq=1.05, head=2, jaw=24, neck=-6, eyes="Wide"), fire), (150, P(), ease)],
    "Tail": [(0, P(), None), (14, P(**PEEK, wag=0), ease), (22, P(**PEEK, wag=24), ease), (30, P(**PEEK, wag=-24), ease), (38, P(**PEEK, wag=24), ease), (44, P(**{**PEEK, "yaw": -40, "sq": .92, "tail": 6, "curl": 0}, wag=-14), ease), (64, P(turn=360, lean=-12, tail=-5, curl=-1, wag=15, armL=80, armR=80, outL=60, outR=60, wing=10, sweep=60, fold=84, eyes="Shut", jaw=16), hang),
             (76, P(turn=360, roll=9, tilt=14, look=16, wag=10, eyes="Dizzy", jaw=16, armL=50, armR=50, outL=40, outR=40), ease), (88, P(turn=360, roll=-8, tilt=-14, look=-14, wag=-8, eyes="Dizzy", jaw=16, armL=40, armR=40, outL=40, outR=40), ease), (100, P(turn=360, roll=3, tilt=5, eyes="Shut"), ease), (110, P(turn=360), ease)],
    "Hurt": [(0, P(), None), (4, P(lean=16, fwd=-.18, head=2, jaw=34, eyes="Wide", armL=100, armR=100, outL=50, outR=50, wing=40, fold=10, sweep=14, curl=14, sq=.92), fire), (14, P(lean=12, fwd=-.12, head=-6, jaw=14, eyes="Shut", armL=80, armR=80, outL=30, outR=30, wing=26, fold=40, curl=8), ease), (34, P(), ease)],
    "Healed": [(0, P(), None), (18, P(head=8, lean=6, eyes="Shut", armL=60, armR=60, outL=40, outR=40, wing=26, fold=30), ease), (30, P(sq=.88, head=8, eyes="Happy", armL=50, armR=50, wing=10), ease), (42, P(up=.2, sq=1.0, head=-8, jaw=20, eyes="Happy", armL=150, armR=150, outL=24, outR=24, curl=12, tail=10, **{**WIDE, "wing": 24}), fire), (54, P(sq=.88, head=4, jaw=12, eyes="Happy", armL=90, armR=90, outL=30, outR=30, wing=20, fold=30), fall), (66, P(lean=10, head=6, eyes="Proud", armL=40, armR=40, sq=1.04, wing=24, fold=40), ease), (84, P(), ease)],
    # He pulls with all his force, the goo becomes long, and it pulls him back. Two times: to the left and to the right.
    "Stuck": [(0, P(**SUNK, roll=5, look=16), None), (10, P(**SUNK, roll=2, look=-14), ease), (30, P(**PULL, roll=-9, look=-8), ease), (37, P(**{**PULL, "up": -.26, "sq": 1.17}, roll=-10, look=-8), ease), (43, P(**{**SUNK, "up": -.86, "sq": .86}, roll=2), fall), (50, P(**SUNK, roll=-5, look=-16), ease), (60, P(**SUNK, roll=-2, look=14), ease), (78, P(**PULL, roll=9, look=8), ease), (85, P(**{**PULL, "up": -.26, "sq": 1.17}, roll=10, look=8), ease), (91, P(**{**SUNK, "up": -.86, "sq": .86}, roll=-2), fall), (100, P(**SUNK, roll=5, look=16), ease)],
    # He takes a deep breath for the biggest fire of all. Only a small puff comes out. He looks at it, sits down and has to laugh.
    "Defeat": [(0, P(eyes="Dizzy"), None), (14, P(roll=8, tilt=10, eyes="Dizzy"), ease), (28, P(roll=-6, tilt=-8, eyes="Dizzy"), ease), (54, P(**{**FULL, "belly": .5, "throat": .3}, eyes="Shut"), ease), (62, P(**{**BLOW, "belly": 0, "throat": 0, "mouth": 0, "jaw": 30}, eyes="Shut"), fire), (72, P(head=-14, neck=-10, jaw=8, eyes="Wide"), ease), (92, P(head=-16, neck=-10, jaw=8, tilt=12, eyes="Wide"), ease), (100, P(sq=1.05, head=10, jaw=2, eyes="Wide"), ease),
               (110, P(**{**SITS, "up": -.58}, sq=.86, head=4, jaw=20, eyes="Shut"), fall), (120, P(**SITS, sq=1.05, head=0, jaw=16, eyes="Happy"), ease), (130, P(**SITS, head=-4, jaw=24, eyes="Happy"), ease)],
    # He laughs so much that he rocks, then he waves with a whole wing: see you again.
    "Beaten": [(0, P(**SITS, head=-4, jaw=24, eyes="Happy"), None), (7, P(**{**SITS, "lean": 24}, sq=1.07, head=14, jaw=38, eyes="Happy", tilt=8), ease), (14, P(**{**SITS, "lean": 8}, sq=.93, head=-8, jaw=22, eyes="Happy"), ease), (21, P(**{**SITS, "lean": 24}, sq=1.07, head=14, jaw=38, eyes="Happy", tilt=-8), ease), (28, P(**{**SITS, "lean": 8}, sq=.93, head=-8, jaw=22, eyes="Happy"), ease), (42, P(**{**SITS, "sweep": 22, "up1": 48, "bend1": -78}, roll=-7, head=-4, jaw=14, eyes="Open", tilt=-10), ease),
               (51, P(**{**SITS, "sweep": 22, "up1": 62, "bend1": -8}, roll=-9, head=-4, jaw=14, eyes="Open", tilt=-12), ease), (60, P(**{**SITS, "sweep": 22, "up1": 48, "bend1": -78}, roll=-7, head=-4, jaw=14, eyes="Happy", tilt=-10), ease), (69, P(**{**SITS, "sweep": 22, "up1": 62, "bend1": -8}, roll=-9, head=-4, jaw=14, eyes="Happy", tilt=-12), ease), (78, P(**{**SITS, "sweep": 22, "up1": 48, "bend1": -78}, roll=-7, head=-4, jaw=14, eyes="Happy", tilt=-10), ease), (100, P(**SITS, head=-4, jaw=24, eyes="Happy"), ease)],
    "Exit": [(0, P(), None), (18, P(sq=.80, lean=-10, head=8, armL=-20, armR=-20, **{**WIDE, "wing": 58}), ease), (28, P(up=.9, sq=1.12, lean=8, head=20, legL=-20, legR=-20, armL=40, armR=40, curl=-6, **{**WIDE, "wing": -8}), fire), (100, P(up=9, lean=6, head=14, legL=-24, legR=-24, curl=-8, eyes="Happy", **{**WIDE, "wing": 40}), fall)],
    "Return": [(0, P(up=9, lean=6, head=-20, legL=-10, legR=-10, curl=-8, eyes="Happy", **{**WIDE, "wing": 40}), None), (36, P(up=0, lean=2, head=-10, legL=16, legR=16, curl=10, eyes="Proud", **{**WIDE, "wing": 52}), hang), (42, P(sq=.74, head=6, eyes="Shut", armL=70, armR=70, outL=50, outR=50, jaw=14, **{**WIDE, "wing": 14}), fire), (58, P(sq=1.07, lean=12, neck=2, head=-2, jaw=30, eyes="Proud", armL=50, armR=50, outL=40, outR=40, curl=12, tail=8, **WIDE), ease), (76, P(sq=1.05, lean=10, neck=2, head=-4, jaw=26, eyes="Proud", armL=50, armR=50, outL=40, outR=40, curl=12, tail=8, **WIDE), ease), (96, P(), ease)],
}
FLIP = {"turn": -1, "yaw": -1, "look": -1, "roll": -1, "tilt": -1, "wag": -1}


def other_way(p):
    q = {k: v * FLIP.get(k, 1) if not isinstance(v, str) else v for k, v in p.items()}
    for k in ("arm", "out", "leg", "lift"):
        q[k + "L"], q[k + "R"] = p[k + "R"], p[k + "L"]
    return q


KEYS["TurnR"] = [(t, other_way(p) if 0 < t < 40 else p, c) for t, p, c in KEYS["TurnL"]]
CLIPS = ("Idle", "Stomp", "TurnL", "TurnR", "Breath", "Tail", "Hurt", "Healed", "Stuck", "Defeat", "Beaten", "Exit", "Return")
LOOPS = ("Idle", "Stomp", "Stuck", "Beaten")
# The ticks that a game or a sound needs. The baked clips have a key on each of them.
CUES = {"Idle": {"puff": 88}, "Stomp": {"stepL": 0, "stepR": 28}, "TurnL": {"step": 24, "step2": 40}, "TurnR": {"step": 24, "step2": 40}, "Breath": {"tell": 0, "ready": 40, "fire": 60, "stop": 106, "burp": 131, "recovered": 150},
        "Tail": {"tell": 0, "ready": 38, "strike": 44, "stop": 64, "dizzy": 70, "recovered": 110}, "Hurt": {"hit": 0, "recovered": 34}, "Healed": {"start": 0, "glow": 18, "jump": 31, "land": 54}, "Stuck": {"pull": 10, "splash": 43, "pull2": 60, "splash2": 91}, "Defeat": {"dizzy": 0, "puff": 62, "sit": 110, "laugh": 120}, "Beaten": {"laugh": 7, "laugh2": 21, "wave": 51, "wave2": 69}, "Exit": {"leave": 20, "gone": 100}, "Return": {"land": 36, "roar": 56, "recovered": 96}}


def frame(clip, t):
    keys = KEYS[clip]
    for (t0, a, _), (t1, b, curve) in zip(keys, keys[1:]):
        if t <= t1:
            x = curve((t - t0) / (t1 - t0))
            p = {k: (b if t == t1 else a)[k] if isinstance(a[k], str) else a[k] + (b[k] - a[k]) * x for k in a}
            break
    if clip == "Idle" and 62 <= t < 68:
        p["eyes"] = "Shut"
    if clip == "Breath" and 40 <= t < 60:  # it shakes in him
        p["roll"] += 1.6 * math.sin(math.tau * t / 5)
    if clip == "Breath" and 12 <= t < 60:  # the light beats faster and faster
        p["belly"] *= .72 + .28 * math.sin(math.tau * (t / 12) ** 1.5)
    if clip == "Exit" and t > 28:
        p["wing"] = 22 + 34 * math.cos(math.tau * (t - 28) / 18 + math.pi)
    if clip == "Return" and t < 36:
        p["wing"] = 26 + 30 * math.cos(math.tau * t / 12)
        p["up"] = 9 * (1 - (t / 36) ** 1.6)
    return p


def calm(clip, t):
    """Reduced motion: the same poses at the same ticks. No spin, no shaking, no flight and less of everything else."""
    p, q = frame(clip, t), dict(BASE)
    for k, share in dict(lean=.6, roll=.15, yaw=.6, neck=.7, head=.6, look=.7, tilt=.5, jaw=1, armL=.7, armR=.7, outL=.7, outR=.7, legL=.5, legR=.5, liftL=.3, liftR=.3, wing=.6, sweep=.8, fold=1, up1=.8, bend1=.5, tail=1, curl=.8, wag=.4, fwd=.5, sq=.3).items():
        q[k] = BASE[k] + (p[k] - BASE[k]) * share
    if clip in ("Defeat", "Beaten"):
        q |= {k: p[k] for k in ("legL", "legR", "up", "lean")}
    if clip == "Stuck":
        q["up"] = -.72 + .5 * (p["up"] + .72)
    if clip == "Breath":
        q["belly"] = ease(min(1, t / 40)) if t < 60 else p["belly"]
    else:
        q["belly"] = p["belly"]
    if clip == "Tail" and 44 <= t <= 76:  # the tail swings round to the front on one side and back. The body stays
        q["wag"] = 40 * math.sin(math.pi * (t - 44) / 32)
    q["size"] = 1 if clip not in ("Exit", "Return") else 1 - ease(max(0, min(1, (t - 40) / 50))) if clip == "Exit" else ease(min(1, t / 36))
    return q | {k: p[k] for k in ("throat", "mouth", "eyes")}


def nodes(p, at):
    """at: places of the joints, in metres. Returns {node: (place, turn, scale)}."""
    r, tiny = math.radians, .0001
    one = lambda s: V((s, s, s))
    wide = p["sq"] ** -.5
    side = (("L", -1), ("R", 1))
    p = p | {k: p[k] * SIZE for k in ("up", "fwd", "liftL", "liftR")}
    out = {"Figure": (V((0, p["fwd"], 0)), Quaternion(Z, r(p["turn"])), one(max(tiny, p.get("size", 1))))}
    q = Quaternion(Z, r(p["yaw"])) @ Quaternion(Y, r(p["roll"])) @ Quaternion(X, r(p["lean"]))
    out["Body"] = (at["Body"] + V((0, 0, p["up"])), q, V((wide, wide, p["sq"])))
    out["Neck"] = (at["Neck"], Quaternion(Z, r(p["look"] * .4)) @ Quaternion(X, r(p["neck"])), one(1))
    out["Head"] = (at["Head"], Quaternion(Z, r(p["look"] * .6)) @ Quaternion(Y, r(p["tilt"])) @ Quaternion(X, r(p["head"] - p["neck"] * .6 - p["lean"] * .5)), one(1))
    out["Jaw"] = (at["Jaw"], Quaternion(X, r(-p["jaw"])), one(1))
    for tag, s in side:
        out["Arm" + tag] = (at["Arm" + tag], Quaternion(X, r(p["arm" + tag])) @ Quaternion(Y, r(-s * p["out" + tag])), one(1))
        out["Leg" + tag] = (at["Leg" + tag] + V((0, 0, p["lift" + tag] + p["up"] * (1 if abs(p["leg" + tag]) < 60 else .9))), Quaternion(X, r(p["leg" + tag])), one(1))
        out["Wing" + tag] = (at["Wing" + tag], Quaternion(Z, r(-s * p["sweep"])) @ Quaternion(Y, r(-s * (p["wing"] + p["up1"] * (s > 0)))), one(1))
        out["Sail" + tag] = (at["Sail" + tag], Quaternion(Y, r(s * (p["fold"] + p["bend1"] * (s > 0)))), one(1))
    for k in range(4):
        out[f"Tail{k}"] = (at[f"Tail{k}"], Quaternion(Z, r(p["wag"])) @ Quaternion(X, r(-(p["tail"] - p["lean"] * .8 if k == 0 else p["curl"]))), one(1))
    for n in EYES:
        out["Eyes" + n] = (at["Eyes"], Quaternion(), one(1 if p["eyes"] == n else tiny))
    out["Fire"] = (V((0, 0, 0)), Quaternion(), V((p["belly"], p["mouth"], p["throat"])))  # no picture: dragon.js reads the light from its scale
    return out
