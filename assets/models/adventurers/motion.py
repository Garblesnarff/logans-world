"""In-place Idle, Walk, Dodge and Shoot clips for both adventurers.

Blender space: Z up, facing +Y. Angles are degrees. Positive pitch lifts the
front, so it swings a leg or arm forward and leans a body back. The parts are
rigid siblings in the file. Here the head, arms and cloth follow the body, and
each leg is solved against the ground.
"""
import math

from mathutils import Matrix, Quaternion, Vector

FPS = 60
WALK_SPEED = 4.0  # metres per second
V = Vector
TAU = math.tau
DODGE, SHOOT = .3, .5  # seconds
RELEASE = .2  # the shot leaves the hand
SOCKET = "ShotSocket"


def rot(pitch=0, roll=0, yaw=0):
    q = Quaternion((0, 0, 1), math.radians(yaw))
    q = q @ Quaternion((1, 0, 0), math.radians(pitch))
    return q @ Quaternion((0, 1, 0), math.radians(roll))


def smooth(a, b, x):
    x = min(1, max(0, (x - a) / (b - a)))
    return x * x * (3 - 2 * x)


def bump(a, b, c, d, x):
    """Ease up from a to b, hold, ease down from c to d."""
    return smooth(a, b, x) * (1 - smooth(c, d, x))


def keys(t, *points):
    """Ease through (seconds, value) points."""
    for (a, p), (b, q) in zip(points, points[1:]):
        if t <= b:
            return p + (q - p) * smooth(a, b, t)
    return points[-1][1]


class Leg:
    """A stiff leg on a flat shoe: it rolls from the heel edge to the toe edge."""

    def __init__(self, x, length, heel, toe):
        self.x, self.length, self.heel, self.toe = x, length, heel, toe

    def height(self, pitch):
        """Hip height that puts the lowest shoe edge on the ground."""
        a = math.radians(pitch)
        return max(self.heel * math.sin(a), -self.toe * math.sin(a)) + self.length * math.cos(a)

    def travel(self, pitch):
        """Hip travel over a planted shoe. Rises as pitch falls."""
        a = math.radians(pitch)
        if a > 0:
            return self.heel * math.cos(a) - self.length * math.sin(a)
        return self.heel + self.toe - self.toe * math.cos(a) - self.length * math.sin(a)

    def solve(self, f, target):
        """Bisect a function that falls as pitch rises."""
        low, high = -70.0, 70.0
        for _ in range(50):
            mid = (low + high) / 2
            low, high = (mid, high) if f(mid) > target else (low, mid)
        return (low + high) / 2

    def step(self, phase, cycle, duty, lift):
        """Pitch and hip height. Phase 0 is touchdown. No slip while planted."""
        reach = WALK_SPEED * cycle * duty
        first = -self.solve(lambda a: self.travel(a) - self.travel(-a), reach)
        start = self.travel(first)
        planted = lambda s: self.solve(self.travel, start + reach * s)
        phase %= 1
        if phase <= duty:
            pitch = planted(phase / duty)
            return pitch, self.height(pitch)
        u = (phase - duty) / (1 - duty)
        rate = lambda a, b: (planted(b) - planted(a)) / (b - a) * (1 - duty) / duty
        p0, p1, m0, m1 = planted(1), planted(0), rate(.98, 1), rate(0, .02)
        pitch = ((2 * u ** 3 - 3 * u * u + 1) * p0 + (u ** 3 - 2 * u * u + u) * m0
                 + (3 * u * u - 2 * u ** 3) * p1 + (u ** 3 - u * u) * m1)
        return pitch, self.height(pitch) + lift * math.sin(math.pi * u) ** 1.5


