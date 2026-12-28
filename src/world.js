import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE, RULES } from './config.js';
import { addMesh, cachedBox, cachedCylinder, cachedSphere, tagPick, toon } from './utils.js';

const M = {};
function mats() {
  if (M.ready) return M;
  for (const [k, v] of Object.entries(PALETTE)) M[k] = toon(v);
  M.ready = true;
  return M;
}

function rugTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#f7d0d8';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#fff6e8';
  ctx.lineWidth = 8;
  ctx.beginPath(); ctx.arc(128, 128, 104, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(128, 128, 86, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#fff6e8';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = 128 + Math.cos(a) * 95, y = 128 + Math.sin(a) * 95;
    ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function paintingTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#cfe9f7'; ctx.fillRect(0, 0, 256, 192);
  ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(198, 48, 26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#b5dea0';
  ctx.beginPath(); ctx.moveTo(0, 150); ctx.quadraticCurveTo(70, 96, 140, 140); ctx.quadraticCurveTo(200, 110, 256, 145); ctx.lineTo(256, 192); ctx.lineTo(0, 192); ctx.fill();
  ctx.fillStyle = '#8cc78a';
  ctx.beginPath(); ctx.moveTo(0, 170); ctx.quadraticCurveTo(100, 130, 256, 175); ctx.lineTo(256, 192); ctx.lineTo(0, 192); ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function cloud(x, y, z, s = 1, m) {
  const c = new THREE.Group();
  c.position.set(x, y, z);
  c.scale.setScalar(s);
  addMesh(c, cachedSphere(0.8, 14), m.cloud, 0, 0, 0).scale.set(1.4, 0.75, 0.8);
  addMesh(c, cachedSphere(0.58, 12), m.cloud, -0.85, -0.1, 0);
  addMesh(c, cachedSphere(0.54, 12), m.cloud, 0.9, -0.08, 0);
  return c;
}

function tree(x, z, s, m) {
  const t = new THREE.Group();
  t.position.set(x, 0, z);
  t.scale.setScalar(s);
  addMesh(t, cachedCylinder(0.16, 0.22, 1.25, 10), m.woodDark, 0, 0.62, 0);
  addMesh(t, cachedSphere(0.86, 14), m.leaf, 0, 1.78, 0);
  addMesh(t, cachedSphere(0.6, 12), m.mint, 0.56, 1.46, 0.2);
  addMesh(t, cachedSphere(0.56, 12), m.grassDark, -0.52, 1.42, -0.2);
  return t;
}

function miniHouse(x, z, roofMat, rot, m, signText = '') {
  const h = new THREE.Group();
  h.position.set(x, 0, z);
  h.rotation.y = rot;
  addMesh(h, cachedBox(3.2, 2.4, 3.0, 0.12), m.cream, 0, 1.2, 0);
  const roof = addMesh(h, new THREE.ConeGeometry(2.55, 1.65, 4), roofMat, 0, 3.22, 0);
  roof.rotation.y = Math.PI / 4;
  addMesh(h, cachedBox(0.85, 1.45, 0.12, 0.05), m.woodDark, 0, 0.72, 1.54);
  addMesh(h, cachedBox(0.82, 0.82, 0.12, 0.05), m.blue, -0.95, 1.5, 1.54);
  addMesh(h, cachedBox(0.82, 0.82, 0.12, 0.05), m.blue, 0.95, 1.5, 1.54);
  addMesh(h, cachedBox(0.16, 0.4, 0.16, 0.04), m.woodDark, 1.25, 1.0, 1.6);
  addMesh(h, new THREE.SphereGeometry(0.07, 8, 6), m.gold, 1.25, 1.23, 1.6);
  if (signText) {
    const c = document.createElement('canvas');
    c.width = 192; c.height = 64;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff6e8'; ctx.fillRect(0, 0, 192, 64);
    ctx.strokeStyle = '#d8a678'; ctx.lineWidth = 5; ctx.strokeRect(2, 2, 188, 60);
    ctx.fillStyle = '#4a3f3a'; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(signText, 96, 43);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    addMesh(h, new THREE.PlaneGeometry(1.25, 0.42), new THREE.MeshBasicMaterial({ map: tex }), 0, 2.15, 1.55);
  }
  return h;
}

function lampPost(x, z, m) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  addMesh(g, cachedCylinder(0.06, 0.09, 2.6, 10), m.woodDark, 0, 1.3, 0);
  addMesh(g, new THREE.SphereGeometry(0.24, 12, 10), m.gold, 0, 2.75, 0);
  addMesh(g, new THREE.ConeGeometry(0.32, 0.2, 10), m.roof, 0, 3.0, 0);
  return g;
}

export function createPlaceable(id, m = mats()) {
  const g = new THREE.Group();
  if (id === 'ball') {
    addMesh(g, cachedSphere(0.18, 14), m.coral, 0, 0.18, 0);
    addMesh(g, cachedSphere(0.185, 14), m.cream, 0, 0.18, 0).scale.set(1.02, 0.28, 1.02);
  } else if (id === 'bone') {
    const boneMat = m.cream;
    addMesh(g, new THREE.CapsuleGeometry(0.07, 0.28, 4, 10), boneMat, 0, 0.08, 0).rotation.z = Math.PI / 2;
    for (const x of [-0.2, 0.2]) for (const z of [-0.07, 0.07]) addMesh(g, cachedSphere(0.065, 10), boneMat, x, 0.08, z);
  } else if (id === 'plant') {
    addMesh(g, new THREE.CylinderGeometry(0.26, 0.2, 0.4, 12), m.coral, 0, 0.2, 0);
    addMesh(g, cachedCylinder(0.04, 0.05, 0.6, 8), m.woodDark, 0, 0.62, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const l = addMesh(g, cachedSphere(0.22, 10), m.leaf, Math.cos(a) * 0.2, 0.86 + (i % 2) * 0.14, Math.sin(a) * 0.2);
      l.scale.set(1.15, 0.45, 0.75);
      l.rotation.y = -a;
    }
  } else if (id === 'cushion') {
    addMesh(g, new THREE.CylinderGeometry(0.65, 0.68, 0.14, 24), m.lavender, 0, 0.07, 0);
    addMesh(g, new THREE.CylinderGeometry(0.46, 0.46, 0.15, 20), m.cream, 0, 0.08, 0);
  }
  return g;
}

export function buildWorld(scene) {
  const m = mats();
  const homeGroup = new THREE.Group();
  const parkGroup = new THREE.Group();
  scene.add(homeGroup, parkGroup);

  const floor = addMesh(homeGroup, cachedBox(13, 0.4, 13, 0.16), m.floor, 0, -0.2, 0);
  for (let i = -5.5; i <= 5.5; i += 1.1) {
    addMesh(homeGroup, new THREE.BoxGeometry(12.4, 0.015, 0.035), m.woodDark, 0, 0.008, i);
  }
  addMesh(homeGroup, cachedBox(13, 4.6, 0.35, 0.1), m.wall, 0, 2.3, -6.4);
  addMesh(homeGroup, cachedBox(0.35, 4.6, 13, 0.1), m.wall, -6.4, 2.3, 0);
  addMesh(homeGroup, cachedBox(13, 0.22, 0.42, 0.05), m.cream, 0, 0.11, -6.18);
  addMesh(homeGroup, cachedBox(0.42, 0.22, 13, 0.05), m.cream, -6.18, 0.11, 0);
  addMesh(homeGroup, cachedBox(13.6, 0.3, 1.15, 0.08), m.roof, 0, 4.72, -6.4);
  addMesh(homeGroup, cachedBox(1.15, 0.3, 13.6, 0.08), m.roof, -6.4, 4.72, 0);

  const win = new THREE.Group();
  win.position.set(-1.7, 2.55, -6.18);
  homeGroup.add(win);
  addMesh(win, cachedBox(3.5, 2.1, 0.12, 0.1), m.white, 0, 0, 0);
  addMesh(win, cachedBox(3.12, 1.72, 0.14, 0.05), m.blue, 0, 0, 0.02);
  addMesh(win, cachedBox(0.09, 1.8, 0.18, 0.02), m.white, 0, 0, 0.06);
  addMesh(win, cachedBox(3.2, 0.09, 0.18, 0.02), m.white, 0, 0, 0.06);
  addMesh(win, cachedBox(3.7, 0.16, 0.4, 0.04), m.wood, 0, -1.08, 0.14);
  for (const s of [-1, 1]) {
    addMesh(win, cachedBox(0.55, 1.9, 0.1, 0.04), m.pink, s * 1.72, 0.02, 0.14);
  }
  addMesh(win, cachedSphere(0.3, 12), m.cloud, -0.72, 0.34, 0.14).scale.set(1.4, 0.7, 0.5);
  addMesh(win, cachedSphere(0.24, 12), m.cloud, 0.75, -0.2, 0.14).scale.set(1.3, 0.65, 0.5);

  const art = new THREE.Group();
  art.position.set(1.8, 2.8, -6.17);
  homeGroup.add(art);
  addMesh(art, cachedBox(1.5, 1.15, 0.08, 0.04), m.woodDark, 0, 0, 0);
  addMesh(art, new THREE.PlaneGeometry(1.32, 0.98), new THREE.MeshBasicMaterial({ map: paintingTexture() }), 0, 0, 0.05);

  const door = new THREE.Group();
  door.position.set(4.4, 1.35, -6.18);
  homeGroup.add(door);
  addMesh(door, cachedBox(2.0, 2.7, 0.16, 0.08), m.woodDark, 0, 0, 0);
  addMesh(door, cachedBox(1.7, 2.45, 0.18, 0.06), m.wood, 0, 0, 0.03);
  addMesh(door, cachedSphere(0.09, 10), m.gold, 0.6, -0.05, 0.16);

  const rug = addMesh(homeGroup, new THREE.CylinderGeometry(2.35, 2.35, 0.05, 36),
    new THREE.MeshToonMaterial({ map: rugTexture(), gradientMap: m.floor.gradientMap }), -0.5, 0.032, 0.6);
  rug.receiveShadow = true;

  const sofa = new THREE.Group();
  sofa.position.set(-3.5, 0, -3.5);
  sofa.rotation.y = 0.35;
  homeGroup.add(sofa);
  addMesh(sofa, cachedBox(3.0, 0.55, 1.25, 0.18), m.mint, 0, 0.45, 0);
  addMesh(sofa, cachedBox(3.0, 1.0, 0.32, 0.14), m.mint, 0, 0.9, -0.5);
  addMesh(sofa, cachedBox(0.32, 0.75, 1.25, 0.12), m.mint, -1.35, 0.7, 0);
  addMesh(sofa, cachedBox(0.32, 0.75, 1.25, 0.12), m.mint, 1.35, 0.7, 0);
  addMesh(sofa, cachedBox(0.85, 0.42, 0.25, 0.1), m.pink, -0.65, 0.85, -0.22).rotation.x = -0.2;
  addMesh(sofa, cachedBox(0.75, 0.38, 0.25, 0.1), m.gold, 0.75, 0.84, -0.22).rotation.x = -0.2;
  for (const x of [-1.2, 1.2]) for (const z of [-0.42, 0.42]) addMesh(sofa, cachedCylinder(0.08, 0.08, 0.2, 8), m.woodDark, x, 0.1, z);

  const bed = new THREE.Group();
  bed.position.set(-3.7, 0, 2.7);
  bed.rotation.y = -0.3;
  homeGroup.add(bed);
  addMesh(bed, new THREE.SphereGeometry(1.0, 22, 14, 0, Math.PI * 2, 0, Math.PI / 2), m.coral, 0, 0.02, 0);
  addMesh(bed, new THREE.CylinderGeometry(1.02, 1.02, 0.12, 24), m.woodDark, 0, 0.06, 0);
  addMesh(bed, new THREE.CylinderGeometry(0.78, 0.78, 0.14, 20), m.cream, 0, 0.14, 0.08);
  addMesh(bed, new THREE.CylinderGeometry(0.32, 0.32, 0.16, 16), m.pink, 0, 0.2, 0.22);

  const bowlGroup = new THREE.Group();
  bowlGroup.position.set(2.7, 0, 1.9);
  homeGroup.add(bowlGroup);
  addMesh(bowlGroup, new THREE.CylinderGeometry(0.44, 0.34, 0.2, 20), m.blue, 0, 0.1, 0);
  addMesh(bowlGroup, new THREE.CylinderGeometry(0.36, 0.36, 0.02, 20), m.cream, 0, 0.2, 0);
  addMesh(bowlGroup, new THREE.CylinderGeometry(0.32, 0.32, 0.02, 20), m.water, 0, 0.21, 0.95);

  const shelf = new THREE.Group();
  shelf.position.set(-5.6, 0, -1.0);
  homeGroup.add(shelf);
  for (const y of [0.5, 1.2, 1.9]) addMesh(shelf, cachedBox(0.65, 0.08, 2.2, 0.03), m.wood, 0, y, 0);
  for (const z of [-0.95, 0.95]) addMesh(shelf, cachedBox(0.1, 2.0, 0.1, 0.03), m.woodDark, 0, 1.0, z);
  addMesh(shelf, cachedBox(0.4, 0.45, 0.2, 0.04), m.coral, 0, 0.78, -0.5);
  addMesh(shelf, cachedBox(0.4, 0.45, 0.2, 0.04), m.lavender, 0, 0.78, 0.2);
  addMesh(shelf, cachedSphere(0.18, 12), m.mint, 0, 1.42, -0.3);
  addMesh(shelf, cachedSphere(0.15, 12), m.gold, 0, 1.4, 0.4);

  const lamp = new THREE.Group();
  lamp.position.set(0, 0, 0.4);
  homeGroup.add(lamp);
  addMesh(lamp, cachedCylinder(0.025, 0.025, 1.2, 8), m.woodDark, 0, 4.1, 0);
  addMesh(lamp, new THREE.ConeGeometry(0.55, 0.45, 16, 1, true), m.gold, 0, 3.4, 0);
  addMesh(lamp, new THREE.SphereGeometry(0.14, 10, 8), m.cream, 0, 3.2, 0);

  const yard = addMesh(homeGroup, cachedBox(3.2, 0.1, 2.0, 0.05), m.stone, 4.4, 0.02, -7.7);
  yard.receiveShadow = true;
  tagPick(floor, { type: 'ground', area: 'home' });

  const placeablesRoot = new THREE.Group();
  homeGroup.add(placeablesRoot);

  const kibble = new THREE.Group();
  kibble.visible = false;
  scene.add(kibble);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    addMesh(kibble, cachedSphere(0.055, 8), m.woodDark, Math.cos(a) * 0.16, 0.24, Math.sin(a) * 0.16);
  }

  const ball = addMesh(scene, cachedSphere(0.18, 14), m.coral, 2, 0.18, 2);
  ball.visible = false;

  const ground = addMesh(parkGroup, new THREE.CylinderGeometry(22, 22, 0.5, 48), m.grass, 0, -0.25, 0);
  tagPick(ground, { type: 'ground', area: 'park' });
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const p = addMesh(parkGroup, cachedBox(1.85, 0.07, 1.3, 0.1), m.stone, Math.cos(a) * 8.5, 0.035, Math.sin(a) * 8.5);
    p.rotation.y = -a;
  }
  addMesh(parkGroup, cachedBox(2.6, 0.07, 8.0, 0.1), m.stone, 0, 0.035, 9.5);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    if (a > Math.PI * 0.35 && a < Math.PI * 0.65) continue;
    const post = addMesh(parkGroup, cachedBox(0.16, 0.95, 0.16, 0.04), m.white, Math.cos(a) * 19.5, 0.48, Math.sin(a) * 19.5);
    post.rotation.y = -a;
  }
  parkGroup.add(
    cloud(-13, 12, -16, 1.4, m), cloud(11, 14, -18, 1.7, m), cloud(2, 15, -22, 1.1, m),
    tree(-12, -12, 1.15, m), tree(13, -11, 1.0, m), tree(-15, 8, 0.95, m),
    tree(15, 9, 1.1, m), tree(-9, 15, 0.85, m),
    lampPost(-3.6, -7.8, m), lampPost(3.6, -7.8, m), lampPost(-8, 4, m), lampPost(8, 4, m),
    miniHouse(-13, -16, m.coral, 0.45, m, '橘子的家'),
    miniHouse(12, -16, m.blue, -0.4, m, '年糕的家'),
    miniHouse(-16, -2, m.lavender, 1.2, m, '奶糖的家'),
    miniHouse(0, -18, m.roof, 0, m, '社区活动室'),
    miniHouse(0, 13.5, m.roof, Math.PI, m, '我的家')
  );
  addMesh(parkGroup, cachedBox(2.4, 0.08, 2.4, 0.05), m.wood, 0, 0.04, 10.9);

  const fountain = new THREE.Group();
  fountain.position.set(0, 0, -5.5);
  parkGroup.add(fountain);
  addMesh(fountain, new THREE.CylinderGeometry(2.0, 2.15, 0.45, 28), m.stone, 0, 0.22, 0);
  addMesh(fountain, new THREE.CylinderGeometry(1.72, 1.72, 0.06, 28), m.water, 0, 0.46, 0);
  addMesh(fountain, cachedCylinder(0.38, 0.5, 1.1, 14), m.stone, 0, 0.75, 0);
  addMesh(fountain, new THREE.CylinderGeometry(0.8, 0.6, 0.18, 18), m.stone, 0, 1.35, 0);
  const splashes = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    splashes.push(addMesh(fountain, cachedSphere(0.09, 8), m.water, Math.cos(a) * 0.45, 1.8, Math.sin(a) * 0.45));
  }
  tagPick(fountain, { type: 'facility', id: 'drink' });
  const facilities = { drink: { group: fountain, pos: new THREE.Vector3(...RULES.facilities.drink.pos) } };

  const hoop = new THREE.Group();
  hoop.position.set(6.2, 0, -0.5);
  parkGroup.add(hoop);
  addMesh(hoop, cachedBox(2.6, 0.16, 1.8, 0.06), m.wood, 0, 0.08, 0);
  addMesh(hoop, cachedCylinder(0.1, 0.12, 2.1, 10), m.woodDark, -1.1, 1.05, 0);
  addMesh(hoop, cachedCylinder(0.1, 0.12, 2.1, 10), m.woodDark, 1.1, 1.05, 0);
  const hoopRing = addMesh(hoop, new THREE.TorusGeometry(0.85, 0.095, 10, 28), m.coral, 0, 1.15, 0);
  tagPick(hoop, { type: 'facility', id: 'hoop' });
  facilities.hoop = { group: hoop, pos: new THREE.Vector3(...RULES.facilities.hoop.pos) };

  const obstacle = new THREE.Group();
  obstacle.position.set(-6.2, 0, -1.5);
  parkGroup.add(obstacle);
  addMesh(obstacle, cachedBox(3.2, 0.12, 1.6, 0.06), m.stone, 0, 0.06, 0);
  for (let i = -1; i <= 1; i++) {
    addMesh(obstacle, cachedCylinder(0.14, 0.18, 0.8 + (i === 0 ? 0.3 : 0), 12), i === 0 ? m.coral : m.gold, i * 0.95, 0.5, 0);
  }
  tagPick(obstacle, { type: 'facility', id: 'weave' });
  facilities.weave = { group: obstacle, pos: new THREE.Vector3(...RULES.facilities.weave.pos) };

  const bench = new THREE.Group();
  bench.position.set(-7.5, 0, 5.5);
  bench.rotation.y = 0.5;
  parkGroup.add(bench);
  addMesh(bench, cachedBox(2.5, 0.14, 0.75, 0.06), m.wood, 0, 0.55, 0);
  addMesh(bench, cachedBox(2.5, 0.65, 0.12, 0.05), m.wood, 0, 0.95, -0.32);
  for (const x of [-1.0, 1.0]) addMesh(bench, cachedBox(0.14, 0.5, 0.65, 0.04), m.woodDark, x, 0.25, 0);
  tagPick(bench, { type: 'facility', id: 'bench' });
  facilities.bench = { group: bench, pos: new THREE.Vector3(...RULES.facilities.bench.pos) };

  const owner = new THREE.Group();
  const legL = addMesh(owner, new THREE.CapsuleGeometry(0.1, 0.36, 4, 10), toon(0x6b7fa8), -0.14, 0.3, 0);
  const legR = addMesh(owner, new THREE.CapsuleGeometry(0.1, 0.36, 4, 10), toon(0x6b7fa8), 0.14, 0.3, 0);
  addMesh(owner, new RoundedBoxGeometry(0.58, 0.72, 0.36, 3, 0.15), toon(0xf6c46a), 0, 0.92, 0);
  addMesh(owner, cachedCylinder(0.3, 0.34, 0.12, 14), m.coral, 0, 1.26, 0);
  const armL = addMesh(owner, new THREE.CapsuleGeometry(0.085, 0.32, 4, 10), toon(0xf6c46a), -0.38, 0.95, 0.06);
  const armR = addMesh(owner, new THREE.CapsuleGeometry(0.085, 0.32, 4, 10), toon(0xf6c46a), 0.38, 0.95, 0.06);
  addMesh(owner, cachedSphere(0.28, 16), toon(0xf4cfb0), 0, 1.55, 0);
  addMesh(owner, new THREE.SphereGeometry(0.29, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), toon(0x5c4b45), 0, 1.62, -0.02);
  addMesh(owner, cachedSphere(0.045, 8), m.ink, -0.1, 1.56, 0.25);
  addMesh(owner, cachedSphere(0.045, 8), m.ink, 0.1, 1.56, 0.25);
  const handAnchor = new THREE.Object3D();
  handAnchor.position.set(0.42, 0.82, 0.18);
  owner.add(handAnchor);
  tagPick(owner, { type: 'owner' });
  owner.position.set(0, 0, 6.8);
  owner.visible = false;
  scene.add(owner);

  return {
    m, homeGroup, parkGroup, homeGround: floor, parkGround: ground,
    facilities, owner, ownerParts: { legL, legR, armL, armR, handAnchor },
    placeablesRoot, kibble, ball, splashes, hoopRing,
    animate(t, activeAction) {
      for (const s of splashes) s.position.y = 1.75 + Math.sin(t * 4 + s.position.x * 8) * 0.16;
      hoopRing.material.color.setHex(activeAction === 'hoop' ? PALETTE.gold : PALETTE.coral);
    },
  };
}
