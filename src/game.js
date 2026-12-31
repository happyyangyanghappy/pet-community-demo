import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { COATS, RULES } from './config.js';
import { clamp, damp, hexToRgb, rgbDist } from './utils.js';
import { createPet } from './pet.js';
import { loadGlbPet, MODEL_FILES } from './glbpet.js';
import { buildWorld, createPlaceable } from './world.js';
import { FX } from './fx.js';
import { sfx } from './audio.js';
import { loadSave, scheduleSave, writeSave } from './save.js';
import { initUI, openFramePanel, showActionRing, showPhotoReport, toast, updateHUD } from './ui.js';
import { fileToWallPhoto, loadWallPhotos, saveWallPhotos } from './wallphotos.js';
import { createLighting } from './lighting.js';
import { createRenderBudget } from './render-budget.js';
import { createCaress } from './caress.js';
import { FRAME_WALL_PLANE } from './frames.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight, false);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd3ecf9, 46, 96);

const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.08, 180);
camera.position.set(10.3, 9.1, 13.1);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.set(0, 1.1, 0);
controls.minDistance = 6;
controls.maxDistance = 44;
controls.maxPolarAngle = Math.PI * 0.475;

const lighting = createLighting(renderer, scene);
const budget = createRenderBudget(renderer);

const world = buildWorld(scene);
const fx = new FX(scene);
const saved = loadSave();

const state = {
  name: saved?.name ?? '豆包',
  coat: saved?.coat ?? 0,
  collar: saved?.collar ?? 0,
  earStyle: saved?.earStyle ?? 'perky',
  petModel: ['real', 'mint', 'golden'].includes(saved?.petModel) ? saved.petModel : 'cartoon',
  scene: 'home',
  affection: saved?.stats?.affection ?? RULES.initial.affection,
  fullness: saved?.stats?.fullness ?? RULES.initial.fullness,
  mood: saved?.stats?.mood ?? RULES.initial.mood,
  coins: saved?.stats?.coins ?? RULES.initial.coins,
  social: saved?.stats?.social ?? 0,
  placed: saved?.placed ?? [],
  friends: saved?.friends ?? {},
  framePositions: saved?.framePositions ?? {},
  frameSizes: saved?.frameSizes ?? {},
  photos: loadWallPhotos(),
};

// 恢复用户调整过的相框尺寸与位置（越界数值会由 frames.js 夹紧到墙面安全范围内）
world.photoFrames.applySizes(state.frameSizes);
world.photoFrames.applyPositions(state.framePositions);

// 恢复墙上相框里已保存的照片（无效或损坏的条目自动清理）
for (const [id, dataUrl] of Object.entries(state.photos)) {
  world.photoFrames.loadPhotoDataUrl(id, dataUrl).then((ok) => {
    if (!ok) {
      delete state.photos[id];
      saveWallPhotos(state.photos);
      window.dispatchEvent(new CustomEvent('wallphotoschange'));
    }
  });
}

const cartoonDog = createPet({ coatIndex: state.coat, collarIndex: state.collar, earStyle: state.earStyle, name: state.name });
let dog = cartoonDog;
let glbPet = null;
let glbKey = '';
let glbStats = null;
let petMode = 'cartoon';
dog.root.position.set(0, 0, 0.6);
dog.root.userData.pick = { type: 'dog' };
scene.add(dog.root);

const npcPositions = [new THREE.Vector3(-4.2, 0, -9.2), new THREE.Vector3(8.5, 0, -9.0), new THREE.Vector3(1.6, 0, -11.6)];
const npcs = RULES.npcs.map((cfg, i) => {
  const p = createPet({ coatIndex: cfg.coat, collarIndex: i, name: cfg.name, isNpc: true });
  p.root.position.copy(npcPositions[i]);
  p.root.rotation.y = i === 1 ? -0.7 : 0.6;
  p.root.userData.pick = { type: 'npc', index: i };
  world.parkGroup.add(p.root);
  return p;
});

const dogTarget = new THREE.Vector3(0, 0, 0.6);
const ownerTarget = new THREE.Vector3(0, 0, 6.8);
let pendingCommand = null;
let camAnim = null;
let pickables = [];
let placing = null;
let decayTimer = 0;
let isCaressing = false;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const _hand = new THREE.Vector3();
const _collar = new THREE.Vector3();
const _tmpV = new THREE.Vector3();
const _lookPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.95);
let dogSpeed = 0;
let down = { x: 0, y: 0 };
let hoverFrame = null;
let movingFrames = false;
let frameDrag = null;
let scaleDrag = null;
const _framePlaneLeft = new THREE.Plane(new THREE.Vector3(1, 0, 0), -FRAME_WALL_PLANE.left);
const _framePlaneBack = new THREE.Plane(new THREE.Vector3(0, 0, 1), -FRAME_WALL_PLANE.back);
const _frameHit = new THREE.Vector3();
const _handleV = new THREE.Vector3();
const frameHandles = new Map();

function saveData() {
  return {
    name: state.name, coat: state.coat, collar: state.collar, earStyle: state.earStyle, petModel: petMode,
    stats: { affection: state.affection, fullness: state.fullness, mood: state.mood, coins: state.coins, social: state.social },
    placed: state.placed, friends: state.friends,
    framePositions: world.photoFrames.getPositions(),
    frameSizes: world.photoFrames.getSizes(),
  };
}

function persist() {
  scheduleSave(saveData);
}

function setStats(delta) {
  state.affection = clamp(state.affection + (delta.affection || 0), 0, 200);
  state.fullness = clamp(state.fullness + (delta.fullness || 0), 0, 100);
  state.mood = clamp(state.mood + (delta.mood || 0), 0, 100);
  state.coins = clamp(state.coins + (delta.coins || 0), 0, 999);
  state.social += delta.social || 0;
  updateHUD(state);
  persist();
}

function isBusy() {
  return (dog.action !== 'idle' && dog.action !== 'walk') || pendingCommand !== null;
}

// 切场景/切模型前必须结束当前动作，否则回调会随旧宠物对象一起丢失，道具也会残留
function cancelActiveAction() {
  caress?.cancel();
  if (frameDrag) endFrameDrag();
  if (scaleDrag) endScaleDrag();
  if (movingFrames) applyFrameMove(false, true);
  const wasActive = isBusy();
  pendingCommand = null;
  placing = null;
  document.body.classList.toggle('mode-place', false);
  world.kibble.visible = false;
  world.ball.visible = false;
  fx.clear();
  if (dog) dog.setAction('idle');
  return wasActive;
}

