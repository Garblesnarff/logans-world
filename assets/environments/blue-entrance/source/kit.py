"""Small mesh toolkit: chamfered blocks, tubes and rocks with pixel-tile UVs, baked shade and a GLB writer.

Space is glTF space: metres, Y up. All randomness comes from seeded generators.
"""
import json
import math
import random
import struct

import bpy  # noqa: F401  (makes mathutils importable)
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

V = Vector
TAU = math.tau
TEXELS = 32          # texels per metre, shared by the atlas and the painted ground
TILE, COLUMNS = 64, 4
TILES = ("pale", "worn", "kerb", "ice", "sky", "azure", "cobalt", "abyss",
         "turf", "moss", "fern", "gold", "foam", "white", "under", "chalk")


def srgb(hexed):
    c = np.array([(hexed >> s & 255) / 255 for s in (16, 8, 0)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def smooth(a, b, x):
    x = min(1, max(0, (x - a) / (b - a)))
    return x * x * (3 - 2 * x)


def turn(yaw=0, pitch=0, roll=0, at=(0, 0, 0)):
    return Matrix.Translation(at) @ Matrix.Rotation(yaw, 4, "Y") @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Rotation(roll, 4, "Z")


class Mesh:
    """Faces with their own corners: (points, uv in metres, tile, tint, flex per corner)."""

    def __init__(self, name, material="kit", normals=None):
        self.name, self.material, self.normals = name, material, normals
        self.faces = []
        self.rng = random.Random("blue-entrance/" + name)

    def face(self, pts, uv=None, tile="pale", tint=1.0, flex=None, shade=None):
        pts = [V(p) for p in pts]
        if uv is None:
            n = (pts[1] - pts[0]).cross(pts[-1] - pts[0])
            a = max(range(3), key=lambda i: abs(n[i]))
            uv = [(p[0], p[1]) if a == 2 else (p[2], p[1]) if a == 0 else (p[0], p[2]) for p in pts]
        self.faces.append((pts, uv, tile, tint, flex or [0] * len(pts), shade or [1] * len(pts)))

    def block(self, size, at=None, tile="pale", tint=1.0, chamfer=.05, jitter=0.0, warp=None, skip=None, top=None):
        """Chamfered box. warp maps local points, skip drops faces by outward normal, top is a tile for upward faces."""
        at = at or Matrix()
        half = V(size) / 2
        r = self.rng
        c = min(chamfer, min(half) * .8)
        long = max(range(3), key=lambda i: size[i])
        corner = {}
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    s = (sx, sy, sz)
                    off = V([r.uniform(-jitter, jitter) for _ in s])
                    base = V([s[i] * half[i] for i in range(3)]) + off
                    for a in range(3):  # the corner point that lies on face a
                        corner[s, a] = V([base[i] - (0 if i == a else s[i] * c) for i in range(3)])
        warp = warp or (lambda p: p)

        def put(keys, normal):
            local = [corner[k] for k in keys]
            n = (local[1] - local[0]).cross(local[2] - local[0])
            if n.dot(normal) < 0:
                local.reverse()
            world = [at @ warp(p) for p in local]
            out = at.to_3x3() @ normal
            if skip and skip(out):
                return
            axes = [i for i in range(3) if i != max(range(3), key=lambda i: abs(normal[i]))]
            axes.sort(key=lambda i: i != long)  # texture grain runs along the longest side
            self.face(world, [(p[axes[0]], p[axes[1]]) for p in local], top if top and out.y > .6 else tile, tint)

        for a in range(3):
            b, d = [i for i in range(3) if i != a]
            for s in (-1, 1):
                keys = []
                for sb, sd in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    k = [0] * 3
                    k[a], k[b], k[d] = s, sb, sd
                    keys.append((tuple(k), a))
                n = V((0, 0, 0)); n[a] = s
                put(keys, n)
        if c <= 0:
            return
        for a in range(3):  # edges along axis a
            b, d = [i for i in range(3) if i != a]
            for sb in (-1, 1):
                for sd in (-1, 1):
                    k0, k1 = [0] * 3, [0] * 3
                    k0[a], k1[a] = -1, 1
                    k0[b] = k1[b] = sb
                    k0[d] = k1[d] = sd
                    n = V((0, 0, 0)); n[b], n[d] = sb, sd
                    put([(tuple(k0), b), (tuple(k1), b), (tuple(k1), d), (tuple(k0), d)], n.normalized())
        for s in ((x, y, z) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)):
            put([(s, 0), (s, 1), (s, 2)], V(s).normalized())

    def tube(self, path, radii, sides=6, rings=None, tile="fern", tint=1.0, bump=.12, caps=(True, True), squash=1.0, top=None):
        """Knobbly tapered tube along a smooth curve through the points."""
        path = [V(p) for p in path]
        rings = rings or (len(path) - 1) * 3
        r = self.rng

        def at(f):
            i = min(int(f), len(path) - 2)
            t = f - i
            p = [path[max(0, min(len(path) - 1, i + k))] for k in (-1, 0, 1, 2)]
            q = .5 * (2 * p[1] + (p[2] - p[0]) * t + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * t * t
                      + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * t ** 3)
            return q, radii[i] + (radii[i + 1] - radii[i]) * t
        line = [at(k * (len(path) - 1) / rings) for k in range(rings + 1)]
        tangent = (line[1][0] - line[0][0]).normalized()
        side = tangent.orthogonal().normalized()
        rows, along = [], [0]
        for k, (p, rad) in enumerate(line):
            new = (line[min(k + 1, rings)][0] - line[max(k - 1, 0)][0]).normalized()
            side = (tangent.rotation_difference(new) @ side).normalized()
            tangent = new
            up = tangent.cross(side)
            rows.append([p + (side * math.cos(TAU * s / sides) + up * math.sin(TAU * s / sides) * squash)
                         * rad * (1 + r.uniform(-bump, bump)) for s in range(sides)])
            if k:
                along.append(along[-1] + (p - line[k - 1][0]).length)
        for k in range(rings):
            w = TAU * line[k][1] / sides
            for s in range(sides):
                t = (s + 1) % sides
                q = [rows[k][s], rows[k][t], rows[k + 1][t], rows[k + 1][s]]
                n = (q[1] - q[0]).cross(q[3] - q[0]).normalized()
                self.face(q, [(along[k], s * w), (along[k], s * w + w), (along[k + 1], s * w + w), (along[k + 1], s * w)],
                          top if top and n.y > .55 else tile, tint)
        for end, row, (p, rad) in ((0, rows[0][::-1], line[0]), (1, rows[-1], line[-1])):
            if caps[end]:
                self.face(row, [(math.cos(TAU * s / sides) * rad, math.sin(TAU * s / sides) * rad) for s in range(sides)], tile, tint * .9 if isinstance(tint, float) else tint)

    def rock(self, size, at=None, tile="azure", tint=1.0, rough=.22, detail=1, top=None, skip=None, warp=None):
        """Faceted boulder from a subdivided octahedron."""
        at = at or Matrix()
        r = self.rng
        cache = {}

        def point(d):
            key = tuple(round(x, 4) for x in d)
            if key not in cache:
                k = 1 + r.uniform(-rough, rough)
                q = V([math.copysign(abs(x) ** .72, x) for x in d]) * k
                cache[key] = V([q[i] * size[i] / 2 for i in range(3)])
            return cache[key]
        tris = []
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    t = [V((sx, 0, 0)), V((0, sy, 0)), V((0, 0, sz))]
                    tris.append(t if sx * sy * sz > 0 else t[::-1])
        for _ in range(detail):
            new = []
            for a, b, c in tris:
                ab, bc, ca = (a + b).normalized(), (b + c).normalized(), (c + a).normalized()
                new += [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]
            tris = new
        for t in tris:
            q = [at @ (warp or (lambda p: p))(point(d)) for d in t]
            n = (q[1] - q[0]).cross(q[2] - q[0]).normalized()
            if skip and skip(n):
                continue
            self.face(q, None, top if top and n.y > .62 else tile, tint)

    def add(self, other, at=None):
        at = at or Matrix()
        for pts, uv, tile, tint, flex, shade in other.faces:
            self.faces.append(([at @ p for p in pts], uv, tile, tint, flex, list(shade)))

    @property
    def triangles(self):
        return sum(len(f[0]) - 2 for f in self.faces)

    def bounds(self):
        pts = [p for f in self.faces for p in f[0]]
        return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]


