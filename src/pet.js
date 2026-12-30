import * as THREE from 'three';
import { COATS, COLLARS, PALETTE } from './config.js';
import {
  addMesh, cachedCylinder, cachedSphere, clamp, damp, furTexture,
  gradientMap, paintVertexColors, sculptSphere, toon,
} from './utils.js';

const FUR = furTexture();
const tmpColor = new THREE.Color();
const cBase = new THREE.Color();
const cShade = new THREE.Color();
const cCream = new THREE.Color();
const cInner = new THREE.Color();

function earGeometry(scale = 1) {
  const s = new THREE.Shape();
  s.moveTo(-0.13 * scale, 0);
  s.quadraticCurveTo(-0.15 * scale, 0.17 * scale, -0.015 * scale, 0.36 * scale);
  s.quadraticCurveTo(0, 0.395 * scale, 0.015 * scale, 0.36 * scale);
  s.quadraticCurveTo(0.15 * scale, 0.17 * scale, 0.13 * scale, 0);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.055 * scale,
    bevelEnabled: true,
    bevelThickness: 0.022 * scale,
    bevelSize: 0.018 * scale,
    bevelSegments: 2,
    curveSegments: 6,
  });
}

function taperedTube(points, radius, segs = 24, radial = 9, taper = 0.35) {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, segs, radius, radial, false);
  const pos = geo.attributes.position;
  const stride = radial + 1;
  const center = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.floor(i / stride) / segs;
    curve.getPointAt(Math.min(1, t), center);
    const k = 1 - t * taper;
    pos.setXYZ(
      i,
      center.x + (pos.getX(i) - center.x) * k,
      center.y + (pos.getY(i) - center.y) * k,
      center.z + (pos.getZ(i) - center.z) * k
    );
  }
  geo.computeVertexNormals();
  return geo;
}

function noiseBoundary(x, y, z) {
  return Math.sin(x * 19 + y * 13) * 0.012 + Math.cos(z * 17 - y * 11) * 0.01;
}

