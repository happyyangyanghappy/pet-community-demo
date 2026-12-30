"""为已绑骨写实柴犬 GLB 添加 corrective shape keys（胸腹/臀侧软组织形变）。

不用离线 FEM：按骨架姿态在 Blender 中预塑 4 组低频软组织 corrective 形态，
导出为 glTF morph targets，运行时按动作状态与步态相位驱动 morphTargetInfluences。

用法：blender --background --python 工具/softshape_shiba.py -- <输入.glb> <输出.glb>
"""
import bpy
import json
import sys
import os

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = argv[0] if len(argv) > 0 else 'models/shiba_tripo_rigged.glb'
DST = argv[1] if len(argv) > 1 else 'models/shiba_tripo_soft.glb'
ANCHORS = argv[2] if len(argv) > 2 else 'assets/shiba_fur_anchors.json'

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not meshes:
    raise RuntimeError('GLB 中没有网格对象')
mesh_obj = max(meshes, key=lambda o: len(o.data.polygons))
print('[soft] imported:', mesh_obj.name, 'verts=', len(mesh_obj.data.vertices), 'faces=', len(mesh_obj.data.polygons))


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def smoothstep(e0, e1, x):
    t = clamp((x - e0) / (e1 - e0)) if e1 != e0 else (1.0 if x >= e1 else 0.0)
    return t * t * (3.0 - 2.0 * t)


def bell(x, lo, hi, edge=0.045):
    return smoothstep(lo, lo + edge, x) * (1.0 - smoothstep(hi - edge, hi, x))


# Basis 必须先建立
if not mesh_obj.data.shape_keys:
    mesh_obj.shape_key_add(name='Basis', from_mix=False)


def make_key(name, fn):
    key = mesh_obj.shape_key_add(name=name, from_mix=False)
    for v in mesh_obj.data.vertices:
        co = v.co
        # 骨架在 Blender 空间：头朝 +X，高度 +Z，左右 ±Y
        dx, dy, dz = fn(co.x, co.y, co.z)
        key.data[v.index].co = (co.x + dx, co.y + dy, co.z + dz)
    print('[soft] shape key:', name)
    return key


# 1. 坐下：腹部挤压下沉、臀侧软组织外摊、胸廓微抬
def soft_sit(x, y, z):
    belly = bell(x, -0.10, 0.20) * bell(z, 0.11, 0.32)
    hip = bell(x, -0.36, -0.08) * bell(z, 0.13, 0.34)
    chest = bell(x, 0.06, 0.24) * bell(z, 0.24, 0.42)
    sgn = 1.0 if y >= 0 else -1.0
    side = smoothstep(0.02, 0.09, abs(y))
    return (
        0.0,
        sgn * side * (hip * 0.011 + belly * 0.003),
        -belly * 0.014 + hip * (-0.005) + chest * 0.004,
    )


# 2. 呼吸：肋侧外扩 + 腹部轻微回收
def soft_breath(x, y, z):
    ribs = bell(x, -0.04, 0.23) * bell(z, 0.18, 0.40) * smoothstep(0.025, 0.085, abs(y))
    belly = bell(x, -0.06, 0.16) * bell(z, 0.10, 0.24)
    sgn = 1.0 if y >= 0 else -1.0
    return (0.0, sgn * ribs * 0.009, -belly * 0.0025)


# 3/4. 步态：左/右侧肩胛与臀侧软组织滞后压缩
def soft_walk(side_sign):
    def fn(x, y, z):
        shoulder = bell(x, 0.06, 0.24) * bell(z, 0.16, 0.36)
        haunch = bell(x, -0.34, -0.12) * bell(z, 0.16, 0.36)
        side = smoothstep(0.015, 0.08, abs(y)) * (1.0 if y * side_sign > 0 else 0.0)
        w = (shoulder + haunch) * side
        sgn = 1.0 if y >= 0 else -1.0
        return (0.0, sgn * w * 0.007, -w * 0.005)
    return fn


make_key('soft_sit', soft_sit)
make_key('soft_breath', soft_breath)
make_key('soft_walk_l', soft_walk(1.0))
make_key('soft_walk_r', soft_walk(-1.0))

# 导出（保留骨架与全部动作）
bpy.ops.object.select_all(action='DESELECT')
arm = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
if arm:
    arm[0].select_set(True)
mesh_obj.select_set(True)
bpy.context.view_layer.objects.active = arm[0] if arm else mesh_obj

kwargs = dict(
    filepath=DST,
    export_format='GLB',
    export_yup=True,
    export_apply=False,
    export_skins=True,
    export_animations=True,
    export_frame_range=False,
    export_morph=True,
    export_morph_normal=True,
)
try:
    kwargs['export_animation_mode'] = 'ACTIONS'
    bpy.ops.export_scene.gltf(**kwargs)
except TypeError:
    kwargs.pop('export_animation_mode', None)
    bpy.ops.export_scene.gltf(**kwargs)

print('[soft] exported:', DST, 'shapekeys=', [k.name for k in mesh_obj.data.shape_keys.key_blocks])

# ---------------------------------------------------------------- 导出贴体绒毛锚点
# 每个锚点记录在主导骨骼的局部空间，运行时把 InstancedMesh 挂到该骨骼下，
# 毛束即可随骨骼姿势运动；同时保留法线用于沿体表朝外生长。
if arm:
    from mathutils import Vector
    to_arm = arm[0].matrix_world.inverted() @ mesh_obj.matrix_world
    bones = arm[0].data.bones
    groups = mesh_obj.vertex_groups
    seen = set()
    anchors = {}
    for v in mesh_obj.data.vertices:
        if not v.groups:
            continue
        g = max(v.groups, key=lambda item: item.weight)
        if g.weight < 0.72:
            continue
        bname = groups[g.group].name
        if bname not in bones:
            continue
        p_arm = to_arm @ v.co
        n_arm = (to_arm.to_3x3() @ v.normal).normalized()
        # 剔除脸部与口鼻、贴地腹底，保留躯干/颈/肩臀/尾/大腿
        if p_arm.x > 0.30 or p_arm.z < 0.10:
            continue
        if n_arm.z < -0.5:
            continue
        inv = bones[bname].matrix_local.inverted()
        p_b = inv @ p_arm
        n_b = (inv.to_3x3() @ n_arm).normalized()
        # Blender(x,y,z) -> glTF(x,z,-y)
        pos = (p_b.x, p_b.z, -p_b.y)
        nor = (n_b.x, n_b.z, -n_b.y)
        cell = (round(pos[0] / 0.014), round(pos[1] / 0.014), round(pos[2] / 0.014), bname)
        if cell in seen:
            continue
        seen.add(cell)
        shade = clamp((p_arm.z - 0.12) / 0.26)
        anchors.setdefault(bname, []).append([
            round(pos[0], 5), round(pos[1], 5), round(pos[2], 5),
            round(nor[0], 5), round(nor[1], 5), round(nor[2], 5),
            round(shade, 3),
        ])
        if sum(len(v) for v in anchors.values()) >= 2200:
            break
    os.makedirs(os.path.dirname(ANCHORS) or '.', exist_ok=True)
    with open(ANCHORS, 'w', encoding='utf-8') as f:
        json.dump({'bones': anchors}, f, separators=(',', ':'))
    print('[soft] fur anchors:', sum(len(v) for v in anchors.values()), 'bones=', list(anchors.keys()), '->', ANCHORS)