function moveDogTo(x, z, onArrive = null) {
  dogTarget.set(x, 0, z);
  pendingCommand = onArrive;
}

function faceTowards(obj, tx, tz, dt) {
  const dx = tx - obj.position.x;
  const dz = tz - obj.position.z;
  if (Math.hypot(dx, dz) < 0.02) return;
  const want = Math.atan2(dx, dz);
  let diff = want - obj.rotation.y;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  obj.rotation.y += diff * Math.min(1, dt * 9);
}

function moveTowards(pos, target, speed, dt) {
  const dx = target.x - pos.x;
  const dz = target.z - pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.08) return true;
  const step = Math.min(dist, speed * dt);
  pos.x += (dx / dist) * step;
  pos.z += (dz / dist) * step;
  return dist - step < 0.08;
}

function rebuildPickables() {
  pickables = state.scene === 'home'
    ? [dog.root, world.homeGround, world.photoFrames.group]
    : [dog.root, world.parkGround, world.owner, ...Object.values(world.facilities).map(f => f.group), ...npcs.map(n => n.root)];
}

function clearFrameHover() {
  if (hoverFrame) {
    hoverFrame = null;
    world.photoFrames.setHover(null);
  }
  if (!placing && !frameDrag) canvas.style.cursor = '';
}

export function setScene(name) {
  cancelActiveAction();
  clearFrameHover();
  state.scene = name;
  lighting.setMode(name);
  world.homeGroup.visible = name === 'home';
  world.parkGroup.visible = name === 'park';
  world.owner.visible = name === 'park';
  $('btnHome').classList.toggle('active', name === 'home');
  $('btnPark').classList.toggle('active', name === 'park');
  $('btnDecor').style.display = name === 'home' ? '' : 'none';
  $('walkBanner').style.display = name === 'park' ? 'flex' : 'none';
  rebuildPickables();
  if (name === 'home') {
    dog.root.position.set(0, 0, 0.6);
    dogTarget.set(0, 0, 0.6);
    dog.root.rotation.y = 0;
    camAnim = {
      t: 0, fromPos: camera.position.clone(), toPos: new THREE.Vector3(10.3, 9.1, 13.1),
      fromTgt: controls.target.clone(), toTgt: new THREE.Vector3(0, 1.1, 0),
    };
    toast('回到小屋，点狗狗打开动作菜单');
  } else {
    dog.root.position.set(0, 0, 5.4);
    dogTarget.set(0, 0, 5.4);
    world.owner.position.set(0, 0, 6.8);
    ownerTarget.copy(world.owner.position);
    camAnim = {
      t: 0, fromPos: camera.position.clone(), toPos: new THREE.Vector3(15.6, 14.2, 21.0),
      fromTgt: controls.target.clone(), toTgt: new THREE.Vector3(0, 1.0, -1.0),
    };
    toast('出门遛狗！点地面带路，点设施或邻居小狗互动');
  }
  persist();
}

function feed(fsnack = false) {
  if (isBusy()) return;
  const cost = fsnack ? RULES.actionCost.treat : RULES.actionCost.feed;
  if (state.coins < cost) { toast('硬币不够啦，去社区互动赚点吧'); return; }
  const target = state.scene === 'home'
    ? new THREE.Vector3(2.7, 0, 1.2)
    : new THREE.Vector3(world.owner.position.x + 0.8, 0, world.owner.position.z - 0.8);
  world.kibble.position.set(target.x, 0, target.z + (state.scene === 'home' ? 0.7 : 0));
  world.kibble.visible = true;
  moveDogTo(target.x, target.z, () => {
    dog.setAction('eat', 2.4, () => {
      world.kibble.visible = false;
      const gain = fsnack ? RULES.actionGain.treat : RULES.actionGain.feed;
      setStats({ ...gain, coins: -cost + RULES.coinGain.feed });
      sfx.eat();
      fx.spawn('heart', _tmpV.copy(dog.root.position).add(new THREE.Vector3(0, 1.5, 0)));
      toast(fsnack ? '小零食吃完，亲密度大涨！' : '吃得香喷喷，饱食度 +20');
    });
    sfx.eat();
  });
}

function throwBall() {
  if (isBusy()) return;
  const center = state.scene === 'home' ? new THREE.Vector3(0, 0, 0) : world.owner.position;
  const tx = clamp(center.x + (Math.random() - 0.5) * 5, -4.5, 4.5);
  const tz = clamp(center.z + (Math.random() - 0.5) * 5, -4.5, 4.5);
  dog.ballFrom = dog.root.position.clone();
  dog.ballTarget = new THREE.Vector3(tx, 0, tz);
  world.ball.position.copy(dog.ballFrom).setY(0.6);
  world.ball.visible = true;
  dog.setAction('ball', 3.4, () => {
    setStats(RULES.actionGain.ball);
    setStats({ coins: RULES.coinGain.ball });
    sfx.reward();
    toast('捡回小球啦，心情 +9');
  });
  sfx.ball();
}

export function doAction(id) {
  if (isBusy()) { toast('等 ' + state.name + ' 把当前动作做完～'); return; }
  if (id === 'pet') {
    dog.setAction('pet', 2.2, () => {
      setStats({ ...RULES.actionGain.pet, coins: RULES.coinGain.pet });
      sfx.reward();
    });
    sfx.pet();
    toast('摸摸头～ 眯起眼睛蹭了蹭你');
  } else if (id === 'feed') {
    feed(false);
  } else if (id === 'treat') {
    feed(true);
  } else if (id === 'ball') {
    throwBall();
  } else if (id === 'sit' || id === 'roll' || id === 'handshake' || id === 'spin' || id === 'shake') {
    const gain = RULES.actionGain[id] || RULES.actionGain.sit;
    const dur = id === 'shake' ? 1.6 : id === 'spin' ? 2.0 : 2.3;
    dog.setAction(id, dur, () => {
      setStats({ ...gain, coins: 1 });
      fx.spawn('star', _tmpV.copy(dog.root.position).add(new THREE.Vector3(0, 1.6, 0)));
      sfx.reward();
    });
    sfx.click();
    toast(({ sit: '乖乖坐下了', roll: '翻了个身求摸肚皮', handshake: '抬起小爪子握了握', spin: '原地转了一圈', shake: '呼啦啦甩了甩毛' })[id]);
  }
}

