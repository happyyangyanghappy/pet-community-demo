"""为 Tripo 静态柴犬 GLB 生成四足骨架、分区蒙皮与动作剪辑，导出带骨骼 GLB。

用法：blender --background --python 工具/rig_shiba.py -- <输入.glb> <输出.glb>
坐标约定：输入 GLB 为 Y-up、头朝 +X；导入 Blender 后为 Z-up，
Blender(x, y, z) = 原始(x, -z, y)，导出回 glTF 时自动逆变换。
"""
import bpy
import math
import sys
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = argv[0] if len(argv) > 0 else 'models/shiba_tripo.glb'
DST = argv[1] if len(argv) > 1 else 'models/shiba_tripo_rigged.glb'
DECIMATE_RATIO = float(argv[2]) if len(argv) > 2 else 0.12
FPS = 24


def orig_to_bl(v):
    """原始 GLB (Y-up) → Blender (Z-up)"""
    return Vector((v[0], -v[2], v[1]))


def clamp(x, a=0.0, b=1.0):
    return max(a, min(b, x))


def smoothstep(e0, e1, x):
    """e0→e1 线性平滑，支持 e0 > e1（反向渐变）"""
    t = clamp((x - e0) / (e1 - e0)) if e1 != e0 else (1.0 if x >= e1 else 0.0)
    return t * t * (3.0 - 2.0 * t)


# ---------------------------------------------------------------- 导入与降面
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not meshes:
    raise RuntimeError('GLB 中没有网格对象')
mesh_obj = max(meshes, key=lambda o: len(o.data.polygons))
print('[rig] imported mesh:', mesh_obj.name, 'verts=', len(mesh_obj.data.vertices), 'faces=', len(mesh_obj.data.polygons))

bpy.context.view_layer.objects.active = mesh_obj
mesh_obj.select_set(True)
if DECIMATE_RATIO < 0.99:
    mod = mesh_obj.modifiers.new('DecimateForRig', 'DECIMATE')
    mod.ratio = DECIMATE_RATIO
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)
print('[rig] after decimate: verts=', len(mesh_obj.data.vertices), 'faces=', len(mesh_obj.data.polygons))
mesh_obj.select_set(False)

# ---------------------------------------------------------------- 骨架定义（原始 GLB 坐标）
BONES = [
    # name,        head(orig),              tail(orig),              parent
    ('root',    (0.000, 0.000,  0.000), (0.000, 0.120,  0.000), None),
    ('pelvis',  (-0.270, 0.330, -0.010), (-0.100, 0.350,  0.000), 'root'),
    ('spine',   (-0.100, 0.350,  0.000), (0.100, 0.350,  0.000), 'pelvis'),
    ('chest',   (0.100, 0.350,  0.000), (0.220, 0.420, -0.010), 'spine'),
    ('neck',    (0.220, 0.420, -0.010), (0.310, 0.470, -0.020), 'chest'),
    ('head',    (0.310, 0.470, -0.020), (0.430, 0.470, -0.030), 'neck'),
    ('snout',   (0.430, 0.470, -0.030), (0.500, 0.470, -0.035), 'head'),
    ('tail1',   (-0.380, 0.400, -0.020), (-0.450, 0.450, -0.030), 'pelvis'),
    ('tail2',   (-0.450, 0.450, -0.030), (-0.480, 0.510, -0.030), 'tail1'),
    ('tail3',   (-0.480, 0.510, -0.030), (-0.450, 0.545, -0.030), 'tail2'),
    ('earL',    (0.320, 0.550,  0.040), (0.330, 0.630,  0.050), 'head'),
    ('earR',    (0.310, 0.550, -0.060), (0.320, 0.630, -0.070), 'head'),
    ('flUpper', (0.170, 0.280,  0.070), (0.180, 0.160,  0.073), 'chest'),
    ('flLower', (0.180, 0.160,  0.073), (0.190, 0.020,  0.073), 'flUpper'),
    ('frUpper', (0.160, 0.280, -0.070), (0.170, 0.160, -0.073), 'chest'),
    ('frLower', (0.170, 0.160, -0.073), (0.180, 0.020, -0.073), 'frUpper'),
    ('blUpper', (-0.300, 0.280,  0.080), (-0.320, 0.160,  0.083), 'pelvis'),
    ('blLower', (-0.320, 0.160,  0.083), (-0.340, 0.020,  0.083), 'blUpper'),
    ('brUpper', (-0.310, 0.280, -0.080), (-0.340, 0.160, -0.081), 'pelvis'),
    ('brLower', (-0.340, 0.160, -0.081), (-0.350, 0.020, -0.081), 'brUpper'),
]

