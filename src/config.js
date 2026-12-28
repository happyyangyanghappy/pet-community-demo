export const SAVE_VERSION = 2;
export const SAVE_KEY = 'wangwang_community_save';

export const PALETTE = {
  cream: 0xfff6e8,
  wall: 0xfffaf0,
  wood: 0xd8a678,
  woodDark: 0xb27c50,
  floor: 0xe9caa3,
  roof: 0xe68a68,
  coral: 0xef8b79,
  mint: 0xb8dfc4,
  blue: 0x90c9e6,
  grass: 0xb5dea0,
  grassDark: 0x94cb83,
  stone: 0xe8e1d2,
  white: 0xffffff,
  ink: 0x3d3538,
  gold: 0xf3c45b,
  water: 0x8fd4f3,
  leaf: 0x79c48d,
  lavender: 0xc9b6e8,
  pink: 0xf4b4c2,
};

export const GEO_SEG = { sphere: 22, cylinder: 12, torus: 20 };

export const COATS = [
  { id: 'red', name: '赤柴', species: 'shiba', base: 0xd98b48, shade: 0xc27438, cream: 0xfff0d6, earInner: 0xe9b9a4 },
  { id: 'black', name: '黑柴', species: 'shiba', base: 0x45404a, shade: 0x322e38, cream: 0xe9d9bd, earInner: 0xb89090 },
  { id: 'sesame', name: '胡麻柴', species: 'shiba', base: 0x9a7352, shade: 0x77563c, cream: 0xf6e7cb, earInner: 0xd9a99a },
  { id: 'white', name: '白柴', species: 'shiba', base: 0xf4f0e6, shade: 0xe0d8ca, cream: 0xfffdf7, earInner: 0xf2c8c8 },
  { id: 'orange', name: '橘猫', species: 'cat', base: 0xf0a45c, shade: 0xd4823d, cream: 0xfff2dd, earInner: 0xf3bfc2 },
  { id: 'calico', name: '三花猫', species: 'cat', base: 0xf7f3ea, shade: 0x4a4040, cream: 0xf0a45c, earInner: 0xf2c4c7 },
  { id: 'tuxedo', name: '奶牛猫', species: 'cat', base: 0x413d45, shade: 0x2c2930, cream: 0xf7f5ee, earInner: 0xd8a8ad },
];

export const COLLARS = [0xef7f72, 0x6fb7e8, 0x86cf9e, 0xf2c15a];
export const COLLAR_NAMES = ['珊瑚红', '天空蓝', '薄荷绿', '奶油黄'];

export const RULES = {
  initial: { affection: 25, fullness: 72, mood: 80, coins: 40 },
  decayPerMinute: { fullness: 1.2, mood: 0.45 },
  maxOfflineDecay: { fullness: 32, mood: 14 },
  actionCost: { feed: 5, ball: 0, pet: 0, trick: 0, treat: 8 },
  actionGain: {
    pet: { affection: 3, mood: 4 },
    feed: { fullness: 20, affection: 2, mood: 2 },
    treat: { fullness: 10, affection: 4, mood: 5 },
    ball: { mood: 9, affection: 2, fullness: -3 },
    sit: { affection: 2, mood: 2 },
    shake: { affection: 1, mood: 3 },
    roll: { affection: 2, mood: 6 },
    hoop: { affection: 4, mood: 10, coins: 3 },
    drink: { mood: 4 },
    weave: { affection: 3, mood: 8, coins: 2 },
    greet: { affection: 3, mood: 6, social: 5 },
  },
  coinGain: { pet: 1, feed: 1, hoop: 3, weave: 2, greet: 2, ball: 1 },
  levels: [
    { lv: 1, min: 0, title: '初识', unlock: [] },
    { lv: 2, min: 35, title: '伙伴', unlock: ['握手', '转圈'] },
    { lv: 3, min: 70, title: '挚友', unlock: ['甩水', '奖品互动'] },
    { lv: 4, min: 110, title: '家人', unlock: ['全部动作'] },
  ],
  facilities: {
    hoop: { label: '跳圈', pos: [6.2, 0, 1.6], action: 'hoop' },
    drink: { label: '喷泉喝水', pos: [0, 0, -3.4], action: 'drink' },
    weave: { label: '障碍绕桩', pos: [-6.2, 0, 0.3], action: 'weave' },
    bench: { label: '长椅休息', pos: [-6.5, 0, 5.0], action: 'sit' },
  },
  placeables: [
    { id: 'ball', label: '玩具球', cost: 0 },
    { id: 'bone', label: '磨牙骨', cost: 0 },
    { id: 'plant', label: '小盆栽', cost: 0 },
    { id: 'cushion', label: '软垫', cost: 0 },
  ],
  npcs: [
    { name: '橘子', coat: 4, greeting: ['汪！一起跑圈吗？', '你家的毛色真好看～', '今天风好舒服！'] },
    { name: '年糕', coat: 1, greeting: ['嘿，来比个坐下！', '我刚在喷泉边喝了水～', '下次一起绕桩吧！'] },
    { name: '奶糖', coat: 5, greeting: ['喵～不许摸太久哦', '汪呜！认识你真开心', '那边有蝴蝶！'] },
  ],
};

export function levelOf(affection) {
  let cur = RULES.levels[0];
  for (const l of RULES.levels) if (affection >= l.min) cur = l;
  return cur;
}