function commandFacility(id) {
  if (isBusy()) return;
  const f = world.facilities[id];
  if (!f) return;
  const action = RULES.facilities[id].action;
  moveDogTo(f.pos.x, f.pos.z, () => {
    dog.setAction(action, action === 'weave' ? 2.6 : 2.4, () => {
      const gain = RULES.actionGain[action] || {};
      setStats({ ...gain, coins: RULES.coinGain[action] || 0 });
      sfx.reward();
      fx.spawn('star', _tmpV.copy(dog.root.position).add(new THREE.Vector3(0, 1.6, 0)));
      toast(RULES.facilities[id].label + ' 完成！');
    });
    if (action === 'drink') { sfx.water(); fx.spawn('water', _tmpV.copy(dog.root.position).add(new THREE.Vector3(0, 0.9, 0)), 5); }
    if (action === 'hoop') sfx.jump();
  });
  toast('带 ' + state.name + ' 去' + RULES.facilities[id].label);
}

function greetNPC(index) {
  if (isBusy()) return;
  const npc = npcs[index];
  const npcPos = npc.root.position;
  const dir = npcPos.clone().sub(dog.root.position).normalize();
  const stop = npcPos.clone().addScaledVector(dir, -1.25);
  moveDogTo(stop.x, stop.z, () => {
    dog.rotation.y = Math.atan2(npcPos.x - dog.root.position.x, npcPos.z - dog.root.position.z);
    npc.rotation.y = Math.atan2(dog.root.position.x - npcPos.x, dog.root.position.z - npcPos.z);
    dog.setAction('greet', 2.4, () => {
      const first = !state.friends[npc.name];
      state.friends[npc.name] = (state.friends[npc.name] || 0) + 1;
      setStats({ ...RULES.actionGain.greet, coins: RULES.coinGain.greet + (first ? 3 : 0) });
      toast(first ? '和 ' + npc.name + ' 成为新朋友，奖励 +5 硬币！' : state.name + ' 又和 ' + npc.name + ' 打了个招呼');
    });
    npc.setAction('greet', 2.4);
    const lines = RULES.npcs[index].greeting;
    fx.setBubble(lines[Math.floor(Math.random() * lines.length)], _tmpV.copy(npcPos).add(new THREE.Vector3(0, 1.85, 0)));
    sfx.greet();
    fx.spawn('heart', _tmpV.copy(npcPos).add(new THREE.Vector3(0, 1.5, 0)));
  });
  toast(state.name + ' 跑去和 ' + npc.name + ' 打招呼');
}

function pickAt(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(pickables, true);
  for (const h of hits) {
    let o = h.object;
    while (o && !o.userData.pick) o = o.parent;
    if (o) return { pick: o.userData.pick, point: h.point };
  }
  return null;
}

const caress = createCaress({
  canvas, camera, controls,
  getDog: () => dog,
  getState: () => state,
  isBusy,
  pickAt,
  fx, sfx,
  onReward: (zone, count) => {
    setStats({ affection: 1, mood: 1, coins: count % 4 === 0 ? 1 : 0 });
    if (count % 3 === 0) sfx.reward();
  },
  onTap: (e) => showActionRing(e.clientX, e.clientY),
});

// —— 相框自由拖动：把鼠标射线投影到相框所在墙面，换算成墙面坐标后夹紧并移动 ——
function wallHit(event, wall) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const plane = wall === 'left' ? _framePlaneLeft : _framePlaneBack;
  if (!raycaster.ray.intersectPlane(plane, _frameHit)) return null;
  return { x: wall === 'left' ? _frameHit.z : _frameHit.x, y: _frameHit.y };
}

function startFrameDrag(event, id) {
  const frame = world.photoFrames.getFrame(id);
  const cur = world.photoFrames.getPos(id);
  const hit = frame ? wallHit(event, frame.wall) : null;
  if (!frame || !cur || !hit) return false;
  camAnim = null;
  frameDrag = {
    id, wall: frame.wall,
    offX: cur.x - hit.x, offY: cur.y - hit.y,
    pointerId: event.pointerId, moved: false,
  };
  controls.enabled = false;
  document.body.classList.add('dragging-frame');
  canvas.style.cursor = 'grabbing';
  hoverFrame = id;
  world.photoFrames.setHover(id);
  try { canvas.setPointerCapture(event.pointerId); } catch (_) {}
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('open'));
  return true;
}

function moveFrameDrag(event) {
  if (!frameDrag || event.pointerId !== frameDrag.pointerId) return;
  const hit = wallHit(event, frameDrag.wall);
  if (!hit) return;
  world.photoFrames.setPos(frameDrag.id, hit.x + frameDrag.offX, hit.y + frameDrag.offY);
  frameDrag.moved = true;
}

function endFrameDrag(event) {
  if (!frameDrag) return;
  const drag = frameDrag;
  frameDrag = null;
  controls.enabled = true;
  document.body.classList.remove('dragging-frame');
  try {
    if (drag.pointerId !== undefined && canvas.hasPointerCapture?.(drag.pointerId)) canvas.releasePointerCapture(drag.pointerId);
  } catch (_) {}
  if (drag.moved) {
    state.framePositions = world.photoFrames.getPositions();
    persist();
    toast('相框位置已保存，可继续拖动或点「完成」退出');
  }
  if (movingFrames) {
    const id = event ? frameAt(event) : null;
    hoverFrame = id;
    world.photoFrames.setHover(id);
    canvas.style.cursor = id ? 'grab' : '';
  } else {
    clearFrameHover();
  }
}

// —— 相框尺寸：调整模式下每只相框右下角有一个圆形手柄，拖动即可等比缩放（保持 16:9 / 9:16） ——
function buildFrameHandles() {
  const root = $('frameHandles');
  if (!root || frameHandles.size) return;
  for (const f of world.photoFrames.list()) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'frame-handle';
    el.dataset.frame = f.id;
    el.title = '拖动调整相框大小（保持比例）';
    el.setAttribute('aria-label', f.label + ' 拖动调整大小');
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (startScaleDrag(e, f.id)) {
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (scaleDrag && e.pointerId === scaleDrag.pointerId) moveScaleDrag(e);
    });
    el.addEventListener('pointerup', (e) => {
      if (scaleDrag) endScaleDrag(e);
    });
    el.addEventListener('pointercancel', () => { if (scaleDrag) endScaleDrag(); });
    root.appendChild(el);
    frameHandles.set(f.id, el);
  }
}