class Rig:
    def __init__(self, pivots, leg):
        self.pivots, self.leg = pivots, leg

    def pose(self, legs, at=(0, 0, 0), turn=Quaternion(), **parts):
        """Compose one frame. legs holds (pitch, hip height, yaw, hip y) for R and L,
        then an optional shift toward the centre line."""
        hips = V((0, 0, self.leg.length))
        frame = Matrix.Translation(hips + V(at)) @ turn.to_matrix().to_4x4() @ Matrix.Translation(-hips)
        out = {"Body": frame}
        for name, value in parts.items():
            q, shift = value if isinstance(value, tuple) else (value, (0, 0, 0))
            out[name] = frame @ Matrix.Translation(self.pivots[name] + V(shift)) @ q.to_matrix().to_4x4()
        for tag, side in (("R", 1), ("L", -1)):
            pitch, height, yaw, y, *inset = legs[tag]
            spin = Quaternion((0, 0, 1), math.radians(yaw))
            place = spin @ V((side * (self.leg.x - sum(inset)), y, 0))
            place.z = height
            out["Leg" + tag] = Matrix.Translation(place) @ (spin @ rot(pitch)).to_matrix().to_4x4()
        return {name: (m.to_translation(), m.to_quaternion()) for name, m in out.items()}

    def stand(self):
        return {tag: (0, self.leg.length, 0, 0) for tag in "RL"}


# --- Player 1: a show-off who fills the space -----------------------------

CAPE = -17  # rest tilt that keeps the cape edge clear of the elbow on the hip
ONE = dict(leg=Leg(.13, .62, .125, .225), idle=2.0, walk=.5, duty=.40)


def one_idle(rig, t):
    a = TAU * t
    breath = math.sin(a)
    chin = bump(.50, .60, .74, .90, t)  # one proud lift of the chin per loop
    return rig.pose(
        rig.stand(), (.012 * math.sin(a), 0, .007 * breath - .007), rot(1.5 * breath, 1.6 * math.sin(a)),
        Head=rot(9 * chin - 1.2 * breath, -1.6 * math.sin(a) - 5 * chin, -9 * chin + 3 * math.sin(a)),
        ArmR=rot(9 + breath, -.6 * breath), ArmL=(rot(5 * math.sin(a - .7), 3 + 3 * breath), (0, 0, .008 * breath)),
        Cape=rot(CAPE - 2 * math.sin(a - 1.1), 1.2 * math.sin(a - .8)))


def one_walk(rig, t):
    a = TAU * t
    swing = math.cos(a - .15)
    beat = math.cos(2 * (a - TAU * ONE["duty"] / 2))  # 1 at each mid-stance
    legs = {}
    for tag, off in (("R", 0), ("L", .5)):
        pitch, height = rig.leg.step(t - off, ONE["walk"], ONE["duty"], .13)
        legs[tag] = (pitch, height, 0, 0)
    lag = math.cos(2 * (a - TAU * ONE["duty"] / 2) - 1.3)
    return rig.pose(
        legs, (.022 * math.sin(a), 0, .012 - .032 * beat), rot(-8 - 1.5 * beat, 4.5 * math.sin(a), 10 * swing),
        Head=rot(7 + 3 * lag, -4 * math.sin(a), -8 * swing),
        ArmR=rot(6 - 36 * swing, -14), ArmL=(rot(4 + 36 * swing, 8), (0, 0, .010 * lag)),
        Cape=rot(-24 - 7 * lag, 3 * math.sin(a - .8), -4 * swing))


def one_dodge(rig, t):
    """Shoulder barge: low, wide and pauldron first."""
    e = bump(0, .18, .60, .98, t)
    late = bump(0, .22, .66, 1, t)
    legs = {"R": (-48 * e, 0, 0, -.04 * e), "L": (46 * e, 0, 0, .04 * e)}
    legs = {k: (p, rig.leg.height(p), yaw, y) for k, (p, _, yaw, y) in legs.items()}
    return rig.pose(
        legs, (0, .05 * e, -.15 * e), Quaternion((1, 0, 0), math.radians(-24 * e)) @ rot(yaw=-42 * e),
        Head=rot(18 * e, 0, 34 * e), ArmL=(rot(24 * e, 10 * e, -8 * e), (0, 0, .03 * e)),
        ArmR=rot(9 - 47 * e, -30 * e), Cape=rot(CAPE - 30 * late, 0, 10 * late))


