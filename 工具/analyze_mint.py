"""分析 Mint 柴犬网格的解剖位置（Blender 坐标：-Y 为前方，+Z 为高度），输出绑骨参考点。
用法：blender --background --python 工具/analyze_mint.py -- <输入.glb>
"""
import bpy
import sys
import os
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = argv[0] if len(argv) > 0 else os.path.join(ROOT, '交付/raw/shiba_mint.glb')
if not os.path.isabs(SRC):
    SRC = os.path.join(ROOT, SRC)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
obj = max([o for o in bpy.context.scene.objects if o.type == 'MESH'], key=lambda o: len(o.data.polygons))
verts = [obj.matrix_world @ v.co for v in obj.data.vertices]

ys = [v.y for v in verts]; zs = [v.z for v in verts]; xs = [v.x for v in verts]
print('[an] n=', len(verts), 'x', round(min(xs), 3), round(max(xs), 3), 'y', round(min(ys), 3), round(max(ys), 3), 'z', round(min(zs), 3), round(max(zs), 3))

# 1) 脚底：z 最低 10% 的顶点，按 y 分成前/后两簇，再按 x 分左右
zmin = min(zs); zmax = max(zs); h = zmax - zmin
paws = [v for v in verts if v.z < zmin + h * 0.10]
print('[an] paws n=', len(paws))
# 简单 1D k-means on y (k=2)
cy = [min(p.y for p in paws) + 0.02, max(p.y for p in paws) - 0.02]
for _ in range(20):
    groups = [[], []]
    for p in paws:
        groups[0 if abs(p.y - cy[0]) < abs(p.y - cy[1]) else 1].append(p)
    cy = [sum(p.y for p in g) / max(1, len(g)) for g in groups]
for gi, g in enumerate(groups):
    left = [p for p in g if p.x < 0]; right = [p for p in g if p.x >= 0]
    print('[an] paw cluster', gi, 'y=', round(cy[gi], 3), 'n=', len(g),
          'x<0 n=', len(left), 'xmean', round(sum(p.x for p in left) / max(1, len(left)), 3),
          'x>0 n=', len(right), 'xmean', round(sum(p.x for p in right) / max(1, len(right)), 3),
          'zmean', round(sum(p.z for p in g) / len(g), 3))

# 2) 按高度/前后切片：每 0.1 的 y 区间内，x 半宽与 z 范围
print('[an] y slices (y, n, xmin, xmax, zmin, zmax)')
y0, y1 = min(ys), max(ys)
step = 0.1
y = y0
while y < y1:
    sl = [v for v in verts if y <= v.y < y + step]
    if sl:
        print('   ', round(y, 2), len(sl), round(min(v.x for v in sl), 3), round(max(v.x for v in sl), 3),
              round(min(v.z for v in sl), 3), round(max(v.z for v in sl), 3))
    y += step

# 3) 高度切片
print('[an] z slices (z, n, ymin, ymax, xmin, xmax)')
z = zmin
while z < zmax:
    sl = [v for v in verts if z <= v.z < z + step]
    if sl:
        print('   ', round(z, 2), len(sl), round(min(v.y for v in sl), 3), round(max(v.y for v in sl), 3),
              round(min(v.x for v in sl), 3), round(max(v.x for v in sl), 3))
    z += step

# 4) 耳尖：最高 4%
ears = [v for v in verts if v.z > zmax - h * 0.05]
print('[an] top 5%: n=', len(ears), 'y', round(min(p.y for p in ears), 3), round(max(p.y for p in ears), 3),
      'x', round(min(p.x for p in ears), 3), round(max(p.x for p in ears), 3))
for sgn, name in ((0, 'x<0'), (1, 'x>=0')):
    g = [p for p in ears if (p.x < 0) == (sgn == 0)]
    if g:
        print('    ear', name, 'n=', len(g), 'mean x', round(sum(p.x for p in g) / len(g), 3),
              'mean y', round(sum(p.y for p in g) / len(g), 3), 'top z', round(max(p.z for p in g), 3))

# 5) 卷尾：最后 25% 的 y 区间
tail = [v for v in verts if v.y > y0 + (y1 - y0) * 0.78]
print('[an] tail region y>', round(y0 + (y1 - y0) * 0.78, 3), 'n=', len(tail),
      'x', round(min(p.x for p in tail), 3), round(max(p.x for p in tail), 3),
      'z', round(min(p.z for p in tail), 3), round(max(p.z for p in tail), 3))

# 6) 头部：最前 18% 的 y 区间
head = [v for v in verts if v.y < y0 + (y1 - y0) * 0.18]
print('[an] head region n=', len(head), 'x', round(min(p.x for p in head), 3), round(max(p.x for p in head), 3),
      'z', round(min(p.z for p in head), 3), round(max(p.z for p in head), 3))

# 7) 四足离地间隙：z 在最低点以上 0.02~0.30 之间，按 x 正负、y 前后分腿，输出腿中心
print('[an] legs (quarter split)')
for fy, fname in ((0.35, 'front'), (0.65, 'rear')):
    for sx, sname in ((0, 'L(x<0)'), (1, 'R(x>=0)')):
        g = [v for v in verts if v.z < zmin + h * 0.42 and v.z > zmin + 0.02
             and (v.y < y0 + (y1 - y0) * fy if fname == 'front' else v.y >= y0 + (y1 - y0) * fy)
             and ((v.x < 0) == (sx == 0))]
        if g:
            print('   ', fname, sname, 'n=', len(g), 'x mean', round(sum(p.x for p in g) / len(g), 3),
                  'y mean', round(sum(p.y for p in g) / len(g), 3),
                  'y range', round(min(p.y for p in g), 3), round(max(p.y for p in g), 3),
                  'x range', round(min(p.x for p in g), 3), round(max(p.x for p in g), 3))

# 8) 旋转到「头朝 +X」坐标系后，四肢中心线：每 z 0.1 切片，左右腿 x' 均值
print('[an] leg centerlines in head+X frame (xprime=-y, yprime=x, z)')
def leg_slice(xlo, xhi, label):
    z = zmin + 0.02
    while z < zmin + h * 0.60:
        g = [v for v in verts if z <= v.z < z + 0.1 and xlo < -v.y < xhi and 0.06 < abs(v.x) < 0.32]
        if g:
            L = [p for p in g if p.x < 0]; R = [p for p in g if p.x >= 0]
            def avg(ps, f): return round(sum(f(p) for p in ps) / len(ps), 3) if ps else None
            print('   ', label, 'z', round(z, 2), 'n', len(g),
                  'L(xp,yp)', (avg(L, lambda p: -p.y), avg(L, lambda p: p.x)),
                  'R(xp,yp)', (avg(R, lambda p: -p.y), avg(R, lambda p: p.x)))
        z += 0.1
leg_slice(0.20, 0.75, 'front')
leg_slice(-0.95, -0.20, 'rear')

# 9) 躯干背线/腹线（按 x' 切片，取中线附近 |y'|<0.12 的 z 范围）
print('[an] torso midline (xprime, zmin, zmax)')
x = -0.95
while x < 0.95:
    g = [v for v in verts if x <= -v.y < x + 0.1 and abs(v.x) < 0.12]
    if g:
        print('   ', round(x, 2), round(min(p.z for p in g), 3), round(max(p.z for p in g), 3), 'n', len(g))
    x += 0.1
