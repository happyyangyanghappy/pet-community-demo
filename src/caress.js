import * as THREE from 'three';

// 分区连续顺毛：在宠物身上按住拖动，识别背 / 耳根 / 下巴 / 头 / 爪子并给出连续反馈
// 单击（不拖动）仍由 game.js 弹出动作菜单，保留原玩法
const ZONES = {
  back: { label: '顺背', icon: '〰', lines: ['舒服～ 脊背都放松了', '再顺着毛摸一下～', '尾巴摇得好开心'] },
  ear:  { label: '挠耳根', icon: '✦', lines: ['耳朵痒痒的，歪歪头～', '耳尖抖了一下！', '这个位置最舒服啦'] },
  chin: { label: '挠下巴', icon: '♡', lines: ['抬头给你蹭蹭～', '下巴舒服得眯起眼', '再来一下嘛'] },
  head: { label: '摸头', icon: '♡', lines: ['眯起眼睛蹭了蹭你', '脑袋暖暖的～', '好喜欢被摸头'] },
  paw:  { label: '碰爪', icon: '✋', lines: ['抬起小爪子给你！', '握手握手～', '爪爪被挠到啦'] },
};

export function createCaress({ canvas, camera, controls, getDog, getState, onReward, fx, sfx, isBusy, pickAt, onTap }) {
  let candidate = null;
  let active = false;
  let zone = null;
  let lastZone = null;
  let pendingZone = null;
  let pendingSince = 0;
  let lastPoint = null;
  let lastMoveAt = 0;
  let strokePx = 0;
  let rewardAccum = 0;
  let sessionCount = 0;
  let sessionTime = 0;
  let holdTimer = null;

  const cursor = document.createElement('div');
  cursor.id = 'caressCursor';
  cursor.innerHTML = '<span class="cc-icon"></span><span class="cc-label"></span><i class="cc-bar"><b></b></i>';
  document.body.appendChild(cursor);
  const ccIcon = cursor.querySelector('.cc-icon');
  const ccLabel = cursor.querySelector('.cc-label');
  const ccBar = cursor.querySelector('.cc-bar b');

  // 卡通狗与 Tripo 写实柴犬的局部体量不同，分别校准分区阈值
  function zoneOf(point) {
    const dog = getDog();
    if (!dog || !point) return null;
    const local = dog.root.worldToLocal(point.clone());
    const { x, y, z } = local;
    const ax = Math.abs(x);
    if (dog.isGlb) {
      if (y < 0.42) return 'paw';
      if (y > 1.60 && z > 0.55 && ax > 0.14) return 'ear';
      if (y > 1.48 && z > 0.45) return 'head';
      if (y > 1.10 && z > 0.62) return 'chin';
      if (y > 0.72 && z <= 0.42) return 'back';
      return 'head';
    }
    if (y < 0.32) return 'paw';
    if (y > 1.25 && z > 0.35 && ax > 0.14) return 'ear';
    if (y > 1.02 && z > 0.30) return 'head';
    if (y > 0.62 && z > 0.40) return 'chin';
    if (y > 0.45 && z <= 0.30) return 'back';
    return 'head';
  }

  function setCursor(x, y, zname, comfort) {
    cursor.style.left = x + 'px';
    cursor.style.top = y + 'px';
    cursor.classList.toggle('show', !!zname);
    if (zname && ZONES[zname]) {
      ccIcon.textContent = ZONES[zname].icon;
      ccLabel.textContent = ZONES[zname].label;
      ccBar.style.width = Math.round(comfort * 100) + '%';
      cursor.dataset.zone = zname;
    }
  }

  function start(e, hit) {
    if (isBusy()) return;
    active = true;
    candidate = null;
    clearTimeout(holdTimer);
    controls.enabled = false;
    document.body.classList.add('caressing');
    lastPoint = { x: e.clientX, y: e.clientY };
    lastMoveAt = performance.now();
    strokePx = 0;
    rewardAccum = 0;
    sessionCount = 0;
    sessionTime = performance.now();
    zone = zoneOf(hit.point) || 'head';
    lastZone = zone;
    pendingZone = zone;
    pendingSince = performance.now();
    const dog = getDog();
    dog.caressZone?.(zone, 0.55);
    sfx.stroke?.(zone, 0.35);
    setCursor(e.clientX, e.clientY, zone, 0.18);
    fx.spawn(zone === 'paw' ? 'star' : 'heart', hit.point.clone().add(new THREE.Vector3(0, 0.25, 0)));
  }

  function end() {
    clearTimeout(holdTimer);
    if (active) {
      const dog = getDog();
      dog.caressZone?.(null, 0);
      controls.enabled = true;
      document.body.classList.remove('caressing');
      cursor.classList.remove('show');
      if (sessionCount > 0) {
        const lines = ZONES[lastZone]?.lines || ZONES.head.lines;
        fx.setBubble(lines[Math.floor(Math.random() * lines.length)], dog.root.position.clone().add(new THREE.Vector3(0, 1.7, 0)));
      }
    }
    active = false;
    candidate = null;
    zone = null;
    lastPoint = null;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    sfx.unlock?.();
    const hit = pickAt(e);
    if (!hit || hit.pick.type !== 'dog') return;
    candidate = { x: e.clientX, y: e.clientY, at: performance.now(), hit };
    clearTimeout(holdTimer);
    // 按住不动也能进入顺毛，照顾触屏与行动不便的用户
    holdTimer = setTimeout(() => {
      if (candidate && !active) start({ clientX: candidate.x, clientY: candidate.y }, candidate.hit);
    }, 240);
  }, true);

  canvas.addEventListener('pointermove', (e) => {
    if (!active && candidate) {
      const dist = Math.hypot(e.clientX - candidate.x, e.clientY - candidate.y);
      if (dist > 8) {
        clearTimeout(holdTimer);
        start(e, candidate.hit);
      } else return;
    }
    if (!active) return;
    const now = performance.now();
    const dx = e.clientX - (lastPoint?.x ?? e.clientX);
    const dy = e.clientY - (lastPoint?.y ?? e.clientY);
    const move = Math.hypot(dx, dy);
    lastPoint = { x: e.clientX, y: e.clientY };
    const dt = Math.max(0.012, (now - lastMoveAt) / 1000);
    lastMoveAt = now;
    const speed = Math.min(1, move / (dt * 900));
    const hit = pickAt(e);
    const hitZone = hit && hit.pick.type === 'dog' ? zoneOf(hit.point) : null;
    if (hitZone) {
      // 迟滞：新分区需稳定命中 ~110ms 才切换，避免顺毛滑过边界时手抖跳区
      if (hitZone !== zone) {
        if (hitZone !== pendingZone) { pendingZone = hitZone; pendingSince = now; }
        else if (now - pendingSince > 110) { zone = hitZone; lastZone = hitZone; pendingZone = hitZone; }
      } else { pendingZone = zone; pendingSince = now; }
    }

    // 长按住不动也缓慢积累安抚值，照顾触屏用户
    rewardAccum += Math.max(move * (0.6 + speed * 0.4), dt * 20);
    if (move > 1.2) {
      strokePx += move;
      const dog = getDog();
      dog.caressZone?.(zone, Math.min(1, 0.4 + speed * 0.6));
      const p = hit?.point || dog.root.position.clone().add(new THREE.Vector3(0, 1, 0));
      if (strokePx > 36) {
        strokePx = 0;
        fx.spawn(zone === 'paw' ? 'star' : 'heart', p.clone().add(new THREE.Vector3(0, 0.18, 0)));
        sfx.stroke?.(zone, 0.35 + speed * 0.65);
      }
    }
    if (rewardAccum > 62 && sessionCount < 12 && !isBusy()) {
      rewardAccum = 0;
      sessionCount++;
      onReward?.(zone, sessionCount);
    }
    setCursor(e.clientX, e.clientY, zone, Math.min(1, sessionCount / 10));
  }, true);

  const finish = (e) => {
    const wasCandidate = !!candidate;
    const wasActive = active;
    const click = candidate && Math.hypot(e.clientX - candidate.x, e.clientY - candidate.y) <= 8 && performance.now() - candidate.at < 240;
    end();
    if (wasCandidate && !wasActive && click) onTap?.(e);
  };
  canvas.addEventListener('pointerup', finish, true);
  canvas.addEventListener('pointercancel', end, true);
  window.addEventListener('blur', end);

  return {
    get active() { return active; },
    get zone() { return zone; },
    get lastZone() { return lastZone; },
    get strokes() { return sessionCount; },
    get state() { return getState(); },
    cancel: end,
    ZONES,
  };
}
