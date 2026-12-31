"""为 Mint 柴犬生成毛流微法线并叠加到原 normal 贴图（提升表面毛发质感）。

用法：blender --background --python 工具/normal_mint.py -- <输入.glb> <输出.glb> [强度]
原理：diffuse 贴图上的毛流明暗变化 → 高斯平滑 → Sobel 梯度 → 法线，
      与原 normal 贴图向量相加归一化后重新导出 GLB。
"""
import bpy
import os
import sys
import math
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = argv[0] if len(argv) > 0 else os.path.join(ROOT, 'models/shiba_mint_rigged.glb')
DST = argv[1] if len(argv) > 1 else os.path.join(ROOT, 'models/shiba_mint_rigged.glb')
STRENGTH = float(argv[2]) if len(argv) > 2 else 2.4
if not os.path.isabs(SRC):
    SRC = os.path.join(ROOT, SRC)
if not os.path.isabs(DST):
    DST = os.path.join(ROOT, DST)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
mesh_obj = max([o for o in bpy.context.scene.objects if o.type == 'MESH'], key=lambda o: len(o.data.polygons))
mat = mesh_obj.material_slots[0].material
nodes = mat.node_tree.nodes
diff_img = norm_img = norm_node = None
for node in nodes:
    if node.type == 'TEX_IMAGE' and node.image:
        nm = (node.image.name or '').lower()
        if 'diffuse' in nm or 'basecolor' in nm:
            diff_img = node.image
        elif 'normal' in nm:
            norm_img = node.image
            norm_node = node
print('[nrm] diffuse', diff_img.name if diff_img else None, 'normal', norm_img.name if norm_img else None, norm_img.size[:] if norm_img else None)
if not diff_img or not norm_img:
    raise RuntimeError('未找到 diffuse/normal 贴图')

W, H = diff_img.size
buf = np.empty(W * H * 4, dtype=np.float32)
diff_img.pixels.foreach_get(buf)
diff = buf.reshape(H, W, 4)[:, :, :3].copy()  # 行 0 = 底部

# 亮度 → 高斯平滑（分离卷积）
lum = diff[:, :, 0] * 0.299 + diff[:, :, 1] * 0.587 + diff[:, :, 2] * 0.114
lum = lum.astype(np.float32)


def gaussian_blur(a, sigma=1.6, radius=3):
    xs = np.arange(-radius, radius + 1, dtype=np.float32)
    k = np.exp(-(xs ** 2) / (2 * sigma ** 2))
    k /= k.sum()
    pad = np.pad(a, ((0, 0), (radius, radius)), mode='edge')
    out = np.zeros_like(a)
    for i, w in enumerate(k):
        out += w * pad[:, i:i + a.shape[1]]
    pad = np.pad(out, ((radius, radius), (0, 0)), mode='edge')
    out2 = np.zeros_like(a)
    for i, w in enumerate(k):
        out2 += w * pad[i:i + a.shape[0], :]
    return out2


hmap = gaussian_blur(lum, 1.5, 3)
# 局部对比归一化，避免贴图明暗大块影响
gx = np.zeros_like(hmap)
gy = np.zeros_like(hmap)
gx[:, 1:-1] = (hmap[:, 2:] - hmap[:, :-2]) * 0.5 * STRENGTH
gy[1:-1, :] = (hmap[2:, :] - hmap[:-2, :]) * 0.5 * STRENGTH
# 裁掉接缝处的极端梯度
gx = np.clip(gx, -0.8, 0.8)
gy = np.clip(gy, -0.8, 0.8)

# 原法线解码（OpenGL 约定 Y+ 向上）
nbuf = np.empty(W * H * 4, dtype=np.float32)
norm_img.pixels.foreach_get(nbuf)
base = nbuf.reshape(H, W, 4)[:, :, :3] * 2.0 - 1.0
nx = base[:, :, 0] - gx
ny = base[:, :, 1] - gy
nz = base[:, :, 2]
ln = np.sqrt(nx * nx + ny * ny + nz * nz)
ln[ln < 1e-5] = 1.0
nx /= ln; ny /= ln; nz /= ln
out = np.empty((H, W, 4), dtype=np.float32)
out[:, :, 0] = nx * 0.5 + 0.5
out[:, :, 1] = ny * 0.5 + 0.5
out[:, :, 2] = nz * 0.5 + 0.5
out[:, :, 3] = 1.0

new_img = bpy.data.images.new('normal_detail', width=W, height=H, alpha=False)
new_img.colorspace_settings.name = 'Non-Color'
new_img.pixels.foreach_set(out.reshape(-1))
tmp = os.path.join(ROOT, '交付/raw/shiba_mint_normal_detail.jpg')
new_img.filepath_raw = tmp
new_img.file_format = 'JPEG'
new_img.save()
# 重新加载为文件贴图（保证导出器拿到 JPEG 数据）
loaded = bpy.data.images.load(tmp)
loaded.colorspace_settings.name = 'Non-Color'
norm_node.image = loaded
print('[nrm] wrote detail normal ->', tmp, 'strength', STRENGTH)

# 导出（保留骨架与动作）
bpy.ops.object.select_all(action='DESELECT')
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
arm.select_set(True)
mesh_obj.select_set(True)
bpy.context.view_layer.objects.active = arm
kwargs = dict(
    filepath=DST, export_format='GLB', export_yup=True, export_apply=False,
    export_skins=True, export_animations=True, export_frame_range=False,
    export_image_format='AUTO',
)
try:
    kwargs['export_animation_mode'] = 'ACTIONS'
    bpy.ops.export_scene.gltf(**kwargs)
except TypeError:
    kwargs.pop('export_animation_mode', None)
    bpy.ops.export_scene.gltf(**kwargs)
print('[nrm] exported:', DST)