def bake(mesh, others=(), rays=20, reach=1.3, floor=None):
    """Store ambient shade in the corners. others are meshes that also block light. floor is a ground height."""
    verts, faces = [], []
    for m in (mesh, *others):
        for f in m.faces:
            faces.append(tuple(range(len(verts), len(verts) + len(f[0]))))
            verts += f[0]
    if floor is not None:
        faces.append(tuple(range(len(verts), len(verts) + 4)))
        verts += [V((x, floor, z)) for x, z in ((-30, -30), (-30, 30), (30, 30), (30, -30))]
    tree = BVHTree.FromPolygons(verts, faces)
    dirs = []
    for i in range(rays):  # even spiral over a hemisphere, weighted to the normal
        z = math.sqrt(1 - (i + .5) / rays)
        a = i * 2.399963
        s = math.sqrt(1 - z * z)
        dirs.append(V((s * math.cos(a), s * math.sin(a), z)))
    for f in mesh.faces:
        pts = f[0]
        n = (pts[1] - pts[0]).cross(pts[-1] - pts[0])
        if n.length < 1e-9:
            continue
        n.normalize()
        q = V((0, 0, 1)).rotation_difference(n)
        mid = sum(pts, V()) / len(pts)
        for k, p in enumerate(pts):
            o = p.lerp(mid, .12) + n * .012
            open_ = 0
            for d in dirs:
                hit = tree.ray_cast(o, q @ d, reach)
                open_ += 1 if hit[0] is None else hit[3] / reach * .8
            f[5][k] *= open_ / rays


