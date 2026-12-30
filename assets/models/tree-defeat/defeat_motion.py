"""Clips for the skeleton of ../tree/tree.glb: the defeat, the rest, the exit and the return.

Uses the pose words of ../tree/motion.py (read only). New words: up lifts or sinks the whole tree in metres,
yaw may pass 360. Different from the other clips, these clips also own the Aim node: collar and arms follow the trunk.
Directions of the arms are in the space of the trunk. Times are ticks of 1/60 s.
"""
import math

import motion
from motion import CAST, V, WAIST, ease, fire, smooth, turn

COLLAR = 1.52
soft = lambda x: x
fall = lambda x: x * x
def bounce(x):  # lands, with one small overshoot
    return 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2


def pose(**k):
    return {**motion.pose(**k), "up": k.get("up", 0)}


START = pose()
FLUNG = pose(lean=20, roll=8, tall=1.06, yaw=-10, browR=24, browL=24, liftR=.09, liftL=.09, u=(.95, .30, .55), f=(.45, .20, 1))
WOBBLE = pose(lean=-5, roll=-7, tall=.95, yaw=6, browR=18, browL=12, liftR=.05, liftL=.03, u=(1, .15, -.40), f=(.6, .3, -.75))
# --- The big sneeze -------------------------------------------------------------------------------------------
ITCH = pose(lean=2, tall=.98, browR=20, browL=20, liftR=.07, liftL=.07, u=(1, .15, -.25), f=(.5, .6, -.4))
AH = pose(lean=12, tall=1.08, browR=26, browL=26, liftR=.10, liftL=.10, u=(1, .05, .10), f=(.45, .45, .75))
AHH = pose(lean=22, tall=1.20, browR=30, browL=30, liftR=.13, liftL=.13, u=(1, -.15, .45), f=(.60, .05, 1))
CHOO = pose(lean=-23, tall=.90, browR=-34, browL=-34, liftR=-.03, liftL=-.03, u=(1, -.75, .10), f=(.55, -1, .20))
KICK = pose(lean=9, tall=1.05, browR=22, browL=22, liftR=.09, liftL=.09, u=(1, .10, -.10), f=(.8, .3, .2))
STUNNED = pose(tall=1, browR=22, browL=22, liftR=.10, liftL=.10, u=(1, .10, -.55), f=(.5, .2, -1))
LOOKUP = pose(lean=15, tall=1.04, roll=5, browR=28, browL=28, liftR=.13, liftL=.13, u=(1, .15, .15), f=(.75, .30, 1))
GASP = pose(lean=-3, tall=1.12, browR=30, browL=30, liftR=.14, liftL=.14, up=.22, u=(.80, .15, .85), f=(-.30, .10, 1))
PLOP = pose(lean=-5, tall=.60, browR=26, browL=26, liftR=.04, liftL=.04, u=(.80, .20, .85), f=(-.55, .10, 1))
SHY = pose(lean=-4, roll=6, yaw=-9, tall=.74, browR=24, browL=16, liftR=.08, liftL=.05,
           Ru=(1, .15, .50), Rf=(.35, .10, 1), Lu=(.70, .60, -.35), Lf=(-.55, .85, .10))
# --- Exit and return ------------------------------------------------------------------------------------------
STAND = pose(tall=1.02, browR=12, browL=12, liftR=.06, liftL=.06, u=(1, .2, -.40), f=(.6, .5, -.4))
BYE = pose(tall=1, roll=-5, browR=14, browL=14, liftR=.08, liftL=.08, Ru=(1, .10, .55), Rf=(.15, .05, 1), Lu=(1, .2, -.45), Lf=(.4, .6, -.5))
COIL = pose(tall=.70, browR=-6, browL=-6, u=(1, .1, -.5), f=(.5, .3, -.9))
HOP = pose(tall=1.18, up=.75, browR=10, browL=10, liftR=.06, liftL=.06, u=(.55, 0, 1), f=(.05, 0, 1), yaw=60)
DEEP = -4.15
DIVE = pose(tall=1.12, up=DEEP, browR=10, browL=10, liftR=.06, liftL=.06, u=(.30, 0, 1), f=(-.10, 0, 1), yaw=60 + 480)
RISE = pose(tall=1.18, up=DEEP, browR=8, browL=8, liftR=.05, liftL=.05, u=(.30, 0, 1), f=(-.10, 0, 1), yaw=-240)
TOP = pose(tall=1.10, up=.70, browR=14, browL=14, liftR=.09, liftL=.09, u=(1, 0, .55), f=(.7, 0, 1), yaw=0)
LAND = pose(tall=.70, browR=6, browL=6, u=(1, .2, .1), f=(1, .3, .2))
TADA = pose(tall=1.06, lean=6, browR=10, browL=10, liftR=.08, liftL=.08, u=(1, .15, .35), f=(.75, .10, 1))

