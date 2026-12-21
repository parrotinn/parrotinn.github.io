"""鸚鵡客棧場景植栽：闊葉樹（近／遠兩種精細度）、棕櫚樹、灌木、蘆葦。

    blender --background --factory-startup --python blender/build_scenery.py -- --out public/models/scenery-v001.glb

每個物件原點在根部、單位公尺。顏色以 Cycles 烘焙的環境光遮蔽（AO）乘上
高度漸層與逐面葉片斑駁，寫進頂點色 COLOR_0（線性色彩）；前端用 InstancedMesh 重複使用。
"""
import argparse, json, math, random, sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector, noise

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--out", required=True)
ap.add_argument("--blend", default="")
args = ap.parse_args(argv)

random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h):
    return Vector([srgb_to_lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)])


# ---------- 幾何小工具（bmesh） ----------

def lumpy_blob(bm, center, radius, subdiv, seed, squash=0.88, amp=0.22, tag=1):
    """加一顆表面起伏的樹冠團塊；tag 寫進面的 material_index 以區分葉／幹。"""
    res = bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    off = Vector((seed * 3.1, seed * 1.7, seed * 2.3))
    for v in res["verts"]:
        n = v.co.normalized()
        d = noise.noise(n * 1.8 + off) * 0.5 + noise.noise(n * 4.2 + off) * 0.35 + noise.noise(n * 9.0 + off) * 0.15
        r = radius * (1 + amp * d)
        v.co = Vector((n.x * r, n.y * r, n.z * r * squash)) + center
    faces = {f for v in res["verts"] for f in v.link_faces}
    for f in faces:
        f.material_index = tag
    return res["verts"]


def tapered_tube(bm, pts, radii, sides, tag=0):
    """沿折線建立漸細的管（樹幹／枝），首尾不封口（被樹冠或地面遮住）。"""
    rings = []
    for i, (p, r) in enumerate(zip(pts, radii)):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = t.orthogonal().normalized()
        b = t.cross(a).normalized()
        ring = [bm.verts.new(p + (a * math.cos(k / sides * 2 * math.pi) + b * math.sin(k / sides * 2 * math.pi)) * r)
                for k in range(sides)]
        rings.append(ring)
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(sides):
            f = bm.faces.new((r0[k], r0[(k + 1) % sides], r1[(k + 1) % sides], r1[k]))
            f.material_index = tag


def finish_object(name, bm, smooth=True):
    me = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    ob["managed"] = True
    return ob


# ---------- 物件 ----------

def broadleaf(name, seed, subdiv, height, crown_r, blobs):
    rnd = random.Random(seed)
    bm = bmesh.new()
    trunk_h = height * 0.42
    lean = Vector((rnd.uniform(-0.08, 0.08), rnd.uniform(-0.08, 0.08), 0))
    pts = [Vector((0, 0, 0)), Vector((0, 0, trunk_h * 0.5)) + lean * 0.5, Vector((0, 0, trunk_h)) + lean]
    tapered_tube(bm, pts, [crown_r * 0.13, crown_r * 0.1, crown_r * 0.07], 7 if subdiv > 1 else 5)
    top = pts[-1]
    # 主枝：往樹冠各團塊延伸（只在近景版）
    centers = [top + Vector((0, 0, crown_r * 0.75))]
    for k in range(blobs - 1):
        a = k / (blobs - 1) * 2 * math.pi + rnd.uniform(-0.4, 0.4)
        centers.append(top + Vector((math.cos(a) * crown_r * 0.62, math.sin(a) * crown_r * 0.62,
                                     crown_r * rnd.uniform(0.25, 0.7))))
    if subdiv > 1:
        for c in centers[1:]:
            mid = top.lerp(c, 0.5) + Vector((0, 0, crown_r * 0.1))
            tapered_tube(bm, [top, mid, c], [crown_r * 0.06, crown_r * 0.04, crown_r * 0.02], 5)
    # 樹冠核心（被葉叢包住，只負責填滿縫隙）
    core_c = top + Vector((0, 0, crown_r * 0.6))
    lumpy_blob(bm, core_c, crown_r * 0.8, max(1, subdiv - 1), seed * 10, squash=0.85, amp=0.15, tag=2)
    # 葉叢：沿樹冠橢球表面以費氏螺旋均勻散布許多小團，輪廓才會碎、像一簇簇葉子
    clumps = 22 if subdiv > 2 else 11
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(clumps):
        y = 1 - (i + 0.5) / clumps * 1.55          # 只覆蓋上方與側面，底部留空露出枝幹
        rad = math.sqrt(max(0.0, 1 - y * y))
        th = golden * i + rnd.uniform(-0.2, 0.2)
        n = Vector((math.cos(th) * rad, math.sin(th) * rad, y))
        c = core_c + Vector((n.x * crown_r * 0.82, n.y * crown_r * 0.82, n.z * crown_r * 0.66))
        r = crown_r * rnd.uniform(0.36, 0.48)
        lumpy_blob(bm, c, r, max(1, subdiv - 1), seed * 10 + i + 1, squash=0.8, amp=0.35)
    return finish_object(name, bm)


