"""Generate the returning tree and export tree.glb, poses.json and clips.json.

    python build_tree.py [--blend out.blend]     (pip install bpy==5.3.1)
    blender -b -P build_tree.py -- [--blend out.blend]

Authored in Blender space (Z up, face toward +Y). The exporter converts to
glTF space (Y up, face toward -Z). One unit is one metre. Output is seeded.
The caster clips come from motion.py.
"""
import json
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Quaternion, Vector, noise

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.dont_write_bytecode = True
import motion  # noqa: E402

RNG = random.Random(17)
V = Vector
BARK, LEAVES, GLOW = 0, 1, 2

# Linear-space vertex colours.
BARK_DARK, BARK_MID, BARK_LIGHT = V((.022, .012, .008)), V((.16, .085, .043)), V((.36, .22, .12))
LICHEN = V((.24, .25, .20))
GREENS = [V((.055, .20, .035)), V((.09, .29, .05)), V((.15, .38, .07))]
GRAY, YELLOW, RED = V((.36, .38, .36)), V((.80, .50, .045)), V((.48, .075, .035))
SHELL = V((.022, .075, .018))

AIM = V((0, 0, 1.52))


def smooth(a, b, x):
    x = min(1, max(0, (x - a) / (b - a)))
    return x * x * (3 - 2 * x)


