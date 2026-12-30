import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// 摄影感三点光 + ACES + VSM 软阴影 + PMREM 室内环境反射
// 全部本地生成，不依赖外部 HDR 网络，离线可用
export function createLighting(renderer, scene) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = new RoomEnvironment();
  const env = pmrem.fromScene(studio, 0.025);
  scene.environment = env.texture;
  studio.dispose();
  pmrem.dispose();

  const hemi = new THREE.HemisphereLight(0xfff8ef, 0xa9c8a4, 0.78);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff3dd, 1.55);
  sun.position.set(11, 19, 10);
  sun.castShadow = true;
  const coarse = matchMedia('(pointer: coarse)').matches;
  sun.shadow.mapSize.setScalar(coarse ? 512 : 1024);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 62 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.018;
  sun.shadow.radius = coarse ? 5 : 12;
  sun.shadow.blurSamples = coarse ? 6 : 12;
  sun.shadow.intensity = 0.78;
  scene.add(sun, sun.target);

  const rim = new THREE.DirectionalLight(0xffeedc, 0.62);
  rim.position.set(-10, 8, -12);
  scene.add(rim);

  const col = {
    dayBg: new THREE.Color(0xd3ecf9), nightBg: new THREE.Color(0x1d2b44),
    dayFog: new THREE.Color(0xd3ecf9), nightFog: new THREE.Color(0x24334e),
    hemiDay: new THREE.Color(0xfff8ef), hemiNight: new THREE.Color(0x8fa9d8),
    sunDay: new THREE.Color(0xfff3dd), sunNight: new THREE.Color(0xffb980),
    rimDay: new THREE.Color(0xffeedc), rimNight: new THREE.Color(0x9bbaff),
  };
  const bg = new THREE.Color();
  const fog = new THREE.Color();
  let night = 0;
  let targetNight = 0;

  function applyEnvIntensity(n) {
    const k = 0.46 * (1 - 0.64 * n);
    scene.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
          m.envMapIntensity = k;
        }
      }
    });
  }

  function setNight(v, immediate = false) {
    targetNight = THREE.MathUtils.clamp(Number(v) || 0, 0, 1);
    if (immediate) {
      night = targetNight;
      applyLighting();
    }
  }

  function applyLighting() {
    const n = night;
    bg.lerpColors(col.dayBg, col.nightBg, n);
    fog.lerpColors(col.dayFog, col.nightFog, n);
    scene.background = bg;
    if (scene.fog) scene.fog.color.copy(fog);
    hemi.color.lerpColors(col.hemiDay, col.hemiNight, n);
    hemi.intensity = 0.78 - 0.34 * n;
    sun.color.lerpColors(col.sunDay, col.sunNight, n);
    sun.intensity = 1.55 - 0.72 * n;
    rim.color.lerpColors(col.rimDay, col.rimNight, n);
    rim.intensity = 0.62 + 0.42 * n;
    renderer.toneMappingExposure = 1.06 - 0.26 * n;
    applyEnvIntensity(n);
  }

  function update(dt) {
    if (Math.abs(targetNight - night) > 0.001) {
      night = THREE.MathUtils.damp(night, targetNight, 3.5, dt);
      applyLighting();
    }
  }

  applyLighting();
  return {
    sun, hemi, rim, env,
    setNight, update,
    get night() { return night; },
    get isNight() { return targetNight > 0.5; },
  };
}
