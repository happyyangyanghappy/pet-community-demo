import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, damp } from './utils.js';

const PI = Math.PI;
const FADE = 0.18;           // 动作剪辑交叉淡入淡出时长

// 游戏动作 → 各模型实际动画剪辑名
const SHIBA_CLIP = {
  idle: 'idle', walk: 'walk', ball: 'walk', pet: 'pet',
  eat: 'eat', drink: 'drink', sit: 'sit', handshake: 'handshake',
  spin: 'idle', shake: 'shake', roll: 'idle', hoop: 'hoop',
  weave: 'walk', greet: 'greet',
};
const GOLDEN_CLIP = {
  idle: 'idle', walk: 'walk', ball: 'run', pet: 'idle',
  eat: 'eat', drink: 'eat', sit: 'sit', handshake: 'sit',
  spin: 'idle', shake: 'idle', roll: 'idle', hoop: 'idle',
  weave: 'walk', greet: 'idle',
};

// 把游戏微动使用的逻辑骨骼名映射到各骨架的实际骨骼名
const GOLDEN_BONES = {
  chest: 'chest', spine: 'spine2', neck: 'neck1', head: 'head',
  earL: 'ear.L', earR: 'ear.R', tail1: 'tail3', tail2: 'tail2',
  pelvis: 'hips',
  flUpper: 'frontUpr.L', flLower: 'frontLwr.L',
  frUpper: 'frontUpr.R', frLower: 'frontLwr.R',
  blUpper: 'rearLeg.L_01', blLower: 'rearLwr.L',
  brUpper: 'rearLeg.R_01', brLower: 'rearLwr.R',
};

const PRESETS = {
  shiba: {
    key: 'shiba', yaw: -PI / 2, scale: 3.0, clip: SHIBA_CLIP, bones: null,
    fur: true, sitSink: 0.30, label: 'Tripo 写实柴犬',
  },
  mint: {
    key: 'mint', yaw: -PI / 2, scale: 1.12, clip: SHIBA_CLIP, bones: null,
    // Mint 柴犬自带 PBR 三贴图（diffuse / ORM / normal），表面已足够写实；实例绒毛在长腿体型上偏噪点，默认关闭
    fur: false,
    sitSink: 0.30, label: 'Mint 写实柴犬',
  },
  golden: {
    key: 'golden', yaw: 0, scale: 2.6, clip: GOLDEN_CLIP, bones: GOLDEN_BONES,
    // 原资产 sit 6.67s / eat 4.17s，坐姿峰值在 4.1s；游戏动作窗口 2.3s / 2.4s，需加速匹配
    clipTimeScale: { sit: 3.0, eat: 2.0 },
    // 金毛用高模烘焙法线表现毛发层次，不套用柴犬骨架的绒毛锚点
    fur: false, sitSink: 0.04, label: 'Grab3D 写实金毛',
  },
};

export const MODEL_FILES = {
  shiba: './models/shiba_tripo_soft.glb',
  mint: './models/shiba_mint_rigged.glb',
  golden: './models/golden_retriever.glb',
};

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();

