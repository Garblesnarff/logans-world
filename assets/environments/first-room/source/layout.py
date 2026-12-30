"""Where everything stands, in metres. Origin: the middle of the front edge of the last blue step, on the landing. +Z goes back up the stairs."""

STEP = {"rise": .21, "depth": .7, "count": 18}
# The wall runs through these grid points, from the right of the stairs round to the left. It goes straight or at 45 degrees.
PATH = [(2, 0), (2, -1), (5, -4), (5, -8), (3, -10), (-3, -10), (-5, -8), (-5, -4), (-2, -1), (-2, 0)]
# Height of each wall piece, in courses of half a metre. The wave: low at the right hand, a crest at the left.
RISE = [1, 1, 1, 1, 1, 2, 2, 3, 4, 5, 6, 6, 6, 7, 7, 8, 9, 9, 10, 10, 9, 7, 1, 1, 1, 1]
PILLARS = [(-2.75, -3.9), (2.8, -4.0), (3.25, -7.1), (-3.3, -7.3)]
CORE = .806            # centre height of a voxel cube: the waystone convention of the game
SEAM = {"x": -1, "z": -10, "cores": [[-1.26, CORE, -9.95], [-.74, CORE, -9.95]]}
DOOR = {"x": 2, "z": -10, "width": 2, "height": 2.5}
POOL = {"x": -3.85, "z": -5.55, "r": .72}
# The pale road: from the stairs to the wall that is a door, and a curl to the left.
ROAD = [(0, .1), (0, -1.6), (.5, -3.4), (1.45, -5.2), (1.95, -7.2), (2, -9.0), (2, -10.1)]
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
