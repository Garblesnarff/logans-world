"""Clips of the slime. Times are ticks of 1/60 s. The game moves the slime over the floor, the clips do the rest.

sq: height, the width follows so that the jelly keeps its volume. big: size. up: metres. eyes: size of the open eyes, shut: closed eyes.
"""
import math

from mathutils import Quaternion, Vector as V

X, Y, Z = V((1, 0, 0)), V((0, 1, 0)), V((0, 0, 1))
UNDER = -1.35
ease = lambda x: x * x * (3 - 2 * x)
fire = lambda x: 1 - (1 - x) ** 3
fall = lambda x: x * x
hang = lambda x: x  # straight
BASE = dict(sq=1, big=1, up=0, lean=0, roll=0, yaw=0, eyes=1, shut=0, spread=8, mouth=0, lid=0, lidz=0, lidroll=0, lidyaw=0, lidlean=0, lidx=0)
P = lambda **k: {**BASE, **k}
DARK = P(up=UNDER, lid=1)
PEEK = P(up=-.58, lid=1, lidz=.52, lidlean=16, spread=6)
SHUTP = dict(eyes=0, shut=1)

KEYS = {
    # A stone of the floor. Once in four seconds it lifts, and two eyes look left and right: the one honest clue.
    "Hidden": [(0, DARK, None), (130, DARK, ease), (144, PEEK, ease), (156, {**PEEK, "yaw": 32}, ease), (172, {**PEEK, "yaw": 32}, ease), (184, {**PEEK, "yaw": -32}, ease), (200, {**PEEK, "yaw": -32}, ease), (206, DARK, fall), (240, DARK, ease)],
    "Wake": [(0, DARK, None), (4, P(up=-.9, lid=1, lidz=.2, lidroll=-6), ease), (8, P(up=-.9, lid=1, lidz=.12, lidroll=7), ease), (20, P(sq=1.35, up=.45, lid=1, lidz=2.0, lidroll=150, lidx=.3), fire), (30, P(sq=1.05, up=.1, lid=1, lidz=1.7, lidroll=290, lidx=.8), fall),
             (34, P(sq=.62, lid=1, lidz=1.2, lidroll=340, lidx=1.0), fall), (42, P(sq=1.18, spread=16, lid=1, lidz=0, lidroll=360, lidx=1.25), fire), (43, P(sq=1.17, spread=16), hang), (48, P(sq=.93, spread=4), ease), (54, P(), ease)],
    "Idle": [(0, P(), None), (24, P(sq=.95, spread=12), ease), (48, P(), ease), (72, P(sq=1.05, spread=5), ease), (96, P(), ease)],
    "Hop": [(0, P(), None), (10, P(sq=.62, lean=-4, spread=16), ease), (13, P(sq=.62, lean=-4, spread=16), ease), (17, P(sq=1.32, up=.32, lean=-12, spread=0), fire), (22, P(sq=1.08, up=.62, spread=10), ease), (30, P(sq=1.22, up=.03, lean=9, spread=0), fall),
            (33, P(sq=.6, spread=20), fire), (38, P(sq=1.12, spread=4), ease), (42, P(), ease)],
    "Turn": [(0, P(), None), (5, P(sq=.78, roll=5, spread=14), ease), (11, P(sq=1.12, up=.14, roll=-5), ease), (17, P(sq=.84, spread=14), fall), (24, P(), ease)],
    # A hit on a green side: the hit bounces off. It laughs about it.
    "SafeHit": [(0, P(), None), (3, P(sq=.62, spread=22, eyes=1.1), fire), (7, P(sq=1.24, up=.12, spread=2), ease), (8, P(sq=1.30, up=.16, spread=0, **SHUTP), ease), (13, P(sq=.80, spread=18, **SHUTP), fall), (18, P(sq=1.10, spread=4, **SHUTP), ease), (23, P(sq=.97, **SHUTP), ease), (24, P(sq=.98), hang), (28, P(), ease)],
    # A hit on the red side: it blows up like a balloon. The pop comes after the last tick.
    "RedHit": [(0, P(mouth=1, eyes=1.15), None), (3, P(sq=.8, mouth=1, eyes=1.2, lean=-10), fire), (9, P(big=1.12, up=.10, mouth=1, eyes=1.2), ease), (13, P(big=1.05, up=.10, mouth=1, eyes=1.2), ease), (20, P(big=1.3, up=.25, mouth=1, eyes=1.2, spread=20), fire), (23, P(big=1.22, up=.28, mouth=1, eyes=1.2), ease), (30, P(big=1.62, up=.45, mouth=1, eyes=1.15, spread=26), fire)],
    "Explode": [(0, P(big=1.7, up=.45, eyes=0), None), (1, P(big=0, eyes=0), hang), (2, P(big=0, eyes=0), hang)],
    # Reduced motion: slow changes, no jump, no shake, no flying stone.
    "HiddenCalm": [(0, DARK, None), (120, DARK, ease), (150, PEEK, ease), (190, PEEK, ease), (220, DARK, ease), (240, DARK, ease)],
    "WakeCalm": [(0, DARK, None), (20, P(up=-.7, lid=.6), ease), (30, P(up=-.45, lid=0), ease), (54, P(), ease)],
    "IdleCalm": [(0, P(), None), (48, P(sq=.985), ease), (96, P(), ease)],
    "HopCalm": [(0, P(), None), (13, P(sq=.92), ease), (30, P(sq=.92), ease), (42, P(), ease)],
    "TurnCalm": [(0, P(), None), (12, P(sq=.96), ease), (24, P(), ease)],
    "SafeHitCalm": [(0, P(), None), (7, P(sq=.90), ease), (8, P(sq=.89, **SHUTP), hang), (10, P(sq=.88, **SHUTP), ease), (23, P(sq=.99, **SHUTP), ease), (24, P(sq=.99), hang), (28, P(), ease)],
    "RedHitCalm": [(0, P(mouth=1, eyes=1.2), None), (30, P(big=1.15, mouth=1, eyes=1.3), ease)],
    "ExplodeCalm": [(0, P(big=1.15, mouth=1, eyes=1.3), None), (16, P(big=0, eyes=0), ease)],
}
LOOPS = ("Hidden", "Idle")
CLIPS = ("Hidden", "Wake", "Idle", "Hop", "Turn", "SafeHit", "RedHit", "Explode")


