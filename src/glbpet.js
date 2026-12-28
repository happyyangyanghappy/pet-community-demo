import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, damp } from './utils.js';

const PI = Math.PI;
const MODEL_YAW = -PI / 2;   // Tripo 模型头朝 +X，转到与游戏一致的 +Z
const MODEL_SCALE = 3.0;     // 原始高 0.646 → scaled ≈ 1.94，匹配卡通狗体量
const FADE = 0.18;           // 动作剪辑交叉淡入淡出时长

// 游戏动作 → Blender 导出的动画剪辑名
const ACTION_CLIP = {
  idle: 'idle', walk: 'walk', ball: 'walk', pet: 'pet',
  eat: 'eat', drink: 'drink', sit: 'sit', handshake: 'handshake',
  spin: 'idle', shake: 'shake', roll: 'idle', hoop: 'hoop',
  weave: 'walk', greet: 'greet',
};

// 有骨骼剪辑接管的动作只补刚体位移，避免与关节动画叠加变形
function rigidFor(action, p, t, rigged) {
  const s = Math.sin;
  const abs = Math.abs;
  if (rigged) {
    switch (action) {
      case 'idle': return { rx: 0, ry: 0, rz: 0, y: 0, sy: 1 };
      case 'walk': case 'ball': case 'weave':
        return { rx: 0, ry: 0, rz: 0, y: abs(s(t * 8)) * 0.035, sy: 1 };
      case 'pet': case 'eat': case 'drink': case 'handshake':
        return { rx: 0, ry: 0, rz: 0, y: 0, sy: 1 };
      case 'sit': {
        const k = s(p * PI);
        return { rx: 0, ry: 0, rz: 0, y: -k * 0.18, sy: 1 - k * 0.08 };
      }
      case 'shake': return { rx: 0, ry: 0, rz: s(t * 22) * 0.10, y: 0, sy: 1 };
      case 'hoop': return { rx: 0, ry: 0, rz: 0, y: s(p * PI) * 0.72, sy: 1 };
      case 'spin': return { rx: 0, ry: p * PI * 2, rz: 0, y: 0, sy: 1 };
      case 'roll': return { rx: 0, ry: 0, rz: p * PI * 2, y: 0.34, sy: 1 };
      case 'greet': return { rx: 0, ry: 0, rz: 0, y: abs(s(t * 8)) * 0.02, sy: 1 };
      default: return { rx: 0, ry: 0, rz: 0, y: 0, sy: 1 };
    }
  }
  // 兼容旧版无骨骼静态 GLB 的刚体近似动作
  switch (action) {
    case 'idle':
      return { rx: 0, ry: 0, rz: s(t * 1.2) * 0.012, y: s(t * 2.1) * 0.008, sy: 1 + s(t * 2.1) * 0.01 };
    case 'walk': case 'ball':
      return { rx: s(t * 16) * 0.03, ry: 0, rz: s(t * 8) * 0.05, y: abs(s(t * 8)) * 0.085, sy: 1 };
    case 'pet': {
      const k = s(p * PI);
      return { rx: k * 0.30, ry: 0, rz: 0, y: -k * 0.05, sy: 1 - k * 0.03 };
    }
    case 'eat': {
      const k = s(p * PI);
      return { rx: k * 0.52 + s(t * 14) * 0.03, ry: 0, rz: 0, y: -k * 0.12, sy: 1 };
    }
    case 'drink': {
      const k = s(p * PI);
      return { rx: k * 0.45, ry: 0, rz: 0, y: -k * 0.10, sy: 1 };
    }
    case 'sit': {
      const k = s(p * PI);
      return { rx: -k * 0.28, ry: 0, rz: 0, y: -k * 0.22, sy: 1 - k * 0.10 };
    }
    case 'handshake':
      return { rx: -s(p * PI) * 0.18, ry: s(t * 10) * 0.08, rz: s(t * 10) * 0.12, y: s(p * PI) * 0.06, sy: 1 };
    case 'spin':
      return { rx: 0, ry: p * PI * 2, rz: 0, y: abs(s(p * PI * 2)) * 0.06, sy: 1 };
    case 'shake':
      return { rx: 0, ry: 0, rz: s(t * 22) * 0.18, y: abs(s(t * 22)) * 0.02, sy: 1 };
    case 'roll':
      return { rx: 0, ry: 0, rz: p * PI * 2, y: 0.34, sy: 1 };
    case 'hoop':
      return { rx: s(p * PI) * 0.18, ry: 0, rz: 0, y: s(p * PI) * 0.72, sy: 1 };
    case 'weave':
      return { rx: 0, ry: 0, rz: s(t * 10) * 0.14, y: abs(s(t * 10)) * 0.04, sy: 1 };
    case 'greet':
      return { rx: -s(p * PI) * 0.14, ry: s(t * 8) * 0.16, rz: 0, y: abs(s(t * 8)) * 0.03, sy: 1 };
    default:
      return { rx: 0, ry: 0, rz: 0, y: 0, sy: 1 };
  }
}

