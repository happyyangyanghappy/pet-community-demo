"""为 Mint.gg CC0 写实柴犬 GLB 绑骨并生成动作剪辑（复刻金毛资产规格：多骨 + PBR 贴图 + 多动作）。

用法：blender --background --python 工具/rig_shiba_mint.py -- <输入.glb> <输出.glb>
输入 GLB：Y-up、头朝 +Z（Blender 中头朝 -Y）。
处理：旋转到与 Tripo 柴犬一致的「头朝 +X」坐标系，脚底移到 z=0，
      按 analyze_mint.py 实测的肩/肘/腕、髋/膝/飞节、耳根/耳尖、卷尾位置摆骨，
      自动权重绑定，复用 10 组动作剪辑后导出 GLB。
"""
import bpy
import math
import os
import sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = argv[0] if len(argv) > 0 else os.path.join(ROOT, '交付/raw/shiba_mint.glb')
DST = argv[1] if len(argv) > 1 else os.path.join(ROOT, 'models/shiba_mint_rigged.glb')
if not os.path.isabs(SRC):
    SRC = os.path.join(ROOT, SRC)
if not os.path.isabs(DST):
    DST = os.path.join(ROOT, DST)
FPS = 24

# ---------------------------------------------------------------- 导入与坐标对齐
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not meshes:
    raise RuntimeError('GLB 中没有网格对象')
mesh_obj = max(meshes, key=lambda o: len(o.data.polygons))
print('[rig] imported:', mesh_obj.name, 'verts=', len(mesh_obj.data.vertices), 'faces=', len(mesh_obj.data.polygons))

bpy.context.view_layer.objects.active = mesh_obj
mesh_obj.select_set(True)
from mathutils import Matrix
# 把导入时对象上的变换固化到顶点数据
mesh_obj.data.transform(mesh_obj.matrix_world)
mesh_obj.matrix_world = Matrix.Identity(4)
# 头朝 -Y → 头朝 +X（与 Tripo 柴犬一致，动作旋转轴系可复用）
mesh_obj.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Z'))
# 脚底贴地：Blender 坐标最低 z → 0
min_z = min(v.co.z for v in mesh_obj.data.vertices)
mesh_obj.data.transform(Matrix.Translation((0, 0, -min_z)))
mesh_obj.data.update()
print('[rig] aligned: min_z was', round(min_z, 3), 'bbox z now 0..', round(max(v.co.z for v in mesh_obj.data.vertices), 3))
print('[rig] mesh data bbox x', round(min(v.co.x for v in mesh_obj.data.vertices), 3), round(max(v.co.x for v in mesh_obj.data.vertices), 3),
      'y', round(min(v.co.y for v in mesh_obj.data.vertices), 3), round(max(v.co.y for v in mesh_obj.data.vertices), 3))
print('[rig] mesh world rot', tuple(round(a, 3) for a in mesh_obj.matrix_world.to_euler()), 'loc', tuple(round(a, 3) for a in mesh_obj.matrix_world.translation))
mesh_obj.select_set(False)

