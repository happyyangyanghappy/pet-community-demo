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

  function syncModelUI(mode) {
    $('btnModelCartoon').classList.toggle('sel', mode === 'cartoon');
    $('btnModelReal').classList.toggle('sel', mode === 'real');
    $('btnModel').textContent = mode === 'real' ? '切回卡通' : '写实模型';
    $('modelNote').textContent = mode === 'real'
      ? '写实柴犬（Blender 20 骨绑骨 + 10 组关节动画）。换毛色/耳型仅对卡通模型生效。'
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
      toast('写实模型加载失败：' + (err?.message || err));
    }
  }
  $('btnModel').onclick = () => { sfx.click(); applyModel(game.getPetMode() === 'real' ? 'cartoon' : 'real'); };
  $('btnModelCartoon').onclick = () => { sfx.click(); applyModel('cartoon'); };
  $('btnModelReal').onclick = () => { sfx.click(); applyModel('real'); };
  $('btnPhotoUpload').onclick = () => $('photoInput').click();
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.panel') && !e.target.closest('#actionRing') && !e.target.closest('.actions')) {
      for (const el of document.querySelectorAll('.panel')) el.classList.remove('open');
    }
  });
  updateHUD(game.state);
}
