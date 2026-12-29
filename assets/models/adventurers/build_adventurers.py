"""Generate the animated player-1.glb and player-2.glb with hand-placed pixel textures.

    python build_adventurers.py [--blend DIR]     (pip install bpy==5.3.1)

Authored in Blender space (Z up, facing +Y). The exporter converts to glTF
space (Y up, facing -Z). One unit is one metre and one texel is 1/32 m.
Every texture mark below is placed by hand. There is no noise and no baked light.
The Idle, Walk, Dodge and Shoot clips come from motion.py. This script also writes clips.json.
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
import motion  # noqa: E402

V = Vector
DENSITY = 32  # texels per metre
ATLAS = 256, 128  # width, height
GUTTER = 2


class Tex:
    """One rectangular patch of pixels. Row 0 is the top."""

    def __init__(self, w, h, fill):
        self.w, self.h = max(1, round(w)), max(1, round(h))
        self.px = [[fill] * self.w for _ in range(self.h)]
        self.at = None

    def rect(self, x, y, w, h, c):
        for j in range(max(0, y), min(self.h, y + h)):
            for i in range(x, x + w):
                self.px[j][i % self.w] = c
        return self

    def band(self, y, h, c):
        return self.rect(0, y if y >= 0 else self.h + y, self.w, h, c)

    def stamp(self, art, u=.5, y=0):
        """Place ASCII art centred on u (0.5 is the front, 0 the back). '.' is clear."""
        left = round(u * self.w - len(art[0]) / 2)
        for j, line in enumerate(art):
            for i, c in enumerate(line):
                if c != "." and 0 <= y + j < self.h:
                    self.px[y + j][(left + i) % self.w] = c
        return self

    def teeth(self, y, c, period=4, up=False):
        """Row of stepped triangles, two pixels at the narrowest."""
        for i in range(self.w):
            k = i % period
            self.rect(i, y, 1, 1, c)
            if 1 <= k < period - 1:
                self.rect(i, y + (-1 if up else 1), 1, 1, c)
        return self


class Part:
    """Geometry for one node, stored relative to its pivot."""

    def __init__(self, name, pivot=(0, 0, 0)):
        self.name, self.pivot = name, V(pivot)
        self.verts, self.faces, self.uvs = [], [], []

    def poly(self, points, tex, uv):
        start = len(self.verts)
        self.verts += [V(p) - self.pivot for p in points]
        self.faces.append(tuple(range(start, start + len(points))))
        self.uvs.append([(tex, u, v) for u, v in uv])


class Character:
    def __init__(self, name, palette):
        self.name, self.palette, self.parts, self.texs, self.sockets = name, palette, [], [], []

    def part(self, *args):
        self.parts.append(Part(*args))
        return self.parts[-1]

    def tex(self, w, h, fill):
        self.texs.append(Tex(w, h, fill))
        return self.texs[-1]

    def loft(self, part, sections, fill, top=None, bottom=None, chamfer=.38, upright=False):
        """Chunky eight-sided tube through (x, y, z, half width, half depth), bottom first."""
        mids = [V(s[:3]) for s in sections]
        rings = []
        for i, (x, y, z, hx, hy) in enumerate(sections):
            t = V((0, 0, 1)) if upright else (mids[min(i + 1, len(mids) - 1)] - mids[max(i - 1, 0)]).normalized()
            front = V((0, 1, 0)) if abs(t.y) < .9 else V((0, 0, -1 if t.y > 0 else 1))
            front = (front - t * front.dot(t)).normalized()
            side = front.cross(t)
            c = chamfer * min(hx, hy)
            ring = [(0, -hy), (hx - c, -hy), (hx, -hy + c), (hx, hy - c), (hx - c, hy),
                    (c - hx, hy), (-hx, hy - c), (-hx, c - hy), (c - hx, -hy), (0, -hy)]
            rings.append([mids[i] + side * a + front * b for a, b in ring])
        along = [0]
        for a, b in zip(rings, rings[1:]):
            along.append(along[-1] + sum((q - p).length for p, q in zip(a, b)) / len(a))
        around = [0]
        for k in range(9):
            around.append(around[-1] + sum((r[k + 1] - r[k]).length for r in rings) / len(rings))
        tex = self.tex(around[-1] * DENSITY, along[-1] * DENSITY, fill)
        us = [a / around[-1] * tex.w for a in around]
        vs = [(1 - a / along[-1]) * tex.h for a in along]
        for i in range(len(rings) - 1):
            for k in range(9):
                part.poly([rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]], tex,
                          [(us[k], vs[i]), (us[k + 1], vs[i]), (us[k + 1], vs[i + 1]), (us[k], vs[i + 1])])
        tex.caps = []
        for ring, s, color, flip in ((rings[-1], sections[-1], top, False), (rings[0], sections[0], bottom, True)):
            if color is None:
                continue
            cap = self.tex(s[3] * 2 * DENSITY, s[4] * 2 * DENSITY, color)
            side = (ring[3] - ring[6]).normalized()
            front = (ring[4] - ring[1]).normalized()
            pts = ring[1:9]
            mid = (ring[3] + ring[7]) / 2
            uv = [((.5 - (p - mid).dot(side) / (2 * s[3])) * cap.w, (.5 + (p - mid).dot(front) / (2 * s[4])) * cap.h) for p in pts]
            if flip:
                pts, uv = pts[::-1], uv[::-1]
            part.poly(pts, cap, uv)
            tex.caps.append(cap)
        return tex

    def box(self, part, center, size, fill, face=None):
        """Box with one shared side patch and an optional separate front patch."""
        c, (sx, sy, sz) = V(center), size
        side = self.tex(max(sx, sy) * DENSITY, sz * DENSITY, fill)
        front = self.tex(sx * DENSITY, sz * DENSITY, face) if face else side
        for n, a, b, tex in (((0, 1, 0), (-1, 0, 0), (0, 0, 1), front), ((0, -1, 0), (1, 0, 0), (0, 0, 1), side),
                             ((1, 0, 0), (0, 1, 0), (0, 0, 1), side), ((-1, 0, 0), (0, -1, 0), (0, 0, 1), side),
                             ((0, 0, 1), (1, 0, 0), (0, 1, 0), side), ((0, 0, -1), (-1, 0, 0), (0, 1, 0), side)):
            half = V((sx / 2, sy / 2, sz / 2))
            n, a, b = (V([p * q for p, q in zip(d, half)]) for d in (n, a, b))
            part.poly([c + n - a - b, c + n + a - b, c + n + a + b, c + n - a + b], tex,
                      [(0, tex.h), (tex.w, tex.h), (tex.w, 0), (0, 0)])
        return front

    def shell(self, part, rows, half_angle, outer, inner, segs=10, thick=.035, hem=None):
        """Solid curved sheet centred on the back. rows are (z, rx, ry, cy), bottom first."""
        full = half_angle >= 180
        angles = [math.radians(-90 - half_angle + 2 * half_angle * k / segs) for k in range(segs + 1)]
        def ring(row, inset, first):
            z, rx, ry, cy = row
            return [V(((rx - inset) * math.cos(a), cy + (ry - inset) * math.sin(a),
                       z + (hem[k % len(hem)] if hem and first else 0))) for k, a in enumerate(angles)]
        out = [ring(r, 0, i == 0) for i, r in enumerate(rows)]
        ins = [ring(r, thick, i == 0) for i, r in enumerate(rows)]
        length = [0]
        for a, b in zip(out, out[1:]):
            length.append(length[-1] + sum((q - p).length for p, q in zip(a, b)) / len(a))
        width = sum((q - p).length for r in out for p, q in zip(r, r[1:])) / len(out)
        tex, lining = self.tex(width * DENSITY, length[-1] * DENSITY, outer), self.tex(4, 4, inner)
        us = [k / segs * tex.w for k in range(segs + 1)]
        vs = [(1 - v / length[-1]) * tex.h for v in length]
        flat = [(0, 4), (4, 4), (4, 0), (0, 0)]
        for i in range(len(rows) - 1):
            for k in range(segs):
                part.poly([out[i][k], out[i][k + 1], out[i + 1][k + 1], out[i + 1][k]], tex,
                          [(us[k], vs[i]), (us[k + 1], vs[i]), (us[k + 1], vs[i + 1]), (us[k], vs[i + 1])])
                part.poly([ins[i][k + 1], ins[i][k], ins[i + 1][k], ins[i + 1][k + 1]], lining, flat)
            if not full:
                part.poly([ins[i][0], out[i][0], out[i + 1][0], ins[i + 1][0]], lining, flat)
                part.poly([out[i][-1], ins[i][-1], ins[i + 1][-1], out[i + 1][-1]], lining, flat)
        for k in range(segs):
            part.poly([ins[0][k], ins[0][k + 1], out[0][k + 1], out[0][k]], lining, flat)
            part.poly([out[-1][k], out[-1][k + 1], ins[-1][k + 1], ins[-1][k]], lining, flat)
        return tex

    # --- Atlas and export -------------------------------------------------

    def pack(self):
        x = y = shelf = 0
        for t in sorted(self.texs, key=lambda t: (-t.h, -t.w)):
            w, h = t.w + 2 * GUTTER, t.h + 2 * GUTTER
            if x + w > ATLAS[0]:
                x, y, shelf = 0, y + shelf, 0
            assert y + h <= ATLAS[1], f"{self.name}: atlas is full"
            t.at = (x + GUTTER, y + GUTTER)
            x, shelf = x + w, max(shelf, h)
        rgba = [0.0] * (ATLAS[0] * ATLAS[1] * 4)
        colors = {k: [int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)] + [1.0] for k, c in self.palette.items()}
        for t in self.texs:
            for j in range(-GUTTER, t.h + GUTTER):
                for i in range(-GUTTER, t.w + GUTTER):
                    c = t.px[min(t.h - 1, max(0, j))][min(t.w - 1, max(0, i))]
                    at = ((ATLAS[1] - 1 - t.at[1] - j) * ATLAS[0] + t.at[0] + i) * 4
                    rgba[at:at + 4] = colors[c]
        self.used = (y + shelf) / ATLAS[1]
        return rgba

    def animate(self):
        """Key every node on named NLA tracks. The exporter merges tracks by name into clips."""
        scene = bpy.context.scene
        scene.render.fps, scene.frame_start = motion.FPS, 0
        objects = {p.name: bpy.data.objects[p.name] for p in self.parts}
        for clip, poses in motion.clips(self.name, {p.name: p.pivot for p in self.parts}):
            scene.frame_end = max(scene.frame_end if scene.frame_end != 250 else 0, len(poses) - 1)
            for name, obj in objects.items():
                data = obj.animation_data_create()
                data.action = bpy.data.actions.new(f"{clip} {name}")
                last = None
                for frame, pose in enumerate(poses):
                    obj.location, q = pose[name]
                    if last and last.dot(q) < 0:  # keep neighbouring keys on the short way round
                        q = -q
                    obj.rotation_quaternion = last = q
                    obj.keyframe_insert("location", frame=frame)
                    obj.keyframe_insert("rotation_quaternion", frame=frame)
                action, data.action = data.action, None
                track = data.nla_tracks.new()
                track.name, track.mute = clip, True
                track.strips.new(clip, 0, action).name = clip
        for part in self.parts:  # leave the file in its rest pose
            obj = objects[part.name]
            obj.location, obj.rotation_quaternion = part.pivot, (1, 0, 0, 0)

    def export(self, blend_dir=None):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        rgba = self.pack()
        image = bpy.data.images.new(self.name, *ATLAS)
        image.pixels.foreach_set(rgba)
        image.file_format = "PNG"
        image.pack()
        m = bpy.data.materials.new("Pixels")
        m.use_nodes = True
        m.use_backface_culling = True
        shader = m.node_tree.nodes["Principled BSDF"]
        shader.inputs["Roughness"].default_value = 1
        node = m.node_tree.nodes.new("ShaderNodeTexImage")
        node.image, node.interpolation = image, "Closest"
        m.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
        root = bpy.data.objects.new(self.name, None)
        bpy.context.collection.objects.link(root)
        for part in self.parts:
            mesh = bpy.data.meshes.new(part.name)
            mesh.from_pydata(part.verts, [], part.faces)
            mesh.materials.append(m)
            layer = mesh.uv_layers.new(name="UV")
            for poly, uvs in zip(mesh.polygons, part.uvs):
                for loop, (t, u, v) in zip(poly.loop_indices, uvs):
                    layer.data[loop].uv = ((t.at[0] + u) / ATLAS[0], 1 - (t.at[1] + v) / ATLAS[1])
            obj = bpy.data.objects.new(part.name, mesh)
            bpy.context.collection.objects.link(obj)
            obj.parent, obj.location, obj.rotation_mode = root, part.pivot, "QUATERNION"
        for part, at in self.sockets:  # an empty node in the throwing hand
            hand = bpy.data.objects.new(motion.SOCKET, None)
            bpy.context.collection.objects.link(hand)
            hand.parent, hand.location = bpy.data.objects[part.name], V(at) - part.pivot
        self.animate()
        bpy.ops.export_scene.gltf(filepath=str(HERE / f"{self.name}.glb"), export_format="GLB", export_yup=True,
                                  export_animations=True, export_animation_mode="NLA_TRACKS",
                                  export_force_sampling=True, export_frame_step=1, export_optimize_animation_size=True,
                                  export_skins=False, export_morph=False, export_copyright="Original work for Logan's World")
        if blend_dir:
            bpy.ops.wm.save_as_mainfile(filepath=str(Path(blend_dir).resolve() / f"{self.name}.blend"))


# --- Player 1: loud, broad, sure of everything ----------------------------

P1 = {
    "K": "1d1420", "k": "3a2233",               # boots, brows, outlines
    "H": "b23a26", "h": "7c2029", "F": "ffb23e",  # hair and its hot tips
    "S": "e0a06c", "s": "b9714a", "r": "d4624a",  # skin, shade, blush
    "W": "fff6dc", "D": "2a1620",               # teeth, eyes, mouth
    "Y": "ffd84a", "y": "e09a24", "L": "fff0a0",  # cape
    "R": "b92f2c", "q": "7d1d2b",               # cape trim and lining
    "N": "27355c", "n": "18213f", "M": "3f5388",  # tunic
    "C": "d9793a", "c": "93452a", "P": "ffc487",  # copper
    "T": "f0e2bd", "t": "bda376",               # trousers, scarf, chest
}

GRIN = [".KKKK.......",
        "KKKKK.......",
        ".......KKKKK",
        ".WWD....WWD.",
        ".WWD....WWD.",
        ".WWD....WWD.",
        "rr........rr",
        "rDDDDDDDDDDr",
        ".DWWWDWWWWD.",
        ".DWWWDWWWDD.",
        "..DDDDDDDD.."]

SUN = ["....RR....RR....",
       "....RR....RR....",
       "RR....RRRR....RR",
       "RR..RRRRRRRR..RR",
       "....RRWWWWRR....",
       "..RRRRWWWWRRRR..",
       "....RRWWWWRR....",
       "RR..RRRRRRRR..RR",
       "RR....RRRR....RR",
       "....RR....RR....",
       "....RR....RR...."]


def player_1():
    c = Character("player-1", P1)
    for s, tag in ((1, "R"), (-1, "L")):
        leg = c.part("Leg" + tag, (s * .13, 0, .62))
        x = s * .175
        shoe = c.loft(leg, [(x, .05, 0, .115, .175), (x, .05, .09, .115, .175), (x, .0, .17, .095, .11),
                            (x, 0, .27, .10, .11), (x, 0, .33, .13, .135)], "k", top="k", bottom="K")
        shoe.band(-2, 2, "K").band(0, 2, "C").band(2, 1, "c").stamp(["CCCC", "CCCC", "cccc"], .5, 6)
        c.loft(leg, [(x, 0, .30, .115, .115), (x * .95, 0, .44, .145, .14), (s * .12, 0, .66, .115, .125)],
               "T").band(-3, 3, "t").rect(0, 2, 3, 6, "t").stamp(["RRRR", "RRRR", "RRRR", "qqqq"], .5 - s * .04, 3)

    body = c.part("Body")
    torso = c.loft(body, [(0, 0, .56, .22, .155), (0, 0, .68, .20, .145), (0, .01, .95, .30, .185),
                          (0, 0, 1.08, .28, .165), (0, 0, 1.15, .14, .12)], "N", top="n", bottom="n")
    torso.band(-3, 3, "n").stamp(["TTTT......TTTT", "TTTT......TTTT", "TTTTTT..TTTTTT", "..TTTTTTTTTT..", "..tTTTTTTTTt..",
                                  "....TTTTTT....", "....tttttt....", "..............", "MMMMMMMMMMMMMM", "MMMMMMMMMMMMMM"], .5, 4)
    c.loft(body, [(0, 0, .62, .235, .175), (0, 0, .71, .225, .17)], "c", top="c", bottom="c").band(0, 1, "C")
    c.box(body, (0, .185, .665), (.16, .05, .135), "y", "Y").stamp(["YYYYY", "YqqqY", "YqqqY", "yyyyy"])
    scarf = c.loft(body, [(0, .0, 1.03, .235, .20), (0, .0, 1.09, .265, .225), (0, -.01, 1.14, .23, .19)],
                   "T", top="t", bottom="t")
    scarf.band(-1, 1, "t")
    for x in range(3, scarf.w - 3, 8):
        scarf.rect(x, 0, 3, 4, "R")
    c.box(body, (.13, .215, 1.0), (.10, .06, .20), "t", "T").band(-2, 2, "R").band(2, 2, "R")

    cape = c.part("Cape", (0, -.12, 1.12))
    sheet = c.shell(cape, [(.66, .47, .40, -.06), (.86, .40, .33, -.04), (1.04, .34, .25, -.01), (1.13, .27, .19, 0)],
                    82, "Y", "q", segs=10, hem=[0, -.07, .02, -.07, .02, -.09, .02, -.07, .02, -.07, 0])
    sheet.band(-3, 3, "R").band(-4, 1, "y").band(0, 2, "L").stamp(SUN, .5, 2)
    sheet.rect(2, 3, 2, 8, "y").rect(sheet.w - 4, 3, 2, 8, "y")

    head = c.part("Head", (0, 0, 1.11))
    face = c.loft(head, [(0, .02, 1.10, .18, .16), (0, .02, 1.17, .235, .20), (0, .01, 1.34, .215, .20),
                         (0, 0, 1.52, .20, .185)], "S", top="h", bottom="s")
    face.band(-1, 1, "s").stamp(GRIN, .5, 2)
    c.box(head, (0, .235, 1.315), (.095, .09, .095), "S").stamp(["SSS", "rrr", "rrr"])
    for s in (1, -1):
        c.box(head, (s * .235, -.01, 1.31), (.07, .08, .13), "s", "S")
    c.shell(head, [(1.17, .235, .215, -.01), (1.34, .255, .235, -.01), (1.49, .235, .215, 0)], 80, "H", "h", segs=8,
            hem=[0, -.05, 0, -.05, 0, -.05, 0, -.05, 0]).rect(4, 3, 2, 7, "h").rect(11, 2, 3, 8, "h").rect(18, 3, 2, 7, "h")
    c.loft(head, [(0, -.01, 1.46, .222, .20), (0, -.02, 1.53, .205, .185), (0, -.03, 1.58, .13, .14)], "H", top="H", bottom="h")
    # Three hair fins, rooster style: the front one leans into every conversation.
    c.loft(head, [(0, .05, 1.49, .14, .14), (.01, .13, 1.585, .115, .105), (.02, .25, 1.65, .075, .07), (.03, .35, 1.65, .03, .03)],
           "H", top="F", bottom="h").band(0, 4, "F").band(-3, 3, "h")
    c.loft(head, [(0, -.08, 1.50, .11, .12), (0, -.07, 1.62, .08, .08), (0, .01, 1.695, .03, .035)],
           "H", top="F", bottom="h").band(0, 3, "F")
    c.loft(head, [(0, -.17, 1.42, .10, .10), (0, -.24, 1.52, .075, .075), (0, -.25, 1.63, .025, .03)],
           "H", top="F", bottom="h").band(0, 3, "F")

    # Right fist on the hip, left arm swung wide under a stacked copper pauldron.
    for s, tag, elbow, fist in ((1, "R", (.555, -.07, .84), (.335, .10, .70)), (-1, "L", (-.52, -.01, .82), (-.56, .13, .62))):
        arm = c.part("Arm" + tag, (s * .30, 0, 1.03))
        e, f = V(elbow), V(fist)
        c.loft(arm, [(*e, .075, .075), (*e.lerp(V((s * .30, 0, 1.05)), .55), .10, .10), (s * .28, 0, 1.06, .10, .10)],
               "S" if s > 0 else "N", top="n", bottom="s" if s > 0 else "n").band(0, 4, "N").band(4, 2, "n")
        g = e.lerp(f, .35)
        c.loft(arm, [(*g, .10, .10), (*e, .07, .07), (*(e + (e - f) * .08), .05, .05)], "S", top="s", bottom="c")
        c.loft(arm, [(*(f + (f - e).normalized() * .07), .075, .075), (*f, .10, .10), (*g, .085, .085),
                     (*e.lerp(f, .25), .115, .115)], "c", top="C", bottom="c").band(0, 2, "C").band(-3, 1, "P")
        if s < 0:
            for z, r, x in ((.99, .20, -.43), (1.08, .175, -.40), (1.165, .13, -.36)):
                plate = c.loft(arm, [(x, 0, z, r, r), (x + .01, 0, z + .07, r * .93, r * .93), (x + .03, 0, z + .11, r * .6, r * .6)],
                               "C", top="P", bottom="c", upright=True)
                plate.band(-1, 1, "c").band(0, 1, "P").rect(plate.w // 4 * 3 - 1, 1, 2, 2, "P")
        else:
            c.loft(arm, [(.34, 0, 1.0, .125, .125), (.33, 0, 1.08, .13, .13), (.30, 0, 1.13, .08, .08)],
                   "N", top="M", bottom="n", upright=True).band(-1, 1, "Y")
        if s < 0:
            c.sockets.append((arm, f + (f - e).normalized() * .14))
    return c


# --- Player 2: careful, curious, already noticed the trap -----------------

P2 = {
    "H": "dff3ee", "h": "9fc9d2", "w": "ffffff",  # hood
    "V": "8b3fa8", "v": "55246f",               # bands
    "I": "2c2350", "i": "1a1433", "J": "4b3f7f",  # coat
    "S": "b06d47", "s": "7d4630",               # skin
    "O": "ff8264", "o": "c44a4c",               # fringe
    "B": "e2b04a", "b": "8f6428",               # brass and strap
    "G": "c9fff2", "D": "120d1c",               # lenses, pupils
    "T": "d9c9a2", "t": "7a5638",               # mittens, satchel
}

SMIRK = ["..DDDD", "DD...."]
# Moth eye spots on the back of the hood: this one is hard to sneak up on.
SPOTS = [".VVVV....VVVV.",
         "VVVVVV..VVVVVV",
         "VVBBVV..VVBBVV",
         "VVBBVV..VVBBVV",
         "VVVVVV..VVVVVV",
         ".VVVV....VVVV."]


def player_2():
    c = Character("player-2", P2)
    for s, tag in ((1, "R"), (-1, "L")):
        leg = c.part("Leg" + tag, (s * .095, 0, .46))
        x = s * .10
        c.loft(leg, [(x, .05, 0, .08, .15), (x, .05, .07, .08, .15), (x, 0, .13, .07, .08), (x, 0, .19, .09, .10)],
               "v", top="v", bottom="i").band(-2, 2, "i").band(0, 2, "V")
        c.box(leg, (x, .20, .085), (.075, .07, .07), "B")
        sock = c.loft(leg, [(x, 0, .17, .055, .055), (x * .95, 0, .48, .065, .065)], "H")
        for y in (0, 4, 8):
            sock.band(y, 2, "V")

    body = c.part("Body")
    coat = c.loft(body, [(0, 0, .30, .285, .235), (0, 0, .42, .245, .20), (0, 0, .66, .175, .145), (0, 0, .96, .165, .135),
                         (0, 0, 1.03, .10, .10)], "I", top="i", bottom="i")
    coat.band(-3, 2, "H").band(-5, 1, "V").teeth(coat.h - 4, "H", 4, up=True).band(-1, 1, "v")
    coat.rect(coat.w // 2 - 1, 5, 2, coat.h - 9, "H").rect(coat.w // 2 + 2, 9, 2, 2, "B").rect(coat.w // 2 + 2, 13, 2, 2, "B")
    for x in (0, coat.w // 4, coat.w * 3 // 4):
        coat.rect(x - 1, coat.h - 9, 2, 4, "J")
    c.loft(body, [(0, 0, .63, .195, .165), (0, 0, .70, .19, .16)], "t", top="t", bottom="t").rect(17, 0, 3, 2, "B")
    # Satchel on the left hip: the only bulge in a narrow outline.
    c.loft(body, [(-.27, -.02, .42, .085, .13), (-.27, -.02, .62, .09, .14)], "t", top="T", bottom="t", upright=True
           ).band(0, 3, "T").rect(0, 3, 40, 1, "b").rect(20, 2, 3, 3, "B")

    cape = c.part("Mantle", (0, 0, 1.05))
    leaves = [-.07, .03]
    low = c.shell(cape, [(.83, .335, .29, 0), (.95, .26, .225, 0), (1.05, .15, .14, 0)], 180, "J", "i", segs=12, hem=leaves)
    low.band(-2, 2, "H").band(-3, 1, "V")
    top = c.shell(cape, [(.95, .285, .25, 0), (1.03, .225, .20, 0), (1.10, .14, .13, 0)], 180, "I", "i", segs=12, hem=leaves[::-1])
    top.band(-2, 2, "V")
    c.box(cape, (0, .235, 1.0), (.10, .05, .10), "b", "B").stamp(["BwB", "BBB", "bbb"])

    head = c.part("Head", (0, 0, 1.05))
    face = c.loft(head, [(0, .02, 1.03, .11, .11), (0, .03, 1.09, .165, .155), (0, .02, 1.38, .17, .155)], "S", top="i", bottom="s")
    face.band(-1, 1, "s").stamp(SMIRK, .53, 8)
    lens = ["BBBBB", "BGGDD", "BGGDD", "BGGGG", "BBBBB"]  # looking sideways, at you
    for s in (1, -1):
        c.box(head, (s * .082, .205, 1.245), (.156, .07, .156), "b", "B").stamp(lens)
    c.box(head, (0, .20, 1.165), (.06, .06, .06), "S")
    for x, w, h in ((-.10, .10, .08), (.0, .10, .05), (.10, .10, .10)):
        c.box(head, (x, .19, 1.375 - h / 2), (w, .05, h), "o", "O")
    # One hood in two pieces: a wrap that leaves the face open, then a leaning peak.
    wrap = c.shell(head, [(1.02, .20, .18, -.01), (1.12, .255, .235, -.01), (1.26, .265, .25, -.01), (1.37, .255, .24, -.005)],
                   130, "H", "v", segs=10, thick=.05)
    wrap.band(-2, 2, "v").stamp(SPOTS, .5, 1).rect(0, 0, 2, wrap.h, "V").rect(wrap.w - 2, 0, 2, wrap.h, "V")
    peak = c.loft(head, [(0, -.005, 1.355, .258, .245), (0, -.02, 1.46, .215, .205), (.02, -.07, 1.575, .14, .135),
                         (.06, -.16, 1.64, .09, .085), (.12, -.27, 1.63, .055, .05), (.15, -.35, 1.57, .015, .015)],
                  "H", top="v", bottom="v", chamfer=.58)
    peak.band(0, 4, "V").band(7, 2, "V")
    for u in (.2, .8):  # dark wing marks hold the hood edge against bright grass
        peak.stamp(["..VV..", "..VV..", "VVVVVV", "VVVVVV", "VVVVVV", "VVVVVV", "vvvvvv", "vvvvvv", "vvvvvv"], u, peak.h - 9)
    peak.stamp(["VV......VV", "VVVV..VVVV", "VVVVVVVVVV", "VVVVVVVVVV"], .5, peak.h - 4)
    peak.rect(peak.w // 2 - 11, peak.h - 2, 22, 2, "V")
    peak.stamp(["BB", "BB"], .5, peak.h - 3)

    # Right mitten holds the clasp. The left one tests the air.
    for s, tag, elbow, hand in ((1, "R", (.33, .05, .74), (.11, .29, .86)), (-1, "L", (-.36, .03, .77), (-.43, .23, .67))):
        arm = c.part("Arm" + tag, (s * .17, 0, .97))
        e, h = V(elbow), V(hand)
        c.loft(arm, [(*e, .085, .085), (s * .17, 0, .98, .07, .07)], "I", top="i", bottom="i").band(-2, 2, "i")
        cuff = e.lerp(h, .72)
        c.loft(arm, [(*cuff, .10, .10), (*e, .075, .075), (*(e + (e - h) * .1), .05, .05)], "I", top="i", bottom="v").band(-2, 2, "H").band(-3, 1, "V")
        c.loft(arm, [(*(h + (h - e).normalized() * .06), .045, .045), (*h, .065, .065), (*e.lerp(h, .65), .055, .055)],
               "T", top="t", bottom="T")
        out = (h - e).normalized()
        c.box(arm, h + V((-s * .065, 0, .035)), (.05, .055, .06), "T")
        if s < 0:
            c.sockets.append((arm, h + out * .12))
    return c


def main():
    blend = sys.argv[sys.argv.index("--blend") + 1] if "--blend" in sys.argv else None
    released = {}
    for character in (player_1(), player_2()):
        (part, at), = character.sockets
        released[character.name] = motion.release(character.name, {p.name: p.pivot for p in character.parts}, part.name, V(at) - part.pivot)
        character.export(blend)
        print(character.name, "atlas rows used", round(character.used, 2))
    (HERE / "clips.json").write_text(json.dumps(motion.metadata(released), indent=2) + "\n")


main()
