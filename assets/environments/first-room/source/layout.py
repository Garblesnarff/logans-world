"""Where everything stands, in metres. Origin: the middle of the front edge of the last blue step, on the landing. +Z goes back up the stairs."""

import math

STEP = {"rise": .21, "depth": .7, "count": 18}
# The wall runs through these grid points, from the right of the stairs round to the left. It goes straight or at 45 degrees.
PATH = [(2, 0), (2, -1), (5, -4), (5, -8), (3, -10), (-3, -10), (-5, -8), (-5, -4), (-2, -1), (-2, 0)]
# Height of each wall piece, in courses of half a metre. The wave: low at the right hand, a crest at the back left. It comes down again toward the players, so neither camera looks through it.
RISE = [1, 1, 1, 1, 1, 2, 2, 3, 4, 5, 6, 6, 6, 7, 7, 8, 9, 9, 10, 9, 6, 3, 1, 1, 1, 1]
PILLARS = [(-2.75, -3.9), (2.8, -4.0), (3.42, -5.97), (-2.3, -5.95)]  # the last two stood at 3.25, -7.1 and -3.3, -7.3 before the portals
CORE = .806            # centre height of a voxel cube: the waystone convention of the game
# Four cubes side by side: the whole 2 m of the ore can be mined. They touch, so no swing goes between two of them.
SEAM = {"x": -1, "z": -10, "cores": [[-1.768, CORE, -9.95], [-1.256, CORE, -9.95], [-.744, CORE, -9.95], [-.232, CORE, -9.95]]}
DOOR = {"x": -5, "z": -6, "yaw": math.pi / 2, "width": 2, "height": 2.5}  # it stood at 2, -10 before the portals
POOL = {"x": -3.9, "z": -4.2, "r": .72}
# The pale road: from the stairs to the ore, and a curl to the left. It does not lead to the door.
ROAD = [(0, .1), (0, -1.6), (.55, -3.4), (1.5, -5.2), (1.5, -7.0), (.5, -8.35), (-.85, -8.95)]
# What the blue entrance must give up when this room stands at its foot, in the space of the entrance. join.js does it at run time.
DROPS = {
    "beyond": -12.62,
    "meshes": ["well-tread", "well-riser", "well-eye", "well-lamps", "great-curl", "crest-tall"],
    "instances": ["under-spire-a", "under-spire-b", "far-cliff-a", "far-cliff-b", "crest-low", "crest-broad", "grass-curl", "shell-deep", "shell-pale", "boulder-a"],
    "triangles": ["ground"],
    "walk": {"from": [-12.62, -3.78], "to": [-15.6, -3.78], "note": "The line of the balcony. The walk polygon of the room takes over at z -12.62. WALK.north no longer closes the way."},
    "collision": [],
    "game": ["the rail that apps/web/src/routeView.ts puts at z -16.1 (stop)"]}
CURL = {"x": -.2, "z": -5.75, "r": 1.3, "turns": 2.1, "start": 1.0, "scale": .56}
LANTERNS = [  # x, y, z, yaw, scale: on the wall pillars, so the light comes from the walls
    (2.02, 1.02, -1.0, 2.6, 1.0), (-2.02, 1.02, -1.0, .4, 1.0), (5.0, 1.52, -8.0, 2.3, 1.15), (-3.0, 1.9, -9.62, .3, 1.0), (-4.12, 2.1, -8.76, .75, .85)]


# --- The portal room (#130) ---------------------------------------------------------------
KINDS = ["tree", "dragon", "ice"]
H = 2 ** -.5
# Middle of the foot of each portal on the face of the wall, and the way it looks. Its picture stands `out` in front of the wall.
PORTALS = {"tree": (-4, -9, math.pi / 4), "dragon": (1.53, -10, 0), "ice": (4, -9, -math.pi / 4)}
# In a tall window the camera of the game sees only the inner half of the outer two portals from the foot of the stairs. With these two points beside the heroes it sees all three.
LOOK = [[-4.5, -8.5], [4.5, -8.5]]
GATE = {"width": 1.7, "height": 2.35, "arch": .85, "out": .2, "frame": [2.75, 3.5], "sign": {"y": 3.6, "size": [1.68, 1.12]}}
# The two feet of each frame, from its middle: along the wall, out of the wall, and how near the centre of a hero may come. The same meaning as the stop of a pillar.
SOLID = {"tree": (1.26, .2, .68), "dragon": (1.14, .2, .56), "ice": (1.24, .2, .66)}
MAT = {"out": 1.2, "r": .88}
CUES = {"wake": {"start": 0, "lit": 40}, "sleep": {"start": 0, "dark": 30}, "choose": {"start": 0, "ring": 20},
        "enter": {"start": 0, "first": 24, "second": 44, "white": 70, "end": 90}, "beat": {"start": 0, "star": 36, "end": 60}, "mark": {"start": 0, "lit": 40}}
# The far side: a small floor. The origin is the middle of the foot of the portal. The party walks away from it along +Z.
ARRIVAL = {"walk": {"x": [-2.4, 2.4], "z": [.5, 4.6]}, "from": [[-.65, 1.5], [.65, 1.5]], "mat": {"x": 0, "z": 1.5, "r": MAT["r"]}, "exit": {"z": 4.6, "note": "The dungeon starts here"},
           "soon": [{"look": "stone", "x": 0, "z": 5.28, "y": -.1, "r": .4}, {"look": "moon", "x": 0, "z": 6.56, "y": -.16, "r": .76}, {"look": "crumbs", "x": 0, "z": 7.84, "y": -.24, "r": .42}, {"look": "crumbs", "x": 0, "z": 8.84, "y": -.34, "r": .34}]}


def portals():
    out = []
    for k in KINDS:
        x, z, yaw = PORTALS[k]
        nx, nz = math.sin(yaw), math.cos(yaw)
        at = lambda d, s=0: {"x": round(x + nx * d + nz * s, 3), "z": round(z + nz * d - nx * s, 3)}
        out.append({"id": k, "x": x, "z": z, "yaw": yaw, "mat": {**at(MAT["out"]), "r": MAT["r"]}, "stand": [at(MAT["out"], -.42), at(MAT["out"], .42)], "go": at(-.6), "solid": [{**at(SOLID[k][1], s * SOLID[k][0]), "stop": SOLID[k][2]} for s in (-1, 1)]})
    return out


def cells():
    """Floor of the grid: whole squares and the halves along the 45 degree walls. (x, z, half) with half 0..3 quarter turns or None."""
    out = []
    for i in range(-5, 5):
        for j in range(-10, 0):
            c = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            hit = [inside(x, z) for x, z in c]
            if all(hit):
                out.append((i + .5, j + .5, None))
            elif sum(hit) == 3:
                out.append((i + .5, j + .5, hit.index(False)))
    return out


def inside(x, z, grow=1e-6):
    """The walkable shape is convex apart from the landing, so it is the union of two convex parts."""
    room = -5 - grow <= x <= 5 + grow and -10 - grow <= z <= -1 + grow and abs(x) + abs(z) <= 13 + grow and abs(x) - 1 <= -z + grow
    return room or (abs(x) <= 2 + grow and -1 - grow <= z <= grow)