KEYS = {
    "Defeat": [(0, START, None), (6, FLUNG, fire), (12, FLUNG, ease), (24, WOBBLE, ease), (40, ITCH, ease), (52, AH, ease), (60, AH, ease), (66, ITCH, ease),
               (84, AHH, ease), (93, AHH, ease), (97, CHOO, fire), (106, CHOO, ease), (118, KICK, ease), (128, STUNNED, ease), (150, STUNNED, ease),
               (160, LOOKUP, ease), (174, LOOKUP, ease), (182, GASP, fire), (187, GASP, ease), (194, PLOP, fall), (208, SHY, ease)],
    "Rest": [(0, SHY, None), (120, SHY, ease)],
    "Leave": [(0, SHY, None), (18, STAND, ease), (26, BYE, ease), (62, BYE, ease), (76, COIL, ease), (88, HOP, fire), (120, DIVE, fall)],
    "Return": [(0, RISE, None), (22, TOP, fire), (30, TOP, soft), (36, LAND, fall), (48, TADA, bounce), (72, TADA, ease), (90, START, ease)],
    # Reduced motion: the same story as slow changes of pose. No spin, no shake, no jump.
    "DefeatCalm": [(0, START, None), (40, STUNNED, ease), (97, STUNNED, ease), (150, STUNNED, ease), (208, {**SHY, "roll": 0, "yaw": 0}, ease)],
    "RestCalm": [(0, {**SHY, "roll": 0, "yaw": 0}, None), (120, {**SHY, "roll": 0, "yaw": 0}, ease)],
    "LeaveCalm": [(0, {**SHY, "roll": 0, "yaw": 0}, None), (40, STAND, ease), (120, {**STAND, "up": DEEP}, ease)],
    "ReturnCalm": [(0, {**STAND, "up": DEEP}, None), (60, STAND, ease), (90, START, ease)],
}

# --- The two ideas that did not win. build_defeat.py --ideas writes them for the comparison. --------------------
SPIN = pose(tall=1.10, u=(1, 0, .05), f=(1, 0, .15), browR=20, browL=20, liftR=.08, liftL=.08)
TIPSY = pose(roll=16, lean=5, tall=.96, browR=20, browL=8, liftR=.06, u=(1, .2, -.1), f=(.8, .3, -.4))
SEAT = pose(lean=4, tall=.70, browR=20, browL=8, liftR=.06, u=(1, .3, -.55), f=(.6, .8, -.6))
YAWN = pose(lean=16, tall=1.16, browR=24, browL=24, liftR=.1, liftL=.1, u=(1, -.05, .7), f=(.15, 0, 1))
HEAVY = pose(lean=-8, roll=8, tall=.94, browR=4, browL=4, liftR=-.02, liftL=-.02, u=(1, .3, -.6), f=(.5, .4, -1))
NAP = pose(lean=-10, roll=9, tall=.72, browR=6, browL=6, liftR=.02, liftL=.02, u=(.8, .6, -.6), f=(-.5, .9, -.2))
IDEAS = {
    "Dizzy": [(0, START, None), (6, FLUNG, fire), (14, {**SPIN, "yaw": 60}, ease), (100, {**SPIN, "yaw": 1420}, fire), (118, {**TIPSY, "yaw": 1440}, ease), (136, {**TIPSY, "yaw": 1440, "roll": -16}, ease),
              (150, {**TIPSY, "yaw": 1440, "tall": 1.08, "up": .15, "roll": 0}, ease), (158, {**SEAT, "yaw": 1440, "tall": .6}, fall), (170, {**SEAT, "yaw": 1440}, ease), (208, {**SEAT, "yaw": 1440}, ease)],
    "Nap": [(0, START, None), (6, FLUNG, fire), (14, FLUNG, ease), (34, WOBBLE, ease), (62, YAWN, ease), (92, YAWN, ease), (112, HEAVY, ease), (130, {**HEAVY, "roll": -8}, ease), (142, {**HEAVY, "tall": 1.04}, ease), (156, NAP, ease), (208, NAP, ease)],
}