SHADE = np.array([.24, .30, .52])  # deepest baked shade is blue, never black


def pack(mesh):
    """Arrays for one mesh: positions, uv, colour (rgb tint x shade, alpha = flex), normals or None, indices."""
    rng = random.Random("uv/" + mesh.name)
    pos, uvs, col, nor, idx, seen = [], [], [], [], [], {}
    size = TILE / TEXELS
    for pts, uv, tile, tint, flex, shade in mesh.faces:
        t = TILES.index(tile)
        ox, oy = t % COLUMNS * TILE, t // COLUMNS * TILE
        uv = uv or [(0, 0)] * len(pts)
        lo = [min(p[i] for p in uv) for i in (0, 1)]
        ext = [max(p[i] for p in uv) - lo[i] for i in (0, 1)]
        room = size - 2 / TEXELS
        k = [min(1, room / e) if e > 0 else 1 for e in ext]
        off = [rng.uniform(0, room - ext[i] * k[i]) + 1 / TEXELS for i in (0, 1)]
        corner = isinstance(tint, tuple) and not np.isscalar(tint[0])  # one colour per corner
        color = np.ones(3) * tint if np.isscalar(tint) else np.asarray(tint)
        ids = []
        for k_, (p, q, fl, s) in enumerate(zip(pts, uv, flex, shade)):
            u = (ox + (off[0] + (q[0] - lo[0]) * k[0]) * TEXELS) / (TILE * COLUMNS)
            v = (oy + (off[1] + (q[1] - lo[1]) * k[1]) * TEXELS) / (TILE * COLUMNS)
            if mesh.material == "ground":  # flat strips address the painted image itself
                u, v = (p[0] + 9) / 18, (p[2] + 17) / 31
            s = min(1, max(0, s)) ** 1.15
            c = np.clip((color[k_] if corner else color) * (SHADE + (1 - SHADE) * s), 0, 1)
            row = (*(round(x, 5) for x in p), round(u * 65535), round(v * 65535), *(round(x * 255) for x in c), round(fl * 255))
            n = mesh.normals(p) if mesh.normals else None
            key = (row, n)
            if key not in seen:
                seen[key] = len(pos)
                pos.append(row[:3]); uvs.append(row[3:5]); col.append(row[5:]); nor.append(n)
            ids.append(seen[key])
        idx += [i for k in range(1, len(ids) - 1) for i in (ids[0], ids[k], ids[k + 1])]
    return (np.array(pos, "<f4"), np.array(uvs, "<u2"), np.array(col, "u1"),
            np.array(nor, "<f4") if mesh.normals else None, np.array(idx, "<u4"))


