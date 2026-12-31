import * as THREE from 'three';

// 写实小屋材质库
// 木地板与橡木贴皮来自 Poly Haven CC0 1.0（https://polyhaven.com/a/wood_floor、/a/oak_veneer_01）
// 其余织物/墙面/地毯为本地程序化 PBR 纹理，完全离线可用
const loader = new THREE.TextureLoader();

function seeded(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

function canvasTexture(canvas, srgb = true, repeat = [1, 1]) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function loadTex(url, { repeat = [1, 1], srgb = false, fallback = null } = {}) {
  const tex = loader.load(url, undefined, undefined, () => {
    // 离线或文件缺失时退回程序化纹理，避免材质变黑
    if (fallback && tex !== fallback) {
      tex.image = fallback.image;
      tex.needsUpdate = true;
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = 8;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function fallbackWood() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  const rand = seeded(41);
  ctx.fillStyle = '#9c6b46';
  ctx.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 64) {
    const tone = 138 + Math.floor(rand() * 34);
    ctx.fillStyle = `rgb(${tone + 26},${Math.floor(tone * 0.74)},${Math.floor(tone * 0.48)})`;
    ctx.fillRect(x, 0, 62, 512);
    for (let i = 0; i < 70; i++) {
      ctx.strokeStyle = rand() > 0.5 ? 'rgba(60,34,18,0.14)' : 'rgba(255,225,190,0.10)';
      ctx.lineWidth = 0.6 + rand() * 1.4;
      const gx = x + rand() * 62;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(gx + (rand() - 0.5) * 8, 170, gx + (rand() - 0.5) * 8, 340, gx, 512);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(45,26,14,0.5)';
    ctx.fillRect(x + 62, 0, 2, 512);
    const seam = Math.floor(rand() * 3) * 170 + 60;
    ctx.fillRect(x, seam, 62, 2);
  }
  return canvasTexture(c, true);
}

function wallBump() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const rand = seeded(103);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const v = 118 + Math.floor(rand() * 22);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * 256, rand() * 256, 1.5, 1.5);
  }
  return canvasTexture(c, false, [4, 3]);
}

function fabricTextures(hex, seed = 17, repeat = [3, 3]) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const rand = seeded(seed);
  const col = new THREE.Color(hex);
  ctx.fillStyle = '#' + col.getHexString();
  ctx.fillRect(0, 0, 256, 256);
  // 经纬交织，形成可见织物肌理
  for (let y = 0; y < 256; y += 4) {
    for (let x = 0; x < 256; x += 4) {
      const up = ((x / 4 + y / 4) & 1) === 0;
      const a = 0.035 + rand() * 0.04;
      ctx.fillStyle = up ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      ctx.fillRect(x, y, 3, 2);
      ctx.fillStyle = up ? `rgba(0,0,0,${a * 0.7})` : `rgba(255,255,255,${a * 0.7})`;
      ctx.fillRect(x, y + 2, 2, 2);
    }
  }
  for (let i = 0; i < 700; i++) {
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
    ctx.lineWidth = 0.6;
    const x = rand() * 256, y = rand() * 256;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rand() - 0.5) * 9, y + 3); ctx.stroke();
  }
  const bump = document.createElement('canvas');
  bump.width = bump.height = 256;
  const bctx = bump.getContext('2d');
  bctx.drawImage(c, 0, 0);
  const img = bctx.getImageData(0, 0, 256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const g = (img.data[i] * 0.3 + img.data[i + 1] * 0.59 + img.data[i + 2] * 0.11);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
    img.data[i + 3] = 255;
  }
  bctx.putImageData(img, 0, 0);
  return { map: canvasTexture(c, true, repeat), bump: canvasTexture(bump, false, repeat) };
}

export const ROOM_LAMP_POS = [-5.0, 0, -5.1];

// 柔和接触阴影贴片：给静态家具补一层环境遮蔽，增强落地感（不参与拾取）
function contactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return canvasTexture(c, true, [1, 1]);
}

let shadowTex = null;
export function createContactShadow(radius, y = 0.006, opacity = 0.5) {
  if (!shadowTex) shadowTex = contactShadowTexture();
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex, transparent: true, opacity, depthWrite: false, color: 0x000000,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.renderOrder = 1;
  return m;
}

function skyTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 192);
  g.addColorStop(0, '#7fb9e2');
  g.addColorStop(0.58, '#c8e2f2');
  g.addColorStop(1, '#ead8be');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 192);
  // 柔和云层与远树剪影
  for (const [x, y, r] of [[60, 60, 38], [95, 54, 28], [182, 84, 34], [210, 78, 24]]) {
    const cg = ctx.createRadialGradient(x, y, 2, x, y, r);
    cg.addColorStop(0, 'rgba(255,255,255,0.82)');
    cg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(134,164,138,0.45)';
  ctx.beginPath();
  ctx.moveTo(0, 192); ctx.lineTo(0, 166);
  ctx.quadraticCurveTo(42, 142, 86, 162);
  ctx.quadraticCurveTo(130, 138, 176, 158);
  ctx.quadraticCurveTo(220, 146, 256, 164);
  ctx.lineTo(256, 192); ctx.closePath(); ctx.fill();
  return canvasTexture(c, true, [1, 1]);
}

export function createRoomMaterials() {
  const floorFallback = fallbackWood();
  const floorDiff = loadTex('./assets/textures/wood_floor_diff_1k.jpg',
    { repeat: [3.2, 3.2], srgb: true, fallback: floorFallback });
  const floorNor = loadTex('./assets/textures/wood_floor_nor_gl_1k.jpg',
    { repeat: [3.2, 3.2], fallback: floorFallback });
  const oakDiff = loadTex('./assets/textures/oak_veneer_01_diff_1k.jpg',
    { repeat: [1.2, 1.2], srgb: true, fallback: floorFallback });
  const oakNor = loadTex('./assets/textures/oak_veneer_01_nor_gl_1k.jpg',
    { repeat: [1.2, 1.2], fallback: floorFallback });
  // 墙面：Poly Haven "Painted Plaster Wall"（CC0）法线提供灰泥起伏；漫反射用暖白纯色，避免脏旧感
  const wallNor = loadTex('./assets/textures/painted_plaster_wall_nor_gl_1k.jpg', {});

  const wallB = wallBump();
  const sofaF = fabricTextures(0xc8bfb0, 17, [3, 2]);
  const bedF = fabricTextures(0xc88773, 29, [3, 3]);
  const cushionF = fabricTextures(0xb9a7c6, 53, [2, 2]);

  const wood = (color, rough = 0.52) => new THREE.MeshStandardMaterial({
    color, map: oakDiff, normalMap: oakNor, normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: rough, metalness: 0,
  });
  const cloth = (tex, color = 0xffffff, bumpScale = 0.012) => new THREE.MeshStandardMaterial({
    color, map: tex.map, bumpMap: tex.bump, bumpScale, roughness: 0.92, metalness: 0,
  });

  // 哑光实木地板：roughness=1 且几乎不反射环境，避免出现油亮反光斑
  const floorWood = new THREE.MeshStandardMaterial({
    color: 0xfff6ec, map: floorDiff, normalMap: floorNor,
    normalScale: new THREE.Vector2(0.4, 0.4), roughness: 1.0, metalness: 0,
  });
  floorWood.envMapIntensity = 0.03;
  floorWood.userData.keepEnvIntensity = true;

  const keep = (mat, env) => {
    mat.envMapIntensity = env;
    mat.userData.keepEnvIntensity = true;
    return mat;
  };

  const mats = {
    floorWood,
    wall: new THREE.MeshStandardMaterial({
      color: 0xf4ece0, normalMap: wallNor, normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.9, metalness: 0,
    }),
    trim: new THREE.MeshStandardMaterial({ color: 0xf7f3eb, roughness: 0.38, metalness: 0 }),
    wood: wood(0xe6c7a5, 0.42),
    woodDark: wood(0x8f5f3c, 0.38),
    roof: wood(0x9b6245, 0.62),
    cream: cloth(sofaF, 0xf6f0e6, 0.006),
    coral: cloth(bedF, 0xffffff, 0.014),
    mint: cloth(sofaF, 0xd4dfd4, 0.012),
    blue: new THREE.MeshStandardMaterial({ color: 0x6e9ab4, roughness: 0.3, metalness: 0.05 }),
    lavender: cloth(cushionF, 0xffffff, 0.014),
    pink: cloth(bedF, 0xd9a6a6, 0.014),
    gold: keep(new THREE.MeshStandardMaterial({ color: 0xc5a061, roughness: 0.2, metalness: 0.95 }), 1.5),
    stone: new THREE.MeshStandardMaterial({ color: 0xd5cfc4, roughness: 0.86, metalness: 0, bumpMap: wallB, bumpScale: 0.02 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf8f5ef, roughness: 0.42, metalness: 0 }),
    ink: new THREE.MeshStandardMaterial({ color: 0x3c3532, roughness: 0.7, metalness: 0 }),
    water: keep(new THREE.MeshPhysicalMaterial({
      color: 0x8fc2d8, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.55,
      clearcoat: 0.9, clearcoatRoughness: 0.04,
    }), 1.5),
    leaf: new THREE.MeshStandardMaterial({ color: 0x6d9a6b, roughness: 0.62, metalness: 0, side: THREE.DoubleSide }),
    grass: new THREE.MeshStandardMaterial({ color: 0x9dbb8e, roughness: 0.9 }),
    grassDark: new THREE.MeshStandardMaterial({ color: 0x7e9f72, roughness: 0.9 }),
    // 写实小屋专用
    sofaFabric: cloth(sofaF, 0xffffff, 0.016),
    bedFabric: cloth(bedF, 0xffffff, 0.016),
    ceramic: keep(new THREE.MeshPhysicalMaterial({
      color: 0xf4efe7, roughness: 0.16, metalness: 0.02, clearcoat: 0.6, clearcoatRoughness: 0.12,
    }), 1.0),
    steel: keep(new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.18, metalness: 0.95 }), 1.4),
    glass: keep(new THREE.MeshPhysicalMaterial({
      color: 0xdcecf5, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.12,
      depthWrite: false, side: THREE.DoubleSide,
    }), 0.55),
    lampshade: new THREE.MeshStandardMaterial({
      color: 0xf2e2c8, roughness: 0.86, metalness: 0, side: THREE.DoubleSide,
      emissive: 0xffc47d, emissiveIntensity: 0.08,
    }),
    sky: new THREE.MeshBasicMaterial({ map: skyTexture() }),
    // 墙上相框：哑光卡纸 + 深色内衬细边
    matBoard: keep(new THREE.MeshStandardMaterial({ color: 0xf7f1e6, roughness: 0.95, metalness: 0 }), 0.25),
    frameLip: new THREE.MeshStandardMaterial({ color: 0x3d3128, roughness: 0.5, metalness: 0.12 }),
  };
  return mats;
}