def mix(keys, t):
    for (t0, a, _), (t1, b, curve) in zip(keys, keys[1:]):
        if t <= t1:
            x = curve(max(0, (t - t0) / (t1 - t0)))
            return {k: V(v).normalized().lerp(V(b[k]).normalized(), x) if isinstance(v, tuple) else v + (b[k] - v) * x for k, v in a.items()}
    return mix(keys, keys[-1][0])


def frame(clip, t):
    keys = {**KEYS, **IDEAS}[clip]
    p, end = mix(keys, t), keys[-1][0]
    late = mix(keys, max(0, t - 3 * smooth(0, 8, t) * (1 - smooth(end - 12, end, t))))
    if clip in ("Defeat", "Leave", "Return"):
        p.update({k: late[k] for k in ("Ru", "Rf", "Lu", "Lf")})  # the arms trail the trunk
    if clip == "Defeat":
        shiver = smooth(68, 90, t) * (1 - smooth(92, 95, t))  # it cannot hold it any more
        p["yaw"] += 2.4 * shiver * math.sin(t * 1.9)
        p["roll"] += 1.6 * shiver * math.sin(t * 1.4)
        p["roll"] += 5 * math.sin((t - 118) * .5) * smooth(112, 120, t) * (1 - smooth(120, 150, t))
        p["yaw"] += 12 * math.sin((t - 160) * .45) * smooth(160, 164, t) * (1 - smooth(168, 176, t))  # no, no, no
    if clip in ("Rest", "RestCalm"):
        once = math.sin(math.tau * t / end)
        small = 1 if clip == "Rest" else .35
        p["tall"] += .018 * small * math.sin(2 * math.tau * t / end)
        if clip == "Rest":
            p["roll"] += 3 * once
            p["yaw"] += 6 * once
    if clip == "Leave":
        wave = smooth(26, 32, t) * (1 - smooth(56, 64, t))
        p["Rf"] += V((.62, 0, -.10)) * wave * math.sin((t - 26) * .42)
        p["roll"] += 3 * wave * math.sin((t - 26) * .42)
    return p


def nodes(p, rest):
    """Local (place, turn, scale) of each node that the clips own."""
    q, wide = turn(p["lean"], p["roll"], 0) @ turn(0, 0, p["yaw"]), p["tall"] ** -.5
    scale, waist = V((wide, wide, p["tall"])), V((0, 0, WAIST * p["tall"]))
    move = lambda v: waist + q @ (V(v) * scale - waist)
    rim = max(move((motion.RIM * math.cos(a), motion.RIM * math.sin(a), 0)).z for a in [math.tau * i / 24 for i in range(24)])
    at = move((0, 0, 0)) + V((0, 0, p["up"] - max(0, rim)))
    out = {"Body": (at, q, scale), "Aim": (at + q @ (V((0, 0, COLLAR)) * scale), q, V((wide, wide, wide)))}
    for tag, s in (("R", 1), ("L", -1)):
        pivot = rest["Brow" + tag]
        front = V((pivot.x, pivot.y, 0)).normalized()
        out["Brow" + tag] = (at + q @ ((pivot + V((0, 0, p["lift" + tag]))) * scale), q @ motion.Quaternion(front, math.radians(p["brow" + tag] * s)), scale)
        flip = lambda d: V((d.x * s, d.y, d.z))
        upper = rest["Arm" + tag].rotation_difference(flip(p[tag + "u"]))
        out["Arm" + tag] = (None, upper, None)
        out["Forearm" + tag] = (None, upper.inverted() @ rest["Forearm" + tag].rotation_difference(flip(p[tag + "f"])), None)
    return out


def clips(rest, table=KEYS):
    for name, keys in table.items():
        yield name, [nodes(frame(name, t), rest) for t in range(keys[-1][0] + 1)]