export function createPet(opts = {}) {
  const coatIndex = COATS[opts.coatIndex] ? opts.coatIndex : 0;
  const coat = COATS[coatIndex];
  const isCat = coat.species === 'cat';
  const root = new THREE.Group();
  const bounce = new THREE.Group();
  root.add(bounce);
  const bodyG = new THREE.Group();
  bounce.add(bodyG);

  const furMat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: FUR,
    gradientMap,
  });
  const collarMat = toon(COLLARS[opts.collarIndex ?? 0]);
  const inkMat = toon(PALETTE.ink);
  const whiteMat = toon(PALETTE.white);
  const goldMat = toon(PALETTE.gold);
  const innerEarMat = toon(coat.earInner);
  const pinkMat = toon(0xf0a7b0);

  const colorParts = [];
  const registerColor = (geo, painter) => {
    colorParts.push({ geo, painter });
    paintVertexColors(geo, painter);
    return geo;
  };

  const bodyW = isCat ? 0.4 : 0.48;
  const bodyH = isCat ? 0.4 : 0.45;
  const bodyL = isCat ? 0.78 : 0.72;
  const bodyGeo = sculptSphere(bodyW, bodyH, bodyL, (x, y, z) => {
    const shoulder = 1 + 0.13 * Math.max(0, z);
    const waist = 1 - 0.11 * Math.max(0, -z);
    return [x * shoulder * waist, y * (1 + 0.05 * Math.max(0, z)) - 0.03 * Math.max(0, -z), z];
  }, 26);
  registerColor(bodyGeo, (x, y, z, c) => {
    const n = noiseBoundary(x, y, z);
    if (y < -0.1 + n || (z > 0.38 && y < 0.1 + n)) c.copy(cCream);
    else c.copy(cBase).lerp(cShade, clamp((y + 0.1) * 0.9 + z * -0.15, 0, 0.75));
  });
  const bodyMesh = addMesh(bodyG, bodyGeo, furMat, 0, 0.62, 0);

  const neckGeo = sculptSphere(0.31, 0.32, 0.3, null, 20);
  registerColor(neckGeo, (x, y, z, c) => {
    if (z > 0.1 && y < 0.02 + noiseBoundary(x, y, z)) c.copy(cCream);
    else c.copy(cBase).lerp(cShade, 0.22);
  });
  addMesh(bodyG, neckGeo, furMat, 0, 0.88, 0.42);

  const legs = [];
  const legPos = [[-0.27, 0.44, 0.4], [0.27, 0.44, 0.4], [-0.26, 0.44, -0.38], [0.26, 0.44, -0.38]];
  for (let i = 0; i < 4; i++) {
    const [x, y, z] = legPos[i];
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    bodyG.add(pivot);
    const legGeo = sculptSphere(0.115, 0.25, 0.125, (lx, ly, lz) => [lx * (1 - ly * 0.12), ly, lz], 16);
    registerColor(legGeo, (lx, ly, lz, c) => {
      if (ly < -0.04 + noiseBoundary(lx, ly, lz) || (lz > 0.02 && ly < 0.06)) c.copy(cCream);
      else c.copy(cBase).lerp(cShade, clamp(ly * 0.5, 0, 0.5));
    });
    addMesh(pivot, legGeo, furMat, 0, -0.2, 0);
    addMesh(pivot, cachedSphere(0.125, 14), toon(coat.cream), 0, -0.37, 0.05).scale.set(1.0, 0.62, 1.22);
    addMesh(pivot, cachedSphere(0.04, 8), pinkMat, 0, -0.42, 0.09).scale.set(1.2, 0.4, 0.9);
    legs.push(pivot);
  }

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.86, -0.58);
  bodyG.add(tailPivot);
  if (isCat) {
    const pts = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.22, -0.25),
      new THREE.Vector3(0, 0.58, -0.34),
      new THREE.Vector3(0, 0.86, -0.18),
      new THREE.Vector3(0, 0.92, 0.08),
    ];
    const tailGeo = taperedTube(pts, 0.075, 24, 9, 0.35);
    registerColor(tailGeo, (x, y, z, c) => {
      c.copy(y > 0.72 ? cShade : cBase).lerp(cCream, y > 0.85 ? 0.55 : 0);
    });
    addMesh(tailPivot, tailGeo, furMat);
  } else {
    const pts = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const a = -Math.PI / 2 + t * Math.PI * 2.2;
      const r = 0.23 * (1 - t * 0.16);
      pts.push(new THREE.Vector3(
        Math.sin(a) * r * 0.1,
        0.02 + t * 0.44 + (Math.sin(a) + 1) * r * 0.62,
        -t * 0.05 - Math.cos(a) * r
      ));
    }
    const tailGeo = taperedTube(pts, 0.105, 30, 10, 0.42);
    registerColor(tailGeo, (x, y, z, c) => {
      c.copy(cBase).lerp(cCream, clamp((y - 0.34) * 0.8, 0, 0.38));
    });
    addMesh(tailPivot, tailGeo, furMat);
  }

  const collarRing = addMesh(bodyG, new THREE.TorusGeometry(0.295, 0.048, 8, 24), collarMat, 0, 0.87, 0.46);
  collarRing.rotation.x = Math.PI / 2 - 0.32;
  addMesh(bodyG, cachedSphere(0.068, 12), goldMat, 0, 0.65, 0.74);
  addMesh(bodyG, cachedSphere(0.045, 10), goldMat, 0, 0.55, 0.76);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.12, 0.6);
  bodyG.add(headPivot);

  const headGeo = sculptSphere(isCat ? 0.36 : 0.4, isCat ? 0.34 : 0.36, isCat ? 0.36 : 0.4, (x, y, z) => {
    const taper = 1 - (isCat ? 0.18 : 0.26) * Math.max(0, z);
    const cheek = 1 + (isCat ? 0.04 : 0.1) * Math.exp(-((z - 0.08) ** 2) * 12);
    return [x * taper * cheek, y * (1 - 0.1 * Math.max(0, z)), z];
  }, 26);
  registerColor(headGeo, (x, y, z, c) => {
    const n = noiseBoundary(x, y, z);
    const cheekWhite = z > 0.04 && Math.abs(x) > 0.13 && y < 0.04 + n;
    const chinWhite = z > 0.12 && y < -0.14 + n;
    const browWhite = z > 0.2 && y > 0.11 && Math.abs(x) > 0.08 && Math.abs(x) < 0.22;
    if (cheekWhite || chinWhite || browWhite) c.copy(cCream);
    else c.copy(cBase).lerp(cShade, clamp((y + 0.05) * 0.85, 0, 0.65));
  });
  addMesh(headPivot, headGeo, furMat, 0, 0, 0);

  const muzzleGeo = sculptSphere(isCat ? 0.14 : 0.2, isCat ? 0.1 : 0.145, isCat ? 0.13 : 0.22, (x, y, z) => {
    return [x * (1 - 0.18 * Math.max(0, z)), y, z];
  }, 20);
  registerColor(muzzleGeo, (x, y, z, c) => {
    c.copy(cCream).lerp(cBase, isCat && coat.id === 'calico' && x > 0.05 ? 0.35 : 0);
  });
  addMesh(headPivot, muzzleGeo, furMat, 0, -0.095, isCat ? 0.3 : 0.34);
  const nose = addMesh(headPivot, cachedSphere(0.068, 12), inkMat, 0, -0.045, isCat ? 0.42 : 0.54);
  nose.scale.set(1.25, 0.88, 0.8);
  addMesh(headPivot, cachedSphere(0.018, 8), whiteMat, -0.022, -0.02, isCat ? 0.47 : 0.59);

  const tongue = addMesh(headPivot, cachedSphere(0.06, 10), pinkMat, 0, -0.19, isCat ? 0.37 : 0.48);
  tongue.scale.set(0.85, 1.5, 0.55);
  tongue.visible = false;

  const eyes = [];
  for (const s of [-1, 1]) {
    const eg = new THREE.Group();
    eg.position.set(s * (isCat ? 0.165 : 0.185), 0.055, isCat ? 0.315 : 0.335);
    headPivot.add(eg);
    addMesh(eg, cachedSphere(0.072, 14), whiteMat, 0, 0, 0).scale.set(1.05, 0.85, 0.5);
    const pupil = addMesh(eg, cachedSphere(0.05, 12), inkMat, 0, 0, 0.036);
    pupil.scale.set(isCat ? 0.55 : 0.95, isCat ? 1.18 : 0.85, 0.55);
    addMesh(eg, cachedSphere(0.017, 8), whiteMat, -0.016 * s, 0.018, 0.062);
    const lid = addMesh(eg, new THREE.TorusGeometry(0.062, 0.011, 6, 14, Math.PI * 0.9), inkMat, 0, 0.014, 0.045);
    lid.rotation.z = Math.PI * 0.05;
    eyes.push(eg);
  }

  const earSets = { perky: new THREE.Group(), floppy: new THREE.Group() };
  headPivot.add(earSets.perky, earSets.floppy);
  const ears = [];
  for (const s of [-1, 1]) {
    const ep = new THREE.Group();
    ep.position.set(s * (isCat ? 0.23 : 0.25), 0.25, -0.01);
    ep.rotation.z = -s * (isCat ? 0.26 : 0.19);
    ep.rotation.x = isCat ? -0.06 : -0.14;
    earSets.perky.add(ep);
    const eScale = isCat ? 1.08 : 0.94;
    const earGeo = earGeometry(eScale);
    registerColor(earGeo, (x, y, z, c) => {
      c.copy(cBase).lerp(cShade, clamp(y * 0.9, 0, 0.6));
    });
    addMesh(ep, earGeo, furMat);
    addMesh(ep, earGeometry(eScale * 0.62), innerEarMat, 0, 0.025, 0.055 * eScale);
    ears.push(ep);

    const fp = new THREE.Group();
    fp.position.set(s * 0.38, 0.15, 0.02);
    fp.rotation.z = -s * 0.28;
    earSets.floppy.add(fp);
    const flopGeo = sculptSphere(0.135, 0.28, 0.08, (x, y, z) => [x * (1 + y * 0.35), y, z], 14);
    registerColor(flopGeo, (x, y, z, c) => {
      c.copy(cBase).lerp(cShade, clamp(-y * 0.8, 0, 0.5));
    });
    addMesh(fp, flopGeo, furMat, s * 0.10, -0.23, 0);
    addMesh(fp, sculptSphere(0.085, 0.18, 0.035, null, 10), innerEarMat, s * 0.10, -0.23, 0.06);
    ears.push(fp);
  }
  earSets.perky.visible = (opts.earStyle ?? 'perky') !== 'floppy';
  earSets.floppy.visible = (opts.earStyle ?? 'perky') === 'floppy';

  if (isCat) {
    const whiskerMat = toon(0xf0e8dc);
    for (const s of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        const w = addMesh(headPivot, cachedCylinder(0.004, 0.004, 0.28, 5), whiskerMat, s * 0.27, -0.08 + i * 0.045, 0.35);
        w.rotation.z = s * (Math.PI / 2 + i * 0.12);
        w.rotation.y = s * 0.25;
      }
    }
  }

  const pet = {
    root, bounce, bodyG, body: bodyMesh, headPivot, tailPivot, legs, ears, eyes, tongue,
    furMat, collarMat, innerEarMat, colorParts, coatIndex, collarIndex: opts.collarIndex ?? 0,
    species: coat.species, name: opts.name ?? '', earStyle: opts.earStyle ?? 'perky',
    action: 'idle', actionTime: 0, actionDur: 0, actionCb: null,
    blinkTimer: 1.4 + Math.random() * 2.5,
    earTimer: 2 + Math.random() * 3,
    isNpc: !!opts.isNpc,
    extra: {},
    caress: { zone: null, energy: 0 },
    caressZone(zone, strength = 0.6) {
      this.caress.zone = zone;
      this.caress.energy = zone ? Math.max(this.caress.energy, Math.min(1, strength)) : 0;
    },
    setCoat(idx) {
      if (!COATS[idx]) idx = 0;
      this.coatIndex = idx;
      const c = COATS[idx];
      cBase.setHex(c.base); cShade.setHex(c.shade); cCream.setHex(c.cream); cInner.setHex(c.earInner);
      this.innerEarMat.color.setHex(c.earInner);
      for (const part of this.colorParts) paintVertexColors(part.geo, part.painter);
    },
    setCollar(idx) {
      if (!COLLARS[idx]) idx = 0;
      this.collarIndex = idx;
      this.collarMat.color.setHex(COLLARS[idx]);
    },
    setEarStyle(type) {
      this.earStyle = type;
      earSets.perky.visible = type !== 'floppy';
      earSets.floppy.visible = type === 'floppy';
    },
    setAction(action, dur = 0, cb = null) {
      this.action = action;
      this.actionTime = 0;
      this.actionDur = dur;
      this.actionCb = cb;
    },
    update(dt, t, fx) {
      this.actionTime += dt;
      const a = this.action;
      const dur = this.actionDur || 1;
      const pr = clamp(this.actionTime / dur, 0, 1);
      const isCatType = this.species === 'cat';

      this.blinkTimer -= dt;
      let eyeOpen = 1;
      if (this.blinkTimer < 0.14) eyeOpen = 0.12;
      if (this.blinkTimer < 0) this.blinkTimer = 2.4 + Math.random() * 2.8;
      if (a === 'pet') eyeOpen = 0.18;
      const cr = this.caress;
      if (cr.energy > 0.005 && (cr.zone === 'chin' || cr.zone === 'head')) {
        eyeOpen = Math.min(eyeOpen, 0.24 + (1 - cr.energy) * 0.5);
      }

      for (const e of this.eyes) e.scale.y = damp(e.scale.y, eyeOpen, 18, dt);

      let headX = 0, headY = 0, headZ = 0;
      let bodyY = 0, bodyRotX = 0, bodyRotZ = 0, bounceY = 0, bounceRotZ = 0;
      let tailY = Math.sin(t * 4.2) * 0.26;
      let tailX = -0.05;
      let legTarget = [0, 0, 0, 0];
      let earTwitch = 0;
      this.tongue.visible = false;

      if (a === 'idle') {
        headY = Math.sin(t * 0.9) * 0.12;
        headZ = Math.sin(t * 0.65) * 0.045;
        bounceY = Math.sin(t * 2.2) * 0.016;
        this.earTimer -= dt;
        if (this.earTimer < 0.18) earTwitch = 0.22;
        if (this.earTimer < 0) this.earTimer = 2.2 + Math.random() * 3.5;
      } else if (a === 'walk' || a === 'run') {
        const sp = a === 'run' ? 15 : 10.5;
        const amp = a === 'run' ? 0.62 : 0.45;
        const s = Math.sin(t * sp) * amp;
        legTarget = [s, -s, -s, s];
        bounceY = Math.abs(Math.sin(t * sp)) * (a === 'run' ? 0.11 : 0.06);
        tailY = Math.sin(t * 9) * 0.38;
        bodyRotX = a === 'run' ? 0.1 : 0.02;
      } else if (a === 'pet') {
        headX = 0.26 + Math.sin(t * 7) * 0.045;
        headZ = Math.sin(t * 9) * 0.07;
        tailY = Math.sin(t * 17) * 0.72;
        earTwitch = Math.sin(t * 15) * 0.16;
        this.tongue.visible = true;
        bodyRotZ = Math.sin(t * 5) * 0.05;
      } else if (a === 'eat' || a === 'drink') {
        headX = (a === 'eat' ? 0.45 : 0.5) + Math.sin(t * 11) * 0.08;
        legTarget[0] = -0.18;
        tailY = Math.sin(t * 6) * 0.3;
        if (a === 'eat' && Math.sin(t * 11) > 0.7) this.tongue.visible = true;
      } else if (a === 'sit') {
        bodyY = 0.09;
        bodyRotX = -0.36;
        legTarget = [-0.08, -0.08, 0.85, 0.85];
        headX = -0.14;
        tailY = Math.sin(t * 5) * 0.22;
        tailX = 0.35;
      } else if (a === 'shake') {
        bodyRotZ = Math.sin(t * 24) * 0.4;
        headZ = Math.sin(t * 24) * 0.5;
        earTwitch = Math.sin(t * 26) * 0.35;
        tailY = Math.sin(t * 22) * 0.8;
      } else if (a === 'roll') {
        bounceRotZ = pr * Math.PI * 2;
        bounceY = 0.46;
        legTarget = [-0.5, 0.5, 0.5, -0.5];
      } else if (a === 'hoop') {
        bounceY = Math.sin(pr * Math.PI) * 0.65;
        bodyRotX = Math.sin(pr * Math.PI) * 0.3;
        legTarget = [-0.75, -0.75, 0.65, 0.65];
        tailY = Math.sin(t * 14) * 0.5;
      } else if (a === 'weave') {
        bodyRotZ = Math.sin(t * 10) * 0.28;
        const s = Math.sin(t * 14) * 0.55;
        legTarget = [s, -s, -s, s];
        tailY = Math.sin(t * 12) * 0.45;
      } else if (a === 'greet' || a === 'handshake') {
        bodyY = 0.08;
        bodyRotX = -0.28;
        legTarget = [-1.05 + Math.sin(t * 6) * 0.18, -0.06, 0.8, 0.8];
        headZ = Math.sin(t * 4) * 0.14;
        tailY = Math.sin(t * 16) * 0.65;
        this.tongue.visible = true;
      } else if (a === 'spin') {
        bounceY = Math.abs(Math.sin(t * 10)) * 0.05;
        const s = Math.sin(t * 12) * 0.45;
        legTarget = [s, -s, -s, s];
        tailY = Math.sin(t * 14) * 0.6;
      }

      if (cr.energy > 0.005) {
        const e = cr.energy;
        if (cr.zone === 'back') {
          bodyRotZ += Math.sin(t * 7) * 0.055 * e;
          tailY = Math.sin(t * 15) * 0.62 * e + tailY * (1 - e * 0.25);
          bounceY += Math.sin(t * 4) * 0.012 * e;
        } else if (cr.zone === 'ear') {
          earTwitch += Math.sin(t * 22) * 0.26 * e;
          headZ += Math.sin(t * 6) * 0.16 * e;
        } else if (cr.zone === 'chin') {
          headX -= 0.24 * e;
          this.tongue.visible = true;
        } else if (cr.zone === 'head') {
          headZ += Math.sin(t * 8) * 0.10 * e;
          tailY += Math.sin(t * 14) * 0.30 * e;
        } else if (cr.zone === 'paw') {
          legTarget[0] -= 0.95 * e;
          headZ += Math.sin(t * 5) * 0.08 * e;
        }
        cr.energy = Math.max(0, cr.energy - dt * 0.72);
      } else {
        cr.zone = null;
      }

      const k = 12;
      this.headPivot.rotation.x = damp(this.headPivot.rotation.x, headX, k, dt);
      this.headPivot.rotation.y = damp(this.headPivot.rotation.y, headY, k, dt);
      this.headPivot.rotation.z = damp(this.headPivot.rotation.z, headZ, k, dt);
      this.bodyG.position.y = damp(this.bodyG.position.y, bodyY, k, dt);
      this.bodyG.rotation.x = damp(this.bodyG.rotation.x, bodyRotX, k, dt);
      this.bodyG.rotation.z = damp(this.bodyG.rotation.z, bodyRotZ, k, dt);
      this.bounce.position.y = damp(this.bounce.position.y, bounceY, k, dt);
      this.bounce.rotation.z = damp(this.bounce.rotation.z, bounceRotZ, k, dt);
      this.tailPivot.rotation.y = damp(this.tailPivot.rotation.y, tailY, 14, dt);
      this.tailPivot.rotation.x = damp(this.tailPivot.rotation.x, tailX, 10, dt);
      this.body.scale.y = 1 + Math.sin(t * 2.2) * 0.012;
      for (let i = 0; i < 4; i++) {
        this.legs[i].rotation.x = damp(this.legs[i].rotation.x, legTarget[i], 14, dt);
      }
      for (const e of this.ears) {
        if (e.parent && e.parent.visible) {
          const baseZ = e.userData.baseZ ?? 0;
          e.rotation.z = damp(e.rotation.z, baseZ + earTwitch, 14, dt);
        }
      }

      if (dur > 0 && this.actionTime >= dur) {
        const cb = this.actionCb;
        this.actionCb = null;
        this.setAction('idle');
        if (cb) cb();
      }
      if (fx && a === 'pet' && this.actionTime < dur - 0.2 && Math.random() < dt * 4.5) {
        const p = new THREE.Vector3();
        this.headPivot.getWorldPosition(p);
        p.y += 0.55;
        fx.spawn('heart', p);
      }
      if (fx && a === 'shake' && Math.random() < dt * 14) {
        const p = new THREE.Vector3();
        this.bodyG.getWorldPosition(p);
        p.y += 0.8;
        fx.spawn('water', p);
      }
    },
  };

  for (const e of ears) e.userData.baseZ = e.rotation.z;
  pet.setCoat(coatIndex);
  return pet;
}
