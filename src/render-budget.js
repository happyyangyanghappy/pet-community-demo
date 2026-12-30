// 移动端与弱机自适应渲染预算：动态像素比 + 阴影错帧刷新
// 参照 lu_cat 的 render-budget 思路，避免高 DPR 手机和软件渲染时掉帧
export function createRenderBudget(renderer) {
  let level = 0;
  let elapsed = 0;
  let frames = 0;
  let fastWindows = 0;
  let shadowStamp = 0;
  let lastRatio = 0;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const shadows = renderer.shadowMap;
  shadows.autoUpdate = false;
  shadows.needsUpdate = true;

  function sample(intervalMs) {
    elapsed += Math.min(intervalMs, 100);
    frames++;
    if (elapsed < 1500) return false;
    const fps = 1000 * frames / elapsed;
    const old = level;
    frames = elapsed = 0;
    fastWindows = fps > 42 ? fastWindows + 1 : 0;
    if (fps < 28) level = Math.min(2, level + 1);
    else if (fastWindows >= 4) { level = Math.max(0, level - 1); fastWindows = 0; }
    return level !== old;
  }

  function applyPixelRatio() {
    const w = innerWidth, h = innerHeight;
    const dpr = window.devicePixelRatio || 1;
    const cap = Math.min(1.5, Math.sqrt(850000 / Math.max(1, w * h))) * (1 - level / 6);
    const ratio = Math.min(dpr, cap);
    if (Math.abs(ratio - lastRatio) > 0.02) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      lastRatio = ratio;
      return true;
    }
    return false;
  }

  // 场景静止时每 ~120ms 只刷一次阴影；宠物移动或相机拖动时提高到 ~45ms
  function requestShadow(now, active) {
    const gap = active ? (coarse ? 70 : 45) : (coarse ? 160 : 120);
    if (now - shadowStamp >= gap) {
      shadowStamp = now;
      shadows.needsUpdate = true;
    }
  }

  applyPixelRatio();
  return {
    sample, applyPixelRatio, requestShadow,
    get level() { return level; },
    get pixelRatio() { return renderer.getPixelRatio(); },
    invalidate() { shadows.needsUpdate = true; },
  };
}