// 有骨骼剪辑接管的动作只补刚体位移，避免与关节动画叠加变形
function rigidFor(action, p, t, rigged, gait = 0, sitSink = 0.30) {
  const s = Math.sin;
  const abs = Math.abs;
  if (rigged) {
    switch (action) {
      case 'idle': return { rx: 0, ry: 0, rz: 0, y: 0, sy: 1 };
      case 'walk': case 'ball': case 'weave':
        // 爪子落点承重：对角步态每周期两次轻微下沉，避免整只狗机械上下弹
        return { rx: 0, ry: 0, rz: 0, y: abs(s(gait)) * 0.032, sy: 1 };
      case 'pet': case 'eat': case 'drink': case 'handshake':
        return { rx: 0, ry: 0, rz: 0, y: 0, sy: 1 };
      case 'sit': {
        const k = s(p * PI);
        return { rx: 0, ry: 0, rz: 0, y: -k * sitSink, sy: 1 - k * sitSink * 0.2 };
      }
      case 'shake': return { rx: 0, ry: 0, rz: s(t * 22) * 0.10, y: 0, sy: 1 };
      case 'hoop': return { rx: 0, ry: 0, rz: 0, y: s(p * PI) * 0.72, sy: 1 };
      case 'spin': return { rx: 0, ry: p * PI * 2, rz: 0, y: 0, sy: 1 };
      case 'roll': return { rx: 0, ry: 0, rz: p * PI * 2, y: 0.34, sy: 1 };
      case 'greet': return { rx: 0, ry: 0, rz: 0, y: abs(s(t * 8)) * 0.02, sy: 1 };
      default: return { rx: 0, ry: 0, rz: 0, y: 0, sy: 1 };
    }
  }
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

const MODEL_PARAM = new URLSearchParams(location.search).get('model');
export const DEFAULT_MODEL = MODEL_PARAM === 'rigged'
  ? './models/shiba_tripo_rigged.glb'
  : MODEL_PARAM === 'golden' ? MODEL_FILES.golden
    : MODEL_PARAM === 'mint' ? MODEL_FILES.mint : MODEL_FILES.shiba;

export async function loadGlbPet(url = DEFAULT_MODEL) {
  const preset = url.includes('golden_retriever') ? PRESETS.golden
    : url.includes('shiba_mint') ? PRESETS.mint : PRESETS.shiba;
  const gltf = await new GLTFLoader().loadAsync(url);
  const root = new THREE.Group();
  const rig = new THREE.Group();
  const model = gltf.scene;

  model.rotation.y = preset.yaw;
  model.scale.setScalar(preset.scale);
  const bones = {};
  let morphMesh = null;
  let morphIndex = {};
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh && o.morphTargetDictionary) {
      morphMesh = o;
      morphIndex = o.morphTargetDictionary;
    }
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = true;
      // 已有 PMREM 环境反射，自发光只做极轻的暗部保底，保留真实 PBR 高光
      if (o.material && o.material.map) {
        o.material.emissive.setHex(0xffffff);
        o.material.emissiveMap = o.material.map;
        o.material.emissiveIntensity = 0.04;
        o.material.envMapIntensity = 0.46;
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
  let walkAction = null;

  function playClip(action) {
    if (!mixer) return;
    const clip = clipMap.get(preset.clip[action] || 'idle') || clipMap.get('idle') || clips[0];
    if (!clip) return;
    const next = mixer.clipAction(clip);
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.timeScale = preset.clipTimeScale?.[clip.name] || 1;
    if (next === activeAction) return;
    next.reset().play();
    if (activeAction) activeAction.crossFadeTo(next, FADE, false);
    else next.fadeIn(FADE);
    activeAction = next;
    if (clip.name === 'walk' || clip.name === 'run') walkAction = next;
  }
  playClip('idle');

  // Instanced 绒毛：锚点预计算在骨骼局部空间，随骨架运动；按骨骼分组，每组 1 次 draw call
  const coarse = matchMedia('(pointer: coarse)').matches;
  const furMeshes = [];
  async function buildFur() {
    try {
      const res = await fetch(preset.furAnchors || './assets/shiba_fur_anchors.json');
      if (!res.ok) return;
      const data = await res.json();
      const fr = preset.furRadius || 0.0012;
      const fl = preset.furLength || 0.006;
      const geo = new THREE.ConeGeometry(fr, fl, 4, 1, true);
      geo.translate(0, fl * 0.5, 0);
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff, roughness: 0.96, metalness: 0,
        side: THREE.DoubleSide, envMapIntensity: 0.38,
      });
      const up = new THREE.Vector3(0, 1, 0);
      const dir = new THREE.Vector3(), q = new THREE.Quaternion();
      const m = new THREE.Matrix4(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
      // shade 高=背部深色赤棕，低=腹侧浅奶油，与贴图分区一致
      const cBack = new THREE.Color(0x8b4422), cBelly = new THREE.Color(0xd59a5e), col = new THREE.Color();
      for (const [name, list] of Object.entries(data.bones || {})) {
        const bone = bones[name];
        if (!bone || !list.length) continue;
        const step = coarse ? 2 : 1;
        const items = list.filter((_, i) => i % step === 0);
        const im = new THREE.InstancedMesh(geo, mat, items.length);
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          const [px, py, pz, nx, ny, nz] = item;
          pos.set(px, py, pz);
          dir.set(nx, ny, nz).normalize();
          q.setFromUnitVectors(up, dir);
          scl.set(1, 0.75 + ((i * 37) % 100) / 180, 1);
          m.compose(pos, q, scl);
          im.setMatrixAt(i, m);
          if (item.length >= 9) {
            // Mint 锚点：第 7-9 位是 diffuse 贴图采样的 sRGB 毛色，与体表分区完全一致
            col.setRGB(item[6], item[7], item[8], THREE.SRGBColorSpace);
          } else {
            col.copy(cBelly).lerp(cBack, item[6]);
          }
          im.setColorAt(i, col);
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.castShadow = false;
        im.receiveShadow = true;
        im.frustumCulled = false;
        // 绒毛不参与射线拾取，避免 2200 个实例拖慢每次 pointermove
        im.raycast = () => {};
        bone.add(im);
        furMeshes.push(im);
      }
    } catch (err) { console.warn('fur anchors unavailable:', err); }
  }
  if (preset.fur) buildFur();

  // 程序化叠加层：mixer 每帧写入基础姿态，这里在其后叠加小幅度微动，不会累积漂移
  const lookTarget = new THREE.Vector3();
  let lookWeight = 0;
  let moveSpeed = 0;
  let gait = 0;
  let earTimers = [1.4, 3.1];
  let earPulse = [0, 0];
  const caress = { zone: null, energy: 0 };
  const morph = { soft_sit: 0, soft_breath: 0, soft_walk_l: 0, soft_walk_r: 0 };

  // corrective shape keys：胸腹/臀侧软组织随坐姿、呼吸与步态承重形变
  function updateMorph(dt, t, action, p) {
    if (!morphMesh || !morphMesh.morphTargetInfluences) return;
    const inf = morphMesh.morphTargetInfluences;
    const set = (name, target, rate = 9) => {
      const i = morphIndex[name];
      if (i === undefined || i < 0) return;
      morph[name] = damp(morph[name], target, rate, dt);
      inf[i] = morph[name];
    };
    const moving = action === 'walk' || action === 'ball' || action === 'weave';
    set('soft_sit', action === 'sit' ? Math.sin(p * PI) * 0.95 : 0);
    set('soft_breath', action === 'idle' || action === 'pet' ? 0.42 + 0.52 * (0.5 + 0.5 * Math.sin(t * 2.2)) : 0.45, 4);
    set('soft_walk_l', moving ? Math.max(0, Math.sin(gait)) * 0.85 : 0);
    set('soft_walk_r', moving ? Math.max(0, -Math.sin(gait)) * 0.85 : 0);
  }

  function addRot(name, x = 0, y = 0, z = 0) {
    const b = bones[preset.bones?.[name] || name];
    if (!b || (!x && !y && !z)) return;
    _e.set(x, y, z, 'XYZ');
    b.quaternion.multiply(_q.setFromEuler(_e));
  }

  function overlayMicroMotion(dt, t) {
    if (!Object.keys(bones).length) return;
    const idle = this.action === 'idle';
    const moving = this.action === 'walk' || this.action === 'ball' || this.action === 'weave';

    // 呼吸：胸腔随 0.35Hz 起伏，静息时更明显
    const breath = Math.sin(t * 2.2) * (idle ? 0.028 : 0.014);
    addRot('chest', 0, breath, 0);
    addRot('spine', 0, -breath * 0.45, 0);

    // 耳尖独立微动 + 随机抖耳
    for (let i = 0; i < 2; i++) {
      earTimers[i] -= dt;
      if (earTimers[i] < 0.16) earPulse[i] = 0.15;
      if (earTimers[i] < 0) earTimers[i] = 2.1 + Math.random() * 3.4;
      earPulse[i] = damp(earPulse[i], 0, 9, dt);
      const side = i === 0 ? 'earL' : 'earR';
      addRot(side, (i === 0 ? 1 : -1) * (Math.sin(t * 2.6 + i * 1.7) * 0.018 + earPulse[i]));
    }

    // 视线：跟随球 / 指针目标，转头与俯仰限幅，避免与剪辑冲突
    if (lookWeight > 0.01) {
      _v.copy(lookTarget);
      this.root.worldToLocal(_v);
      const dist = Math.max(0.5, Math.hypot(_v.x, _v.z));
      const yaw = clamp(Math.atan2(_v.x, Math.max(0.35, _v.z)), -0.38, 0.38);
      const pitch = clamp(Math.atan2(_v.y - 1.15, dist), -0.24, 0.24);
      addRot('neck', 0, 0, yaw * 0.45 * lookWeight);
      addRot('head', -pitch * 0.55 * lookWeight, 0, yaw * 0.55 * lookWeight);
    }

    // 爪子落点承重：对角步态（FL+BR 同相，FR+BL 反相）落地瞬间微屈下段关节
    if (moving) {
      gait += dt * (7.5 + moveSpeed * 1.5);
      const a = Math.sin(gait);
      const b = Math.sin(gait + PI);
      const loadA = Math.max(0, -Math.cos(gait)) * 0.065;
      const loadB = Math.max(0, -Math.cos(gait + PI)) * 0.065;
      addRot('flLower', 0, loadA, 0);
      addRot('brLower', 0, loadA * 0.85, 0);
      addRot('frLower', 0, loadB, 0);
      addRot('blLower', 0, loadB * 0.85, 0);
      addRot('pelvis', 0, a * 0.018, b * 0.014);
    } else {
      gait = damp(gait, Math.round(gait / PI) * PI, 5, dt);
    }

    // 分区抚摸姿态
    if (caress.energy > 0.02) {
      const e = caress.energy;
      if (caress.zone === 'back') {
        addRot('spine', 0, 0, Math.sin(t * 7) * 0.045 * e);
        addRot('tail1', 0, Math.sin(t * 13) * 0.20 * e, 0);
      } else if (caress.zone === 'ear') {
        addRot('earL', Math.sin(t * 20) * 0.20 * e, 0, 0);
        addRot('earR', -Math.sin(t * 20) * 0.20 * e, 0, 0);
        addRot('head', 0, 0, Math.sin(t * 5) * 0.09 * e);
      } else if (caress.zone === 'chin') {
        addRot('head', -0.14 * e, 0, 0);
        addRot('neck', -0.06 * e, 0, 0);
      } else if (caress.zone === 'head') {
        addRot('head', 0, 0, Math.sin(t * 7) * 0.07 * e);
        addRot('tail2', 0, Math.sin(t * 14) * 0.16 * e, 0);
      } else if (caress.zone === 'paw') {
        addRot('flUpper', 0, -0.72 * e, 0);
        addRot('head', 0, 0, Math.sin(t * 5) * 0.05 * e);
      }
      caress.energy = Math.max(0, caress.energy - dt * 0.72);
    } else {
      caress.zone = null;
    }
  }

  return {
    root, rig, model, mixer, bones, furMeshes, morphIndex,
    presetKey: preset.key,
    presetLabel: preset.label,
    getMorphInfluences: () => morphMesh?.morphTargetInfluences?.slice() || [],
    clips,
    dispose() {
      if (mixer) mixer.stopAllAction();
      const geos = new Set(), mats = new Set(), texs = new Set();
      model.traverse((o) => {
        if (o.isMesh) {
          if (o.geometry) geos.add(o.geometry);
          for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
            if (!m) continue;
            mats.add(m);
            for (const v of Object.values(m)) if (v?.isTexture) texs.add(v);
          }
        }
      });
      for (const im of furMeshes) {
        if (im.geometry) geos.add(im.geometry);
        if (im.material) mats.add(im.material);
        im.dispose();
      }
      for (const g of geos) g.dispose();
      for (const t of texs) t.dispose();
      for (const m of mats) m.dispose();
      furMeshes.length = 0;
    },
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
    setLookTarget(worldPos) {
      if (worldPos) { lookTarget.copy(worldPos); lookWeight = 1; }
      else lookWeight = 0;
    },
    setMoveSpeed(v) { moveSpeed = Math.max(0, Number(v) || 0); },
    caressZone(zone, strength = 0.6) {
      caress.zone = zone;
      caress.energy = zone ? Math.max(caress.energy, Math.min(1, strength)) : 0;
    },
    update(dt, t, fx) {
      if (this.mixer) {
        // 步速匹配实际位移速度，减少滑步
        if (walkAction && (this.action === 'walk' || this.action === 'ball' || this.action === 'weave')) {
          walkAction.timeScale = (preset.clipTimeScale?.[walkAction.getClip().name] || 1)
            * clamp(0.85 + moveSpeed * 0.2, 0.85, 1.35);
        }
        this.mixer.update(dt);
        overlayMicroMotion.call(this, dt, t);
      }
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
      updateMorph(dt, t, this.action, p);
      const g = rigidFor(this.action, p, t, this.hasRig, gait, preset.sitSink);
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
