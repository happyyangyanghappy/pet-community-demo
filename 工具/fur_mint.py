"""为 Mint 写实柴犬生成贴体绒毛锚点（骨骼局部空间 + 贴图采样毛色）。

用法：blender --background --python 工具/fur_mint.py -- <输入.glb> <输出.json>
锚点格式：{ "bones": { 骨名: [[px,py,pz, nx,ny,nz, r,g,b], ...] } }
位置/法线在主导骨骼局部空间（glTF 坐标约定），颜色为 sRGB 0..1（采样自 diffuse 贴图）。
"""
import bpy
import json
import math
import os
import sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = argv[0] if len(argv) > 0 else os.path.join(ROOT, 'models/shiba_mint_rigged.glb')
DST = argv[1] if len(argv) > 1 else os.path.join(ROOT, 'assets/shiba_mint_fur_anchors.json')
if not os.path.isabs(SRC):
    SRC = os.path.join(ROOT, SRC)
if not os.path.isabs(DST):
    DST = os.path.join(ROOT, DST)
CELL = 0.022
MAX_ANCHORS = 3600
MIN_WEIGHT = 0.55

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
mesh_obj = max(meshes, key=lambda o: len(o.data.polygons))
arms = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
if not arms:
    raise RuntimeError('没有骨架')
arm = arms[0]
print('[fur] mesh', mesh_obj.name, 'verts', len(mesh_obj.data.vertices))

# 找 diffuse 贴图与像素数据
img = None
for slot in mesh_obj.material_slots:
    mat = slot.material
    if not mat or not mat.node_tree:
        continue
    for node in mat.node_tree.nodes:
        if node.type == 'TEX_IMAGE' and node.image:
            nm = (node.image.name or '').lower()
            if 'diffuse' in nm or 'basecolor' in nm or 'base_color' in nm or 'albedo' in nm:
                img = node.image
                break
    if img:
        break
if img is None:
    for node in mesh_obj.material_slots[0].material.node_tree.nodes:
        if node.type == 'TEX_IMAGE' and node.image:
            img = node.image
            break
print('[fur] diffuse image:', img.name if img else None, 'size', tuple(img.size) if img else None)
W, H = (img.size[0], img.size[1]) if img else (0, 0)
pixels = list(img.pixels) if img else []


def linear_to_srgb(c):
    c = max(0.0, min(1.0, c))
    return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1 / 2.4)) - 0.055


def sample_uv(u, v):
    if not pixels or W == 0:
        return (0.6, 0.35, 0.2)
    x = int((u % 1.0) * (W - 1))
    y = int((v % 1.0) * (H - 1))
    i = (y * W + x) * 4
    # Blender byte 图像的 pixels 已是 sRGB 0..1，直接作为 sRGB 毛色输出
    return (max(0.0, min(1.0, pixels[i])), max(0.0, min(1.0, pixels[i + 1])), max(0.0, min(1.0, pixels[i + 2])))


# 顶点 → UV（取该顶点第一个 loop）
vert_uv = {}
uv_layer = mesh_obj.data.uv_layers.active
if uv_layer:
    for loop in mesh_obj.data.loops:
        if loop.vertex_index not in vert_uv:
            vert_uv[loop.vertex_index] = uv_layer.data[loop.index].uv

to_arm = arm.matrix_world.inverted() @ mesh_obj.matrix_world
bones = arm.data.bones
groups = mesh_obj.vertex_groups
seen = set()
buckets = {}
for v in mesh_obj.data.vertices:
    if not v.groups:
        continue
    g = max(v.groups, key=lambda item: item.weight)
    p_arm = to_arm @ v.co
    # 卷尾区域权重分散在三段尾骨上，放宽主导权重门槛，保证尾巴也有绒毛
    is_tail = p_arm.x < -0.50 and p_arm.z > 1.10
    if g.weight < (0.38 if is_tail else MIN_WEIGHT):
        continue
    bname = groups[g.group].name
    if bname not in bones:
        continue
    n_arm = (to_arm.to_3x3() @ v.normal).normalized()
    # 剔除脸部/口鼻、贴地腹底、朝下表面
    if p_arm.x > 0.56 or p_arm.z < 0.07:
        continue
    if n_arm.z < -0.5:
        continue
    inv = bones[bname].matrix_local.inverted()
    p_b = inv @ p_arm
    n_b = (inv.to_3x3() @ n_arm).normalized()
    pos = (p_b.x, p_b.z, -p_b.y)
    nor = (n_b.x, n_b.z, -n_b.y)
    cell = (round(pos[0] / CELL), round(pos[1] / CELL), round(pos[2] / CELL), bname)
    if cell in seen:
        continue
    seen.add(cell)
    uv = vert_uv.get(v.index)
    r, gg, b = sample_uv(uv[0], uv[1]) if uv else (0.6, 0.35, 0.2)
    buckets.setdefault(bname, []).append([
        round(pos[0], 5), round(pos[1], 5), round(pos[2], 5),
        round(nor[0], 5), round(nor[1], 5), round(nor[2], 5),
        round(r, 3), round(gg, 3), round(b, 3),
    ])

# 按骨骼候选比例分配配额，骨骼内均匀步长抽取，保证全身覆盖
total_cand = sum(len(v) for v in buckets.values())
anchors = {}
for bname, items in buckets.items():
    quota = max(10, round(MAX_ANCHORS * len(items) / total_cand))
    quota = min(quota, len(items))
    step = len(items) / quota
    picked = [items[int(i * step)] for i in range(quota)]
    anchors[bname] = picked
count = sum(len(v) for v in anchors.values())

os.makedirs(os.path.dirname(DST) or '.', exist_ok=True)
with open(DST, 'w', encoding='utf-8') as f:
    json.dump({'bones': anchors}, f, separators=(',', ':'))
print('[fur] candidates:', total_cand, 'anchors:', count, 'bones=', {k: len(v) for k, v in anchors.items()}, '->', DST)
