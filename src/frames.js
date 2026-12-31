import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { dataUrlToCanvas } from './wallphotos.js';

// 照片墙布局：
// - 后墙（窗与门之间）：只留一只加长横幅大相框；坐标 x/y 为后墙世界坐标
// - 左墙：六幅按艺术展散点式（salon hang）悬挂——画幅大小错落、上下错位、间距拉开，
//   不再排成整齐网格；坐标 x 为沿左墙的世界 z（z 越大越靠近观察者左侧），y 为高度
// - 所有相框的照片区（扣掉框条、内衬和卡纸后）严格为 16:9 横版或 9:16 竖版，
//   与手机照片比例一致，上传后不会再被裁切；w/h 为外框尺寸，mat 为卡纸留白宽度
//   （外框 h 按 h = k + (w - k) / aspect 计算，k = 2 × (框条 + 内衬 + 卡纸)）
const ASPECT_L = 16 / 9;  // 横版照片区比例
const ASPECT_P = 9 / 16;  // 竖版照片区比例
export const FRAME_LAYOUT = [
  // 后墙大框：外框 2.60×1.656，照片区 2.158×1.214（16:9），左右各留约 0.23m 避开窗帘与门套
  { id: 'big', label: '后墙大相框', wall: 'back', x: 1.82, y: 2.60, w: 2.60, h: 1.6559, mat: 0.14, bar: 0.07, barDepth: 0.085, wood: 'woodDark', span: 2, aspect: ASPECT_L },
  // 左墙中心组：主框（16:9）偏上，横幅（16:9）在下方并错开
  { id: 'hero', label: '主相框', wall: 'left', x: 0.10, y: 3.24, w: 1.76, h: 1.1309, mat: 0.10, bar: 0.05, wood: 'woodDark', aspect: ASPECT_L },
  { id: 'wide', label: '横幅', wall: 'left', x: -0.26, y: 1.98, w: 1.32, h: 0.8834, mat: 0.10, bar: 0.05, wood: 'wood', aspect: ASPECT_L },
  // 左墙屏幕左侧一组：整体挂得略高；竖幅 9:16，下方配一只小横框 16:9
  { id: 'portraitL', label: '左竖幅', wall: 'left', x: 1.92, y: 3.28, w: 0.86, h: 1.2940, mat: 0.09, bar: 0.05, wood: 'wood', aspect: ASPECT_P },
  { id: 'squareL', label: '左小横框', wall: 'left', x: 1.62, y: 2.02, w: 0.98, h: 0.6790, mat: 0.085, bar: 0.05, wood: 'woodDark', aspect: ASPECT_L },
  // 左墙屏幕右侧一组：整体略低；竖幅与小竖框均为 9:16
  { id: 'portraitR', label: '右竖幅', wall: 'left', x: -1.74, y: 3.20, w: 0.82, h: 1.2229, mat: 0.09, bar: 0.05, wood: 'woodDark', aspect: ASPECT_P },
  { id: 'squareR', label: '右小竖框', wall: 'left', x: -2.04, y: 1.86, w: 0.70, h: 1.0173, mat: 0.085, bar: 0.05, wood: 'wood', aspect: ASPECT_P },
];

const BAR = 0.045;         // 木框边宽默认值
const BAR_DEPTH = 0.06;    // 木框凸出墙面厚度默认值
const LIP = 0.011;         // 木框与卡纸之间的深色内衬
const WALL_FACE_Z = -6.224; // 后墙内表面（墙板中心 z=-6.4，厚 0.35）
const WALL_FACE_X = -6.224; // 左墙内表面（墙板中心 x=-6.4，厚 0.35）
const MAT_Z = 0.031;
const PHOTO_Z = 0.0335;