def lerp_table(table, x):
    for (x0, y0), (x1, y1) in zip(table, table[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * smooth(x0, x1, x)
    return table[-1][1]


class Part:
    """Accumulates geometry for one node, stored relative to its pivot."""

    def __init__(self, name, pivot=V((0, 0, 0)), parent=None):
        self.name, self.pivot, self.parent = name, V(pivot), parent
        self.verts, self.colors, self.faces, self.mats = [], [], [], []

    def vert(self, p, color):
        self.verts.append(V(p) - self.pivot)
        self.colors.append((*color, 1))
        return len(self.verts) - 1

    def face(self, ids, mat):
        self.faces.append(ids)
        self.mats.append(mat)

    def tube(self, points, radii, sides=8, rings=8, bump=.12, tip=True, tint=1.0):
        """Knobbly tapered branch through the control points."""
        def at(u):
            f = u * (len(points) - 1)
            i = min(int(f), len(points) - 2)
            t = f - i
            p = [points[max(0, min(len(points) - 1, i + k))] for k in (-1, 0, 1, 2)]
            pos = .5 * (2 * p[1] + (p[2] - p[0]) * t + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * t * t
                        + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * t ** 3)
            return pos, radii[i] + (radii[i + 1] - radii[i]) * t

        path = [at(k / rings) for k in range(rings + 1)]
        tangent = (path[1][0] - path[0][0]).normalized()
        side = tangent.orthogonal().normalized()
        rows = []
        for k, (p, r) in enumerate(path):
            new = (path[min(k + 1, rings)][0] - path[max(k - 1, 0)][0]).normalized()
            side = tangent.rotation_difference(new) @ side
            tangent = new
            up = tangent.cross(side)
            row = []
            for s in range(sides):
                a = math.tau * s / sides
                d = side * math.cos(a) + up * math.sin(a)
                n = noise.noise(p * 5 + d * 1.3)
                q = p + d * r * (1 + bump * n * 2)
                q.z = max(q.z, 0)
                row.append(self.vert(q, BARK_MID.lerp(BARK_LIGHT, .35 + n) * tint))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for s in range(sides):
                t = (s + 1) % sides
                self.face((a[s], a[t], b[t], b[s]), BARK)
        if tip:
            p, r = path[-1]
            q = p + tangent * r
            q.z = max(q.z, 0)
            c = self.vert(q, BARK_LIGHT * tint)
            for s in range(sides):
                self.face((rows[-1][s], rows[-1][(s + 1) % sides], c), BARK)

    def ball(self, center, axes, color, mat, seg=10, rings=6, jitter=0):
        """Ellipsoid whose axes are three full-length vectors."""
        ax, ay, az = axes
        def p(d):
            k = 1 + jitter * noise.noise(center * 3 + d * 1.7)
            return center + (ax * d.x + ay * d.y + az * d.z) * k
        top, bottom = self.vert(p(V((0, 0, 1))), color), self.vert(p(V((0, 0, -1))), color)
        rows = []
        for i in range(1, rings):
            phi = math.pi * i / rings
            rows.append([self.vert(p(V((math.sin(phi) * math.cos(math.tau * s / seg),
                                        math.sin(phi) * math.sin(math.tau * s / seg), math.cos(phi)))), color)
                         for s in range(seg)])
        for s in range(seg):
            t = (s + 1) % seg
            self.face((top, rows[0][s], rows[0][t]), mat)
            self.face((bottom, rows[-1][t], rows[-1][s]), mat)
            for a, b in zip(rows, rows[1:]):
                self.face((a[s], b[s], b[t], a[t]), mat)

    def leaf(self, p, normal, size, color, droop=.8):
        """Folded two-triangle leaf, tip hanging away from the surface."""
        n = normal.normalized()
        down = V((RNG.uniform(-.5, .5), RNG.uniform(-.5, .5), -1))
        tip = (down - n * down.dot(n))
        tip = (tip.normalized() * droop + n * RNG.uniform(.25, .7)).normalized()
        side = tip.cross(n).normalized()
        lift = n * size * .10
        mid = p + tip * size * .42
        w = size * .33
        base = self.vert(p, color * .62)
        left = self.vert(mid - side * w - lift, color)
        right = self.vert(mid + side * w - lift, color)
        end = self.vert(p + tip * size, color * 1.12)
        self.face((base, right, end), LEAVES)
        self.face((base, end, left), LEAVES)

    def tuft(self, center, radius, count, size, colors):
        for i in range(count):
            d = fib(i, count)
            self.leaf(center + d * radius, d, size * RNG.uniform(.8, 1.2), RNG.choice(colors))


def fib(i, n):
    z = 1 - 2 * (i + .5) / n
    a = i * math.pi * (3 - math.sqrt(5))
    r = math.sqrt(1 - z * z)
    return V((r * math.cos(a), r * math.sin(a), z))


# --- Trunk and face -------------------------------------------------------

PROFILE = [(0, .80), (.4, .77), (.9, .70), (1.5, .68), (2.1, .75), (2.5, .75), (2.85, .60), (3.05, .30)]


def bell(x, z, cx, cz, rx, rz, power=2):
    return math.exp(-(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2) ** (power / 2))


def trunk(theta, z):
    """Return radius and cavity (0 open, 1 deep) for angle from the front."""
    base = lerp_table(PROFILE, z)
    x = theta * .75
    face = bell(x, z, 0, 2.05, .62, .52, 4)
    ring = V((math.sin(theta) * 2.6, math.cos(theta) * 2.6, z * .55))
    ridge = abs(noise.noise(ring)) * 2
    groove = max(0, 1 - ridge * 3.2)
    d = (.05 * ridge - .055 * groove) * (1 - .85 * face)
    socket = sum(bell(x, z - .10 * abs(x), s * .27, 2.20, .185, .135, 4) for s in (-1, 1))
    span = max(0, 1 - (x / .37) ** 2)
    mouth = math.exp(-((z - 1.815 - .55 * x * x) / (.022 + .058 * span)) ** 4) * smooth(0, .25, span)
    width = .055 + .13 * smooth(2.34, 2.0, z)
    nose = math.exp(-(x / width) ** 2) * smooth(1.90, 1.98, z) * smooth(2.44, 2.06, z)
    cheeks = sum(bell(x, z, s * .40, 1.99, .16, .10) for s in (-1, 1))
    lip = bell(x, z, 0, 1.69, .26, .055)
    d += -.15 * socket - .16 * mouth + .25 * nose + .075 * cheeks + .07 * lip
    return base + d, min(1, .75 * groove * (1 - face) + socket + 1.2 * mouth)


def on_trunk(x, z, out=0):
    theta = x / .75
    r = lerp_table(PROFILE, z) + out
    return V((r * math.sin(theta), r * math.cos(theta), z))


def build_body():
    b = Part("Body")
    cols = 60
    rows = [0, .12, .28, .5, .75, 1.0, 1.25, 1.45] + [1.55 + .037 * i for i in range(27)] + [2.6, 2.75, 2.9, 3.05]
    grid = []
    for z in rows:
        row = []
        for c in range(cols):
            u = -1 + 2 * c / cols
            theta = math.pi * (.5 * u + .5 * u ** 3)
            r, cavity = trunk(theta, z)
            grain = noise.noise(V((math.sin(theta) * 7, math.cos(theta) * 7, z * 1.4)))
            color = BARK_MID.lerp(BARK_LIGHT, min(1, max(0, .35 + grain + 1.6 * (r - lerp_table(PROFILE, z)))))
            color = color.lerp(LICHEN, .55 * smooth(-.2, -.9, math.cos(theta)) * smooth(-.1, .4, grain))
            row.append(b.vert((r * math.sin(theta), r * math.cos(theta), z), color.lerp(BARK_DARK, cavity)))
        grid.append(row)
    for a, c in zip(grid, grid[1:]):
        for s in range(cols):
            t = (s + 1) % cols
            b.face((a[t], a[s], c[s], c[t]), BARK)

    for i in range(7):  # roots: low toes that step outside the 0.8 m trunk
        a = math.tau * (i + .5) / 7 + RNG.uniform(-.12, .12)
        d, reach = V((math.sin(a), math.cos(a), 0)), RNG.uniform(1.08, 1.22)
        b.tube([d * .50 + V((0, 0, .36)), d * .82 + V((0, 0, .17)), d * reach + V((0, 0, .03))],
               [.17, .13, .05], sides=7, rings=5)

    for s in (-1, 1):  # eyes and crown branches
        c = on_trunk(s * .27, 2.205, -.01)
        out = V((c.x, c.y, 0)).normalized()
        across = V((out.y, -out.x, 0)) * s + V((0, 0, .16))
        up = out.cross(across).normalized()
        b.ball(c, (across.normalized() * .135, up * .088, out * .06), V((1, 1, 1)), GLOW, 10, 6)
        b.tube([V((s * .45, .25, 2.9)), V((s * .85, .42, 3.45)), V((s * 1.0, .62, 3.85))],
               [.10, .065, .02], sides=6, rings=6)
        b.tube([V((s * .82, .40, 3.40)), V((s * 1.12, .50, 3.52)), V((s * 1.32, .66, 3.72))],
               [.05, .035, .012], sides=5, rings=4)
    for z, r in ((2.62, .75), (2.05, .62), (1.45, .5)):  # broken spurs on the back
        b.tube([V((0, -.55, z)), V((0, -.95 * r / .7, z + .10)), V((0, -1.28 * r / .7, z + .34))],
               [.11, .075, .02], sides=6, rings=4)
    canopy(b)
    return b


# center, radii. The crown sits back so a raised camera still sees the face.
CLUMPS = [((0, -.18, 3.20), (.98, .88, .58)), ((.80, -.18, 3.02), (.60, .60, .43)),
          ((-.80, -.18, 3.02), (.60, .60, .43)), ((.12, -.25, 3.50), (.66, .60, .42)),
          ((0, -.75, 2.80), (.78, .50, .58)), ((0, -.74, 2.20), (.55, .33, .62)),
          ((0, -.70, 1.60), (.34, .22, .55))]


def leaf_color(p):
    patch = noise.noise(p * 1.9 + V((4, 1, 9)))
    roll = RNG.random()
    behind = p.y < -.55
    if behind and abs(p.x) < .17 and p.z < 3.2:
        return RED if roll < .8 else GRAY
    if behind and p.z < 2.75:
        return GRAY if roll < .72 else GREENS[0]
    if p.y > .30 and p.z < 3.12 and roll < .50:
        return YELLOW
    if patch > .28 and roll < .7:
        return RED
    if patch < -.30 and roll < .7:
        return YELLOW
    if roll > .93:
        return GRAY
    return RNG.choice(GREENS)


def canopy(b):
    clumps = [(V(c), V(r)) for c, r in CLUMPS]
    for c, r in clumps:
        b.ball(c, (V((r.x * .92, 0, 0)), V((0, r.y * .92, 0)), V((0, 0, r.z * .92))), SHELL, LEAVES, 14, 8, .15)
    for k, (c, r) in enumerate(clumps):
        area = r.x * r.y + r.y * r.z + r.x * r.z
        count = int(300 * area)
        for i in range(count):
            d = fib(i, count)
            p = c + V((d.x * r.x, d.y * r.y, d.z * r.z)) * RNG.uniform(.92, 1.02)
            if any(j != k and sum(((p - c2)[a] / r2[a]) ** 2 for a in range(3)) < .85
                   for j, (c2, r2) in enumerate(clumps)):
                continue
            if math.hypot(p.x, p.y) < .62 and p.z < 2.8:
                continue
            n = V((d.x / r.x, d.y / r.y, d.z / r.z))
            b.leaf(p, n, RNG.uniform(.25, .36), leaf_color(p))


def build_brows():
    """Raised inner ends in the healer pose. The caster pose tips them down."""
    brows = []
    for s, tag in ((1, "R"), (-1, "L")):
        b = Part("Brow" + tag, on_trunk(s * .28, 2.47))
        b.tube([on_trunk(s * .06, 2.47, .05), on_trunk(s * .28, 2.49, .05), on_trunk(s * .52, 2.38, .02)],
               [.050, .078, .035], sides=7, rings=7, tint=.8)
        brows.append(b)
    return brows


# --- Aiming branches ------------------------------------------------------

def arm_points(s):
    """Shoulder, elbow and wrist in the rest (healer) pose."""
    return V((s * .78, .05, 1.52)), V((s * 1.36, .34, 1.36)), V((s * 1.76, .78, 1.92))


# Caster directions for the right side; x is mirrored for the left.
CAST_UPPER, CAST_FORE = V((-.10, 1, .02)), V((-.52, 1, .02))


def build_arms():
    aim = Part("Aim", AIM)
    for phase in (0, math.pi):  # twisted collar so the branches can turn round the trunk
        ring = []
        for i in range(26):  # one step past a full turn, so the ends overlap
            a = math.pi + math.tau * i / 24
            w = a * 5 + phase
            r = .765 + .045 * math.cos(w)
            ring.append(V((r * math.sin(a), r * math.cos(a), AIM.z + .06 * math.sin(w))))
        aim.tube(ring, [.055] * 26, sides=5, rings=50, tip=False, tint=.8)
    parts = [aim]
    for s, tag in ((1, "R"), (-1, "L")):
        shoulder, elbow, wrist = arm_points(s)
        arm = Part("Arm" + tag, shoulder, aim)
        arm.ball(shoulder, (V((.17, 0, 0)), V((0, .17, 0)), V((0, 0, .17))), BARK_MID, BARK, 8, 6, .3)
        arm.tube([shoulder, shoulder.lerp(elbow, .5) + V((0, 0, .05)), elbow], [.15, .115, .12], 8, 6)
        arm.tuft(shoulder + V((0, 0, .04)), .16, 34, .24, GREENS + [YELLOW])
        fore = Part("Forearm" + tag, elbow, arm)
        fore.ball(elbow, (V((.135, 0, 0)), V((0, .135, 0)), V((0, 0, .135))), BARK_MID, BARK, 8, 6, .3)
        axis = (wrist - elbow).normalized()
        side = axis.orthogonal().normalized()
        fore.tube([elbow, elbow.lerp(wrist, .5) + side * .03, wrist], [.12, .10, .125], 8, 7)
        fore.tuft(elbow, .12, 22, .20, GREENS + [RED])
        for i in range(5):  # open fingers: a bowl when raised, claws when levelled
            d = Matrix.Rotation(math.tau * i / 5, 3, axis) @ side
            fore.tube([wrist + d * .05, wrist + axis * .16 + d * .19, wrist + axis * .36 + d * .20,
                       wrist + axis * .52 + d * .13], [.05, .042, .03, .010], 5, 5)
        seed = wrist + axis * .20
        fore.ball(seed, (V((.105, 0, 0)), V((0, .105, 0)), V((0, 0, .105))), V((1, 1, 1)), GLOW, 10, 6)
        parts += [arm, fore]
    return parts


def caster_pose():
    pose = {"Aim": Quaternion()}
    for s, tag in ((1, "R"), (-1, "L")):
        shoulder, elbow, wrist = arm_points(s)
        flip = lambda d: V((d.x * s, d.y, d.z))
        upper = (elbow - shoulder).rotation_difference(flip(CAST_UPPER))
        fore = (wrist - elbow).rotation_difference(flip(CAST_FORE))
        pose["Arm" + tag] = upper
        pose["Forearm" + tag] = upper.inverted() @ fore
        out = on_trunk(s * .28, 2.47)
        pose["Brow" + tag] = Quaternion(V((out.x, out.y, 0)).normalized(), math.radians(-34 * s))
    return pose


def gltf_quaternion(q):
    """Blender (x, y, z) becomes glTF (x, z, -y). Component order is x, y, z, w."""
    return [round(c, 5) + 0.0 for c in (q.x, q.z, -q.y, q.w)]


# --- Scene and export -----------------------------------------------------

def material(name, roughness, glow=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = name != "Leaves"
    shader = m.node_tree.nodes["Principled BSDF"]
    shader.inputs["Roughness"].default_value = roughness
    if glow:
        shader.inputs["Base Color"].default_value = (*glow, 1)
        shader.inputs["Emission Color"].default_value = (*glow, 1)
        shader.inputs["Emission Strength"].default_value = 1
    else:
        attr = m.node_tree.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Color"
        m.node_tree.links.new(attr.outputs["Color"], shader.inputs["Base Color"])
    return m


def animate(made):
    """Key the joints on named NLA tracks. The exporter merges tracks by name into clips."""
    scene = bpy.context.scene
    scene.render.fps, scene.frame_start = motion.FPS, 0
    rest = {}
    for s, tag in ((1, "R"), (-1, "L")):
        shoulder, elbow, wrist = arm_points(s)
        rest.update({"Brow" + tag: on_trunk(s * .28, 2.47), "Arm" + tag: elbow - shoulder, "Forearm" + tag: wrist - elbow})
    clips = list(motion.clips(rest))
    scene.frame_end = max(len(frames) for _, frames in clips) - 1
    for clip, frames in clips:
        for name in frames[0]:
            obj = made[name]
            home = obj.location.copy()
            obj.rotation_mode = "QUATERNION"
            data = obj.animation_data_create()
            data.action = bpy.data.actions.new(f"{clip} {name}")
            last = None
            for f, pose in enumerate(frames):
                at, q, scale = pose[name]
                if last and last.dot(q) < 0:  # keep neighbouring keys on the short way round
                    q = -q
                obj.rotation_quaternion = last = q
                obj.keyframe_insert("rotation_quaternion", frame=f)
                if at:
                    obj.location, obj.scale = at, scale
                    obj.keyframe_insert("location", frame=f)
                    obj.keyframe_insert("scale", frame=f)
            action, data.action = data.action, None
            track = data.nla_tracks.new()
            track.name, track.mute = clip, True
            track.strips.new(clip, 0, action).name = clip
            obj.location, obj.rotation_quaternion, obj.scale = home, (1, 0, 0, 0), (1, 1, 1)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = [material("Bark", .9), material("Leaves", .75), material("Glow", .5, (1, .62, .12))]
    root = bpy.data.objects.new("Tree", None)
    bpy.context.collection.objects.link(root)
    made = {}
    for part in [build_body(), *build_brows(), *build_arms()]:
        mesh = bpy.data.meshes.new(part.name)
        mesh.from_pydata(part.verts, [], part.faces)
        used = sorted(set(part.mats))
        for m in used:
            mesh.materials.append(mats[m])
        mesh.polygons.foreach_set("material_index", [used.index(m) for m in part.mats])
        mesh.polygons.foreach_set("use_smooth", [True] * len(part.faces))
        layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        layer.data.foreach_set("color", [min(1, c) for rgba in part.colors for c in rgba])
        mesh.validate()
        obj = bpy.data.objects.new(part.name, mesh)
        bpy.context.collection.objects.link(obj)
        parent = part.parent
        obj.parent = made[parent.name] if parent else root
        obj.location = part.pivot - (parent.pivot if parent else V((0, 0, 0)))
        made[part.name] = obj

    animate(made)
    bpy.ops.export_scene.gltf(filepath=str(HERE / "tree.glb"), export_format="GLB", export_yup=True,
                              export_animations=True, export_animation_mode="NLA_TRACKS",
                              export_force_sampling=True, export_frame_step=1, export_optimize_animation_size=True,
                              export_skins=False, export_morph=False, export_texcoords=False,
                              export_vertex_color="MATERIAL", export_copyright="Original work for Logan's World")
    caster = {k: gltf_quaternion(q) for k, q in caster_pose().items()}
    healer = {k: [0.0, 0.0, 0.0, 1.0] for k in caster}
    (HERE / "poses.json").write_text(json.dumps({"healer": healer, "caster": caster}, indent=2) + "\n")
    (HERE / "clips.json").write_text(json.dumps(motion.metadata(), indent=2) + "\n")
    if "--blend" in sys.argv:
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(sys.argv[sys.argv.index("--blend") + 1]).resolve()))


main()
