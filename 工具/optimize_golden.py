"""把 Grab3D CC0 金毛犬 rigged GLB 减面到约 30k 三角面，保留 46 骨、5 动作与 PBR 贴图。

用法：blender --background --python 工具/optimize_golden.py -- <输入.glb> <输出.glb> [目标面数]
减面保留 UV/接缝边界，避免高模法线贴图在塌陷后拉伸。
"""
import bpy
import sys

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = argv[0] if len(argv) > 0 else '交付/raw/golden-retriever-rigged.glb'
DST = argv[1] if len(argv) > 1 else 'models/golden_retriever.glb'
TARGET = int(argv[2]) if len(argv) > 2 else 30000

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not meshes:
    raise RuntimeError('GLB 中没有网格对象')
mesh_obj = max(meshes, key=lambda o: len(o.data.polygons))
before = len(mesh_obj.data.polygons)
print('[golden] imported:', mesh_obj.name, 'faces=', before,
      'verts=', len(mesh_obj.data.vertices),
      'vgroups=', len(mesh_obj.vertex_groups),
      'uvs=', [u.name for u in mesh_obj.data.uv_layers],
      'actions=', [a.name for a in bpy.data.actions])

bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = mesh_obj
mesh_obj.select_set(True)

mod = mesh_obj.modifiers.new('DecimateWeb', 'DECIMATE')
mod.decimate_type = 'COLLAPSE'
mod.ratio = min(1.0, TARGET / max(1, before))
mod.use_collapse_triangulate = True
# 保留 UV 与接缝边界，避免法线/反照率贴图撕裂；顶点组权重由 Decimate 自动插值
try:
    mod.delimit = {'UV', 'SEAM', 'MATERIAL'}
except (AttributeError, TypeError):
    pass
bpy.ops.object.modifier_apply(modifier=mod.name)
after = len(mesh_obj.data.polygons)
print('[golden] after decimate: faces=', after, 'verts=', len(mesh_obj.data.vertices),
      'vgroups=', len(mesh_obj.vertex_groups))

# 确保平滑着色，避免 30k 面出现硬棱
for poly in mesh_obj.data.polygons:
    poly.use_smooth = True

armatures = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
print('[golden] armatures=', [(a.name, len(a.data.bones)) for a in armatures],
      'actions=', [a.name for a in bpy.data.actions])

bpy.ops.object.select_all(action='DESELECT')
for obj in bpy.context.scene.objects:
    obj.select_set(True)
if armatures:
    bpy.context.view_layer.objects.active = armatures[0]
else:
    bpy.context.view_layer.objects.active = mesh_obj

kwargs = dict(
    filepath=DST,
    export_format='GLB',
    export_yup=True,
    export_apply=False,
    export_skins=True,
    export_animations=True,
    export_frame_range=False,
    export_image_format='JPEG',
    export_jpeg_quality=88,
)
try:
    kwargs['export_animation_mode'] = 'ACTIONS'
    bpy.ops.export_scene.gltf(**kwargs)
except TypeError:
    kwargs.pop('export_animation_mode', None)
    bpy.ops.export_scene.gltf(**kwargs)
print('[golden] exported:', DST)