# ---------------------------------------------------------------- 骨架（旋转+贴地后的坐标）
# 方向约定与原 20 骨柴犬一致：脊柱/头/吻向前(+X)，四肢向下，卷尾向后上再卷回
BONES = [
    # name,        head,                  tail,                  parent
    ('root',    (0.000,  0.000, 0.000), (0.000,  0.000, 0.120), None),
    ('pelvis',  (-0.520, 0.000, 0.920), (-0.280, 0.000, 0.920), 'root'),
    ('spine',   (-0.280, 0.000, 0.920), (0.050,  0.000, 0.920), 'pelvis'),
    ('chest',   (0.050,  0.000, 0.920), (0.280,  0.000, 0.970), 'spine'),
    ('neck',    (0.280,  0.000, 0.970), (0.500,  0.000, 1.180), 'chest'),
    ('head',    (0.500,  0.000, 1.180), (0.720,  0.000, 1.300), 'neck'),
    ('snout',   (0.720,  0.000, 1.300), (0.940,  0.000, 1.300), 'head'),
    ('tail1',   (-0.520, 0.000, 1.150), (-0.720, 0.000, 1.300), 'pelvis'),
    ('tail2',   (-0.720, 0.000, 1.300), (-0.880, 0.000, 1.400), 'tail1'),
    ('tail3',   (-0.880, 0.000, 1.400), (-0.820, 0.000, 1.530), 'tail2'),
    ('earL',    (0.600, -0.190, 1.580), (0.630, -0.200, 1.735), 'head'),
    ('earR',    (0.600,  0.190, 1.580), (0.630,  0.200, 1.735), 'head'),
    ('flUpper', (0.420, -0.220, 0.820), (0.310, -0.190, 0.500), 'chest'),
    ('flLower', (0.310, -0.190, 0.500), (0.290, -0.200, 0.200), 'flUpper'),
    ('frUpper', (0.420,  0.220, 0.820), (0.310,  0.190, 0.500), 'chest'),
    ('frLower', (0.310,  0.190, 0.500), (0.290,  0.200, 0.200), 'frUpper'),
    ('blUpper', (-0.530, -0.180, 0.750), (-0.620, -0.180, 0.480), 'pelvis'),
    ('blLower', (-0.620, -0.180, 0.480), (-0.780, -0.190, 0.200), 'blUpper'),
    ('brUpper', (-0.530,  0.180, 0.750), (-0.620,  0.180, 0.480), 'pelvis'),
    ('brLower', (-0.620,  0.180, 0.480), (-0.780,  0.190, 0.200), 'brUpper'),
]

arm_data = bpy.data.armatures.new('ShibaMintRig')
arm_obj = bpy.data.objects.new('ShibaMintRig', arm_data)
bpy.context.collection.objects.link(arm_obj)
bpy.context.view_layer.objects.active = arm_obj
arm_obj.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for name, head, tail, parent in BONES:
    eb = arm_data.edit_bones.new(name)
    eb.head = Vector(head)
    eb.tail = Vector(tail)
    if parent:
        eb.parent = arm_data.edit_bones[parent]
        eb.use_connect = False
bpy.ops.object.mode_set(mode='OBJECT')
arm_obj.select_set(False)

# ---------------------------------------------------------------- 程序化分区权重（按位置计算，避免接缝分离顶点权重不一致）
def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def smoothstep(e0, e1, x):
    t = clamp((x - e0) / (e1 - e0)) if e1 != e0 else (1.0 if x >= e1 else 0.0)
    return t * t * (3.0 - 2.0 * t)


def seg_dist(p, a, b):
    ab = b - a
    t = clamp((p - a).dot(ab) / ab.length_squared)
    return (p - (a + ab * t)).length


BONE_MAP = {name: (Vector(head), Vector(tail)) for name, head, tail, _ in BONES}
TAIL_BONES = ['tail1', 'tail2', 'tail3']
EAR_BONES = {'L': 'earL', 'R': 'earR'}


def torso_base(x):
    if x <= -0.42:
        return {'pelvis': 1.0}
    if x <= -0.20:
        t = smoothstep(-0.42, -0.20, x)
        return {'pelvis': 1 - t, 'spine': t}
    if x <= 0.08:
        t = smoothstep(-0.20, 0.08, x)
        return {'spine': 1 - t, 'chest': t}
    return {'chest': 1.0}


def upper_chain(x):
    if x <= 0.42:
        return {'chest': 1.0}
    if x <= 0.62:
        t = smoothstep(0.42, 0.62, x)
        return {'chest': 1 - t, 'neck': t}
    if x <= 0.76:
        t = smoothstep(0.62, 0.76, x)
        return {'neck': 1 - t, 'head': t}
    if x <= 0.84:
        t = smoothstep(0.76, 0.84, x)
        return {'head': 1 - t, 'snout': t}
    return {'snout': 1.0}


def polyline_dist(p, pts):
    return min(seg_dist(p, a, b) for a, b in zip(pts[:-1], pts[1:]))