function updateFrameHandles() {
  const root = $('frameHandles');
  if (!root) return;
  const show = movingFrames && state.scene === 'home' && !placing;
  root.classList.toggle('show', show);
  if (!show) return;
  for (const [id, el] of frameHandles) {
    const f = world.photoFrames.getFrame(id);
    if (!f) continue;
    f.group.updateMatrixWorld(true);
    _handleV.set(f.w / 2, -f.h / 2, f.barDepth).applyMatrix4(f.group.matrixWorld).project(camera);
    const sx = (_handleV.x * 0.5 + 0.5) * innerWidth;
    const sy = (-_handleV.y * 0.5 + 0.5) * innerHeight;
    const visible = _handleV.z < 1 && sx > -28 && sx < innerWidth + 28 && sy > -28 && sy < innerHeight + 28;
    el.style.display = visible ? '' : 'none';
    el.style.left = Math.round(sx) + 'px';
    el.style.top = Math.round(sy) + 'px';
    el.classList.toggle('active', !!scaleDrag && scaleDrag.id === id);
  }
}

function startScaleDrag(event, id) {
  const frame = world.photoFrames.getFrame(id);
  const cur = world.photoFrames.getPos(id);
  const hit = frame ? wallHit(event, frame.wall) : null;
  if (!frame || !cur || !hit) return false;
  camAnim = null;
  // 以相框中心为基准：拖得越远相框越大，拖回中心则缩小
  const d0 = Math.hypot(hit.x - cur.x, hit.y - cur.y);
  if (d0 < 0.08) return false;
  scaleDrag = {
    id, wall: frame.wall, cx: cur.x, cy: cur.y,
    startK: frame.k, startDist: d0, pointerId: event.pointerId, moved: false,
  };
  controls.enabled = false;
  document.body.classList.add('dragging-frame-size');
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('open'));
  return true;
}

function moveScaleDrag(event) {
  if (!scaleDrag || event.pointerId !== scaleDrag.pointerId) return;
  const hit = wallHit(event, scaleDrag.wall);
  if (!hit) return;
  const d = Math.hypot(hit.x - scaleDrag.cx, hit.y - scaleDrag.cy);
  if (d < 0.05) return;
  const k = scaleDrag.startK * (d / scaleDrag.startDist);
  const r = world.photoFrames.setSize(scaleDrag.id, k);
  if (!r) return;
  scaleDrag.moved = true;
}

function endScaleDrag() {
  if (!scaleDrag) return;
  const drag = scaleDrag;
  scaleDrag = null;
  controls.enabled = true;
  document.body.classList.remove('dragging-frame-size');
  if (drag.moved) {
    state.frameSizes = world.photoFrames.getSizes();
    state.framePositions = world.photoFrames.getPositions();
    persist();
    const f = world.photoFrames.getFrame(drag.id);
    toast('相框尺寸已保存（' + Math.round((f?.k || 1) * 100) + '%），可继续拖动调整');
  }
}

canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY };
  if (movingFrames && e.button === 0 && state.scene === 'home' && !placing) {
    const id = frameAt(e);
    if (id && startFrameDrag(e, id)) {
      // 阻止 OrbitControls 在同一事件里开始旋转视角
      e.stopImmediatePropagation();
    }
  }
}, true);

// 悬停相框时高亮并显示手型光标：只对相框自身做射线检测，不触碰高面数宠物模型
function frameAt(event) {
  if (state.scene !== 'home' || placing) return null;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(world.photoFrames.hitMeshes, false);
  if (!hits.length) return null;
  let o = hits[0].object;
  while (o && !o.userData.pick) o = o.parent;
  return o && o.userData.pick.type === 'frame' ? o.userData.pick.id : null;
}
canvas.addEventListener('pointermove', (e) => {
  if (frameDrag) { moveFrameDrag(e); return; }
  if (e.buttons || placing || state.scene !== 'home') { clearFrameHover(); return; }
  const id = frameAt(e);
  if (id === hoverFrame) return;
  hoverFrame = id;
  world.photoFrames.setHover(id);
  canvas.style.cursor = id ? (movingFrames ? 'grab' : 'pointer') : '';
});
canvas.addEventListener('pointerleave', () => { if (!frameDrag) clearFrameHover(); });
canvas.addEventListener('pointercancel', (e) => { if (frameDrag) endFrameDrag(e); });
window.addEventListener('blur', () => { if (frameDrag) endFrameDrag(); if (scaleDrag) endScaleDrag(); });
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (frameDrag) { endFrameDrag(); return; }
  if (scaleDrag) { endScaleDrag(); return; }
  if (movingFrames) applyFrameMove(false);
});
canvas.addEventListener('pointerup', e => {
  if (frameDrag) { endFrameDrag(e); return; }
  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
  sfx.unlock();
  const hit = pickAt(e);
  if (!hit) return;
  const p = hit.pick;

  if (placing) {
    if (p.type === 'ground' && p.area === 'home') {
      const x = clamp(hit.point.x, -5.2, 5.2);
      const z = clamp(hit.point.z, -5.2, 5.2);
      const obj = createPlaceable(placing, world.homeM);
      obj.position.set(x, 0.02, z);
      world.placeablesRoot.add(obj);
      state.placed.push({ id: placing, x, z });
      persist();
      sfx.reward();
      toast('摆好啦！再次点击「布置」可继续摆放');
    }
    return;
  }

  if (p.type === 'dog') return; // 单击由 caress.onTap 弹动作环，按住拖动进入连续顺毛
  if (p.type === 'frame' && state.scene === 'home') {
    if (movingFrames) { toast('按住相框拖动就能换位置，松手自动保存'); return; }
    sfx.click();
    openFramePanel(p.id);
    return;
  }
  if (p.type === 'npc' && state.scene === 'park') { greetNPC(p.index); return; }
  if (p.type === 'facility' && state.scene === 'park') { commandFacility(p.id); return; }
  if (p.type === 'owner' && state.scene === 'park') {
    if (isBusy()) { toast('等 ' + state.name + ' 把当前动作做完～'); return; }
    const backX = world.owner.position.x - Math.sin(world.owner.rotation.y) * 1.35;
    const backZ = world.owner.position.z - Math.cos(world.owner.rotation.y) * 1.35;
    moveDogTo(backX, backZ);
    toast(state.name + ' 跑到主人脚边啦');
    return;
  }
  if (p.type === 'ground') {
    if (state.scene === 'home') {
      moveDogTo(clamp(hit.point.x, -5.4, 5.4), clamp(hit.point.z, -5.4, 5.4));
      fx.spawn('dust', _tmpV.copy(hit.point).setY(0.1));
    } else {
      ownerTarget.set(clamp(hit.point.x, -17, 17), 0, clamp(hit.point.z, -17, 17));
      toast('带 ' + state.name + ' 过去～');
    }
  }
});

