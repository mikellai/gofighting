import { FAN, QUAKE } from '../core/tideshots';
import type { AttackButton, CharDef, GuardClass, HitSegment, MoveDef, Rect, Stance, TideId } from '../core/types';

/**
 * 六位兵器角色。起手、有效、收招、傷害與總步數取自素材包 Tide_Battle 的 motion.json／roster.json，由測試把關。
 * 素材包的 reach 是雙方腳底中心的距離；這裡的攻擊框對齊圖上的兵器，其餘由前移補足：框的前緣＋前移＋身體半寬 18 ≈ reach。
 * 兵器、鎖鏈與衣襬都不算受擊框，limb 只涵蓋握兵器的手臂。
 */
const BODY = 18;
const QCF = [2, 3, 6], DP = [6, 2, 3], QCB = [2, 1, 4], SUP = [2, 3, 6, 2, 3, 6];
const ARM: Rect = [12, -108, 32, 30], ARM_LOW: Rect = [12, -62, 32, 26];
const seg = (from: number, to: number, damage: number, push: number, knockdown = false, o: Partial<HitSegment> = {}): HitSegment => ({ from, to, damage, push, knockdown, ...o });

type N = readonly [startup: number, active: number, recovery: number, damage: number, reach: number, hit: number, block: number];
interface Arms {
  /** 輕斬、重斬的距離（素材包數值）與重斬的起手、收招、停頓 */
  light: number; heavy: { reach: number; startup: number; recovery: number; stop: number; sweet?: MoveDef['sweet'] };
  /** 重腳鍵的起手與距離 */
  hk: number; hkReach: number;
}
function normals({ light, heavy, hk, hkReach }: Arms): Record<string, MoveDef> {
  const L = light - BODY, H = heavy.reach - BODY, K = hkReach - BODY, air = Math.min(78, L), out: Record<string, MoveDef> = {};
  const add = (id: string, name: string, stance: Stance, [startup, active, recovery, damage, reach, hitstun, blockstun]: N, [left, top, h]: readonly [number, number, number], o: Partial<MoveDef> & { kd?: boolean; push?: number } = {}): void => {
    const { kd = false, push = id.endsWith('HP') || id.endsWith('HK') ? 11 : 6, ...rest } = o, big = /H.$/.test(id), guard: GuardClass = rest.guard ?? (stance === 'air' ? 'overhead' : 'mid');
    out[id] = {
      id, name, command: (stance === 'crouch' ? '2+' : stance === 'air' ? '空中 ' : '') + id.slice(1), kind: 'normal', stance, startup, active, recovery, guard, hitstun, blockstun, hitstop: big ? Math.max(8, heavy.stop - 2) : 5,
      box: [left, top, reach - left, h], hits: [seg(1, active, damage, push, kd, { tip: [reach, top + h * 0.5] })], limb: stance === 'stand' ? ARM : ARM_LOW,
      note: guard === 'overhead' ? '中段，須站防' : guard === 'low' ? (kd ? '低段擊倒' : '低段，須蹲防') : '', ...rest,
    };
  };
  add('5LP', '輕斬', 'stand', [5, 3, 11, 48, L, 15, 9], [12, -120, 42]);
  add('5HP', '重斬', 'stand', [heavy.startup, 4, heavy.recovery + 1, 118, H, 26, 16], [8, -136, 124], { hitstop: heavy.stop, sweet: heavy.sweet, note: heavy.sweet ? '刀尖強，貼身弱' : '下劈，可打蹲姿' });
  add('5LK', '掠斬', 'stand', [6, 3, 12, 44, L - 6, 15, 9], [12, -82, 46]);
  add('5HK', '強襲', 'stand', [hk, 4, 20, 98, K, 23, 14], [12, -128, 62]);
  add('2LP', '蹲姿輕斬', 'crouch', [5, 3, 10, 38, L - 8, 14, 8], [12, -80, 34]);
  add('2HP', '蹲姿上挑', 'crouch', [Math.round(heavy.startup * 0.7), 5, 21, 90, Math.min(74, H), 22, 13], [0, -150, 112], { note: '往上挑，可對空' });
  add('2LK', '蹲姿掃腳', 'crouch', [6, 3, 11, 40, L - 8, 14, 9], [12, -28, 28], { guard: 'low' });
  add('2HK', '蹲姿橫掃', 'crouch', [hk + 1, 4, 22, 92, K - 4, 22, 14], [12, -30, 30], { guard: 'low', kd: true });
  add('jLP', '跳躍輕斬', 'air', [5, 4, 10, 42, air - 8, 13, 8], [4, -98, 50]);
  add('jHP', '跳躍重斬', 'air', [Math.min(12, heavy.startup - 3), 4, 15, 90, Math.min(84, H - 6), 21, 13], [2, -106, 76], { limb: undefined });
  add('jLK', '跳躍掠斬', 'air', [6, 4, 11, 44, air - 10, 14, 9], [4, -84, 52]);
  add('jHK', '跳躍強襲', 'air', [Math.min(12, hk - 1), 4, 17, 94, Math.min(82, K - 4), 22, 13], [4, -88, 62], { limb: undefined });
  return out;
}