def frame(clip, t):
    keys = KEYS[clip]
    for (t0, a, _), (t1, b, curve) in zip(keys, keys[1:]):
        if t <= t1:
            x = curve((t - t0) / (t1 - t0))
            p = {k: a[k] + (b[k] - a[k]) * x for k in a}
            break
    if clip == "Idle":
        p["yaw"] += 5 * math.sin(math.tau * t / 96)
        if 60 <= t < 66:  # blink
            p.update(SHUTP)
    if clip == "RedHit" and t > 4:
        p["roll"] += min(1, (t - 4) / 16) * 7 * math.sin(t * 2.1)
    if clip in ("Hidden", "HiddenCalm") and 164 <= t < 168:
        p.update(SHUTP)
    return p


def nodes(p, at):
    """at: places of the parts on the body. Returns {node: (place, turn, scale)}."""
    r = math.radians
    wide, tiny = p["sq"] ** -.5, .0001
    q = Quaternion(Z, r(p["yaw"])) @ Quaternion(Y, r(p["roll"])) @ Quaternion(X, r(p["lean"]))
    k = max(tiny, p["big"])
    one = lambda s: V((s, s, s)) * 1
    out = {"Body": (V((0, 0, p["up"])), q, V((wide * k, wide * k, p["sq"] * k)))}
    for tag, s in (("L", -1), ("R", 1)):
        tilt = Quaternion(Y, r(s * p["spread"]))
        out["Eye" + tag] = (at["Eye" + tag], tilt, one(max(tiny, p["eyes"])))
        out["Shut" + tag] = (at["Eye" + tag], tilt, one(max(tiny, p["shut"])))
    out["Mouth"] = (at["Mouth"], Quaternion(), one(max(tiny, p["mouth"])))
    out["Lid"] = (V((p["lidx"], 0, p["lidz"])), Quaternion(Z, r(p["lidyaw"])) @ Quaternion(Y, r(p["lidroll"])) @ Quaternion(X, r(p["lidlean"])), one(max(tiny, p["lid"])))
    return out
