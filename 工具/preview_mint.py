"""渲染 Mint 柴犬 GLB 的多视角预览，用于检查站姿/朝向/贴图效果。
用法：blender --background --python 工具/preview_mint.py -- <输入.glb> <输出前缀>
"""
import bpy
import sys
import os
import math
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = argv[0] if len(argv) > 0 else os.path.join(ROOT, '交付/raw/shiba_mint.glb')
PREFIX = os.path.join(ROOT, argv[1] if len(argv) > 1 else '诊断/mint')
if not os.path.isabs(SRC):
    SRC = os.path.join(ROOT, SRC)
print('[preview] cwd', os.getcwd(), 'src', SRC, 'prefix', PREFIX)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)

meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
obj = max(meshes, key=lambda o: len(o.data.polygons))
bb = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
center = (mn + mx) * 0.5
size = mx - mn
print('[preview] bbox min', tuple(round(v, 3) for v in mn), 'max', tuple(round(v, 3) for v in mx))
print('[preview] size', tuple(round(v, 3) for v in size))

# 灯光
world = bpy.data.worlds.new('W')
bpy.context.scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.6, 0.68, 1)
world.node_tree.nodes['Background'].inputs[1].default_value = 0.9

def add_sun(name, rot, energy):
    d = bpy.data.lights.new(name, 'SUN')
    d.energy = energy
    o = bpy.data.objects.new(name, d)
    o.rotation_euler = rot
    bpy.context.collection.objects.link(o)

add_sun('key', (math.radians(52), 0, math.radians(35)), 3.2)
add_sun('fill', (math.radians(65), 0, math.radians(-120)), 1.1)

scene = bpy.context.scene
try:
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
except Exception:
    scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 720
scene.render.resolution_y = 720
scene.render.film_transparent = False

cam_data = bpy.data.cameras.new('Cam')
cam = bpy.data.objects.new('Cam', cam_data)
bpy.context.collection.objects.link(cam)
scene.camera = cam
cam_data.lens = 60

def look_at(obj_cam, target):
    direction = target - obj_cam.location
    obj_cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

views = {
    'front': Vector((0, -3.0, 0.15)),
    'side': Vector((3.0, 0.0, 0.15)),
    'threequarter': Vector((2.1, -2.2, 0.75)),
    'top': Vector((0.01, 0.0, 3.2)),
}
for name, pos in views.items():
    cam.location = pos
    look_at(cam, center + Vector((0, 0, 0.02)))
    scene.render.filepath = f'{PREFIX}-{name}.png'
    bpy.ops.render.render(write_still=True)
    print('[preview] wrote', scene.render.filepath)