# 四肢折线（肩→肘/膝→腕/飞节→爪尖），按 3D 距离衰减，整条腿完整跟随
FLEG_PTS = {
    s: [Vector((0.42, s * 0.22, 0.82)), Vector((0.31, s * 0.19, 0.50)),
        Vector((0.29, s * 0.20, 0.20)), Vector((0.40, s * 0.20, 0.02))]
    for s in (-1, 1)
}
BLEG_PTS = {
    s: [Vector((-0.53, s * 0.18, 0.75)), Vector((-0.62, s * 0.18, 0.48)),
        Vector((-0.78, s * 0.19, 0.20)), Vector((-0.70, s * 0.20, 0.02))]
    for s in (-1, 1)
}


def weights_for(co):
    x, y, z = co.x, co.y, co.z
    lat = abs(y)
    w = dict(torso_base(x))

    def blend(part, f):
        if f <= 0:
            return
        for k in list(w):
            w[k] *= (1 - f)
        for k, val in part.items():
            w[k] = w.get(k, 0.0) + val * f

    # 上身（颈/头/吻）：按 x 链，再用 z 门控避免把胸口当前颈
    if x > 0.42:
        zf = smoothstep(0.90, 1.08, z)
        blend(upper_chain(x), zf)

    # 前腿：到腿骨折线的 3D 距离衰减，整条腿从肩到爪完整跟随
    sgn = -1 if y < 0 else 1
    d_f = polyline_dist(co, FLEG_PTS[sgn])
    f = smoothstep(0.15, 0.075, d_f) * smoothstep(0.065, 0.135, lat)
    if f > 0:
        side = 'l' if y < 0 else 'r'
        lower = smoothstep(0.56, 0.42, z)
        blend({f'f{side}Upper': 1 - lower, f'f{side}Lower': lower}, f)

    # 后腿：同样按折线距离衰减
    d_b = polyline_dist(co, BLEG_PTS[sgn])
    f = smoothstep(0.16, 0.085, d_b) * smoothstep(0.05, 0.11, lat)
    if f > 0:
        side = 'l' if y < 0 else 'r'
        lower = smoothstep(0.54, 0.40, z)
        blend({f'b{side}Upper': 1 - lower, f'b{side}Lower': lower}, f)

    # 卷尾：按到三段尾骨的距离做高斯权重，自然沿卷曲过渡
    ft = max(smoothstep(-0.46, -0.56, x) * smoothstep(1.16, 1.28, z),
             smoothstep(-0.62, -0.72, x) * smoothstep(1.02, 1.12, z))
    if ft > 0:
        ds = {b: seg_dist(co, *BONE_MAP[b]) for b in TAIL_BONES}
        if min(ds.values()) < 0.36:
            raw = {b: math.exp(-(d / 0.13) ** 2) for b, d in ds.items()}
            s = sum(raw.values())
            if s > 1e-9:
                blend({b: val / s for b, val in raw.items()}, ft)

    # 双耳：按到耳骨距离
    side = 'L' if y < 0 else 'R'
    d_ear = seg_dist(co, *BONE_MAP[EAR_BONES[side]])
    f = smoothstep(0.17, 0.07, d_ear) * smoothstep(1.48, 1.58, z)
    if f > 0:
        blend({EAR_BONES[side]: 1.0}, f * 0.92)

    # 取前 4 个影响并归一化（glTF 单组 4 权重）
    items = sorted(((k, val) for k, val in w.items() if val > 0.002), key=lambda kv: -kv[1])[:4]
    s = sum(val for _, val in items)
    if s <= 0:
        return {'pelvis': 1.0}
    return {k: val / s for k, val in items}


vg = {name: mesh_obj.vertex_groups.new(name=name) for name, _, _, _ in BONES if name != 'root'}
for vert in mesh_obj.data.vertices:
    for name, val in weights_for(vert.co).items():
        vg[name].add([vert.index], val, 'REPLACE')
mesh_obj.parent = arm_obj
arm_mod = mesh_obj.modifiers.new('ShibaMintSkin', 'ARMATURE')
arm_mod.object = arm_obj
print('[rig] procedural weights assigned')