arm_data = bpy.data.armatures.new('ShibaRig')
arm_obj = bpy.data.objects.new('ShibaRig', arm_data)
bpy.context.collection.objects.link(arm_obj)
bpy.context.view_layer.objects.active = arm_obj
arm_obj.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')

for name, head_o, tail_o, parent in BONES:
    eb = arm_data.edit_bones.new(name)
    eb.head = orig_to_bl(head_o)
    eb.tail = orig_to_bl(tail_o)
    if parent:
        eb.parent = arm_data.edit_bones[parent]
        eb.use_connect = False

bpy.ops.object.mode_set(mode='OBJECT')
arm_obj.select_set(False)

# ---------------------------------------------------------------- 分区解析权重
mesh_obj.parent = arm_obj
arm_mod = mesh_obj.modifiers.new('ShibaSkin', 'ARMATURE')
arm_mod.object = arm_obj

vg = {name: mesh_obj.vertex_groups.new(name=name) for name, _, _, _ in BONES if name != 'root'}


def torso_weights(x):
    """沿体轴的基础权重；颈胸过渡加宽，避免低头时交界拉伸"""
    if x <= -0.20:
        return {'pelvis': 1.0}
    if x <= 0.00:
        t = smoothstep(-0.20, 0.00, x)
        return {'pelvis': 1 - t, 'spine': t}
    if x <= 0.18:
        t = smoothstep(0.00, 0.18, x)
        return {'spine': 1 - t, 'chest': t}
    if x <= 0.30:
        t = smoothstep(0.18, 0.30, x)
        return {'chest': 1 - t, 'neck': t}
    if x <= 0.42:
        t = smoothstep(0.30, 0.42, x)
        return {'neck': 1 - t, 'head': t}
    t = smoothstep(0.42, 0.50, x)
    return {'head': 1 - t, 'snout': t}


def weights_for(v):
    x = v.x
    lat = -v.y      # 原始 Z：正=左，负=右
    h = v.z         # 原始 Y：高度
    w = torso_weights(x)

    def blend(part, f):
        if f <= 0:
            return
        for k in list(w):
            w[k] *= (1 - f)
        for k, val in part.items():
            w[k] = w.get(k, 0.0) + val * f

    # 四肢：低处且偏离中线，按前后左右分四条腿
    if h < 0.27 and abs(lat) > 0.028:
        is_front = x > -0.02
        is_left = lat > 0
        if is_front and -0.02 < x < 0.30:
            up, lo = ('flUpper', 'flLower') if is_left else ('frUpper', 'frLower')
            xmask = smoothstep(-0.02, 0.06, x) * smoothstep(0.30, 0.24, x)
        elif not is_front and -0.45 < x < -0.16:
            up, lo = ('blUpper', 'blLower') if is_left else ('brUpper', 'brLower')
            xmask = smoothstep(-0.45, -0.38, x) * smoothstep(-0.16, -0.23, x)
        else:
            xmask = 0.0
        f = xmask * smoothstep(0.27, 0.19, h) * smoothstep(0.028, 0.055, abs(lat))
        if f > 0:
            lower_share = smoothstep(0.20, 0.10, h)
            blend({up: 1 - lower_share, lo: lower_share}, f)

    # 卷尾：后方高位
    if x < -0.33 and h > 0.30:
        f = smoothstep(-0.33, -0.40, x) * smoothstep(0.30, 0.38, h)
        if f > 0:
            t = clamp((h - 0.38) / 0.16)
            if t < 0.5:
                k = t * 2
                part = {'tail1': 1 - k, 'tail2': k}
            else:
                k = (t - 0.5) * 2
                part = {'tail2': 1 - k, 'tail3': k}
            blend(part, f)

    # 双耳：收窄范围，避免连带拉扯脸颊
    if h > 0.55 and 0.22 < x < 0.42:
        f = smoothstep(0.55, 0.60, h) * smoothstep(0.22, 0.26, x) * smoothstep(0.42, 0.38, x)
        if f > 0:
            blend({('earL' if lat > 0 else 'earR'): 1.0}, f * 0.55)

    s = sum(w.values())
    if s <= 0:
        return {'pelvis': 1.0}
    return {k: val / s for k, val in w.items() if val / s > 0.002}


