"""CastWindup, CastRelease and LoseAim clips for the caster.

Blender space: Z up, facing +Y, right is +X. Angles are degrees. Clips are
pose to pose: each key is a full pose, and the crown leads the arms slightly.
The Tree and Aim nodes are never keyed, so the runtime keeps the aim.
"""
import math

from mathutils import Matrix, Quaternion, Vector

FPS = 60
V = Vector
WAIST = .7  # the trunk tilts about this height, so neither the collar nor the roots shift far
RIM = .86  # trunk radius at the ground
LAG = .05  # seconds that the arms trail the crown


def smooth(a, b, x):
    x = min(1, max(0, (x - a) / (b - a)))
    return x * x * (3 - 2 * x)


def ease(x):
    return x * x * (3 - 2 * x)


def snap(x):
    """Quick move with a soft stop and a small overshoot."""
    x = x * x * (2 - x)
    return 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2


def fire(x):
    return 1 - (1 - x) ** 3


# Arms use an outward x, so one table serves both sides. u is the upper arm direction, f the forearm.
# yaw + looks to the tree's left. lean + tips back. roll + tips to the tree's right.
# Brows: tilt -34 is the caster frown, + raises the inner end. lift is metres.
CAST = dict(yaw=0, lean=0, roll=0, tall=1, browR=-34, browL=-34, liftR=0, liftL=0,
            Ru=(-.10, 1, .02), Rf=(-.52, 1, .02), Lu=(-.10, 1, .02), Lf=(-.52, 1, .02))


def pose(**k):
    for part in "uf":
        if part in k:
            k["R" + part] = k["L" + part] = k.pop(part)
    return {**CAST, **k}


COIL = pose(lean=7, tall=.93, browR=-44, browL=-44, liftR=-.035, liftL=-.035, u=(.95, .42, .01), f=(-.62, .85, .01))
STRIKE = pose(lean=-7, tall=1.06, browR=-40, browL=-40, u=(.12, 1, .02), f=(-.30, 1, .02))
KICK = pose(lean=4, tall=.97, browR=-30, browL=-30, u=(.18, 1, .28), f=(-.40, 1, .55))

LOST = pose(tall=1.05, lean=3, browR=14, browL=14, liftR=.07, liftL=.07, u=(.88, .10, .42), f=(.45, .10, 1))
LEFT = pose(yaw=40, roll=9, browR=-16, browL=16, liftR=-.01, liftL=.08,
            Ru=(1, -.10, .34), Rf=(.10, -.22, 1), Lu=(1, .18, .05), Lf=(1, .25, .12))
RIGHT = pose(yaw=-42, roll=-9, browR=16, browL=-16, liftR=.08, liftL=-.01,
             Ru=(1, .18, .05), Rf=(1, .25, .12), Lu=(.95, .05, .10), Lf=(.55, .15, 1))
TAKE = pose(yaw=14, roll=3, tall=1.04, browR=16, browL=16, liftR=.08, liftL=.08,
            Ru=(1, .15, .25), Rf=(.8, .2, .8), Lu=(1, .1, .2), Lf=(.8, .15, .8))
SHRUG = pose(roll=10, tall=.92, lean=2, browR=14, browL=6, liftR=.07, liftL=.03, u=(1, .20, -.12), f=(.85, .25, .62))

ENTER, EXIT = .45, 3.45  # the part of LoseAim that can repeat
CLIPS = {
    "CastWindup": [(0, CAST, None), (.40, COIL, ease), (.90, COIL, ease)],
    "CastRelease": [(0, COIL, None), (.10, STRIKE, fire), (.20, STRIKE, ease), (.36, KICK, ease), (.70, CAST, ease)],
    "LoseAim": [
        (0, CAST, None), (.22, LOST, snap), (ENTER, LOST, ease),
        (.70, LEFT, snap), (1.35, LEFT, ease), (1.62, RIGHT, snap), (2.00, RIGHT, ease),
        (2.14, TAKE, snap), (2.20, TAKE, ease), (2.38, RIGHT, snap), (2.52, RIGHT, ease),
        (2.76, SHRUG, snap), (3.18, SHRUG, ease), (3.36, LOST, ease), (EXIT, LOST, ease),
        (3.80, pose(browR=-20, browL=-20, u=(.55, .85, .10), f=(-.2, 1, .35)), ease), (4.10, CAST, ease)],
}


def sample(keys, t):
    for (t0, a, _), (t1, b, curve) in zip(keys, keys[1:]):
        if t <= t1:
            x = curve(max(0, (t - t0) / (t1 - t0)))
            return {k: V(v).normalized().lerp(V(b[k]).normalized(), x) if isinstance(v, tuple) else v + (b[k] - v) * x
                    for k, v in a.items()}
    return sample(keys, keys[-1][0])


