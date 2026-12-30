"""The slime as cells of 1/16 m. Blender space: Z up, the face looks toward +Y. Colours are vertex colours: no texture."""
import math

SHADES = {
    "green": "4fbf4a", "green2": "3fa845", "mint": "8fe063", "belly": "c8f28a", "shine": "f2ffe0", "seam": "17502f",
    "red": "e2222f", "red2": "c1142b", "coral": "ff5a48", "cream": "ffe3b0", "ink": "101a4a", "eye": "ffffff", "tongue": "ff8fa0",
    "slab": "8a6f86", "slab2": "9a7f94", "slabedge": "4c3f5e", "curl": "5f4d6c", "pure": "ffffff", "soft": "dfe6ee",
}
RED = 75  # degrees to each side of straight back
back_angle = lambda x, y: abs(math.degrees(math.atan2(x, -y)))


def paint_side(cells):
    """Colour by the side: red behind, green in front, a dark seam between them, so the two sides never blend."""
    top = max(c[2] for c in cells)

    def paint(c, d):
        x, y, z = c
        a, n = back_angle(x, y), (x * 7 + y * 13 + z * 5) % 11
        if abs(a - RED) < 7 + 5 / (1 + math.hypot(x, y)) and math.hypot(x, y) > 1:
            return "seam"
        if a < RED and d.y > .5:
            return "seam"  # no red looks at a player who stands in front
        if a < RED:
            return "coral" if z > top - 3 or d.z > 0 else "red2" if z < 3 or n == 0 else "red"
        if y > 0 and abs(x) < 5 and 0 < z < 5:
            return "belly"
        return "mint" if z > top - 3 or d.z > 0 else "green2" if z < 2 or n == 0 else "green"
    return paint


def dome(rx, ry, h, skirt=1.0):
    out = set()
    for z in range(h):
        k = math.sqrt(max(0, 1 - (z / h) ** 2.4)) + (.10 * skirt if z < 2 else 0)
        for x in range(-12, 13):
            for y in range(-12, 13):
                wave = .55 * math.sin(5 * math.atan2(y, x)) if z < 2 else 0
                if math.hypot(x / rx, y / ry) * 1 <= k + wave / rx:
                    out.add((x, y, z))
    return out


def spiral(cells, middle, reach):
    """A raised cream curl on the back: the same sign as on the walls of the room, and a second clue beside the colour."""
    out = set()
    for x in range(-reach, reach + 1):
        for z in range(middle - reach, middle + reach + 1):
            r, a = math.hypot(x, z - middle), math.atan2(z - middle, x)
            if r <= reach and (r - a * 4 / math.tau + .6) % 4 < 1.75:
                ys = [c[1] for c in cells if c[0] == x and c[2] == z]
                if ys:
                    out.add((x, min(ys) - 1, z))
    return out


def drop():
    body = dome(8, 8, 10)
    for k, (dy, r) in enumerate(((0, 3), (0, 2.4), (-1, 1.8), (-2, 1.4), (-3, 1))):
        body |= {(x, y + dy, 9 + k) for x in range(-3, 4) for y in range(-3, 4) if math.hypot(x, y) <= r}
    return body, set()


def snail():
    body = dome(9, 8.6, 12)
    body |= {(x, y - 3, z) for x, y, z in dome(8.4, 8, 15, 0) if y - 3 < -1}  # the red side stands out like a snail shell
    body |= {(x, y, z) for x in range(-2, 3) for y in range(-14, -9) for z in range(0, 2) if abs(x) <= (y + 15) / 2}  # tail
    return body, spiral(body, 7, 6)


def cube():
    body = {(x, y, z) for x in range(-7, 8) for y in range(-7, 8) for z in range(13) if sum((abs(x) == 7, abs(y) == 7, z in (0, 12))) < 2}
    return body, spiral(body, 6, 4)


def flat(rows, colors, thick=1):
    w, h = len(rows[0]), len(rows)
    return {(i - w // 2, y, h // 2 - j): colors[c] for j, r in enumerate(rows) for i, c in enumerate(r) if c != "." for y in range(thick)}


def eye():
    """A stalk with a ball. The pupil looks along +Y. It stands on z 0."""
    out = {(x, y, z): "mint" for x in (0, 1) for y in (0, 1) for z in range(-1, 3)}
    for x in range(-1, 3):
        for y in range(-1, 3):
            for z in range(3, 7):
                if sum((x in (-1, 2), y in (-1, 2), z in (3, 6))) < 3:
                    out[(x, y, z)] = "ink" if y == 2 and x in (0, 1) and z in (4, 5) else "eye" if y > 0 else "green"  # green behind, so that the white shows only where it looks
    return out


def shut():
    out = {(x, y, z): "mint" for x in (0, 1) for y in (0, 1) for z in range(-1, 3)}
    for x in range(-1, 3):
        for y in range(-1, 3):
            for z in range(3, 7):
                if sum((x in (-1, 2), y in (-1, 2), z in (3, 6))) < 3:
                    out[(x, y, z)] = "ink" if y == 2 and z == 4 or y == 2 and z == 5 and x in (0, 1) else "green"
    return out


def lid():
    """The floor stone that it hides under, with a small curl."""
    out = {}
    for x in range(-10, 11):
        for y in range(-10, 11):
            if abs(x) + abs(y) > 17:
                continue
            edge = max(abs(x), abs(y)) == 10 or abs(x) + abs(y) == 17
            for z in (0, 1):
                out[(x, y, z)] = "slabedge" if edge or z == 0 else "slab2" if (x * 5 + y * 3) % 7 == 0 else "slab"
            r, a = math.hypot(x, y), math.atan2(y, x)
            if r <= 5.5 and (r - a * 4 / math.tau + .6) % 4 < 1.5:
                out[(x, y, 1)] = "curl"
    return out
