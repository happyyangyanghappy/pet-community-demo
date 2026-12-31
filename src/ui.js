import { COATS, COLLARS, COLLAR_NAMES, RULES, levelOf } from './config.js';
import { sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
let toastTimer = null;
let ringTimer = null;
let gameRef = null;

export const ACTIONS = [
  { id: 'pet', label: '摸摸头', icon: '♡', lv: 1 },
  { id: 'feed', label: '吃正餐', icon: '●', lv: 1 },
  { id: 'treat', label: '小零食', icon: '◆', lv: 1 },
  { id: 'ball', label: '扔球', icon: '◎', lv: 1 },
  { id: 'sit', label: '坐下', icon: '▽', lv: 1 },
  { id: 'roll', label: '打滚', icon: '↻', lv: 1 },
  { id: 'handshake', label: '握手', icon: '✋', lv: 2 },
  { id: 'spin', label: '转圈', icon: '✦', lv: 2 },
  { id: 'shake', label: '甩甩水', icon: '≈', lv: 3 },
];

export function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

export function updateHUD(state) {
  $('hudName').textContent = state.name;
  const lv = levelOf(state.affection);
  $('hudLevel').textContent = 'Lv.' + lv.lv + ' ' + lv.title;
  $('vAff').textContent = Math.round(state.affection);
  $('vFull').textContent = Math.round(state.fullness);
  $('vMood').textContent = Math.round(state.mood);
  $('vCoins').textContent = Math.round(state.coins);
  $('bAff').style.width = state.affection + '%';
  $('bFull').style.width = state.fullness + '%';
  $('bMood').style.width = state.mood + '%';
  const next = RULES.levels.find(l => l.min > state.affection);
  $('hudNext').textContent = next ? `距 Lv.${next.lv} 还差 ${Math.ceil(next.min - state.affection)} 亲密` : '已达最高亲密度';
}

function closeAllPanels() {
  for (const el of document.querySelectorAll('.panel')) el.classList.remove('open');
  $('actionRing').classList.remove('open');
}

function togglePanel(id) {
  const el = $(id);
  const wasOpen = el.classList.contains('open');
  closeAllPanels();
  if (!wasOpen) el.classList.add('open');
}

export function showActionRing(clientX, clientY) {
  const ring = $('actionRing');
  const lv = levelOf(gameRef.state.affection).lv;
  ring.innerHTML = '';
  for (const a of ACTIONS) {
    const b = document.createElement('button');
    const locked = a.lv > lv;
    b.className = 'ring-btn' + (locked ? ' locked' : '');
    b.disabled = locked;
    b.innerHTML = `<span class="ri">${a.icon}</span><span>${a.label}</span>${locked ? '<em>Lv.' + a.lv + '</em>' : ''}`;
    b.onclick = (e) => {
      e.stopPropagation();
      ring.classList.remove('open');
      sfx.click();
      gameRef.doAction(a.id);
    };
    ring.appendChild(b);
  }
  const x = Math.min(Math.max(12, clientX - 110), innerWidth - 240);
  const y = Math.min(Math.max(76, clientY - 190), innerHeight - 300);
  ring.style.left = x + 'px';
  ring.style.top = y + 'px';
  ring.classList.add('open');
  clearTimeout(ringTimer);
  ringTimer = setTimeout(() => ring.classList.remove('open'), 6000);
}

let frameSelected = null;

// 相框面板里的尺寸滑块与尺寸文字：范围随相框变化（后墙大框受窗门间距限制）
function syncFrameSizeUI(f) {
  if (!f || !gameRef) return;
  const range = gameRef.getFrameRange ? gameRef.getFrameRange(f.id) : null;
  const slider = $('frameSizeRange');
  if (slider && range) {
    slider.min = Math.round(range.min * 100);
    slider.max = Math.round(range.max * 100);
    slider.value = Math.round(f.k * 100);
    slider.disabled = false;
  }
  const text = $('frameSizeText');
  if (text) text.textContent = Math.round(f.k * 100) + '% · 相框 ' + f.w.toFixed(2) + 'm × ' + f.h.toFixed(2) + 'm';
}

function renderFramePanel() {
  if (!gameRef) return;
  const frames = gameRef.getFrameList();
  const photos = gameRef.getWallPhotos();
  if (!frameSelected || !frames.some(f => f.id === frameSelected)) frameSelected = frames[0]?.id || null;
  const chips = $('frameChips');
  chips.innerHTML = '';
  for (const f of frames) {
    const filled = !!photos[f.id];
    const b = document.createElement('button');
    b.className = 'chip frame-chip' + (f.span > 1 ? ' span2' : '') + (f.id === frameSelected ? ' sel' : '') + (filled ? ' filled' : '');
    b.textContent = f.label;
    b.title = filled ? f.label + '（已有照片）' : f.label + '（空白相框）';
    b.onclick = () => { sfx.click(); frameSelected = f.id; renderFramePanel(); };
    chips.appendChild(b);
  }
  const f = frames.find(x => x.id === frameSelected);
  if (!f) return;
  const photo = photos[f.id];
  $('frameTitle').textContent = f.label + (photo ? ' · 已装照片' : ' · 空白相框');
  const preview = $('framePreview');
  preview.innerHTML = '';
  const box = document.createElement('div');
  box.className = 'frame-preview-box' + (photo ? '' : ' empty');
  const maxW = 200, maxH = 124;
  let w = maxW, h = w / f.aspect;
  if (h > maxH) { h = maxH; w = h * f.aspect; }
  box.style.width = Math.round(w) + 'px';
  box.style.height = Math.round(h) + 'px';
  if (photo && photo.startsWith('data:image/')) {
    const img = document.createElement('img');
    img.src = photo;
    img.alt = f.label;
    box.appendChild(img);
  } else {
    const span = document.createElement('span');
    span.textContent = '点击下方按钮上传照片';
    box.appendChild(span);
  }
  preview.appendChild(box);
  $('btnFrameUpload').textContent = photo ? '更换照片' : '上传照片';
  $('btnFrameClear').disabled = !photo;
  syncFrameSizeUI(f);
}

export function openFramePanel(id) {
  if (!gameRef) return;
  const frames = gameRef.getFrameList();
  const photos = gameRef.getWallPhotos();
  if (id && frames.some(f => f.id === id)) frameSelected = id;
  else if (!frameSelected || !frames.some(f => f.id === frameSelected)) {
    frameSelected = (frames.find(f => !photos[f.id]) || frames[0])?.id || null;
  }
  closeAllPanels();
  $('framePanel').classList.add('open');
  renderFramePanel();
}

export function showPhotoReport(report) {
  const box = $('photoReport');
  box.innerHTML = `
    <div class="report-title">照片特征分析（本地规则引擎）</div>
    <div class="report-row"><span>主色调</span><b><i style="background:#${report.mainHex}"></i>${report.mainName}</b></div>
    <div class="report-row"><span>明暗 / 色温</span><b>${report.brightness} · ${report.warmth}</b></div>
    <div class="report-row"><span>斑纹倾向</span><b>${report.pattern}</b></div>
    <div class="report-row"><span>匹配形象</span><b>${report.coatName}（${report.match}%）</b></div>
    <div class="report-note">按头部/躯干/腹部三区取色与饱和度推断，非 AI 视觉识别；可在下方手动微调。</div>`;
  box.style.display = 'block';
}

export function initUI(game) {
  gameRef = game;
  const sw = $('swatches');
  COATS.forEach((c, i) => {
    const b = document.createElement('button');
    b.className = 'swatch' + (i === game.state.coat ? ' sel' : '');
    b.style.background = '#' + c.base.toString(16).padStart(6, '0');
    b.title = c.name + (c.species === 'cat' ? '（猫）' : '（柴犬）');
    b.onclick = () => { sfx.click(); game.setCoat(i); };
    sw.appendChild(b);
  });
  const cc = $('collarChips');
  COLLARS.forEach((col, i) => {
    const b = document.createElement('button');
    b.className = 'chip' + (i === game.state.collar ? ' sel' : '');
    b.textContent = COLLAR_NAMES[i];
    b.onclick = () => { sfx.click(); game.setCollar(i); };
    cc.appendChild(b);
  });
  const place = $('placeables');
  RULES.placeables.forEach(p => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = p.label;
    b.onclick = () => { sfx.click(); game.startPlacing(p.id); };
    place.appendChild(b);
  });
  document.querySelectorAll('[data-ear]').forEach(el => {
    el.onclick = () => { sfx.click(); game.setEarStyle(el.dataset.ear); };
  });
  $('nameInput').value = game.state.name;
  $('nameInput').oninput = (e) => game.setName(e.target.value.trim() || '豆包');
  $('btnSound').onclick = () => {
    const on = !sfx.isEnabled();
    sfx.setEnabled(on);
    $('btnSound').textContent = on ? '音效 开' : '音效 关';
    if (on) sfx.click();
  };
  const syncDayNight = () => { $('btnDayNight').textContent = game.isNight() ? '☾ 夜晚' : '☀ 白天'; };
  $('btnDayNight').onclick = () => {
    sfx.click();
    game.toggleDayNight();
    syncDayNight();
  };
  syncDayNight();

  $('btnQuickPet').onclick = () => { sfx.click(); game.doAction('pet'); };
  $('btnQuickSit').onclick = () => { sfx.click(); game.doAction('sit'); };
  $('btnQuickBall').onclick = () => { sfx.click(); game.doAction('ball'); };
  $('btnHome').onclick = () => { sfx.click(); game.setScene('home'); };
  $('btnPark').onclick = () => { sfx.click(); game.setScene('park'); };
  $('btnCustom').onclick = () => { sfx.click(); togglePanel('customPanel'); };
  $('btnDecor').onclick = () => { sfx.click(); togglePanel('decorPanel'); };
  $('btnPhoto').onclick = () => { sfx.click(); togglePanel('photoPanel'); };
  $('btnReset').onclick = () => { sfx.click(); game.resetSave(); };

  const NEXT_MODEL = { cartoon: 'mint', mint: 'real', real: 'golden', golden: 'cartoon' };
  const MODEL_BUTTON = { cartoon: '写实模型', mint: '换 Tripo 柴犬', real: '换金毛', golden: '切回卡通' };
  function syncModelUI(mode) {
    $('btnModelCartoon').classList.toggle('sel', mode === 'cartoon');
    $('btnModelMint').classList.toggle('sel', mode === 'mint');
    $('btnModelReal').classList.toggle('sel', mode === 'real');
    $('btnModelGolden').classList.toggle('sel', mode === 'golden');
    $('btnModel').textContent = MODEL_BUTTON[mode] || '写实模型';
    $('modelNote').textContent = mode === 'mint'
      ? 'Mint.gg CC0 写实柴犬（19k 面 / 20 骨 / 10 组动画 / 1K PBR 三贴图：diffuse + ORM + normal）。换毛色/耳型仅对卡通模型生效。'
      : mode === 'real'
        ? 'Tripo 写实柴犬（20 骨 + 10 组动画 + 软体形变与 2200 束实例绒毛）。换毛色/耳型仅对卡通模型生效。'
        : mode === 'golden'
          ? 'Grab3D CC0 写实金毛（30k 面 / 46 骨 / 5 组动画，高模烘焙法线毛发）。换毛色/耳型仅对卡通模型生效。'
          : '卡通参数化模型：可换毛色/耳型/项圈，带完整关节动画。';
  }
  syncModelUI(game.getPetMode());
  window.addEventListener('petmodelchange', (e) => syncModelUI(e.detail));

  async function applyModel(mode) {
    try {
      const r = await game.setPetModel(mode);
      toast(r.note);
      syncModelUI(r.mode);
    } catch (err) {
      toast('模型加载失败：' + (err?.message || err));
    }
  }
  $('btnModel').onclick = () => { sfx.click(); applyModel(NEXT_MODEL[game.getPetMode()] || 'real'); };
  $('btnModelCartoon').onclick = () => { sfx.click(); applyModel('cartoon'); };
  $('btnModelMint').onclick = () => { sfx.click(); applyModel('mint'); };
  $('btnModelReal').onclick = () => { sfx.click(); applyModel('real'); };
  $('btnModelGolden').onclick = () => { sfx.click(); applyModel('golden'); };
  $('btnPhotoUpload').onclick = () => $('photoInput').click();
  // 墙上相框：面板选框、上传、移除照片；自由拖动调整位置
  $('btnWallFrames').onclick = () => { sfx.click(); openFramePanel(); };
  const syncFrameMove = (on) => {
    $('frameMoveBar').classList.toggle('show', !!on);
    const b = $('btnMoveFrames');
    b.textContent = on ? '退出相框调整' : '拖动调整相框位置';
    b.classList.toggle('on', !!on);
    if (on) for (const el of document.querySelectorAll('.panel')) el.classList.remove('open');
  };
  window.addEventListener('framemovechange', (e) => syncFrameMove(e.detail));
  $('btnMoveFrames').onclick = () => { sfx.click(); game.setFrameMove(); };
  $('btnFrameMoveDone').onclick = () => { sfx.click(); game.setFrameMove(false); };
  $('btnResetFrames').onclick = () => { sfx.click(); game.resetFramePositions(); };
  $('frameSizeRange').oninput = (e) => {
    if (!frameSelected || !game.setFrameSize) return;
    const r = game.setFrameSize(frameSelected, Number(e.target.value) / 100);
    if (!r) return;
    const pct = Math.round(r.k * 100);
    e.target.value = pct;
    $('frameSizeText').textContent = pct + '% · 相框 ' + r.w.toFixed(2) + 'm × ' + r.h.toFixed(2) + 'm';
  };
  $('btnFrameSizeReset').onclick = () => {
    sfx.click();
    if (!frameSelected || !game.setFrameSize) return;
    game.setFrameSize(frameSelected, 1);
    renderFramePanel();
  };
  $('btnFrameUpload').onclick = () => { sfx.click(); if (frameSelected) $('frameInput').click(); };
  $('btnFrameClear').onclick = () => { if (frameSelected) game.clearFramePhoto(frameSelected); };
  $('frameInput').onchange = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || !frameSelected) return;
    await game.uploadFramePhoto(frameSelected, file);
  };
  window.addEventListener('wallphotoschange', () => {
    if ($('framePanel').classList.contains('open')) renderFramePanel();
  });
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.panel') && !e.target.closest('#actionRing') && !e.target.closest('.actions')) {
      for (const el of document.querySelectorAll('.panel')) el.classList.remove('open');
    }
  });
  updateHUD(game.state);
}
