"""Reaction clips for the caster skeleton in ../tree/tree.glb. Clips only, no tree mesh.

Uses the pose vocabulary of ../tree/motion.py (read only): u is the upper arm, f the forearm,
lean + tips back, roll + tips to the tree's right, brows + raise the inner end.
The Tree and Aim nodes are never keyed. Times are in ticks of 1/60 s.
"""
import math

import motion
from motion import CAST, ease, fire, pose, smooth

FPS = 60
# Every pose keeps the claws off the face, so the brows can carry the feeling.
DAZED = pose(lean=-6, tall=.90, browR=20, browL=13, liftR=.05, liftL=.01,
             Ru=(1, .22, -.42), Rf=(.42, .30, -.80), Lu=(1, .30, -.36), Lf=(.36, .42, -.80))
# From the front: the trunk folds round the shot, then is thrown back with both arms in the air.
FOLD_B = pose(lean=-9, tall=.84, yaw=6, browR=10, browL=10, liftR=.08, liftL=.08, u=(.75, .75, .10), f=(.25, 1, .30))
THROWN_B = pose(lean=19, roll=9, tall=1.06, yaw=-8, browR=24, browL=24, liftR=.09, liftL=.09, u=(.95, .35, .55), f=(.45, .25, 1))
REBOUND_B = pose(lean=-11, roll=-8, tall=.92, yaw=5, browR=22, browL=16, liftR=.06, liftL=.03, u=(1, .35, .02), f=(.55, .60, -.25))
# From behind: the crown whips back over the blow, then pitches forward and the arms trail behind it.
FOLD_F = pose(lean=9, tall=.84, yaw=-6, browR=10, browL=10, liftR=.08, liftL=.08, u=(1, -.10, .15), f=(.70, -.10, .60))
THROWN_F = pose(lean=-18, roll=-9, tall=1.05, yaw=8, browR=24, browL=24, liftR=.09, liftL=.09, u=(1, -.25, .40), f=(.80, -.15, .75))
REBOUND_F = pose(lean=7, roll=8, tall=.92, yaw=-5, browR=22, browL=16, liftR=.06, liftL=.03, u=(1, .20, .02), f=(.65, .35, -.30))
GATHER = pose(lean=-4, tall=.85, browR=2, browL=2, u=(1, .35, -.30), f=(.30, .85, -.35))
RISE = pose(lean=5, tall=1.05, browR=-16, browL=-16, u=(.62, .80, .22), f=(.05, 1, .55))
# A glance only taps one shoulder. The arms keep the aim and the frown stays, so nobody reads it as a win.
TAP = pose(lean=3, roll=-7, tall=.97, yaw=9, browR=-6, browL=-38, liftR=.05, Ru=(.18, 1, .10), Rf=(-.40, 1, .10))
SETTLE = pose(lean=-1, roll=2, yaw=-3, browR=-40, browL=-40)

SWAY = 48  # ticks of one Dazed loop. It is neutral at the start, the middle and the end.
KEYS = {
    "Glance": [(0, CAST, None), (4, TAP, fire), (8, TAP, ease), (16, SETTLE, ease), (24, CAST, ease)],
    "StaggerBack": [(0, CAST, None), (3, FOLD_B, fire), (10, THROWN_B, fire), (13, THROWN_B, ease), (22, REBOUND_B, ease), (30, DAZED, ease)],
    "StaggerForward": [(0, CAST, None), (3, FOLD_F, fire), (10, THROWN_F, fire), (13, THROWN_F, ease), (22, REBOUND_F, ease), (30, DAZED, ease)],
    "Dazed": [(0, DAZED, None), (SWAY, DAZED, ease)],
    "Recover": [(0, DAZED, None), (9, GATHER, ease), (20, RISE, ease), (24, RISE, ease), (36, CAST, ease)],
    "Slump": [(0, CAST, None), (32, DAZED, ease)],
}


def frame(clip, tick):
    p = motion.sample(KEYS[clip], tick)
    if clip == "Dazed":
        a = math.tau * tick / SWAY
        once, twice = math.sin(a), (1 - math.cos(2 * a)) / 2
        p["roll"] += 9 * once
        p["yaw"] -= 7 * once
        p["lean"] += 4 * twice
        p["liftL"] += .03 * twice
        for side, s in (("R", 1), ("L", -1)):  # limp arms swing with the crown
            x, y, z = p[side + "f"]
            p[side + "f"] = motion.V((x + .22 * s * once, y - .18 * twice, z))
    if clip == "Recover":  # one short shake throws the last leaves off
        shake = smooth(14, 18, tick) * (1 - smooth(27, 33, tick))
        p["yaw"] += 11 * shake * math.sin((tick - 14) * .55)
    return p


def clips(rest):
    for name, keys in KEYS.items():
        yield name, [motion.nodes(frame(name, t), rest) for t in range(keys[-1][0] + 1)]