// 室内光照：白天窗外斜射阳光穿过窗洞投出窗格光斑，夜晚落地灯 + 暖色顶补光
export function addRoomLights(homeGroup, mats) {
  const windowSun = new THREE.DirectionalLight(0xffe9c8, 1.35);
  windowSun.position.set(-3.2, 6.4, -13.5);
  windowSun.target.position.set(-2.6, 0, 0.1);
  windowSun.castShadow = true;
  const coarse = matchMedia('(pointer: coarse)').matches;
  windowSun.shadow.mapSize.setScalar(coarse ? 512 : 1024);
  Object.assign(windowSun.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 1, far: 34 });
  windowSun.shadow.camera.updateProjectionMatrix();
  windowSun.shadow.bias = -0.0005;
  windowSun.shadow.normalBias = 0.02;
  windowSun.shadow.radius = 1;
  windowSun.shadow.blurSamples = 2;
  windowSun.shadow.intensity = 0.9;
  homeGroup.add(windowSun, windowSun.target);

  const lampLight = new THREE.PointLight(0xffd6a0, 0.3, 18, 2);
  lampLight.position.set(ROOM_LAMP_POS[0], 3.05, ROOM_LAMP_POS[2]);
  homeGroup.add(lampLight);

  const ceilingLight = new THREE.PointLight(0xffcf9a, 0, 16, 2);
  ceilingLight.position.set(0, 3.8, 0);
  ceilingLight.visible = false;
  homeGroup.add(ceilingLight);

  const lampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xffdfa8 }),
  );
  lampBulb.position.set(ROOM_LAMP_POS[0], 3.15, ROOM_LAMP_POS[2]);
  homeGroup.add(lampBulb);

  return {
    windowSun, lampLight, ceilingLight,
    setNight(n) {
      windowSun.intensity = 1.35 * (1 - n);
      windowSun.visible = n < 0.96;
      lampLight.intensity = 0.3 + 8 * n;
      ceilingLight.visible = n > 0.02;
      ceilingLight.intensity = 15 * n;
      mats.lampshade.emissiveIntensity = 0.08 + 1.05 * n;
      mats.sky.color.setRGB(1 - 0.9 * n, 1 - 0.88 * n, 1 - 0.78 * n);
      lampBulb.material.color.setRGB(1, 0.87 - 0.12 * n, 0.66 - 0.22 * n);
    },
  };
}
