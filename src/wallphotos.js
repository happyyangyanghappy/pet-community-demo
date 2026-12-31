// 墙上相框照片：本地压缩存储（localStorage）与按相框比例居中裁切
// 照片只保存在当前浏览器，不上传服务器
export const WALL_PHOTO_KEY = 'wangwang_wall_photos';
export const WALL_PHOTO_VERSION = 1;
export const MAX_PHOTO_FILE_BYTES = 25 * 1024 * 1024;
// 单张压缩后的 dataURL 上限，避免异常大图撑爆本地存储
const MAX_STORED_CHARS = 700000;

export function loadWallPhotos() {
  try {
    const raw = localStorage.getItem(WALL_PHOTO_KEY);
    if (!raw) return {};
    const data = JSON.parse(raw);
    if (!data || data.version !== WALL_PHOTO_VERSION || !data.photos || typeof data.photos !== 'object') return {};
    const out = {};
    for (const [k, v] of Object.entries(data.photos)) {
      if (typeof k === 'string' && k.length <= 24 && typeof v === 'string'
        && v.startsWith('data:image/') && v.length <= MAX_STORED_CHARS) out[k] = v;
    }
    return out;
  } catch (_) {
    return {};
  }
}

export function saveWallPhotos(photos) {
  try {
    localStorage.setItem(WALL_PHOTO_KEY, JSON.stringify({ version: WALL_PHOTO_VERSION, photos }));
    return true;
  } catch (_) {
    return false;
  }
}

export function readImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !String(file.type || '').startsWith('image/')) {
      reject(new Error('请选择图片文件'));
      return;
    }
    if (file.size > MAX_PHOTO_FILE_BYTES) {
      reject(new Error('图片太大（超过 25MB），请换一张小一点的'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片读取失败，请换一张试试')); };
    img.src = url;
  });
}

// 按目标宽高比居中裁切（cover），把图片绘制进 canvas；canvas 尺寸也在此设置
export function drawCover(img, canvas, aspect, width = 720) {
  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  if (!sw || !sh) return false;
  const a = Math.max(0.2, Math.min(5, Number(aspect) || 1));
  const cw = Math.round(width);
  const ch = Math.max(80, Math.round(cw / a));
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const srcAspect = sw / sh;
  let sx = 0, sy = 0, cropW = sw, cropH = sh;
  if (srcAspect > a) {
    cropW = sh * a;
    sx = (sw - cropW) / 2;
  } else {
    cropH = sw / a;
    // 竖幅裁切略偏上（0.45），宠物脸/人物头部更不容易被裁掉
    sy = (sh - cropH) * 0.45;
  }
  ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, cw, ch);
  return true;
}

// 读取用户选择的图片文件 → 按相框比例裁切 → 压缩为 JPEG dataURL + canvas
export async function fileToWallPhoto(file, aspect) {
  const img = await readImageFile(file);
  const canvas = document.createElement('canvas');
  if (!drawCover(img, canvas, aspect, 720)) throw new Error('图片没有可用像素');
  const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
  if (!dataUrl.startsWith('data:image/')) throw new Error('图片编码失败，请换一张试试');
  if (dataUrl.length > MAX_STORED_CHARS) throw new Error('照片压缩后仍然过大，请换一张试试');
  return { dataUrl, canvas };
}

// 从已保存的 dataURL 还原 canvas（页面刷新后恢复相框照片）
export function dataUrlToCanvas(dataUrl, aspect) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      if (!drawCover(img, canvas, aspect, 720)) { reject(new Error('bad image')); return; }
      resolve(canvas);
    };
    img.onerror = () => reject(new Error('bad image'));
    img.src = dataUrl;
  });
}