export function setCoat(i) {
  state.coat = i;
  dog.setCoat(i);
  [...$('swatches').children].forEach((el, idx) => el.classList.toggle('sel', idx === i));
  const c = COATS[i];
  toast('换上「' + c.name + '」' + (c.species === 'cat' ? '猫咪' : '柴犬') + '形象');
  updateHUD(state);
  persist();
}

export function setCollar(i) {
  state.collar = i;
  dog.setCollar(i);
  [...$('collarChips').children].forEach((el, idx) => el.classList.toggle('sel', idx === i));
  persist();
}

export function setEarStyle(type) {
  state.earStyle = type;
  dog.setEarStyle(type);
  document.querySelectorAll('[data-ear]').forEach(el => el.classList.toggle('sel', el.dataset.ear === type));
  toast(type === 'perky' ? '耳朵竖起来更精神了' : '耳朵垂下来更温顺了');
  persist();
}

export function setName(name) {
  state.name = name;
  dog.name = name;
  updateHUD(state);
  persist();
}

// —— 墙上相框：自由调整位置 ——
function applyFrameMove(on, quiet = false) {
  on = !!on;
  if (on && state.scene !== 'home') {
    if (!quiet) toast('先回到小屋再调整相框位置');
    return false;
  }
  if (movingFrames === on) return movingFrames;
  if (frameDrag) endFrameDrag();
  if (scaleDrag) endScaleDrag();
  movingFrames = on;
  if (on) buildFrameHandles();
  if (on && placing) {
    placing = null;
    document.body.classList.toggle('mode-place', false);
  }
  hoverFrame = null;
  world.photoFrames.setHover(null);
  canvas.style.cursor = '';
  document.body.classList.toggle('mode-framemove', movingFrames);
  window.dispatchEvent(new CustomEvent('framemovechange', { detail: movingFrames }));
  if (!quiet) {
    toast(movingFrames
      ? '相框调整模式：拖动相框换位置，拖右下角圆点改大小（保持比例），松手自动保存；点「完成」或按 Esc 退出'
      : '已退出相框调整模式');
  }
  return movingFrames;
}

export function setFrameMove(on = !movingFrames, quiet = false) {
  return applyFrameMove(on, quiet);
}

export function resetFramePositions() {
  if (state.scene !== 'home') { toast('先回到小屋再调整相框位置'); return; }
  if (frameDrag) endFrameDrag();
  if (scaleDrag) endScaleDrag();
  world.photoFrames.resetLayout();
  state.framePositions = {};
  state.frameSizes = {};
  persist();
  toast('已恢复相框默认位置与尺寸');
}

// 相框面板里的尺寸滑块：按比例缩放，返回夹紧后的实际倍率与尺寸
export function setFrameSize(id, k) {
  if (state.scene !== 'home') { toast('先回到小屋再调整相框尺寸'); return null; }
  const r = world.photoFrames.setSize(id, k);
  if (!r) return null;
  state.frameSizes = world.photoFrames.getSizes();
  state.framePositions = world.photoFrames.getPositions();
  persist();
  return r;
}

export function getFrameRange(id) {
  return world.photoFrames.getSizeRange(id);
}

export function startPlacing(id) {
  if (state.scene !== 'home') { toast('先回到小屋再布置哦'); return; }
  if (movingFrames) applyFrameMove(false, true);
  placing = placing === id ? null : id;
  if (placing) {
    hoverFrame = null;
    world.photoFrames.setHover(null);
    canvas.style.cursor = '';
  }
  document.body.classList.toggle('mode-place', !!placing);
  toast(placing ? '布置模式：点小屋地面放「' + RULES.placeables.find(p => p.id === id).label + '」，再点按钮退出' : '退出布置模式');
}

// —— 墙上相框：选择 / 上传 / 移除照片 ——
export function getFrameList() {
  return world.photoFrames.list();
}

export function getWallPhotos() {
  return state.photos;
}

export function selectFrame(id) {
  if (!world.photoFrames.getFrame(id)) return;
  openFramePanel(id);
}

export async function uploadFramePhoto(id, file) {
  const frame = world.photoFrames.getFrame(id);
  if (!frame) return { ok: false, error: '相框不存在' };
  toast('正在把照片装进「' + frame.label + '」…');
  try {
    const { dataUrl, canvas } = await fileToWallPhoto(file, frame.aspect);
    world.photoFrames.setPhotoCanvas(id, canvas);
    state.photos[id] = dataUrl;
    const saved = saveWallPhotos(state.photos);
    window.dispatchEvent(new CustomEvent('wallphotoschange'));
    if (!saved) {
      toast('照片已装进相框，但浏览器存储空间不足，刷新后可能丢失');
      return { ok: true, saved: false };
    }
    sfx.reward();
    toast('照片已经装进「' + frame.label + '」啦');
    return { ok: true, saved: true };
  } catch (err) {
    toast(err?.message || '照片处理失败，请换一张试试');
    return { ok: false, error: err?.message || 'failed' };
  }
}

export function clearFramePhoto(id) {
  const frame = world.photoFrames.getFrame(id);
  if (!frame) return false;
  if (!state.photos[id] && !frame.hasPhoto) {
    toast('这个相框还是空的，点「上传照片」放一张吧');
    return false;
  }
  delete state.photos[id];
  saveWallPhotos(state.photos);
  world.photoFrames.clearPhoto(id);
  window.dispatchEvent(new CustomEvent('wallphotoschange'));
  sfx.click();
  toast('照片已从「' + frame.label + '」取下');
  return true;
}