# 统计无权重顶点
no_weight = sum(1 for v in mesh_obj.data.vertices if not any(g.weight > 0.001 for g in v.groups))
print('[rig] verts without weights:', no_weight, '/', len(mesh_obj.data.vertices))
print('[rig] vertex groups:', len(mesh_obj.vertex_groups), [g.name for g in mesh_obj.vertex_groups][:8])
_sample = [v for v in mesh_obj.data.vertices if -0.75 < v.co.x < -0.55 and 0.1 < v.co.z < 0.4 and v.co.y < -0.1][:2]
for sv in _sample:
    print('[rig] sample vert', tuple(round(c, 3) for c in sv.co), [(mesh_obj.vertex_groups[g.group].name, round(g.weight, 3)) for g in sv.groups])
print('[rig] mesh parent:', mesh_obj.parent.name if mesh_obj.parent else None, 'modifiers:', [m.type for m in mesh_obj.modifiers])

# ---------------------------------------------------------------- 动作剪辑（复用 Tripo 柴犬的动作设计）
bpy.context.scene.render.fps = FPS
arm_obj.animation_data_create()
pose = arm_obj.pose
arm_obj.select_set(True)
bpy.context.view_layer.objects.active = arm_obj
bpy.ops.object.mode_set(mode='POSE')


def reset_pose():
    for pb in pose.bones:
        pb.rotation_mode = 'XYZ'
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)


def key_all(frame):
    for pb in pose.bones:
        pb.keyframe_insert(data_path='rotation_euler', frame=frame)
        pb.keyframe_insert(data_path='location', frame=frame)


def make_action(name, frames, fn):
    act = bpy.data.actions.new(name)
    arm_obj.animation_data.action = act
    reset_pose()
    for f in frames:
        t = f / FPS
        fn(t, f)
        key_all(f)
    fcurves = []
    try:
        fcurves = list(act.fcurves)
    except (AttributeError, RuntimeError):
        pass
    if not fcurves:
        try:
            slot = arm_obj.animation_data.action_slot
            for layer in act.layers:
                for strip in layer.strips:
                    cb = strip.channelbag(slot)
                    if cb:
                        fcurves.extend(cb.fcurves)
        except Exception as exc:
            print('[rig] fcurve lookup skipped:', exc)
    for fc in fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
    print('[rig] action:', name, 'frames=', len(frames), 'fcurves=', len(fcurves))
    return act


def set_rot(name, x=0, y=0, z=0):
    pose.bones[name].rotation_euler = (x, y, z)


def add_rot(name, x=0, y=0, z=0):
    b = pose.bones[name].rotation_euler
    b.x += x; b.y += y; b.z += z


make_action('idle', list(range(0, 49, 4)), lambda t, f: (
    add_rot('tail1', z=math.sin(t * 6.5) * 0.48),
    add_rot('tail2', z=math.sin(t * 6.5 - 0.5) * 0.36),
    add_rot('tail3', z=math.sin(t * 6.5 - 1.0) * 0.26),
    add_rot('chest', y=math.sin(t * 2.1) * 0.018),
    add_rot('earL', x=math.sin(t * 3.2) * 0.05),
    add_rot('earR', x=-math.sin(t * 3.2) * 0.05),
))


def walk_fn(t, f):
    s = math.sin(t * 9.0)
    add_rot('flUpper', y=s * 0.42)
    add_rot('brUpper', y=s * 0.42)
    add_rot('frUpper', y=-s * 0.42)
    add_rot('blUpper', y=-s * 0.42)
    add_rot('flLower', y=max(0, -s) * 0.35)
    add_rot('blLower', y=max(0, s) * 0.35)
    add_rot('tail1', z=math.sin(t * 9.0) * 0.16)
    add_rot('head', y=math.sin(t * 9.0) * 0.03)

make_action('walk', list(range(0, 25, 2)), walk_fn)


def pet_fn(t, f):
    k = math.sin(t / 2.0 * math.pi)
    add_rot('chest', y=k * 0.05)
    add_rot('neck', y=k * 0.18)
    add_rot('head', y=k * 0.13)
    add_rot('earL', x=k * 0.14)
    add_rot('earR', x=-k * 0.14)
    add_rot('tail1', z=math.sin(t * 16) * 0.50)
    add_rot('tail2', z=math.sin(t * 16 - 0.6) * 0.34)