def shrub(name, seed, subdiv, radius):
    rnd = random.Random(seed)
    bm = bmesh.new()
    n = 5
    for i in range(n):
        a = i / n * 2 * math.pi + rnd.uniform(-0.3, 0.3)
        d = 0 if i == 0 else radius * rnd.uniform(0.45, 0.65)
        r = radius * (0.7 if i == 0 else rnd.uniform(0.45, 0.6))
        c = Vector((math.cos(a) * d, math.sin(a) * d, r * 0.55))
        lumpy_blob(bm, c, r, subdiv, seed * 10 + i, squash=0.75, amp=0.28)
    return finish_object(name, bm)


def palm(name, seed, height):
    rnd = random.Random(seed)
    bm = bmesh.new()
    seg = 8
    pts, radii = [], []
    for i in range(seg + 1):
        t = i / seg
        bend = 0.55 * t * t
        pts.append(Vector((bend, 0, t * height)))
        radii.append(0.2 - 0.07 * t)
    tapered_tube(bm, pts, radii, 7)
    top = pts[-1]
    fronds = 12
    for k in range(fronds):
        yaw = k / fronds * 2 * math.pi + rnd.uniform(-0.15, 0.15)
        length = rnd.uniform(2.4, 3.0)
        lift = rnd.uniform(0.35, 0.75)
        steps = 9
        d = Vector((math.cos(yaw), math.sin(yaw), 0))
        side = Vector((-d.y, d.x, 0))
        prev = None
        for s in range(steps + 1):
            t = s / steps
            # 先上揚後下垂的拋物線
            p = top + d * (t * length) + Vector((0, 0, lift * t - (lift + 0.9) * t * t))
            w = 0.42 * math.sin(math.pi * min(1, t * 1.15)) * (1 - 0.25 * t) + 0.02
            fold = Vector((0, 0, 0.07 * w / 0.42))  # 中肋凸起，葉片呈 V 形
            row = (bm.verts.new(p - side * w), bm.verts.new(p + fold), bm.verts.new(p + side * w))
            if prev:
                for a, b in ((0, 1), (1, 2)):
                    f = bm.faces.new((prev[a], prev[b], row[b], row[a]))
                    f.material_index = 1
            prev = row
    ob = finish_object(name, bm, smooth=False)
    return ob


def reeds(name, seed, count, height):
    rnd = random.Random(seed)
    bm = bmesh.new()
    for i in range(count):
        a = rnd.uniform(0, 2 * math.pi)
        d = rnd.uniform(0, 0.35)
        base = Vector((math.cos(a) * d, math.sin(a) * d, 0))
        h = height * rnd.uniform(0.6, 1.1)
        bend = Vector((math.cos(a), math.sin(a), 0)) * rnd.uniform(0.1, 0.35)
        yaw = rnd.uniform(0, math.pi)
        side = Vector((math.cos(yaw), math.sin(yaw), 0)) * 0.035
        v0, v1 = bm.verts.new(base - side), bm.verts.new(base + side)
        m = base + bend * 0.3 + Vector((0, 0, h * 0.55))
        v2, v3 = bm.verts.new(m + side * 0.6), bm.verts.new(m - side * 0.6)
        tip = bm.verts.new(base + bend + Vector((0, 0, h)))
        for f in (bm.faces.new((v0, v1, v2, v3)), bm.faces.new((v3, v2, tip))):
            f.material_index = 1
    return finish_object(name, bm, smooth=False)


# ---------- 顏色：AO 烘焙 × 高度漸層 × 逐面斑駁 ----------