for vert in mesh_obj.data.vertices:
    for name, val in weights_for(vert.co).items():
        vg[name].add([vert.index], val, 'REPLACE')
print('[rig] vertex groups assigned')

# ---------------------------------------------------------------- 动作剪辑
bpy.context.scene.render.fps = FPS
arm_obj.animation_data_create()
pose = arm_obj.pose
BONE_NAMES = [b[0] for b in BONES]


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
    # 兼容 Blender 4.x legacy fcurves 与 5.x layered actions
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


# idle：呼吸 + 摇尾 + 偶尔耳朵轻抖
make_action('idle', list(range(0, 49, 4)), lambda t, f: (
    add_rot('tail1', z=math.sin(t * 6.5) * 0.48),
    add_rot('tail2', z=math.sin(t * 6.5 - 0.5) * 0.36),
    add_rot('tail3', z=math.sin(t * 6.5 - 1.0) * 0.26),
    add_rot('chest', y=math.sin(t * 2.1) * 0.018),
    add_rot('earL', x=math.sin(t * 3.2) * 0.05),
    add_rot('earR', x=-math.sin(t * 3.2) * 0.05),
))

# walk：四足对角小跑 + 尾巴摆动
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

# pet：低头受摸 + 耳朵后贴 + 快摇尾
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

# eat / drink：俯身低头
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

# sit：后腿折起、骨盆下压（游戏刚体层负责整体下沉，这里做腿部折叠）
def sit_fn(t, f):
    k = math.sin(t / 2.0 * math.pi)
    add_rot('spine', y=-k * 0.14)
    add_rot('chest', y=k * 0.12)
    add_rot('head', y=-k * 0.06)
    # 后腿明显向前折起、小腿回折，前腿保持直立（游戏刚体层配合骨盆下沉）
    add_rot('blUpper', y=k * 0.75)
    add_rot('brUpper', y=k * 0.75)
    add_rot('blLower', y=-k * 1.35)
    add_rot('brLower', y=-k * 1.35)
    add_rot('flUpper', y=k * 0.04)
    add_rot('frUpper', y=k * 0.04)
    add_rot('tail1', z=math.sin(t * 5) * 0.22)

make_action('sit', list(range(0, 25, 2)), sit_fn)

# handshake：抬右前爪
def handshake_fn(t, f):
    k = math.sin(t / 2.0 * math.pi)
    add_rot('frUpper', y=-k * 1.20)
    add_rot('frLower', y=-k * 0.45)
    add_rot('chest', z=-k * 0.06)
    add_rot('head', y=-k * 0.10)
    add_rot('tail1', z=math.sin(t * 12) * 0.42)

make_action('handshake', list(range(0, 25, 2)), handshake_fn)

# greet：抬头 + 抬左前爪 + 摇尾
def greet_fn(t, f):
    k = math.sin(t / 2.0 * math.pi)
    add_rot('flUpper', y=-k * 1.05)
    add_rot('flLower', y=-k * 0.40)
    add_rot('neck', y=-k * 0.14)
    add_rot('head', z=k * 0.10)
    add_rot('tail1', z=math.sin(t * 14) * 0.50)
    add_rot('tail2', z=math.sin(t * 14 - 0.5) * 0.34)

make_action('greet', list(range(0, 25, 2)), greet_fn)

# shake：快速甩水
make_action('shake', list(range(0, 17, 1)), lambda t, f: (
    add_rot('chest', z=math.sin(t * 22) * 0.14),
    add_rot('head', z=math.sin(t * 22 - 0.4) * 0.22),
    add_rot('earL', x=math.sin(t * 22) * 0.28),
    add_rot('earR', x=-math.sin(t * 22) * 0.28),
))

# hoop：空中收腿
make_action('hoop', list(range(0, 25, 2)), lambda t, f: (
    add_rot('flUpper', y=math.sin(t / 2 * math.pi) * -0.55),
    add_rot('frUpper', y=math.sin(t / 2 * math.pi) * -0.55),
    add_rot('blUpper', y=math.sin(t / 2 * math.pi) * 0.55),
    add_rot('brUpper', y=math.sin(t / 2 * math.pi) * 0.55),
    add_rot('tail1', z=math.sin(t * 10) * 0.25),
))

# 重置到 idle 姿态便于导出默认状态
arm_obj.animation_data.action = bpy.data.actions['idle']
bpy.context.scene.frame_set(0)

# ---------------------------------------------------------------- 导出 GLB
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
