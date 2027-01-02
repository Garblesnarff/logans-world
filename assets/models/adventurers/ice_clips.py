"""Slide on ice, spun by the ice boss, and dizzy after it: clips for both adventurers.

Same space and same rig as motion.py: Z up, facing +Y, degrees. motion.py is read and not changed.
The clips stay in place. The game moves the hero: over the ice, round the boss (holdAt in ../ice-boss/ice-boss.js) and out again.
"""
import math

import motion
from motion import CAPE, FPS, LIFT, TAU, Rig, rot, smooth

SLIDE, SPUN, DIZZY = 48, 32, 60  # ticks at 60 Hz
LENGTH = {"IceSlide": SLIDE, "IceSpun": SPUN, "IceDizzy": DIZZY}
LOOPS = ("IceSlide", "IceSpun")


def legs(rig, right, left, up=0):
    """(pitch, forward, yaw) for each leg. The lower shoe stays on the floor when up is 0."""
    return {k: (p, rig.leg.height(p) + up, yaw, y) for k, (p, y, yaw) in (("R", right), ("L", left))}


def one(rig, clip, k):
    a = TAU * k / LENGTH[clip]
    s, c = math.sin(a), math.cos(a)
    if clip == "IceSlide":  # wide like a surfer, and both arms turn like mills to stay on the feet
        return rig.pose(legs(rig, (24 + 5 * s, .05, -16), (-26 + 5 * s, -.05, 16)), (0, .04 * s, -.05), rot(11 * s, 9 * c, 8 * s),
                        Head=rot(-9 * s + 6, -12 * c, -6 * s), ArmR=rot(80 + 360 * k / SLIDE, -34), ArmL=(rot(-60 + 360 * k / SLIDE, 30), (0, 0, .02)), Cape=rot(CAPE - 34 + 8 * c, 0, 8 * s))
    if clip == "IceSpun":  # it flies flat behind the two hands, and the legs kick
        return rig.pose(legs(rig, (-74 + 13 * s, -.34, 0), (-74 - 13 * s, -.34, 0), .30), (0, -.1, .26 + .03 * c), rot(-66, 3 * s), Head=rot(44 + 4 * c, 6 * s), ArmR=rot(146 + 8 * s, -12), ArmL=rot(146 - 8 * s, 12), Cape=rot(CAPE + 4 + 12 * s, 0, 6 * c))
    f = k / DIZZY
    e = (1 - smooth(.72, 1, f)) * smooth(0, .1, f)
    b = TAU * 2 * f
    s, c = math.sin(b) * e, math.cos(b) * e
    pose = rig.pose(legs(rig, (15 * s, .05 * s, -10 * e), (-15 * s, -.05 * s, 10 * e)), (.10 * s, .05 * c, -.04 * e), rot(10 * c, 14 * s, 20 * s),
                    Head=rot(-16 * c + 8 * e, -24 * s, 16 * c), ArmR=rot(9 + 24 * c, -44 * e), ArmL=(rot(20 * c, 42 * e), (0, 0, .01)), Cape=rot(CAPE - 10 * e, 8 * s))
    return settle(pose, motion.one_idle(rig, 0), f)


def two(rig, clip, k):
    a = TAU * k / LENGTH[clip]
    s, c = math.sin(a), math.cos(a)
    coat = lambda q, up=.0: (q, (0, 0, LIFT + up))
    if clip == "IceSlide":  # stiff as a board, sideways, and the eyes look for something to hold
        yaw = 40
        return rig.pose(legs(rig, (12 + 4 * s, .04, yaw), (-14 + 4 * s, -.04, yaw)), (0, 0, -.02), rot(7 * s, 9 * c, yaw + 6 * s),
                        Head=(rot(-6 * s, -10 * c, -yaw + 22 * s), (0, 0, .01)), ArmR=(rot(50 + 20 * s, -62), (.04, .04, 0)), ArmL=(rot(-10 + 24 * c, 66 + 12 * s), (-.05, .02, 0)), Mantle=coat(rot(-4 * s, 5 * c, -6 * s), .02))
    if clip == "IceSpun":
        return rig.pose(legs(rig, (-70 + 18 * s, -.28, 0), (-70 - 18 * s, -.28, 0), .34), (0, -.06, .32 + .03 * c), rot(-64, 4 * s), Head=(rot(46 + 5 * c, 8 * s), (0, 0, .02)), ArmR=(rot(144 + 8 * s, -16), (.02, .05, .02)), ArmL=rot(148 - 8 * s, 16), Mantle=coat(rot(10 + 5 * s, 0, 5 * c), .03))
    f = k / DIZZY
    e = (1 - smooth(.72, 1, f)) * smooth(0, .1, f)
    b = TAU * 2.5 * f  # smaller and faster circles than the big one
    s, c = math.sin(b) * e, math.cos(b) * e
    pose = rig.pose(legs(rig, (12 * s, .04 * s, -12 * e), (-12 * s, -.04 * s, 12 * e)), (.08 * s, .05 * c, -.03 * e), rot(9 * c, 12 * s, 26 * s),
                    Head=(rot(-14 * c + 10 * e, -26 * s, 20 * c), (0, 0, .01 * e)), ArmR=(rot(16 * c, -40 * e), (.03 * e, motion.REACH, 0)), ArmL=(rot(-3 + 14 * c, 46 * e), (-.03 * e, 0, 0)), Mantle=coat(rot(0, 6 * s, -12 * s), .02 * e))
    return settle(pose, motion.two_idle(rig, 0), f)


def settle(pose, rest, f):
    """The last quarter goes over into the first pose of Idle."""
    k = smooth(.72, 1, f)
    return {n: (pose[n][0].lerp(rest[n][0], k), pose[n][1].slerp(rest[n][1], k)) for n in pose}


POSES = {"player-1": one, "player-2": two}


def clips(character, pivots):
    """Yield (name, poses), one pose per tick. Loops repeat the first pose."""
    rig = Rig(pivots, motion.CLIPS[character][0]["leg"])
    for name, length in LENGTH.items():
        yield name, [POSES[character](rig, name, 0 if name in LOOPS and k == length else k) for k in range(length + 1)]