export async function loadGlbPet(url = './models/shiba_tripo_rigged.glb') {
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = new THREE.Group();
  const rig = new THREE.Group();
  const model = gltf.scene;

  model.rotation.y = MODEL_YAW;
  model.scale.setScalar(MODEL_SCALE);
  model.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = true;
      // 场景无 IBL，用贴图自发光轻微补亮 PBR 暗部，不额外增加光源
      if (o.material && o.material.map) {
        o.material.emissive.setHex(0xffffff);
        o.material.emissiveMap = o.material.map;
        o.material.emissiveIntensity = 0.22;
      }
    }
  });

  root.add(rig);
  rig.add(model);
  root.userData.pick = { type: 'dog' };

  const clips = gltf.animations || [];
  const clipMap = new Map(clips.map(c => [c.name, c]));
  const mixer = clips.length ? new THREE.AnimationMixer(model) : null;
  let activeAction = null;

  function playClip(action) {
    if (!mixer) return;
    const clip = clipMap.get(ACTION_CLIP[action] || 'idle') || clipMap.get('idle') || clips[0];
    if (!clip) return;
    const next = mixer.clipAction(clip);
    next.setLoop(THREE.LoopRepeat, Infinity);
    if (activeAction === next) return;
    next.reset().play();
    if (activeAction) activeAction.crossFadeTo(next, FADE, false);
    else next.fadeIn(FADE);
    activeAction = next;
  }
  playClip('idle');

  return {
    root, rig, model, mixer,
    clips,
    isGlb: true,
    hasRig: clips.length > 0,
    species: 'dog',
    name: '豆包',
    action: 'idle',
    actionTime: 0,
    actionDur: 0,
    actionCb: null,
    ballFrom: null,
    ballTarget: null,
    setAction(action, dur = 0, cb = null) {
      this.action = action;
      this.actionTime = 0;
      this.actionDur = dur;
      this.actionCb = cb;
      playClip(action);
    },
    update(dt, t, fx) {
      if (this.mixer) this.mixer.update(dt);
      this.actionTime += dt;
      if (fx && this.action === 'pet' && Math.random() < dt * 4.5) {
        const p = this.root.position.clone();
        p.y += 1.5;
        fx.spawn('heart', p);
      }
      if (fx && this.action === 'shake' && Math.random() < dt * 14) {
        const p = this.root.position.clone();
        p.y += 0.8;
        fx.spawn('water', p);
      }
      if (this.actionDur > 0 && this.actionTime >= this.actionDur) {
        const cb = this.actionCb;
        this.actionCb = null;
        this.setAction('idle');
        if (cb) cb();
      }
      const p = this.actionDur > 0 ? clamp(this.actionTime / this.actionDur, 0, 1) : 0;
      const g = rigidFor(this.action, p, t, this.hasRig);
      const direct = this.action === 'roll' || this.action === 'spin';
      this.rig.rotation.x = direct ? g.rx : damp(this.rig.rotation.x, g.rx, 12, dt);
      this.rig.rotation.y = direct ? g.ry : damp(this.rig.rotation.y, g.ry, 12, dt);
      this.rig.rotation.z = direct ? g.rz : damp(this.rig.rotation.z, g.rz, 12, dt);
      this.rig.position.y = damp(this.rig.position.y, g.y, 12, dt);
      this.rig.scale.y = damp(this.rig.scale.y, g.sy, 12, dt);
    },
    setCoat() {},
    setCollar() {},
    setEarStyle() {},
  };
}
