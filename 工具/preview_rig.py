"""渲染带骨骼 GLB 的指定动作帧，用于检查蒙皮与动作姿态。
用法：blender --background --python 工具/preview_rig.py -- <glb> <前缀> [action:frame ...]
"""
import bpy
import sys
import os
import math
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = argv[0] if len(argv) > 0 else os.path.join(ROOT, 'models/shiba_mint_rigged.glb')
PREFIX = os.path.join(ROOT, argv[1] if len(argv) > 1 else '诊断/mintrig')
SPECS = argv[2:] if len(argv) > 2 else ['idle:0', 'walk:6', 'sit:12', 'pet:12', 'handshake:12', 'greet:12']
if not os.path.isabs(SRC):
    SRC = os.path.join(ROOT, SRC)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
mesh_obj = max([o for o in bpy.context.scene.objects if o.type == 'MESH'], key=lambda o: len(o.data.polygons))
bb = [mesh_obj.matrix_world @ Vector(c) for c in mesh_obj.bound_box]
center = Vector((0, 0, 0.9))

world = bpy.data.worlds.new('W')
bpy.context.scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0.5, 0.55, 0.62, 1)
world.node_tree.nodes['Background'].inputs[1].default_value = 0.85

def add_sun(name, rot, energy):
    d = bpy.data.lights.new(name, 'SUN'); d.energy = energy
    o = bpy.data.objects.new(name, d); o.rotation_euler = rot
    bpy.context.collection.objects.link(o)

add_sun('key', (math.radians(50), 0, math.radians(35)), 3.2)
add_sun('fill', (math.radians(65), 0, math.radians(-120)), 1.1)

scene = bpy.context.scene
try:
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
except Exception:
    scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 640
scene.render.resolution_y = 640

cam_data = bpy.data.cameras.new('Cam')
cam = bpy.data.objects.new('Cam', cam_data)
bpy.context.collection.objects.link(cam)
scene.camera = cam
cam_data.lens = 55
cam.location = Vector((2.6, -2.8, 1.5))
cam.rotation_euler = (center - cam.location).to_track_quat('-Z', 'Y').to_euler()

actions = {a.name: a for a in bpy.data.actions}
print('[pv] actions:', list(actions.keys()))
arm.animation_data_create()
for spec in SPECS:
    name, fr = spec.split(':')
    fr = int(fr)
    act = next((a for k, a in actions.items() if k == name or k.endswith('|' + name) or k.endswith('_' + name)), None)
    if not act:
        print('[pv] missing action', name); continue
    arm.animation_data.action = act
    try:
        slot = next((s for s in act.slots if s.target_id_type == 'OBJECT'), None)
        if slot:
            arm.animation_data.action_slot = slot
    except Exception:
        pass
    scene.frame_set(fr)
    bpy.context.view_layer.update()
    scene.render.filepath = f'{PREFIX}-{name}-{fr}.png'
    bpy.ops.render.render(write_still=True)
    print('[pv] wrote', scene.render.filepath)