make_action('pet', list(range(0, 25, 2)), pet_fn)


def bow_fn(depth):
    def fn(t, f):
        k = math.sin(t / 2.0 * math.pi)
        add_rot('chest', y=k * depth * 0.25)
        add_rot('neck', y=k * depth * 0.55)
        add_rot('head', y=k * depth * 0.35)
        add_rot('tail1', z=math.sin(t * 7) * 0.18)
    return fn

make_action('eat', list(range(0, 25, 2)), bow_fn(1.0))
make_action('drink', list(range(0, 25, 2)), bow_fn(0.85))


def sit_fn(t, f):
    k = math.sin(t / 2.0 * math.pi)
    add_rot('spine', y=-k * 0.14)
    add_rot('chest', y=k * 0.12)
    add_rot('head', y=-k * 0.06)
    add_rot('blUpper', y=k * 0.75)
    add_rot('brUpper', y=k * 0.75)
    add_rot('blLower', y=-k * 1.35)
    add_rot('brLower', y=-k * 1.35)
    add_rot('flUpper', y=k * 0.04)
    add_rot('frUpper', y=k * 0.04)
    add_rot('tail1', z=math.sin(t * 5) * 0.22)

make_action('sit', list(range(0, 25, 2)), sit_fn)


def handshake_fn(t, f):
    k = math.sin(t / 2.0 * math.pi)
    add_rot('frUpper', y=-k * 0.68)
    add_rot('frLower', y=-k * 0.30)
    add_rot('chest', z=-k * 0.06)
    add_rot('head', y=-k * 0.10)
    add_rot('tail1', z=math.sin(t * 12) * 0.42)

make_action('handshake', list(range(0, 25, 2)), handshake_fn)


def greet_fn(t, f):
    k = math.sin(t / 2.0 * math.pi)
    add_rot('flUpper', y=-k * 0.62)
    add_rot('flLower', y=-k * 0.28)
    add_rot('neck', y=-k * 0.14)
    add_rot('head', z=k * 0.10)
    add_rot('tail1', z=math.sin(t * 14) * 0.50)
    add_rot('tail2', z=math.sin(t * 14 - 0.5) * 0.34)

make_action('greet', list(range(0, 25, 2)), greet_fn)

make_action('shake', list(range(0, 17, 1)), lambda t, f: (
    add_rot('chest', z=math.sin(t * 22) * 0.14),
    add_rot('head', z=math.sin(t * 22 - 0.4) * 0.22),
    add_rot('earL', x=math.sin(t * 22) * 0.28),
    add_rot('earR', x=-math.sin(t * 22) * 0.28),
))

make_action('hoop', list(range(0, 25, 2)), lambda t, f: (
    add_rot('flUpper', y=math.sin(t / 2 * math.pi) * -0.55),
    add_rot('frUpper', y=math.sin(t / 2 * math.pi) * -0.55),
    add_rot('blUpper', y=math.sin(t / 2 * math.pi) * 0.55),
    add_rot('brUpper', y=math.sin(t / 2 * math.pi) * 0.55),
    add_rot('tail1', z=math.sin(t * 10) * 0.25),
))

bpy.ops.object.mode_set(mode='OBJECT')
arm_obj.animation_data.action = bpy.data.actions['idle']
bpy.context.scene.frame_set(0)

# ---------------------------------------------------------------- 导出
bpy.ops.object.select_all(action='DESELECT')
arm_obj.select_set(True)
mesh_obj.select_set(True)
bpy.context.view_layer.objects.active = arm_obj
kwargs = dict(
    filepath=DST,
    export_format='GLB',
    export_yup=True,
    export_apply=False,
    export_skins=True,
    export_animations=True,
    export_frame_range=False,
)
try:
    kwargs['export_animation_mode'] = 'ACTIONS'
    bpy.ops.export_scene.gltf(**kwargs)
except TypeError:
    kwargs.pop('export_animation_mode', None)
    bpy.ops.export_scene.gltf(**kwargs)
print('[rig] exported:', DST, 'actions=', [a.name for a in bpy.data.actions])
