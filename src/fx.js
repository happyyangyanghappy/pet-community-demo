import * as THREE from 'three';
import { heartTexture, starTexture, toon } from './utils.js';

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _p0 = new THREE.Vector3();
const _p1 = new THREE.Vector3();

const TEX = {
  heart: heartTexture(),
  star: starTexture(),
};

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.pools = { heart: [], star: [], water: [], dust: [] };
    const waterGeo = new THREE.SphereGeometry(0.045, 6, 5);
    const dustGeo = new THREE.SphereGeometry(0.055, 6, 5);
    const waterMat = toon(0x8fd4f3);
    const dustMat = toon(0xe8dcc8);

    for (const type of Object.keys(this.pools)) {
      for (let i = 0; i < 18; i++) {
        let obj;
        if (type === 'heart' || type === 'star') {
          obj = new THREE.Sprite(new THREE.SpriteMaterial({
            map: TEX[type], transparent: true, depthWrite: false,
          }));
          obj.scale.setScalar(0.32);
        } else {
          obj = new THREE.Mesh(type === 'water' ? waterGeo : dustGeo, type === 'water' ? waterMat : dustMat);
          obj.castShadow = false;
        }
        obj.visible = false;
        scene.add(obj);
        this.pools[type].push({ obj, life: 0, max: 1, vx: 0, vy: 0, vz: 0, spin: 0 });
      }
    }

    this.leashSegs = [];
    const leashGeo = new THREE.CylinderGeometry(0.024, 0.024, 1, 6);
    const leashMat = toon(0xef7f72);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(leashGeo, leashMat);
      m.visible = false;
      m.castShadow = false;
      scene.add(m);
      this.leashSegs.push(m);
    }
    this.bubble = null;
  }

  spawn(type, pos, count = 1) {
    const pool = this.pools[type];
    if (!pool) return;
    for (let n = 0; n < count; n++) {
      const p = pool.find(item => item.life <= 0);
      if (!p) return;
      p.life = p.max = type === 'heart' || type === 'star' ? 1.15 : 0.75;
      p.obj.visible = true;
      p.obj.position.copy(pos);
      p.vx = (Math.random() - 0.5) * (type === 'water' ? 1.4 : 0.65);
      p.vy = type === 'water' ? 1.5 + Math.random() * 0.8 : 0.75 + Math.random() * 0.45;
      p.vz = (Math.random() - 0.5) * (type === 'water' ? 1.4 : 0.65);
      if (type === 'heart' || type === 'star') p.obj.material.opacity = 1;
    }
  }

  setBubble(text, worldPos, dur = 2.4) {
    this.bubble = { text, pos: worldPos.clone(), left: dur };
    const el = document.getElementById('bubble');
    el.textContent = text;
    el.classList.add('show');
  }

  clearBubble() {
    this.bubble = null;
    const el = document.getElementById('bubble');
    if (el) el.classList.remove('show');
  }

  clear() {
    for (const pool of Object.values(this.pools)) {
      for (const p of pool) { p.life = 0; p.obj.visible = false; }
    }
    for (const s of this.leashSegs) s.visible = false;
    this.clearBubble();
  }

  update(dt, camera) {
    for (const type of Object.keys(this.pools)) {
      for (const p of this.pools[type]) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) { p.obj.visible = false; continue; }
        p.obj.position.x += p.vx * dt;
        p.obj.position.y += p.vy * dt;
        p.obj.position.z += p.vz * dt;
        if (type === 'water' || type === 'dust') p.vy -= 4.2 * dt;
        const k = p.life / p.max;
        if (type === 'heart' || type === 'star') {
          p.obj.material.opacity = k;
          const s = 0.26 + (1 - k) * 0.14;
          p.obj.scale.setScalar(s);
        } else {
          p.obj.scale.setScalar(0.6 + k * 0.5);
        }
      }
    }

    if (this.bubble) {
      this.bubble.left -= dt;
      _tmp.copy(this.bubble.pos).project(camera);
      const el = document.getElementById('bubble');
      el.style.left = ((_tmp.x * 0.5 + 0.5) * innerWidth) + 'px';
      el.style.top = ((-_tmp.y * 0.5 + 0.5) * innerHeight - 14) + 'px';
      if (this.bubble.left <= 0) {
        el.classList.remove('show');
        this.bubble = null;
      }
    }
  }

  updateLeash(a, b, visible) {
    if (!visible) {
      for (const s of this.leashSegs) s.visible = false;
      return;
    }
    _a.copy(a);
    _b.copy(b);
    _mid.copy(_a).lerp(_b, 0.5);
    _mid.y -= Math.min(0.42, Math.max(0.08, _a.distanceTo(_b) * 0.16));
    const n = this.leashSegs.length;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n;
      const p0 = quadBezier(_a, _mid, _b, t0, _p0);
      const p1 = quadBezier(_a, _mid, _b, t1, _p1);
      const seg = this.leashSegs[i];
      seg.visible = true;
      seg.position.copy(p0).add(p1).multiplyScalar(0.5);
      _dir.copy(p1).sub(p0);
      const len = _dir.length();
      seg.scale.set(1, Math.max(0.001, len), 1);
      _dir.normalize();
      seg.quaternion.setFromUnitVectors(UP, _dir);
    }
  }
}

function quadBezier(a, m, b, t, out) {
  const u = 1 - t;
  out.set(
    u * u * a.x + 2 * u * t * m.x + t * t * b.x,
    u * u * a.y + 2 * u * t * m.y + t * t * b.y,
    u * u * a.z + 2 * u * t * m.z + t * t * b.z
  );
  return out;
}