export function getPetMode() {
  return petMode;
}

export function isNight() {
  return lighting.isNight;
}

export function toggleDayNight() {
  const next = lighting.isNight ? 0 : 1;
  lighting.setNight(next);
  budget.invalidate();
  toast(next ? '夜色降临，灯光柔和下来' : '天亮了，阳光洒进小屋');
  return next;
}

const MODEL_LABEL = { cartoon: '卡通柴犬', real: 'Tripo 写实柴犬', mint: 'Mint 写实柴犬', golden: 'Grab3D 写实金毛' };

function detachGlb() {
  if (!glbPet) return;
  scene.remove(glbPet.root);
  glbPet.dispose();
  glbPet = null;
  glbKey = '';
  glbStats = null;
}

function countGlbStats(model) {
  let tris = 0, bones = 0;
  const texs = new Set();
  model.traverse((o) => {
    if (o.isBone) bones++;
    if (o.isMesh && o.geometry) {
      const g = o.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
        if (!m) continue;
        for (const v of Object.values(m)) if (v?.isTexture) texs.add(v);
      }
    }
  });
  return { triangles: Math.round(tris), bones, textures: texs.size };
}

export async function setPetModel(mode) {
  if (!MODEL_LABEL[mode]) return { mode: petMode, note: '未知形象' };
  if (mode === petMode && (mode === 'cartoon' || glbKey === mode)) {
    return { mode: petMode, note: '当前已经是' + MODEL_LABEL[mode] };
  }
  const interrupted = cancelActiveAction();
  const pos = dog.root.position.clone();
  const yaw = dog.root.rotation.y;

  if (mode === 'cartoon') {
    detachGlb();
    scene.remove(cartoonDog.root);
    cartoonDog.root.position.copy(pos);
    cartoonDog.root.rotation.y = yaw;
    scene.add(cartoonDog.root);
    dog = cartoonDog;
    petMode = 'cartoon';
  } else {
    // 先加载成功再释放旧模型，避免加载失败时把当前宠物一起销毁
    let nextPet = glbKey === mode ? glbPet : null;
    if (!nextPet) {
      toast(`正在加载${MODEL_LABEL[mode]}…`);
      nextPet = await loadGlbPet(MODEL_FILES[mode] || MODEL_FILES.shiba);
      nextPet.name = state.name;
    }
    if (nextPet !== glbPet) detachGlb();
    glbPet = nextPet;
    glbKey = mode;
    glbStats = countGlbStats(glbPet.model);
    scene.remove(cartoonDog.root);
    glbPet.root.position.copy(pos);
    glbPet.root.rotation.y = yaw;
    scene.add(glbPet.root);
    dog = glbPet;
    petMode = mode;
  }
  state.petModel = petMode;
  rebuildPickables();
  persist();
  notifyModelChange();
  const prefix = interrupted ? '已结束当前动作。' : '';
  const note = mode === 'cartoon'
    ? '已切回卡通柴犬：可换毛色/耳型/项圈与完整关节动画'
    : `已切换${MODEL_LABEL[mode]}：${glbStats.bones} 骨 / ${glbStats.triangles} 面 / ${glbPet.clips.length} 组动画`;
  return { mode: petMode, note: prefix + note + (mode === 'cartoon' ? '' : '（换毛色/耳型仅卡通模式可用）') };
}

function notifyModelChange() {
  window.dispatchEvent(new CustomEvent('petmodelchange', { detail: petMode }));
}

export function resetSave() {
  try { localStorage.removeItem('wangwang_community_save'); } catch (_) {}
  location.reload();
}

function colorName([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max - min < 26) return r > 210 ? '米白' : r > 130 ? '中性灰' : '深灰黑';
  if (r > g && g > b) return r > 200 ? '橘黄' : '赤棕';
  if (r > b && g > b) return '浅黄褐';
  if (b >= r) return '冷灰蓝';
  return '暖棕';
}

export function analyzePhoto(file) {
  if (!file || !String(file.type || '').startsWith('image/')) {
    toast('请选择图片文件');
    $('photoInput').value = '';
    return;
  }
  const img = new Image();
  const cleanup = () => { URL.revokeObjectURL(img.src); $('photoInput').value = ''; };
  img.onerror = () => { toast('图片读取失败，请换一张试试'); cleanup(); };
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, 32, 32);
    const d = ctx.getImageData(0, 0, 32, 32).data;
    const zones = [[], [], []];
    let allR = 0, allG = 0, allB = 0, n = 0;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const i = (y * 32 + x) * 4;
        if (d[i + 3] < 128) continue;
        const r = d[i], g = d[i + 1], b = d[i + 2];
        zones[Math.min(2, Math.floor(y / 11))].push([r, g, b]);
        allR += r; allG += g; allB += b; n++;
      }
    }
    if (!n) { toast('图片没有可用像素'); cleanup(); return; }
    const avg = (arr) => {
      if (!arr.length) return [allR / n, allG / n, allB / n];
      const s = arr.reduce((a, v) => [a[0] + v[0], a[1] + v[1], a[2] + v[2]], [0, 0, 0]);
      return [s[0] / arr.length, s[1] / arr.length, s[2] / arr.length];
    };
    const main = avg(zones[1]);
    const top = avg(zones[0]);
    const bottom = avg(zones[2]);
    const brightness = (main[0] + main[1] + main[2]) / 3;
    const warmth = main[0] - main[2];
    const spread = rgbDist(top, bottom);

    let best = 0, bestScore = Infinity;
    COATS.forEach((coat, i) => {
      const base = hexToRgb(coat.base), cream = hexToRgb(coat.cream);
      const score = rgbDist(main, base) * 0.65 + rgbDist(bottom, cream) * 0.2 + rgbDist(top, base) * 0.15
        + Math.abs(warmth - (base[0] - base[2])) * 0.25;
      if (score < bestScore) { bestScore = score; best = i; }
    });
    showPhotoReport({
      mainHex: main.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''),
      mainName: colorName(main),
      brightness: brightness > 165 ? '明亮' : brightness > 95 ? '适中' : '偏暗',
      warmth: warmth > 18 ? '暖色调' : warmth < -12 ? '冷色调' : '中性',
      pattern: spread > 70 ? '上下分区明显（疑有里白/花纹）' : '整体色块均匀',
      coatName: COATS[best].name,
      match: Math.round(clamp(100 - bestScore * 0.32, 58, 97)),
    });
    const apply = async () => {
      // 毛色/耳型只作用于参数化卡通模型，避免用户在写实模式下上传照片得到「无任何变化」
      if (petMode !== 'cartoon') {
        try { await setPetModel('cartoon'); } catch (_) {}
      }
      setCoat(best);
      sfx.reward();
      toast('已按三区色彩特征匹配「' + COATS[best].name + '」');
    };
    apply().finally(cleanup);
  };
  img.src = URL.createObjectURL(file);
}