LEAF_TOP = hex_lin("8a9a5c")
LEAF_BASE = hex_lin("4f6438")
LEAF_DEEP = hex_lin("2f4026")
BARK = hex_lin("5a4a3c")
PALM_LEAF = hex_lin("5f7440")
REED = hex_lin("9a9a62")


def bake_ao(ob):
    me = ob.data
    attr = me.color_attributes.new("AO", "FLOAT_COLOR", "CORNER")
    me.color_attributes.active_color = attr
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    return [tuple(attr.data[i].color)[0] for i in range(len(me.loops))]


def paint(ob, leaf_lo, leaf_hi, bark, speckle, ao_strength=0.75):
    ao = bake_ao(ob)
    me = ob.data
    zs = [v.co.z for v in me.vertices]
    z0, z1 = min(zs), max(zs)
    col = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    rnd = random.Random(ob.name)
    for poly in me.polygons:
        jitter = 1 + rnd.uniform(-speckle, speckle)
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index]
            h = (v.co.z - z0) / max(1e-6, z1 - z0)
            if poly.material_index == 0:
                base = bark * (0.7 + 0.3 * h)
            elif poly.material_index == 2:
                base = leaf_lo * 0.55  # 樹冠內部：深色陰影
            else:
                # 朝上的面受光較多；高度越高越亮
                up = max(0.0, v.normal.z) * 0.35
                t = min(1.0, max(0.0, h * 0.75 + up))
                base = leaf_lo.lerp(leaf_hi, t)
            a = 1 - ao_strength * (1 - ao[li])
            c = base * (a * jitter)
            col.data[li].color = (c.x, c.y, c.z, 1.0)
    me.color_attributes.remove(me.color_attributes["AO"])
    me.color_attributes.active_color = me.color_attributes["Col"]
    me.color_attributes.render_color_index = 0


# ---------- 建立、烘焙、匯出 ----------

scene.render.engine = "CYCLES"
scene.cycles.samples = 24
scene.cycles.device = "CPU"
scene.world = bpy.data.worlds.new("W")
scene.world.light_settings.distance = 1.2

objs = [
    broadleaf("TreeA", 11, 3, 6.0, 1.9, 5),
    broadleaf("TreeB", 23, 3, 5.2, 2.2, 4),
    broadleaf("TreeFar", 37, 2, 6.0, 2.1, 4),
    palm("Palm", 41, 7.5),
    shrub("ShrubA", 53, 3, 0.75),
    shrub("ShrubB", 61, 2, 0.55),
    reeds("Reeds", 71, 14, 1.3),
]
# 拉開間距避免烘焙 AO 時互相遮蔽
for i, ob in enumerate(objs):
    ob.location.x = i * 20
bpy.context.view_layer.update()

mat = bpy.data.materials.new("Foliage")
for ob in objs:
    ob.data.materials.append(mat)
    ob.data.materials.append(mat)
    if ob.name in ("TreeA", "TreeB", "TreeFar"):
        paint(ob, LEAF_DEEP.lerp(LEAF_BASE, 0.3), LEAF_TOP, BARK, 0.16)
    elif ob.name.startswith("Shrub"):
        paint(ob, LEAF_DEEP, LEAF_BASE.lerp(LEAF_TOP, 0.6), BARK, 0.12)
    elif ob.name == "Palm":
        paint(ob, LEAF_DEEP.lerp(PALM_LEAF, 0.5), PALM_LEAF * 1.25, BARK * 1.1, 0.06, 0.5)
    else:
        paint(ob, REED * 0.55, REED, BARK, 0.15, 0.4)
    # 只留一個材質槽，匯出成單一 primitive
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    ob.location.x = 0

report = {o.name: {"tris": sum(len(p.vertices) - 2 for p in o.data.polygons),
                   "size": [round(d, 2) for d in o.dimensions]} for o in objs}

out = Path(args.out).resolve()
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(
    filepath=str(out), export_format="GLB", use_selection=True,
    export_apply=True, export_animations=False, export_cameras=False, export_lights=False,
    export_vertex_color="ACTIVE", export_all_vertex_colors=False,
    export_normals=True, export_texcoords=False, export_materials="PLACEHOLDER",
    export_draco_mesh_compression_enable=False,
)
if args.blend:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(args.blend).resolve()), compress=True)
report["bytes"] = out.stat().st_size
print("REPORT " + json.dumps(report))
