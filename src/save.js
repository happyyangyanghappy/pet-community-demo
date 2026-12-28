import { SAVE_KEY, SAVE_VERSION, RULES, COATS, COLLARS } from './config.js';
import { clamp } from './utils.js';

let saveTimer = null;

function num(v, fallback, lo, hi) {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? clamp(n, lo, hi) : fallback;
}

function intIndex(v, len) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n < len ? n : 0;
}

// 损坏或旧版存档不应让游戏启动崩溃：逐字段归一化到合法范围
export function normalizeSave(data) {
  if (!data || typeof data !== 'object') return null;
  const st = data.stats && typeof data.stats === 'object' ? data.stats : {};
  const validPlaceables = new Set(RULES.placeables.map(p => p.id));
  const placed = Array.isArray(data.placed)
    ? data.placed.filter(p => p && validPlaceables.has(p.id)
        && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.z)))
      .slice(0, 60)
      .map(p => ({ id: p.id, x: clamp(Number(p.x), -5.2, 5.2), z: clamp(Number(p.z), -5.2, 5.2) }))
    : [];
  const friends = {};
  if (data.friends && typeof data.friends === 'object' && !Array.isArray(data.friends)) {
    for (const [k, v] of Object.entries(data.friends)) {
      const n = Number(v);
      if (typeof k === 'string' && k.length <= 24 && Number.isFinite(n) && n > 0) friends[k] = Math.floor(Math.min(9999, n));
    }
  }
  return {
    name: typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 10) : '豆包',
    coat: intIndex(data.coat, COATS.length),
    collar: intIndex(data.collar, COLLARS.length),
    earStyle: data.earStyle === 'perky' || data.earStyle === 'floppy' ? data.earStyle : 'perky',
    petModel: data.petModel === 'real' ? 'real' : 'cartoon',
    stats: {
      affection: num(st.affection, RULES.initial.affection, 0, 200),
      fullness: num(st.fullness, RULES.initial.fullness, 0, 100),
      mood: num(st.mood, RULES.initial.mood, 0, 100),
      coins: num(st.coins, RULES.initial.coins, 0, 999),
      social: num(st.social, 0, 0, 99999),
    },
    placed,
    friends,
    savedAt: num(data.savedAt, Date.now(), 0, Date.now() + 86400000),
  };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.version !== SAVE_VERSION) {
      localStorage.removeItem(SAVE_KEY);
      return null;
    }
    const safe = normalizeSave(data);
    if (!safe) { localStorage.removeItem(SAVE_KEY); return null; }
    const minutes = Math.min(240, Math.max(0, (Date.now() - safe.savedAt) / 60000));
    const decayF = Math.min(RULES.maxOfflineDecay.fullness, minutes * RULES.decayPerMinute.fullness);
    const decayM = Math.min(RULES.maxOfflineDecay.mood, minutes * RULES.decayPerMinute.mood);
    safe.stats.fullness = clamp(safe.stats.fullness - decayF, 0, 100);
    safe.stats.mood = clamp(safe.stats.mood - decayM, 0, 100);
    return safe;
  } catch (e) {
    try { localStorage.removeItem(SAVE_KEY); } catch (_) {}
    return null;
  }
}

export function writeSave(data) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...data, version: SAVE_VERSION, savedAt: Date.now() }));
  } catch (e) {
    return false;
  }
  return true;
}

export function scheduleSave(getData, delay = 600) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; writeSave(getData()); }, delay);
}