type Spec = Pick<MoveDef, 'name' | 'command' | 'startup' | 'active' | 'recovery' | 'guard' | 'box' | 'hits' | 'note'> & Partial<MoveDef>;
const special = (id: string, m: Spec): MoveDef => ({ kind: 'special', stance: 'stand', hitstun: 23, blockstun: 14, hitstop: 10, limb: ARM, ...m, id });
/** 起手、有效與總步數 → 三階段 */
const span = (startup: number, active: number, total: number): Pick<MoveDef, 'startup' | 'active' | 'recovery'> => ({ startup, active, recovery: total - startup - active });
/** 623 對空技：離地軌跡取自素材包的 air，與其他角色的對空技同樣有出招無敵 */
const rise = (at: number, total: number, from: number, to: number): Pick<MoveDef, 'startup' | 'active' | 'recovery' | 'lift' | 'invuln'> => ({ ...span(at, 5, total), lift: { from: from + 1, to: to + 1, height: 42 }, invuln: at + 2 });
/** 超必殺：beats 為每段的 [動畫步數, 傷害]，各持續 3 步；只有最後一段擊倒 */
const finale = (name: string, en: string, beats: readonly (readonly [number, number])[], box: Rect, dx: readonly [number, number, number], note: string, o: Partial<MoveDef> = {}): Spec => {
  const first = beats[0][0], last = beats[beats.length - 1][0], n = beats.length - 1;
  return {
    name, en, command: '236236+HP', ...span(first, last + 3 - first, 51), guard: 'mid', box, hitstun: 28, blockstun: 18, hitstop: 8, freeze: { at: 0, ticks: 20 }, motion: { from: dx[0], to: dx[1], dx: dx[2] }, note,
    hits: beats.map(([at, d], i) => seg(at - first + 1, at - first + 3, d, i === n ? 30 : 0, i === n, { stop: i === n ? 18 : 7 })), ...o,
  };
};
interface Kit { motions: readonly [readonly number[], AttackButton][]; s: readonly [Spec, Spec, Spec]; super: Spec; extra?: Record<string, Spec>; chains?: CharDef['cancels'] }
function kit(c: TideId, arms: Arms, k: Kit): Pick<CharDef, 'specials' | 'supers' | 'moves' | 'cancels'> {
  const id = (n: number): string => `${c}_special${n}`, moves = normals(arms);
  k.s.forEach((m, i) => { moves[id(i + 1)] = special(id(i + 1), m); });
  for (const [n, m] of Object.entries(k.extra ?? {})) moves[n] = special(n, m);
  moves[`${c}_super`] = { ...special(`${c}_super`, k.super), kind: 'super' };
  return {
    specials: k.motions.map(([motion, button], i) => ({ move: id(i + 1), motion, button })), supers: [{ move: `${c}_super`, motion: SUP, button: 'HP' }], moves,
    // 重斬起手慢，輕斬命中後可以直接接必殺
    cancels: { '5LP': { normals: ['5LK', '5HP'], specials: true }, '5LK': { normals: [], specials: true }, '5HP': { normals: [], specials: true }, ...k.chains },
  };
}
const IDS: CharDef['normals'] = {
  stand: { LP: '5LP', HP: '5HP', LK: '5LK', HK: '5HK' }, crouch: { LP: '2LP', HP: '2HP', LK: '2LK', HK: '2HK' }, air: { LP: 'jLP', HP: 'jHP', LK: 'jLK', HK: 'jHK' },
};

