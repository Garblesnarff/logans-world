"""Take out, hold, swing and put away: the golden pickaxe clips for both adventurers.

Same space and same rig as motion.py: Z up, facing +Y, degrees. motion.py is read and not changed.
The pickaxe sits in the left hand. Its transform is keyed on one node, PickSocket, a child of ArmL.
It is posed in the space of the character, so the picture stays the same when an arm pose changes.
"""
import math

from mathutils import Matrix, Quaternion, Vector

import motion
from motion import CAPE, FPS, LIFT, REACH, Rig, bump, keys, rot, smooth

V = Vector
PICK = "PickSocket"
HOLD, OUT, SWING, AWAY = 120, 24, 36, 20  # ticks at 60 Hz
STRIKE = 18   # the tick of the swing on which the point lands
SHOW, HIDE = 9, 12  # the pickaxe appears and goes behind the back
TIP = V((0, .485, .39))  # the striking point in the space of the pickaxe. build_mining.py proves it against pickaxe.glb
FIST = {"player-1": V((-.56, .13, .62)), "player-2": V((-.43, .23, .67))}


def grip(lean, tilt, twist=0):
    """Pickaxe direction. tilt leans the shaft forward, lean tips the whole swing plane to the left, twist turns the head on the shaft."""
    return Quaternion((0, 1, 0), math.radians(-lean)) @ Quaternion((1, 0, 0), math.radians(-tilt)) @ Quaternion((0, 0, 1), math.radians(twist))


def ease_in(t):
    return t * t


def swing_keys(k):
    """One number per part of the swing, from the tick. wind and hit go 0 to 1 to 0."""
    wind = keys(k, (0, 0), (12, 1), (15, 1.06), (STRIKE, 0))
    hit = 0 if k <= 15 else ease_in((k - 15) / 3) if k < STRIKE else keys(k, (STRIKE, 1), (22, 1), (SWING, 0))
    jolt = 0 if k < STRIKE else math.sin((k - STRIKE) * 2.1) * max(0, 1 - (k - STRIKE) / 7)  # the stone hits back
    return wind, hit, jolt


# --- Player 1: every swing is for an audience ------------------------------

def one_pose(rig, wind=0, hit=0, jolt=0, breath=0, reach=0, show=0):
    """reach puts the hand behind the back. show throws the pickaxe up for everyone to see."""
    step = .55 * wind + hit
    legs = {"R": (24 * step - 10 * wind, .05 * step), "L": (-27 * step + 8 * wind, -.03 * step)}
    legs = {k: (p, rig.leg.height(p), 0, y) for k, (p, y) in legs.items()}
    pose = rig.pose(
        legs, (0, .13 * hit - .05 * wind, -.09 * hit + .015 * wind + .004 * breath), rot(13 * wind - 19 * hit + 1.5 * jolt + breath, -7 * wind, 30 * wind - 12 * hit + 24 * reach),
        Head=rot(4 * wind + 17 * hit + 8 * show - breath, 0, -26 * wind + 16 * hit - 20 * reach),
        ArmL=rot(26 + 118 * wind + 36 * hit + 100 * show - 66 * reach + 2 * jolt, 4 + 10 * wind - 6 * hit + 6 * show, -4 * hit),
        ArmR=rot(9 - 30 * hit + 34 * wind, -18 * wind - 14 * hit),
        Cape=rot(CAPE - 12 * wind - 18 * hit - 7 * reach + breath, 0, 6 * wind))
    return pose, grip(32 + 6 * wind - 16 * hit - 10 * show, 30 - 62 * wind + 8 * hit - 4 * jolt - 30 * show, 86 - 34 * wind - 86 * hit)


# --- Player 2: the pickaxe is far too big, and nobody may notice ------------