def one_shoot(rig, t):
    """Windmill throw: the pauldron arm goes back, over the top and down the line."""
    s = t * SHOOT
    arm = keys(s, (0, 0), (.13, -172), (.155, -180), (RELEASE, -284), (.29, -300), (SHOOT, -360))
    wind = keys(s, (0, 0), (.13, 1), (.155, 1), (.21, 0))
    throw = keys(s, (.13, 0), (RELEASE, 1), (.29, 1), (SHOOT, 0))
    step = keys(s, (0, 0), (.15, .5), (.21, 1), (.30, 1), (SHOOT, 0))
    late = keys(s, (.05, 0), (.18, -.4), (.27, 1), (SHOOT, 0))
    legs = {"R": (27 * step, .05 * step), "L": (-30 * step, -.03 * step)}
    legs = {k: (p, rig.leg.height(p), 0, y) for k, (p, y) in legs.items()}
    return rig.pose(
        legs, (0, .05 * throw - .03 * wind, -.07 * step), rot(9 * wind - 15 * throw, -5 * wind, 26 * wind - 24 * throw),
        Head=rot(-4 * wind + 10 * throw, 0, -24 * wind + 22 * throw),
        ArmL=rot(arm, 14 * (wind + throw), -4 * throw), ArmR=rot(9 - 26 * throw + 8 * wind, -16 * throw),
        Cape=rot(CAPE - 5 * wind - 20 * late, 0, 5 * late))


# --- Player 2: quick feet, wary eyes --------------------------------------

LIFT = .03  # rest lift that keeps the mantle clear of both sleeves
REACH = .065  # the clasp hand sits just in front of the mantle edge
TWO = dict(leg=Leg(.095, .46, .10, .20), idle=3.0, walk=.4, duty=.44)


def two_idle(rig, t):
    a = TAU * t
    left, right = bump(.06, .14, .34, .43, t), bump(.52, .60, .82, .91, t)  # checks both flanks
    look, up = 34 * left - 30 * right, 5 * left + 2 * right
    breath = math.sin(2 * a)
    return rig.pose(
        rig.stand(), (-.008 * left + .008 * right, 0, .004 * breath - .004), rot(-2 * (left + right), .8 * math.sin(a), .18 * look),
        Head=(rot(up - 1.5 * breath, .10 * look, .82 * look), (0, 0, .004 * breath)),
        ArmR=(rot(breath), (0, REACH, .003 * breath)),
        ArmL=rot(4 * math.sin(2 * a - .6) - 3, 3 * math.cos(2 * a), 5 * math.sin(a)),
        Mantle=(rot(.8 * math.sin(2 * a - .8)), (0, 0, LIFT + .004 * breath)))


def two_walk(rig, t):
    a = TAU * t
    swing = math.cos(a - .15)
    beat = math.cos(2 * (a - TAU * TWO["duty"] / 2))
    lag = math.cos(2 * (a - TAU * TWO["duty"] / 2) - 1.4)
    legs = {}
    for tag, off in (("R", 0), ("L", .5)):
        pitch, height = rig.leg.step(t - off, TWO["walk"], TWO["duty"], .045)
        legs[tag] = (pitch, height, 0, 0)
    return rig.pose(  # hunched scurry: one hand on the clasp, one out for balance
        legs, (0, 0, .020 - .018 * beat), rot(-9, 2.5 * math.sin(a), 6 * swing),
        Head=(rot(6 + 5 * lag, -5 * math.sin(a - .6), -5 * swing), (0, 0, .006 * lag)),
        ArmR=(rot(1.5 * lag), (0, REACH, .006 * lag)), ArmL=rot(-14 + 18 * swing, 7 + 4 * lag),
        Mantle=(rot(-2 - 2 * lag, 2 * math.sin(a - .7)), (0, 0, LIFT + .010 + .010 * lag)))


def two_dodge(rig, t):
    """Pirouette: one full turn on the right foot with the other leg tucked."""
    e = bump(0, .18, .60, .98, t)
    start = smooth(-.04, .96, 0)
    yaw = 360 * (smooth(-.04, .96, t) - start) / (1 - start)
    spot = 26 * math.sin(TAU * smooth(.05, .95, t))  # the head trails, then whips round
    legs = {"R": (0, rig.leg.length, yaw, 0), "L": (-13 * e, rig.leg.height(-13 * e) + .03 * e, yaw, 0, .03 * e)}
    return rig.pose(
        legs, (0, .02 * e, -.03 * e), Quaternion((1, 0, 0), math.radians(-11 * e)) @ rot(yaw=yaw),
        Head=(rot(5 * e, 0, -spot), (0, 0, 0)), ArmR=(rot(-4 * e, -8 * e, 0), (0, REACH, 0)),
        ArmL=rot(-3 - 4 * e, 22 * e, 0), Mantle=(rot(yaw=-10 * e), (0, 0, LIFT + .02 * e)))