def write_glb(path, meshes, materials, images, uv_always=False):
    """materials: name -> glTF material with "image" for a base colour texture. images: name -> PNG bytes."""
    blob, views, accessors = bytearray(), [], []
    doc = {"asset": {"version": "2.0", "generator": "blue-entrance build.py"}, "scene": 0}

    def view(data, target=None):
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), **({"target": target} if target else {})})
        blob.extend(data)
        return len(views) - 1

    def accessor(a, kind, component, normalized=False, limits=False, target=34962):
        out = {"bufferView": view(a.tobytes(), target), "componentType": component, "count": len(a), "type": kind}
        if normalized:
            out["normalized"] = True
        if limits:
            out |= {"min": a.min(0).tolist(), "max": a.max(0).tolist()}
        accessors.append(out)
        return len(accessors) - 1

    used = [n for n in materials if any(m.material == n for m in meshes)]
    pics = [n for n in images if any(materials[u].get("image") == n for u in used)]
    doc["meshes"], doc["nodes"] = [], []
    for m in meshes:
        pos, uv, col, nor, idx = pack(m)
        attributes = {"POSITION": accessor(pos, "VEC3", 5126, limits=True)}
        if nor is not None:
            attributes["NORMAL"] = accessor(nor, "VEC3", 5126)
        if materials[m.material].get("image") or uv_always and m.material in ("kit", "far"):
            attributes["TEXCOORD_0"] = accessor(uv, "VEC2", 5123, True)
        attributes["COLOR_0"] = accessor(col, "VEC4", 5121, True)
        small = len(pos) < 65536
        indices = accessor(idx.astype("<u2") if small else idx, "SCALAR", 5123 if small else 5125, target=34963)
        doc["nodes"].append({"name": m.name, "mesh": len(doc["meshes"])})
        doc["meshes"].append({"name": m.name, "primitives": [{"attributes": attributes, "indices": indices, "material": used.index(m.material)}]})
    doc["scenes"] = [{"nodes": list(range(len(doc["nodes"])))}]
    doc["materials"] = []
    for n in used:
        spec = dict(materials[n])
        image = spec.pop("image", None)
        pbr = {"metallicFactor": 0, "roughnessFactor": 1}
        if image:
            pbr["baseColorTexture"] = {"index": pics.index(image)}
        doc["materials"].append({"name": n, "pbrMetallicRoughness": pbr, **spec})
    if any("extensions" in m for m in doc["materials"]):
        doc["extensionsUsed"] = ["KHR_materials_unlit"]
    if pics:
        doc["samplers"] = [{"magFilter": 9728, "minFilter": 9987, "wrapS": 33071, "wrapT": 33071}]
        doc["textures"] = [{"sampler": 0, "source": i} for i in range(len(pics))]
        doc["images"] = [{"name": n, "mimeType": "image/png", "bufferView": view(images[n])} for n in pics]
    doc |= {"bufferViews": views, "accessors": accessors, "buffers": [{"byteLength": len(blob)}]}
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    blob.extend(b"\0" * (-len(blob) % 4))
    path.write_bytes(struct.pack("<III", 0x46546C67, 2, 20 + len(text) + 8 + len(blob))
                     + struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))