def frame(clip, t):
    keys = CLIPS[clip]
    end = keys[-1][0]
    p = sample(keys, t)
    if clip != "CastRelease":  # the release must hit on time, so only the other clips trail
        late = sample(keys, max(0, t - LAG * smooth(0, .15, t) * (1 - smooth(end - .15, end, t))))
        p.update({k: late[k] for k in ("Ru", "Rf", "Lu", "Lf")})
    if clip == "CastWindup":  # strain, then two still frames before the release
        shake = smooth(.35, .75, t) * (1 - smooth(end - .06, end - .02, t))
        p["yaw"] += 1.6 * shake * math.sin(t * 95)
        p["roll"] += .7 * shake * math.sin(t * 71)
    if clip == "CastRelease":  # the crown keeps rocking after the kick
        p["lean"] += 2.2 * math.sin((t - .36) * 24) * smooth(.34, .42, t) * (1 - smooth(.42, end, t))
    if clip == "LoseAim":
        scratch = smooth(.72, .80, t) * (1 - smooth(1.27, 1.35, t))
        p["Rf"] += V((.20, 0, .0)) * scratch * math.sin((t - .72) * 38)
        p["roll"] += 1.6 * scratch * math.sin((t - .72) * 38)
        p["Lf"] += V((0, .5, .35)) * scratch * math.sin((t - .72) * 11)  # the other hand feels about
        grope = smooth(1.64, 1.72, t) * (1 - smooth(1.94, 2.0, t))
        p["Rf"] += V((0, .5, .35)) * grope * math.sin((t - 1.64) * 17)
        wake = smooth(EXIT, 3.55, t) * (1 - smooth(3.80, 3.98, t))  # shakes its leaves back into place
        p["yaw"] += 17 * wake * math.sin((t - EXIT) * 32)
    return p


def turn(pitch=0, roll=0, yaw=0):
    q = Quaternion((0, 1, 0), math.radians(roll)) @ Quaternion((1, 0, 0), math.radians(pitch))
    return q @ Quaternion((0, 0, 1), math.radians(yaw))


def nodes(p, rest):
    """Local (location, rotation, scale) for each keyed node. rest gives brow pivots and arm axes."""
    q, wide = turn(p["lean"], p["roll"], p["yaw"]), p["tall"] ** -.5
    scale = V((wide, wide, p["tall"]))
    waist = V((0, 0, WAIST * p["tall"]))
    move = lambda v: waist + q @ (V(v) * scale - waist)
    # Sink the trunk so that a tilt never lifts the open rim off the ground.
    drop = max(move((RIM * math.cos(a), RIM * math.sin(a), 0)).z for a in [math.tau * i / 24 for i in range(24)])
    at = move((0, 0, 0)) - V((0, 0, max(0, drop)))
    out = {"Body": (at, q, scale)}
    for tag, s in (("R", 1), ("L", -1)):
        pivot = rest["Brow" + tag]
        front = V((pivot.x, pivot.y, 0)).normalized()
        out["Brow" + tag] = (at + q @ ((pivot + V((0, 0, p["lift" + tag]))) * scale),
                             q @ Quaternion(front, math.radians(p["brow" + tag] * s)), scale)
        flip = lambda d: V((d.x * s, d.y, d.z))
        upper = rest["Arm" + tag].rotation_difference(flip(p[tag + "u"]))
        fore = rest["Forearm" + tag].rotation_difference(flip(p[tag + "f"]))
        out["Arm" + tag] = (None, upper, None)
        out["Forearm" + tag] = (None, upper.inverted() @ fore, None)
    return out


def clips(rest):
    """Yield (name, frames) with one frame per 1/60 s."""
    for name, keys in CLIPS.items():
        yield name, [nodes(frame(name, f / FPS), rest) for f in range(round(keys[-1][0] * FPS) + 1)]


def metadata():
    joints = ["Body", "BrowL", "BrowR", "ArmL", "ArmR", "ForearmL", "ForearmR"]
    length = lambda n: CLIPS[n][-1][0]
    return {
        "version": 1, "file": "tree.glb", "sampleRate": FPS, "role": "caster",
        "clipOwns": joints, "runtimeOwns": ["Tree", "Aim"],
        "clips": {
            "CastWindup": {"duration": length("CastWindup"), "loop": False, "startPose": "caster", "endPose": "coil",
                           "aimTrueUntil": length("CastWindup")},
            "CastRelease": {"duration": length("CastRelease"), "loop": False, "startPose": "coil", "endPose": "caster",
                            "releaseAt": .1, "aimTrueUntil": .2},
            "LoseAim": {"duration": length("LoseAim"), "loop": False, "startPose": "caster", "endPose": "caster",
                        "searchLoop": [ENTER, EXIT], "aimTrueUntil": 0},
        },
    }