const NAGI: CharDef = {
  id: 'nagi', name: 'NAGI', style: '凪・太刀　拔刀反擊', hp: 1000, walkF: 1.6, walkB: 1.2, normals: IDS,
  ...kit('nagi', { light: 84, heavy: { reach: 105, startup: 13, recovery: 23, stop: 12 }, hk: 11, hkReach: 100 }, {
    motions: [[QCF, 'LP'], [QCB, 'HP'], [DP, 'HP']],
    s: [
      { name: '霧切', command: '236+LP', ...span(10, 5, 32), guard: 'mid', box: [10, -120, 68, 56], hits: [seg(1, 5, 96, 12, false, { tip: [78, -98] })], motion: { from: 5, to: 13, dx: 36 }, counter: 1.3, note: '打中出招中的對手 1.3 倍擊倒' },
      { name: '斂潮', command: '214+HP', ...span(13, 5, 35), guard: 'mid', box: [8, -96, 86, 66], hits: [seg(1, 5, 130, 15, true, { tip: [92, -66] })], motion: { from: 14, to: 18, dx: 32 }, hitstop: 13, hold: { at: 12, max: 42, min: 0.8, full: 1.25 }, counter: 1.2, note: '按住納刀蓄力，放開拔刀；可反擊' },
      { name: '逆浪', command: '623+HP', ...rise(7, 29, 6, 20), guard: 'mid', box: [2, -152, 68, 112], hits: [seg(1, 5, 98, 12, true, { tip: [66, -132] })], motion: { from: 5, to: 12, dx: 24 }, note: '出招無敵，斜上挑斬對空，擊倒' },
    ],
    super: finale('海天一線', 'Horizon Sever', [[29, 335]], [0, -124, 128, 104], [15, 24, 70], '滿能量，踏步橫斬，收刀後才結算'),
  }),
};
const AKANE: CharDef = {
  id: 'akane', name: 'AKANE', style: '茜・薙刀　長距離牽制', hp: 960, walkF: 1.5, walkB: 1.2, normals: IDS,
  ...kit('akane', { light: 118, heavy: { reach: 147, startup: 18, recovery: 29, stop: 13, sweet: { from: 88, weak: 0.55 } }, hk: 14, hkReach: 134 }, {
    motions: [[QCF, 'LP'], [QCB, 'LK'], [DP, 'HP']],
    s: [
      { name: '赤帆突', command: '236+LP', ...span(12, 5, 34), guard: 'mid', box: [14, -110, 102, 34], hits: [seg(1, 5, 92, 14, false, { tip: [116, -92] })], motion: { from: 9, to: 15, dx: 24 }, sweet: { from: 84, weak: 0.7 }, note: '長刺，刀尖最痛，貼身減弱' },
      { name: '掃潮', command: '214+LK', ...span(15, 5, 37), guard: 'low', box: [12, -36, 90, 36], hits: [seg(1, 5, 83, 10, true, { tip: [100, -14] })], motion: { from: 12, to: 18, dx: 20 }, limb: ARM_LOW, note: '低段擊倒' },
      { name: '燕回', command: '623+HP', ...rise(9, 31, 8, 22), guard: 'mid', box: [0, -164, 80, 122], hits: [seg(1, 5, 105, 12, true, { tip: [74, -134] })], motion: { from: 7, to: 14, dx: 20 }, note: '出招無敵，向上畫弧，對空範圍大' },
    ],
    super: finale('朱潮千輪', 'Vermilion Wheel', [[15, 78], [22, 88], [30, 148]], [0, -160, 118, 150], [13, 28, 46], '滿能量，三道朱紅弧光', { lift: { from: 13, to: 24, height: 30 } }),
  }),
};
const GANZO: CharDef = {
  id: 'ganzo', name: 'GANZO', style: '岩藏・重鎚　蓄力破防', hp: 1100, walkF: 1.35, walkB: 1, normals: IDS,
  ...kit('ganzo', { light: 88, heavy: { reach: 110, startup: 25, recovery: 35, stop: 18 }, hk: 18, hkReach: 100 }, {
    motions: [[QCF, 'HP'], [QCB, 'LP'], [DP, 'HP']],
    s: [
      { name: '鳴砧', command: '236+HP', ...span(16, 5, 38), guard: 'mid', box: [12, -124, 98, 72], hits: [seg(1, 5, 136, 18, true, { tip: [108, -88] })], motion: { from: 17, to: 21, dx: 16 }, hitstop: 18, hold: { at: 15, max: 42, min: 0.85, full: 1.2, crush: true }, note: '按住蓄力，蓄滿可破防' },
      { name: QUAKE.name, command: QUAKE.command, ...span(QUAKE.release, 5, QUAKE.duration), guard: 'low', box: null, hits: [seg(1, 5, QUAKE.damage, 12)], projectile: 'quake', limb: ARM_LOW, note: '地面震波，低段，可跳過' },
      { name: '鐵塔', command: '623+HP', ...rise(13, 35, 12, 26), guard: 'mid', box: [0, -156, 64, 124], hits: [seg(1, 5, 115, 14, true, { tip: [54, -124] })], motion: { from: 10, to: 18, dx: 32 }, hitstop: 14, note: '出招無敵，上撈對空，起手較慢' },
    ],
    super: finale('熔港落星', 'Molten Starfall', [[25, 355]], [0, -96, 150, 96], [13, 24, 32], '滿能量，躍起砸地，熔金裂紋', { lift: { from: 13, to: 24, height: 48 } }),
  }),
};
const SUMIRE: CharDef = {
  id: 'sumire', name: 'SUMIRE', style: '菫・雙鐵扇　誘敵反射', hp: 920, walkF: 1.85, walkB: 1.45, normals: IDS,
  ...kit('sumire', { light: 70, heavy: { reach: 88, startup: 11, recovery: 20, stop: 10 }, hk: 10, hkReach: 94 }, {
    motions: [[QCF, 'LP'], [QCB, 'LP'], [DP, 'HK']],
    s: [
      { name: FAN.name, command: FAN.command, ...span(FAN.release, 5, FAN.duration), guard: 'mid', box: null, hits: [seg(1, 5, FAN.damage, 12)], projectile: 'fan', note: '飛扇，場上限一把，可跳過' },
      { name: '返花', command: '214+LP', ...span(11, 8, 36), guard: 'mid', box: null, hits: [seg(1, 8, 0, 0)], reflect: 54, note: '反射飛行物，超必殺除外' },
      { name: '蝶返', command: '623+HK', ...rise(5, 27, 4, 18), guard: 'mid', box: [2, -142, 74, 104], hits: [seg(1, 5, 90, 12, true, { tip: [72, -98] })], motion: { from: 4, to: 12, dx: 26 }, note: '出招無敵，後翻扇舞對空，擊倒' },
    ],
    super: finale('千藤夜宴', 'Wisteria Nocturne', [[14, 54], [19, 54], [24, 72], [31, 128]], [0, -138, 100, 128], [8, 30, 44], '滿能量，雙扇四段，末段紫藤花雨', { lift: { from: 13, to: 24, height: 30 } }),
  }),
};
const HAYATE: CharDef = {
  id: 'hayate', name: 'HAYATE', style: '疾風・鎖雙鐮　拉近追擊', hp: 930, walkF: 1.95, walkB: 1.4, normals: IDS,
  ...kit('hayate', { light: 98, heavy: { reach: 122, startup: 16, recovery: 28, stop: 11 }, hk: 12, hkReach: 106 }, {
    motions: [[QCF, 'LP'], [QCB, 'LK'], [DP, 'HP']],
    s: [
      { name: '牽錨', command: '236+LP', ...span(10, 5, 32), guard: 'mid', box: [14, -108, 153, 24], hits: [seg(1, 5, 70, 8, false, { tip: [166, -96] })], hitstun: 29, pull: 62, note: '命中後拉近，可接輕斬' },
      { name: '潛礁', command: '214+LK', ...span(13, 5, 35), guard: 'low', box: [12, -40, 70, 40], hits: [seg(1, 5, 80, 10, true, { tip: [80, -22] })], motion: { from: 7, to: 17, dx: 40 }, limb: ARM_LOW, note: '低身滑步斬，低段擊倒' },
      { name: '風車', command: '623+HP', ...rise(7, 29, 6, 20), guard: 'mid', box: [-10, -160, 84, 110], hits: [seg(1, 5, 95, 12, true, { tip: [66, -132] })], motion: { from: 5, to: 12, dx: 22 }, note: '出招無敵，旋鏈防空，擊倒' },
    ],
    super: finale('碎潮風暴', 'Breaker Tempest', [[14, 92], [22, 89], [31, 139]], [0, -140, 160, 130], [18, 30, 24], '滿能量，雙鐮拉回後螺旋斬擊', { lift: { from: 13, to: 24, height: 30 }, pull: 84 }),
  }),
};
const NERA: CharDef = {
  id: 'nera', name: 'NERA', style: '妮菈・彎刀圓盾　格擋反攻', hp: 1040, walkF: 1.55, walkB: 1.15, normals: IDS,
  ...kit('nera', { light: 78, heavy: { reach: 96, startup: 15, recovery: 24, stop: 13 }, hk: 11, hkReach: 94 }, {
    motions: [[QCF, 'LP'], [QCB, 'HP'], [DP, 'HK']],
    s: [
      { name: '船首撞', command: '236+LP', ...span(11, 5, 33), guard: 'mid', box: [8, -124, 64, 70], hits: [seg(1, 5, 80, 10, false, { tip: [70, -94] })], motion: { from: 6, to: 15, dx: 44 }, hitstop: 12, hitstun: 25, blockstun: 18, note: '盾擊突進，命中可接 HK' },
      { name: '逆舵', command: '214+HP', ...span(14, 8, 39), guard: 'mid', box: null, hits: [seg(1, 8, 0, 0)], parry: { riposte: 'nera_riposte' }, note: '擋中上段並反斬，不擋下段' },
      { name: '破浪靴', command: '623+HK', ...rise(8, 30, 7, 21), guard: 'mid', box: [2, -146, 72, 104], hits: [seg(1, 5, 94, 14, true, { tip: [72, -118] })], motion: { from: 6, to: 13, dx: 24 }, note: '出招無敵，高踢對空，擊倒' },
    ],
    super: finale('藍灣封鎖', 'Blue Bay Blockade', [[14, 90], [22, 108], [30, 129]], [0, -130, 100, 118], [8, 28, 44], '滿能量，盾撞接交叉斬'),
    chains: { nera_special1: { normals: ['5HK'], specials: false } },
    extra: { nera_riposte: { name: '逆舵・反斬', command: '', ...span(4, 4, 26), guard: 'mid', box: [6, -128, 74, 96], hits: [seg(1, 4, 102, 14, true, { tip: [76, -104] })], motion: { from: 1, to: 6, dx: 22 }, invuln: 6, hitstop: 14, note: '' } },
  }),
};

export const TIDE: Record<TideId, CharDef> = { nagi: NAGI, akane: AKANE, ganzo: GANZO, sumire: SUMIRE, hayate: HAYATE, nera: NERA };
export const TIDE_IDS = Object.keys(TIDE) as TideId[];
export const isTide = (c: string): c is TideId => c in TIDE;