def two_pose(rig, wind=0, hit=0, jolt=0, breath=0, reach=0, show=0):
    hop = max(0, 4 * hit * (1 - hit)) * (1 if jolt == 0 else 0)  # the swing lifts both boots off the ground for two ticks
    legs = {"R": (-9 * wind + 15 * hit, -.02 * wind + .03 * hit), "L": (10 * wind - 17 * hit, .02 * wind)}
    legs = {k: (p, rig.leg.height(p) + .05 * hop, 0, y) for k, (p, y) in legs.items()}
    wobble = math.sin(breath * 3) * wind
    pose = rig.pose(
        legs, (.02 * wind, .12 * hit - .05 * wind, -.05 * hit + .05 * hop + .004 * breath), rot(12 * wind - 16 * hit + 2 * jolt + breath, 6 * wind + 2 * wobble, 24 * wind - 8 * hit + 20 * reach),
        Head=(rot(9 * wind + 14 * hit + 6 * show, 7 * jolt, -20 * wind + 14 * hit - 26 * reach), (0, 0, .012 * abs(jolt))),
        ArmR=(rot(breath), (0, REACH, .003 * breath)),
        ArmL=rot(16 + 118 * wind + 38 * hit + 92 * show - 60 * reach + 3 * jolt, 10 + 12 * wind - 10 * hit + 12 * show + 16 * reach, 2 * hit),
        Mantle=(rot(0, 0, 6 * wind - 8 * hit), (0, 0, LIFT + .02 * wind + .015 * hit)))
    return pose, grip(34 + 6 * wind - 16 * hit - 6 * show, 30 - 60 * wind + 14 * hit - 7 * jolt - 30 * show, 86 - 34 * wind - 86 * hit)


POSES = {"player-1": one_pose, "player-2": two_pose}


def frame(character, rig, clip, k):
    """Parts, pickaxe direction and pickaxe size on tick k of a clip."""
    f, size, spin = POSES[character], 1.0, 0
    if clip == "MineHold":
        a = math.tau * k / HOLD
        pose, turn = f(rig, breath=math.sin(a))
    elif clip == "MineSwing":
        wind, hit, jolt = swing_keys(k)
        pose, turn = f(rig, wind=wind, hit=hit, jolt=jolt)
    elif clip == "MineOut":
        reach = keys(k, (0, 0), (8, 1), (10, 1), (15, 0))
        show = keys(k, (9, 0), (15, 1), (18, 1), (OUT, 0))
        size = smooth(SHOW - 2, SHOW + 2, k)
        spin = 360 * (1 - smooth(9, 19, k)) if character == "player-1" else 0  # a twirl for the audience
        pose, turn = f(rig, reach=reach, show=show)
    else:
        reach = keys(k, (0, 0), (10, 1), (13, 1), (AWAY, 0))
        size = 1 - smooth(HIDE - 3, HIDE + 1, k)
        pose, turn = f(rig, reach=reach)
    if clip in ("MineOut", "MineAway"):  # behind the back it lies along the spine
        turn = turn.slerp(grip(-24, -14, 90) if character == "player-1" else grip(14, -30, 90), min(1, reach * 1.2))
        ends = keys(k, (0, 1), (7, 0)) if clip == "MineOut" else keys(k, (13, 0), (AWAY, 1))
        pose = blend(pose, rest(character, rig), ends)
    return pose, turn @ Quaternion((0, 0, 1), math.radians(spin)), max(size, .001)


def rest(character, rig):
    """The first pose of Idle: take out starts here and put away ends here."""
    return (motion.one_idle if character == "player-1" else motion.two_idle)(rig, 0)


def blend(a, b, k):
    return {n: (a[n][0].lerp(b[n][0], k), a[n][1].slerp(b[n][1], k)) for n in a}


LENGTH = {"MineOut": OUT, "MineHold": HOLD, "MineSwing": SWING, "MineAway": AWAY}


def clips(character, pivots):
    """Yield (name, frames). A frame is (parts, socket) with the socket (place, turn, size) in the space of ArmL."""
    rig = Rig(pivots, motion.CLIPS[character][0]["leg"])
    offset = FIST[character] - pivots["ArmL"]
    for name, length in LENGTH.items():
        frames = []
        for k in range(length + 1):
            pose, turn, size = frame(character, rig, name, 0 if name == "MineHold" and k == length else k)
            frames.append((pose, (offset, pose["ArmL"][1].inverted() @ turn, size)))
        yield name, frames


def in_model(frame, point):
    """A point of the pickaxe in the space of the character."""
    pose, (offset, turn, size) = frame
    at, q = pose["ArmL"]
    return at + q @ (offset + turn @ (V(point) * size))


def arc(character, pivots, parts=5):
    """Outer and inner edge of the way that the head takes, from the top of the swing to the strike. The golden arc is drawn from it."""
    rig, offset = Rig(pivots, motion.CLIPS[character][0]["leg"]), FIST[character] - pivots["ArmL"]
    out = []
    for i in range(3 * parts + 1):
        pose, turn, size = frame(character, rig, "MineSwing", STRIKE - 3 + i / parts)
        now = (pose, (offset, pose["ArmL"][1].inverted() @ turn, size))
        out.append((in_model(now, TIP), in_model(now, (0, .1, .52))))
    return out