function restorePlaced() {
  for (const item of state.placed) {
    const obj = createPlaceable(item.id, world.homeM);
    obj.position.set(item.x, 0.02, item.z);
    world.placeablesRoot.add(obj);
  }
}

function updateDog(dt, t) {
  const a = dog.action;
  if (a === 'ball') {
    const p = dog.actionTime / dog.actionDur;
    const bt = dog.ballTarget || new THREE.Vector3(2, 0, 2);
    if (p < 0.5) {
      const k = clamp(p * 2, 0, 1);
      const from = dog.ballFrom || dog.root.position;
      world.ball.position.set(
        from.x + (bt.x - from.x) * k,
        0.18 + Math.sin(k * Math.PI) * 1.35,
        from.z + (bt.z - from.z) * k
      );
      moveTowards(dog.root.position, bt, 4.2, dt);
      faceTowards(dog.root, bt.x, bt.z, dt);
    } else {
      const back = state.scene === 'home' ? new THREE.Vector3(0, 0, 0.6) : world.owner.position;
      const arrived = moveTowards(dog.root.position, back, 4.0, dt);
      faceTowards(dog.root, back.x, back.z, dt);
      world.ball.position.set(dog.root.position.x, 0.18, dog.root.position.z);
    }
    if (p >= 1) world.ball.visible = false;
    return;
  }
  if (a === 'hoop') {
    const p = clamp(dog.actionTime / dog.actionDur, 0, 1);
    const f = world.facilities.hoop;
    dog.root.position.set(f.pos.x, 0, f.pos.z + 1.4 + (-5.0) * p);
    dog.root.rotation.y = Math.PI;
    if (p > 0.48 && p < 0.56) fx.spawn('dust', _tmpV.copy(dog.root.position).setY(0.08));
    return;
  }
  if (a === 'weave') {
    const p = clamp(dog.actionTime / dog.actionDur, 0, 1);
    dog.root.position.set(-6.2 + Math.sin(p * Math.PI * 3) * 0.95, 0, 0.3 - 3.2 * p);
    dog.root.rotation.y = Math.PI + Math.cos(p * Math.PI * 3) * 0.35;
    return;
  }
  if (a !== 'idle' && a !== 'walk') return;

  let goal = dogTarget;
  if (state.scene === 'park' && !pendingCommand) {
    const back = new THREE.Vector3(
      world.owner.position.x - Math.sin(world.owner.rotation.y) * 1.35,
      0,
      world.owner.position.z - Math.cos(world.owner.rotation.y) * 1.35
    );
    goal = back;
  }
  const moving = !moveTowards(dog.root.position, goal, 2.9, dt);
  faceTowards(dog.root, goal.x, goal.z, dt);
  if (moving) {
    if (dog.action !== 'walk') dog.setAction('walk');
  } else {
    if (dog.action === 'walk') dog.setAction('idle');
    if (pendingCommand) {
      const cb = pendingCommand;
      pendingCommand = null;
      cb();
    }
  }
}

function updateOwner(dt, t) {
  if (state.scene !== 'park') return;
  const moving = !moveTowards(world.owner.position, ownerTarget, 2.4, dt);
  faceTowards(world.owner, ownerTarget.x, ownerTarget.z, dt);
  const s = moving ? Math.sin(t * 10) * 0.45 : 0;
  world.ownerParts.legL.rotation.x = s;
  world.ownerParts.legR.rotation.x = -s;
  world.ownerParts.armL.rotation.x = -s * 0.7;
  world.ownerParts.armR.rotation.x = s * 0.5 - 0.2;
}

const clock = new THREE.Clock();
let contextLost = false;
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  contextLost = true;
  toast('图形上下文暂时丢失，正在恢复…');
});
canvas.addEventListener('webglcontextrestored', () => {
  contextLost = false;
  clock.getDelta();
  toast('画面已恢复');
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) clock.getDelta(); });

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  budget.applyPixelRatio();
  budget.invalidate();
});

function tick() {
  requestAnimationFrame(tick);
  if (contextLost) return;
  const raw = clock.getDelta();
  const dt = Math.min(raw, 0.05);
  const t = clock.elapsedTime;
  if (budget.sample(raw * 1000)) budget.applyPixelRatio();
  lighting.update(dt);
  world.setHomeNight(lighting.night);

  if (camAnim) {
    camAnim.t = Math.min(1, camAnim.t + dt * 1.6);
    const k = 1 - Math.pow(1 - camAnim.t, 3);
    camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, k);
    controls.target.lerpVectors(camAnim.fromTgt, camAnim.toTgt, k);
    controls.enabled = camAnim.t >= 1;
    if (camAnim.t >= 1) camAnim = null;
  }

  decayTimer += dt;
  if (decayTimer > 30) {
    decayTimer = 0;
    state.fullness = clamp(state.fullness - RULES.decayPerMinute.fullness * 0.5, 0, 100);
    state.mood = clamp(state.mood - RULES.decayPerMinute.mood * 0.5, 0, 100);
    updateHUD(state);
  }

  const prevX = dog.root.position.x, prevZ = dog.root.position.z;
  updateOwner(dt, t);
  updateDog(dt, t);
  dogSpeed = Math.hypot(dog.root.position.x - prevX, dog.root.position.z - prevZ) / Math.max(dt, 0.001);
  if (glbPet && petMode !== 'cartoon') {
    glbPet.setMoveSpeed(dogSpeed);
    let look = null;
    if (dog.action === 'ball' && world.ball.visible) look = world.ball.position;
    else if (caress.active) {
      raycaster.setFromCamera(pointer, camera);
      look = raycaster.ray.intersectPlane(_lookPlane, _tmpV);
    } else if (state.scene === 'park') look = world.owner.position;
    glbPet.setLookTarget(look);
  }
  dog.update(dt, t, fx);
  for (const n of npcs) n.update(dt, t, null);
  world.animate(t, dog.action);

  world.ownerParts.handAnchor.getWorldPosition(_hand);
  dog.root.getWorldPosition(_collar);
  _collar.y += 0.87;
  fx.updateLeash(_hand, _collar, state.scene === 'park');
  fx.update(dt, camera);
  controls.update();
  isCaressing = caress.active;
  const active = !!camAnim || dog.action !== 'idle' || pendingCommand !== null || isCaressing;
  budget.requestShadow(performance.now(), active);
  renderer.render(scene, camera);
  updateFrameHandles();
}