// 相框可拖动范围（墙面坐标）：避免拖出墙外，或压到后墙的窗洞、门套
const MOVE_HALF_Z = 6.2;    // 左墙沿墙方向可用半宽（房间半宽 6.5，两端各留 0.3 余量）
const MOVE_Y_MIN = 0.22;    // 踢脚线上沿
const MOVE_Y_MAX = 4.33;    // 顶角线下沿
const BACK_X_MIN = 0.34;    // 窗帘右缘再留一点缝
const BACK_X_MAX = 3.30;    // 门套左缘再留一点缝
// 相框尺寸（相对默认外框尺寸的等比倍率）：整体等比缩放，照片区始终保持 16:9 / 9:16
const MIN_SCALE = 0.5;
const MAX_SCALE = 1.6;
const SCALE_STEP = 0.05;
// 供拖拽交互做射线与墙面求交（与相框所在墙面一致）
export const FRAME_WALL_PLANE = { left: WALL_FACE_X, back: WALL_FACE_Z };

// 空白相框占位图：暖色相纸底 + 虚线取景框 + 居中「＋」，远看也能认出是可上传的空位
function placeholderTexture(aspect) {
  const cw = 512;
  const ch = Math.max(160, Math.round(cw / aspect));
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, ch);
  g.addColorStop(0, '#f8f2e7');
  g.addColorStop(1, '#eee4d4');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cw, ch);
  // 四角轻微暗角，模拟相纸受光不均
  const vg = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.25, cw / 2, ch / 2, Math.max(cw, ch) * 0.72);
  vg.addColorStop(0, 'rgba(120,95,65,0)');
  vg.addColorStop(1, 'rgba(120,95,65,0.10)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, cw, ch);

  const inset = Math.round(Math.min(cw, ch) * 0.075);
  const r = Math.round(Math.min(cw, ch) * 0.19);
  ctx.save();
  ctx.strokeStyle = 'rgba(168,136,102,0.72)';
  ctx.lineWidth = Math.max(4, r * 0.075);
  ctx.setLineDash([r * 0.5, r * 0.36]);
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(inset, inset, cw - inset * 2, ch - inset * 2, r * 0.5);
  else ctx.rect(inset, inset, cw - inset * 2, ch - inset * 2);
  ctx.stroke();
  ctx.restore();

  const cx = cw / 2;
  const cy = ch / 2 - (ch > cw * 1.2 ? r * 0.3 : 0);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(239,139,121,0.16)';
  ctx.fill();
  ctx.lineWidth = Math.max(3.5, r * 0.085);
  ctx.strokeStyle = 'rgba(224,138,111,0.88)';
  ctx.stroke();
  const arm = r * 0.46;
  const t = Math.max(6, r * 0.2);
  ctx.fillStyle = '#d97a63';
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(cx - arm, cy - t / 2, arm * 2, t, t / 2);
    ctx.roundRect(cx - t / 2, cy - arm, t, arm * 2, t / 2);
  } else {
    ctx.rect(cx - arm, cy - t / 2, arm * 2, t);
    ctx.rect(cx - t / 2, cy - arm, t, arm * 2);
  }
  ctx.fill();

  if (ch > cw * 1.15) {
    // 竖幅空间充足，补一行小字提示
    ctx.fillStyle = '#a8815f';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(r * 0.4)}px "PingFang SC","Microsoft YaHei",sans-serif`;
    ctx.fillText('点击上传照片', cx, cy + r * 1.52);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// 照片四周的内阴影贴图：模拟相纸压在卡纸开口下的凹陷感
function insetShadowTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const ctx = c.getContext('2d');
  const d = 22;
  const edges = [
    [0, 0, s, d, 0, 0, 0, d],          // 上
    [0, s - d, s, d, 0, s, 0, s - d],  // 下
    [0, 0, d, s, 0, 0, d, 0],          // 左
    [s - d, 0, d, s, s, 0, s - d, 0],  // 右
  ];
  for (const [rx, ry, rw, rh, gx0, gy0, gx1, gy1] of edges) {
    const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
    g.addColorStop(0, 'rgba(36,24,14,0.42)');
    g.addColorStop(0.55, 'rgba(36,24,14,0.12)');
    g.addColorStop(1, 'rgba(36,24,14,0)');
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPhotoFrames(homeGroup, mats) {
  const group = new THREE.Group();
  group.name = 'photoFrames';
  homeGroup.add(group);

  const matBoard = mats.matBoard || mats.cream;
  const lipMat = mats.frameLip || mats.woodDark;
  const insetTex = insetShadowTexture();
  const insetMat = new THREE.MeshBasicMaterial({ map: insetTex, transparent: true, opacity: 0.9, depthWrite: false });
  const frames = new Map();
  const hitMeshes = [];
  let hoverId = null;

  for (const spec of FRAME_LAYOUT) {
    const { w, h, mat } = spec;
    const bar = spec.bar || BAR;
    const barDepth = spec.barDepth || BAR_DEPTH;
    const leftWall = spec.wall === 'left';
    const fg = new THREE.Group();
    if (leftWall) {
      // 左墙内表面朝 +x：绕 y 轴转 +90° 让相框正面朝屋内，局部 x 对应墙面进深方向
      fg.position.set(WALL_FACE_X, spec.y, spec.x);
      fg.rotation.y = Math.PI / 2;
    } else {
      fg.position.set(spec.x, spec.y, WALL_FACE_Z);
    }
    fg.userData.pick = { type: 'frame', id: spec.id };
    group.add(fg);

    // 四根实木框条（圆角倒边，略微超出墙面形成真实厚度）
    const woodMat = mats[spec.wood] || mats.wood;
    const barR = Math.min(0.012, bar * 0.2);
    const bars = [
      [w, bar, 0, h / 2 - bar / 2],
      [w, bar, 0, -(h / 2 - bar / 2)],
      [bar, h - bar * 2 + 0.002, -(w / 2 - bar / 2), 0],
      [bar, h - bar * 2 + 0.002, w / 2 - bar / 2, 0],
    ];
    for (const [bw, bh, bx, by] of bars) {
      const barMesh = new THREE.Mesh(new RoundedBoxGeometry(bw, bh, barDepth, 2, barR), woodMat);
      barMesh.position.set(bx, by, barDepth / 2);
      barMesh.castShadow = true;
      barMesh.receiveShadow = true;
      fg.add(barMesh);
    }

    // 内衬深色细边 + 卡纸 + 照片区
    const iw = w - bar * 2;
    const ih = h - bar * 2;
    const lip = new THREE.Mesh(new THREE.PlaneGeometry(iw + 0.004, ih + 0.004), lipMat);
    lip.position.z = MAT_Z - 0.0008;
    fg.add(lip);

    const matW = iw - LIP * 2;
    const matH = ih - LIP * 2;
    const matMesh = new THREE.Mesh(new THREE.PlaneGeometry(matW, matH), matBoard);
    matMesh.position.z = MAT_Z;
    matMesh.receiveShadow = true;
    fg.add(matMesh);

    const pw = matW - mat * 2;
    const ph = matH - mat * 2;
    const aspect = pw / ph;
    const placeholderTex = placeholderTexture(aspect);
    const photoMat = new THREE.MeshStandardMaterial({
      map: placeholderTex, roughness: 0.78, metalness: 0,
      emissive: 0xfff2e2, emissiveMap: placeholderTex, emissiveIntensity: 0,
    });
    photoMat.userData.keepEnvIntensity = true;
    photoMat.envMapIntensity = 0.35;
    const photoMesh = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), photoMat);
    photoMesh.position.z = PHOTO_Z;
    fg.add(photoMesh);

    const inset = new THREE.Mesh(new THREE.PlaneGeometry(pw + 0.004, ph + 0.004), insetMat);
    inset.position.z = PHOTO_Z + 0.0012;
    inset.renderOrder = 2;
    fg.add(inset);

    for (const child of fg.children) hitMeshes.push(child);

    frames.set(spec.id, {
      id: spec.id, label: spec.label, spec, group: fg, aspect,
      wall: leftWall ? 'left' : 'back', span: spec.span || 1,
      w: spec.w, h: spec.h, barDepth, posX: spec.x, posY: spec.y,
      photoW: pw, photoH: ph, photoW0: pw, photoH0: ph,
      k: 1, scaleFactor: 1,
      center: leftWall
        ? new THREE.Vector3(WALL_FACE_X + barDepth * 0.5, spec.y, spec.x)
        : new THREE.Vector3(spec.x, spec.y, WALL_FACE_Z + barDepth * 0.5),
      photoMat, photoMesh, matMesh, placeholderTex,
      photoTex: null, hasPhoto: false,
    });
  }

  function getFrame(id) {
    return frames.get(id) || null;
  }

  // —— 相框位置：支持自由拖动，限制在各自墙面的安全范围内 ——
  function clampFramePos(f, x, y) {
    const nx = f.wall === 'left'
      ? clampNum(x, -(MOVE_HALF_Z - f.w / 2), MOVE_HALF_Z - f.w / 2)
      : clampNum(x, BACK_X_MIN + f.w / 2, BACK_X_MAX - f.w / 2);
    const ny = clampNum(y, MOVE_Y_MIN + f.h / 2, MOVE_Y_MAX - f.h / 2);
    return { x: nx, y: ny };
  }

  function clampNum(v, lo, hi) {
    if (lo > hi) return (lo + hi) / 2;
    return Math.min(hi, Math.max(lo, v));
  }

  function placeFrame(f, x, y) {
    f.posX = x;
    f.posY = y;
    if (f.wall === 'left') {
      f.group.position.set(WALL_FACE_X, y, x);
    } else {
      f.group.position.set(x, y, WALL_FACE_Z);
    }
    f.group.updateMatrixWorld(true);
    // 相框中心随缩放变化，用世界矩阵换算，供屏幕投影与拾取使用
    f.center.set(0, 0, f.barDepth * 0.5).applyMatrix4(f.group.matrixWorld);
  }

  function getPos(id) {
    const f = frames.get(id);
    return f ? { x: f.posX, y: f.posY } : null;
  }

  function setPos(id, x, y) {
    const f = frames.get(id);
    if (!f || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    const p = clampFramePos(f, x, y);
    placeFrame(f, p.x, p.y);
    return p;
  }

  function getPositions() {
    const out = {};
    for (const f of frames.values()) {
      out[f.id] = { x: +f.posX.toFixed(3), y: +f.posY.toFixed(3) };
    }
    return out;
  }

  function applyPositions(map) {
    if (!map || typeof map !== 'object') return;
    for (const [id, p] of Object.entries(map)) {
      if (p && typeof p === 'object') setPos(id, Number(p.x), Number(p.y));
    }
  }

  function resetPositions() {
    for (const f of frames.values()) placeFrame(f, f.spec.x, f.spec.y);
  }

  // —— 相框尺寸：整体等比缩放（照片区比例 16:9 / 9:16 不变），并保证缩放后能放进墙面安全区 ——
  function maxScale(f) {
    const availW = f.wall === 'left' ? MOVE_HALF_Z * 2 : (BACK_X_MAX - BACK_X_MIN);
    const availH = MOVE_Y_MAX - MOVE_Y_MIN;
    return Math.min(MAX_SCALE, availW / f.spec.w, availH / f.spec.h);
  }

  function setSize(id, k) {
    const f = frames.get(id);
    if (!f || !Number.isFinite(k)) return null;
    const kk = clampNum(k, MIN_SCALE, maxScale(f));
    f.k = kk;
    f.scaleFactor = kk;
    f.w = f.spec.w * kk;
    f.h = f.spec.h * kk;
    f.photoW = f.photoW0 * kk;
    f.photoH = f.photoH0 * kk;
    f.group.scale.setScalar(kk);
    const p = clampFramePos(f, f.posX, f.posY);
    placeFrame(f, p.x, p.y);
    return { id, k: kk, w: f.w, h: f.h, photoW: f.photoW, photoH: f.photoH, x: p.x, y: p.y };
  }

  function getSize(id) {
    const f = frames.get(id);
    return f ? f.k : null;
  }

  function getSizeRange(id) {
    const f = frames.get(id);
    if (!f) return null;
    return { min: MIN_SCALE, max: +maxScale(f).toFixed(3), step: SCALE_STEP, k: f.k };
  }

  function getSizes() {
    const out = {};
    for (const f of frames.values()) {
      if (Math.abs(f.k - 1) > 0.002) out[f.id] = +f.k.toFixed(3);
    }
    return out;
  }

  function applySizes(map) {
    if (!map || typeof map !== 'object') return;
    for (const [id, k] of Object.entries(map)) {
      const n = Number(k);
      if (Number.isFinite(n)) setSize(id, n);
    }
  }

  // 恢复默认布局：尺寸与位置都回到 FRAME_LAYOUT
  function resetLayout() {
    for (const f of frames.values()) {
      f.group.scale.setScalar(1);
      f.k = 1;
      f.scaleFactor = 1;
      f.w = f.spec.w;
      f.h = f.spec.h;
      f.photoW = f.photoW0;
      f.photoH = f.photoH0;
      placeFrame(f, f.spec.x, f.spec.y);
    }
  }

  // 已装照片带一点自发光提亮（emissiveMap=照片本身），避免左墙斜向受光时照片发灰；悬停再提亮一档
  function applyHover(id) {
    hoverId = id || null;
    for (const f of frames.values()) {
      if (f.hasPhoto) f.photoMat.emissiveIntensity = f.id === hoverId ? 0.30 : 0.17;
      else f.photoMat.emissiveIntensity = f.id === hoverId ? 0.26 : 0;
    }
  }

  // 用 canvas 直接作为照片贴图（上传成功后调用，同步生效）
  function setPhotoCanvas(id, canvas) {
    const f = frames.get(id);
    if (!f || !canvas) return false;
    if (f.photoTex) f.photoTex.dispose();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
    f.photoTex = tex;
    f.photoMat.map = tex;
    f.photoMat.emissiveMap = tex;
    f.photoMat.needsUpdate = true;
    f.hasPhoto = true;
    applyHover(hoverId);
    return true;
  }

  // 从本地存储的 dataURL 恢复照片
  async function loadPhotoDataUrl(id, dataUrl) {
    const f = frames.get(id);
    if (!f) return false;
    try {
      const canvas = await dataUrlToCanvas(dataUrl, f.aspect);
      return setPhotoCanvas(id, canvas);
    } catch (_) {
      return false;
    }
  }

  function clearPhoto(id) {
    const f = frames.get(id);
    if (!f || !f.hasPhoto) return false;
    if (f.photoTex) { f.photoTex.dispose(); f.photoTex = null; }
    f.photoMat.map = f.placeholderTex;
    f.photoMat.emissiveMap = f.placeholderTex;
    f.photoMat.needsUpdate = true;
    f.hasPhoto = false;
    applyHover(hoverId);
    return true;
  }

  function list() {
    return [...frames.values()].map(f => ({
      id: f.id, label: f.label, aspect: f.aspect, wall: f.wall, span: f.span,
      photoW: f.photoW, photoH: f.photoH, hasPhoto: f.hasPhoto,
      k: f.k, w: f.w, h: f.h,
      center: f.center,
    }));
  }

  function debugInfo() {
    return [...frames.values()].map(f => ({
      id: f.id, label: f.label, wall: f.wall, aspect: +f.aspect.toFixed(3),
      size: [+f.photoW.toFixed(3), +f.photoH.toFixed(3)],
      outer: [+f.w.toFixed(3), +f.h.toFixed(3)],
      k: +f.k.toFixed(3),
      pos: [+f.group.position.x.toFixed(3), +f.group.position.y.toFixed(3), +f.group.position.z.toFixed(3)],
      rotY: +f.group.rotation.y.toFixed(3),
      hasPhoto: f.hasPhoto,
      texW: f.photoTex ? f.photoTex.image.width : 0,
      texH: f.photoTex ? f.photoTex.image.height : 0,
      usingPlaceholder: f.photoMat.map === f.placeholderTex,
    }));
  }

  return {
    group, hitMeshes, frames,
    getFrame, list, debugInfo,
    getPos, setPos, getPositions, applyPositions, resetPositions,
    getSize, setSize, getSizes, applySizes, getSizeRange, resetLayout,
    setPhotoCanvas, loadPhotoDataUrl, clearPhoto,
    setHover: applyHover,
    get hoverId() { return hoverId; },
  };
}
