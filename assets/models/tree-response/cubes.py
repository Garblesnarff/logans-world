"""Cube shapes and a small deterministic GLB writer for the reaction kit.

Shapes are authored in Blender space (Z up, flying toward +Y) like the shot and the spell, and written
as glTF (Y up, flying toward -Z). One cube is 1/16 m. Colours are unlit vertex colours: no texture.
"""
import json
import struct

import numpy as np
from mathutils import Quaternion, Vector

V = Vector
CUBE = 1 / 16
SIDES = [V(d) for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]
SHADES = {"white": "ffffff", "ice": "bfe4ff", "blue": "5b9cf0", "navy": "101a4a",  # the shot
          "red": "c8402c", "gold": "f0b53a", "leaf": "7fcf4a", "dull": "9fb4cc", "bark": "2a1712"}


def linear(name):
    out = []
    for k in (0, 2, 4):
        c = int(SHADES[name][k:k + 2], 16) / 255
        out.append(round(65535 * (c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4)))
    return (*out, 65535)


class Part:
    def __init__(self, name, extra=None):
        self.name, self.extra, self.quads = name, extra, []

    def add(self, cubes, paint, inward=False):
        """Exposed cube faces, with equal neighbours merged. paint(cube, normal) names the colour."""
        sheets = {}
        for cube in cubes:
            for n, d in enumerate(SIDES):
                if tuple(round(c + e) for c, e in zip(cube, d)) not in cubes:
                    axis = n // 2
                    sheets.setdefault((n, cube[axis], paint(cube, d)), set()).add((cube[(axis + 1) % 3], cube[(axis + 2) % 3]))
        for (n, layer, color), cells in sorted(sheets.items()):
            axis, d = n // 2, SIDES[n]
            while cells:
                u, v = min(cells)
                w = h = 1
                while (u, v + h) in cells:
                    h += 1
                while all((u + w, v + k) in cells for k in range(h)):
                    w += 1
                cells -= {(u + i, v + k) for i in range(w) for k in range(h)}
                quad = []
                for a, b in ((0, 0), (w, 0), (w, h), (0, h)):
                    p = V((0, 0, 0))
                    p[axis] = layer + d[axis] * .5
                    p[(axis + 1) % 3], p[(axis + 2) % 3] = u + a - .5, v + b - .5
                    quad.append(p * CUBE)
                self.quads.append((quad if (n % 2 == 0) != inward else quad[::-1], color))
        return self

    def solid(self, cubes, paint, line="navy"):
        """A shape with a dark hull that shows only behind it, so its rim is dark from every side."""
        near = range(-1, 2)
        hull = {(x + i, y + j, z + k) for x, y, z in cubes for i in near for j in near for k in near}
        return self.add(cubes, paint).add(hull, lambda c, d: line, inward=True)


def point(v):
    return v[0], v[2], -v[1]


def turn(q):
    return q.x, q.z, -q.y, q.w


def write_glb(path, nodes, clips):
    """nodes: [{name, parent, at, part}], parents first. clips: {name: {node: [(at, q, scale) per tick]}}, any item may be None."""
    blob, views, accessors, index = bytearray(), [], [], {n["name"]: i for i, n in enumerate(nodes)}
    doc = {"asset": {"version": "2.0", "generator": "tree-response build_response.py", "copyright": "Original work for Logan's World"},
           "scene": 0, "scenes": [{"nodes": [0]}], "nodes": []}

    def accessor(rows, code, kind, target=None, limits=False, normalized=False):
        a = np.array(rows, code)
        while len(blob) % 4:
            blob.append(0)
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": a.nbytes, **({"target": target} if target else {})})
        blob.extend(a.tobytes())
        out = {"bufferView": len(views) - 1, "componentType": {"<f4": 5126, "<u2": 5123}[code], "count": len(a), "type": kind}
        if limits:
            flat = a.reshape(len(a), -1)
            out |= {"min": flat.min(0).tolist(), "max": flat.max(0).tolist()}
        if normalized:
            out["normalized"] = True
        accessors.append(out)
        return len(accessors) - 1

    meshes = []
    for n in nodes:
        out = {"name": n["name"]}
        kids = [index[k["name"]] for k in nodes if k.get("parent") == n["name"]]
        if kids:
            out["children"] = kids
        if any(n.get("at", ())):
            out["translation"] = [float(np.float32(c)) for c in (n["at"] if n.get("gltf") else point(n["at"]))]
        part = n.get("part")
        if part:
            pos = [point(p) for quad, _ in part.quads for p in quad]
            col = [linear(c) for _, c in part.quads for _ in range(4)]
            ids = [4 * i + k for i in range(len(part.quads)) for k in (0, 1, 2, 0, 2, 3)]
            out["mesh"] = len(meshes)
            meshes.append({"name": n["name"], "primitives": [{"material": 0, "indices": accessor(ids, "<u2", "SCALAR", 34963), "attributes": {
                "POSITION": accessor(pos, "<f4", "VEC3", 34962, True), "COLOR_0": accessor(col, "<u2", "VEC4", 34962, normalized=True)}}]})
        doc["nodes"].append(out)
    if meshes:
        doc |= {"meshes": meshes, "extensionsUsed": ["KHR_materials_unlit"],
                "materials": [{"name": "Response", "pbrMetallicRoughness": {"metallicFactor": 0, "roughnessFactor": 1}, "extensions": {"KHR_materials_unlit": {}}}]}
    doc["animations"], times = [], {}
    for clip, tracks in clips.items():
        samplers, channels = [], []
        for name, rows in tracks.items():
            count = len(rows)
            for item, (path_, kind) in enumerate((("translation", "VEC3"), ("rotation", "VEC4"), ("scale", "VEC3"))):
                if rows[0][item] is None:
                    continue
                keys, last = [], None
                for row in rows:
                    v = row[item]
                    if path_ == "rotation":
                        v = v.normalized()
                        if last and last.dot(v) < 0:
                            v = -v  # keep neighbouring keys on the short way round
                        last = v
                        keys.append(turn(v))
                    else:
                        keys.append(point(v) if path_ == "translation" else (v[0], v[2], v[1]))
                keep = range(count)
                if np.ptp(np.array(keys), axis=0).max() < 1e-6:
                    keep = (0, count - 1)
                stamp = tuple(keep)
                if stamp not in times:
                    times[stamp] = accessor([t / 60 for t in keep], "<f4", "SCALAR", limits=True)
                channels.append({"sampler": len(samplers), "target": {"node": index[name], "path": path_}})
                samplers.append({"input": times[stamp], "output": accessor([keys[t] for t in keep], "<f4", kind), "interpolation": "LINEAR"})
        doc["animations"].append({"name": clip, "samplers": samplers, "channels": channels})
    blob.extend(b"\0" * (-len(blob) % 4))
    doc |= {"bufferViews": views, "accessors": accessors, "buffers": [{"byteLength": len(blob)}]}
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(blob)) + struct.pack("<II", len(text), 0x4E4F534A)
                     + text + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob))