async function boot() {
  const params = new URLSearchParams(location.search);
  if (params.has('coat')) {
    const ci = Number(params.get('coat'));
    if (Number.isInteger(ci) && ci >= 0 && ci < COATS.length) {
      state.coat = ci;
      dog.setCoat(ci);
    }
  }
  const walkSpot = params.get('spot');
  if (walkSpot) $('walkSpotName').textContent = walkSpot;
  else {
    try {
      const savedSpot = JSON.parse(localStorage.getItem('wangwang_walk_spot') || 'null');
      if (savedSpot && savedSpot.title) $('walkSpotName').textContent = savedSpot.title;
    } catch (_) {}
  }
  restorePlaced();
  setEarStyle(state.earStyle);
  // 先恢复写实模型再初始化 UI，避免存档标记 real/golden 但加载失败时按钮与实际模型不一致
  const modelParam = params.get('model');
  const wantModel = modelParam === 'golden' ? 'golden'
    : modelParam === 'mint' ? 'mint'
      : (modelParam === 'rigged' || modelParam === 'soft') ? 'real'
        : state.petModel;
  if (wantModel !== 'cartoon') {
    try {
      await setPetModel(wantModel);
    } catch (err) {
      console.warn('real pet restore failed:', err);
      state.petModel = 'cartoon';
      persist();
      toast('写实模型加载失败，已自动切回卡通形象');
    }
  }
  if (params.get('time') === 'night') lighting.setNight(1, true);
  initUI({
    state, setScene, doAction, setCoat, setCollar, setEarStyle, setName,
    startPlacing, resetSave, analyzePhoto, setPetModel, getPetMode,
    toggleDayNight, isNight,
    getFrameList, getWallPhotos, selectFrame, uploadFramePhoto, clearFramePhoto,
    setFrameMove, resetFramePositions, setFrameSize, getFrameRange,
  });
  setScene(params.get('scene') === 'park' ? 'park' : 'home');
  updateHUD(state);
  // 只读验收快照：便于回归检查状态机、耳朵变换与拾取坐标，不提供写接口
  window.__petDebug = {
    snapshot: () => {
      const project = (pos, y) => {
        const v = pos.clone().setY(y).project(camera);
        return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
      };
      return {
        petMode, action: dog.action, busy: isBusy(), pending: !!pendingCommand,
        night: lighting.isNight, nightBlend: lighting.night, exposure: renderer.toneMappingExposure,
        homeLight: (() => {
          const w = world.homeLights.windowSun;
          const c = w.shadow.camera;
          return {
            intensity: +w.intensity.toFixed(2), cast: w.castShadow,
            map: w.shadow.map ? w.shadow.map.width : 0, cam: [c.left, c.right, c.top, c.bottom],
          };
        })(),
        pixelRatio: budget.pixelRatio, budgetLevel: budget.level,
        caressing: caress.active, caressZone: caress.zone, caressStrokes: caress.strokes,
        glbKey, glbStats,
        realFurBundles: glbPet ? glbPet.furMeshes.length : 0,
        realFurInstances: glbPet ? glbPet.furMeshes.reduce((a, m) => a + m.count, 0) : 0,
        realMorphTargets: glbPet ? Object.keys(glbPet.morphIndex) : [],
        realMorphInfluences: glbPet ? glbPet.getMorphInfluences() : [],
        floorTextures: (() => {
          const fm = world.homeM.floorWood;
          return {
            diff: !!(fm.map?.image?.width), normal: !!(fm.normalMap?.image?.width),
            size: fm.map?.image?.width || 0,
            repeat: fm.map ? [fm.map.repeat.x, fm.map.repeat.y] : null,
            roughness: fm.roughness, env: fm.envMapIntensity,
          };
        })(),
        cartoonEars: cartoonDog.ears.map(e => e.rotation.z),
        frames: world.photoFrames.debugInfo(),
        wallPhotos: Object.keys(state.photos),
        hoverFrame,
        frameMoveMode: movingFrames,
        frameDragging: !!frameDrag,
        frameScaling: !!scaleDrag,
        framePositions: world.photoFrames.getPositions(),
        frameSizes: world.photoFrames.getSizes(),
        frameHandleScreens: [...frameHandles.entries()].map(([id, el]) => ({
          id, x: parseInt(el.style.left || '0', 10), y: parseInt(el.style.top || '0', 10),
          display: el.style.display || '', visible: getComputedStyle(el).display !== 'none',
        })),
        frameScreens: world.photoFrames.list().map(f => {
          const v = f.center.clone().project(camera);
          return {
            id: f.id, label: f.label, hasPhoto: f.hasPhoto,
            x: Math.round((v.x * 0.5 + 0.5) * innerWidth),
            y: Math.round((-v.y * 0.5 + 0.5) * innerHeight),
          };
        }),
        ballVisible: world.ball.visible, kibbleVisible: world.kibble.visible,
        ownerScreen: project(world.owner.position, 1),
        dogScreen: project(dog.root.position, 0.8),
        projectLocal: (x, y, z) => {
          const v = dog.root.localToWorld(new THREE.Vector3(x, y, z)).project(camera);
          return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
        },
        hitTest: (cx, cy) => {
          const r = canvas.getBoundingClientRect();
          const h = pickAt({ clientX: cx, clientY: cy, rect: r });
          return h ? { pick: h.pick, local: dog.root.worldToLocal(h.point.clone()).toArray() } : null;
        },
      };
    },
  };
  window.__appReady = true;
  $('loading')?.remove();
  tick();
}
boot().catch((err) => {
  console.error('boot failed:', err);
  window.__appReady = false;
});