def two_shoot(rig, t):
    """Side-arm throw: the free arm opens wide and low, then whips round with the whole coat."""
    s = t * SHOOT
    wide = keys(s, (0, 0), (.11, 1), (.31, 1), (SHOOT, 0))  # arm out level with the shoulder
    turn = keys(s, (0, 0), (.12, 46), (.155, 50), (RELEASE, -26), (.28, -62), (SHOOT, 0))
    whip = keys(s, (.14, 0), (RELEASE, -22), (.27, -34), (SHOOT, 0))
    crouch = keys(s, (0, 0), (.13, 1), (.22, .5), (.30, .7), (SHOOT, 0))
    tilt = keys(s, (0, 0), (.12, -8), (.155, -8), (RELEASE, 3), (.28, 5), (SHOOT, 0))
    late = keys(s, (.04, 0), (.17, 1), (.25, -1), (.38, .4), (SHOOT, 0))
    legs = {"R": (-6 * crouch, -.01 * crouch), "L": (6 * crouch, .01 * crouch)}
    legs = {k: (p, rig.leg.height(p), .6 * turn, y) for k, (p, y) in legs.items()}
    return rig.pose(
        legs, (.009 * tilt, .02 * wide, -.02 * crouch), rot(-5 * crouch, tilt, turn),
        Head=(rot(5 * crouch, -1.5 * tilt - 7 * late, -.8 * turn), (0, 0, .01 * wide)),
        ArmR=(rot(), (0, REACH, 0)), ArmL=(rot(-3 + 3 * wide, (66 - .5 * abs(tilt)) * wide - 1.6 * min(0, tilt), whip), (-.07 * wide, .02 * wide, 0)),
        Mantle=(rot(0, 0, 7 * late), (0, 0, LIFT + .02 * wide)))


CLIPS = {
    "player-1": (ONE, {"Idle": one_idle, "Walk": one_walk, "Dodge": one_dodge, "Shoot": one_shoot}),
    "player-2": (TWO, {"Idle": two_idle, "Walk": two_walk, "Dodge": two_dodge, "Shoot": two_shoot}),
}


def clips(character, pivots):
    """Yield (name, poses). There is one pose per 1/60 s and loops repeat the first pose."""
    settings, table = CLIPS[character]
    rig = Rig(pivots, settings["leg"])
    for name, pose in table.items():
        frames = round({"Idle": settings["idle"], "Walk": settings["walk"], "Dodge": DODGE, "Shoot": SHOOT}[name] * FPS)
        looped = name in ("Idle", "Walk")
        yield name, [pose(rig, 0 if looped and f == frames else f / frames) for f in range(frames + 1)]


def release(character, pivots, part, offset):
    """Socket position when the shot leaves, in glTF axes."""
    poses = dict(clips(character, pivots))["Shoot"]
    at, turn = poses[round(RELEASE * FPS)][part]
    p = at + turn @ offset
    return [round(c, 3) + 0 for c in (p.x, p.z, -p.y)]


def metadata(released):
    """Clip facts for the game. Times are seconds at the authored speed. released holds each socket position."""
    out = {"version": 1, "sampleRate": FPS, "characters": {}}
    for character, (s, _) in CLIPS.items():
        out["characters"][character] = {
            "file": f"{character}.glb",
            "clips": {
                "Idle": {"duration": s["idle"], "loop": True},
                "Walk": {"duration": s["walk"], "loop": True, "speedMps": WALK_SPEED,
                         "strideMetres": round(WALK_SPEED * s["walk"], 3),
                         "planted": {"R": [0, round(s["walk"] * s["duty"], 4)],
                                     "L": [s["walk"] / 2, round(s["walk"] * (.5 + s["duty"]), 4)]}},
                "Dodge": {"duration": DODGE, "loop": False, "strongestPose": [.05, .1833]},
                "Shoot": {"duration": SHOOT, "loop": False, "releaseAt": RELEASE, "socket": SOCKET, "socketAtRelease": released[character]},
            },
        }
    return out
