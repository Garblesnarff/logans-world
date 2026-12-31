"""Where everything stands, in metres. Origin: the middle of the front edge of the last blue step, on the landing. +Z goes back up the stairs."""

STEP = {"rise": .21, "depth": .7, "count": 18}
# The wall runs through these grid points, from the right of the stairs round to the left. It goes straight or at 45 degrees.
PATH = [(2, 0), (2, -1), (5, -4), (5, -8), (3, -10), (-3, -10), (-5, -8), (-5, -4), (-2, -1), (-2, 0)]
# Height of each wall piece, in courses of half a metre. The wave: low at the right hand, a crest at the back left. It comes down again toward the players, so neither camera looks through it.
RISE = [1, 1, 1, 1, 1, 2, 2, 3, 4, 5, 6, 6, 6, 7, 7, 8, 9, 9, 10, 9, 6, 3, 1, 1, 1, 1]
PILLARS = [(-2.75, -3.9), (2.8, -4.0), (3.25, -7.1), (-3.3, -7.3)]
CORE = .806            # centre height of a voxel cube: the waystone convention of the game
# Four cubes side by side: the whole 2 m of the ore can be mined. They touch, so no swing goes between two of them.
SEAM = {"x": -1, "z": -10, "cores": [[-1.768, CORE, -9.95], [-1.256, CORE, -9.95], [-.744, CORE, -9.95], [-.232, CORE, -9.95]]}
DOOR = {"x": 2, "z": -10, "width": 2, "height": 2.5}
POOL = {"x": -3.85, "z": -5.55, "r": .72}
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
CURL = {"x": -1.15, "z": -5.9, "r": 2.05, "turns": 2.1, "start": 1.0, "scale": .56}
LANTERNS = [  # x, y, z, yaw, scale: on the wall pillars, so the light comes from the walls
    (2.02, 1.02, -1.0, 2.6, 1.0), (-2.02, 1.02, -1.0, .4, 1.0), (5.0, 1.52, -8.0, 2.3, 1.15), (-3.0, 1.9, -9.62, .3, 1.0), (-4.12, 2.1, -8.76, .75, .85)]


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
