import { skill as CHI } from '../core/chi.mjs';
import { skill as NOVA } from '../core/nova.mjs';
import { skills as WAVE, type WaveId } from '../core/waves.mjs';
import { moves as AREA, type SuperId } from '../core/supers.mjs';
import { TIDE } from './tide';
import { MAX_HP } from './constants';
import type { AttackButton, CancelRule, CharDef, CharId, GuardClass, HitSegment, MoveDef, Rect, Stance } from '../core/types';

const seg = (from: number, to: number, damage: number, push: number, knockdown = false): HitSegment =>
  ({ from, to, damage, push, knockdown });

type N = readonly [startup: number, active: number, recovery: number, damage: number, reach: number, hit: number, block: number];
/** 普通技共用數值表：起手／有效／收招、傷害、距離、命中／防禦硬直 */
export const NORMAL_TABLE = {
  LP: [4, 3, 8, 35, 51, 13, 8],
  HP: [8, 4, 15, 80, 67, 20, 12],
  LK: [5, 3, 10, 40, 57, 14, 9],
  HK: [10, 4, 18, 95, 77, 22, 13],
} as const satisfies Record<string, N>;
type NB = keyof typeof NORMAL_TABLE;

/** 攻擊框的左緣、上緣與高度；寬度由「距離」推得。 */
const SHAPE: Record<Stance, Record<NB, readonly [left: number, top: number, height: number]>> = {
  stand: { LP: [12, -120, 36], HP: [14, -116, 36], LK: [14, -74, 40], HK: [16, -128, 48] },
  crouch: { LP: [12, -76, 24], HP: [14, -80, 28], LK: [14, -26, 24], HK: [16, -24, 24] },
  air: { LP: [6, -92, 40], HP: [6, -92, 48], LK: [6, -78, 50], HK: [8, -80, 54] },
};
const NAME: Record<NB, string> = { LP: '輕拳', HP: '重拳', LK: '輕腳', HK: '重腳' };
const PREFIX: Record<Stance, [string, string, string]> = {
  stand: ['5', '', ''], crouch: ['2', '蹲姿', '2+'], air: ['j', '跳躍', '空中 '],
};

function normal(stance: Stance, b: NB): MoveDef {
  const [startup, active, recovery, damage, reach, hitstun, blockstun] = NORMAL_TABLE[b];
  const heavy = b[0] === 'H';
  const kick = b[1] === 'K';
  const [left, top, h] = SHAPE[stance][b];
  const guard: GuardClass = stance === 'air' ? 'overhead' : stance === 'crouch' && kick ? 'low' : 'mid';
  const knockdown = stance === 'crouch' && b === 'HK';
  const [pre, zh, cmd] = PREFIX[stance];
  const box: Rect = [left, top, reach - left, h];
  return {
    id: pre + b, name: zh + NAME[b], command: cmd + b, kind: 'normal', stance,
    startup, active, recovery, guard, hitstun, blockstun, hitstop: heavy ? 7 : 4, box,
    hits: [seg(1, active, damage, heavy ? 10 : 5, knockdown)],
    limb: [left, top + 4, reach - left - 10, h - 8],
    note: guard === 'overhead' ? '中段，須站防' : guard === 'low' ? (knockdown ? '低段擊倒' : '低段，須蹲防') : '',
  };
}

function normals(): Record<string, MoveDef> {
  const out: Record<string, MoveDef> = {};
  for (const s of ['stand', 'crouch', 'air'] as const) {
    for (const b of ['LP', 'HP', 'LK', 'HK'] as const) { const m = normal(s, b); out[m.id] = m; }
  }
  return out;
}

const NORMAL_IDS: CharDef['normals'] = {
  stand: { LP: '5LP', HP: '5HP', LK: '5LK', HK: '5HK' },
  crouch: { LP: '2LP', HP: '2HP', LK: '2LK', HK: '2HK' },
  air: { LP: 'jLP', HP: 'jHP', LK: 'jLK', HK: 'jHK' },
};

const special = (m: Omit<MoveDef, 'kind' | 'stance' | 'hitstun' | 'blockstun' | 'hitstop'> & Partial<MoveDef>): MoveDef =>
  ({ kind: 'special', stance: 'stand', hitstun: 22, blockstun: 14, hitstop: 8, ...m });

/** 指令：236、623、214 或雙 236 */
const QCF = [2, 3, 6], DP = [6, 2, 3], QCB = [2, 1, 4], SUP = [2, 3, 6, 2, 3, 6];
type Spec = Omit<Parameters<typeof special>[0], 'id'>;
/**
 * 範圍型超必殺：名稱、起手、段數與傷害取自 core/supers.mjs，本體沒有攻擊框也不前移。
 * active 為第一段打出到最後一段結束的步數；開始時定格 20 步。
 */
const area = (id: SuperId, en: string, button: AttackButton, active: number, total: number, note: string, limb: Rect, lift?: MoveDef['lift']): Spec => {
  const q = AREA[id];
  return {
    name: q.name, en, command: `236236+${button}`, startup: q.start, active, recovery: total - q.start - active, guard: 'mid', box: null, limb, lift, area: id, freeze: { at: 0, ticks: 20 }, note,
    hits: q.power.map((d, i) => seg(q.beats[i] + 1, i < q.power.length - 1 ? q.beats[i + 1] : active, d, i === q.power.length - 1 ? 32 : 0)),
  };
};
/** 普通氣功波：數值集中在 core/waves.mjs。傷害只由飛行物造成，本體沒有攻擊框也不前移 */
const wave = (id: WaveId, en: string, active: number, limb: Rect, note: string): Spec => {
  const q = WAVE[id];
  return { name: q.name, en, command: q.command, startup: q.release, active, recovery: q.duration - q.release - active, guard: 'mid', box: null, limb, hits: [seg(1, active, q.damage, 12)], projectile: id === 'rex' ? 'thunder' : 'tide', note };
};
interface Kit { motions: readonly [readonly number[], AttackButton][]; sup: AttackButton; s1: Spec; s2: Spec; s3: Spec; super: Spec }
/**
 * 每人三招必殺與一招超必殺，編號對應 Breakwater_Specials 素材包的 special1～3 與 super。
 * 起手／有效／收招與素材包 phaseTicks 相同；攻擊框前緣依該格畫面中拳腳的位置個別設定。
 */
function kit(c: CharId, k: Kit): Pick<CharDef, 'specials' | 'supers' | 'moves'> {
  const id = (n: number): string => `${c}_special${n}`;
  return {
    specials: k.motions.map(([motion, button], i) => ({ move: id(i + 1), motion, button })),
    supers: [{ move: `${c}_super`, motion: SUP, button: k.sup }],
    moves: {
      ...normals(),
      [id(1)]: special({ ...k.s1, id: id(1) }), [id(2)]: special({ ...k.s2, id: id(2) }), [id(3)]: special({ ...k.s3, id: id(3) }),
      [`${c}_super`]: special({ kind: 'super', hitstun: 26, blockstun: 18, hitstop: 12, ...k.super, id: `${c}_super` }),
    },
  };
}

export const REX: CharDef = {
  id: 'rex', name: 'REX', style: '碼頭重拳', walkF: 1.55, walkB: 1.15, normals: NORMAL_IDS,
  ...kit('rex', {
    motions: [[QCF, 'LP'], [DP, 'HP'], [QCB, 'LK']], sup: 'HP',
    s1: wave('rex', 'Azure Thunder Lance', 5, [12, -86, 54, 28], '高速雷電氣功波，場上限一枚'),
    s2: {
      name: '升潮擊', command: '623+HP', startup: 6, active: 8, recovery: 24, guard: 'mid',
      box: [2, -146, 42, 90], limb: [4, -140, 30, 50], hits: [{ ...seg(1, 8, 125, 12, true), tip: [38, -132] }],
      motion: { from: 5, to: 14, dx: 36 }, lift: { from: 7, to: 32, height: 50 }, invuln: 8, note: '出招無敵，對空，落空可被反擊',
    },
    s3: {
      name: '掃岸踢', command: '214+LK', startup: 11, active: 5, recovery: 18, guard: 'low',
      box: [14, -34, 74, 34], limb: [14, -30, 58, 26], hits: [{ ...seg(1, 5, 90, 10, true), tip: [84, -16] }],
      motion: { from: 9, to: 16, dx: 10 }, note: '低段擊倒',
    },
    super: area('rex', 'Azure Thunder Breaker', 'HP', 18, 44, '滿能量，水平拳壓貫穿全場，可跳過', [12, -108, 58, 28]),
  }),
};

export const RIN: CharDef = {
  id: 'rin', name: 'RIN', style: '潮流踢術', walkF: 1.85, walkB: 1.35, normals: NORMAL_IDS,
  ...kit('rin', {
    motions: [[QCF, 'LK'], [QCB, 'LP'], [DP, 'HK']], sup: 'HK',
    s1: {
      name: '潮影步', command: '236+LK', startup: 7, active: 4, recovery: 15, guard: 'mid',
      box: [14, -48, 76, 40], limb: [14, -42, 60, 28], hits: [{ ...seg(1, 4, 85, 12), tip: [88, -24] }],
      motion: { from: 3, to: 11, dx: 36 }, note: '貼地突進踢，不穿身',
    },
    s2: wave('rin', 'Jade Tide Wheel', 10, [12, -106, 40, 24], '慢速旋轉水輪，可跟在後方前進'),
    s3: {
      name: '月弧踢', command: '623+HK', startup: 8, active: 7, recovery: 21, guard: 'mid',
      box: [2, -148, 48, 100], limb: [6, -130, 32, 60], hits: [{ ...seg(1, 7, 115, 12, true), tip: [42, -130] }],
      motion: { from: 6, to: 15, dx: 36 }, invuln: 10, note: '出招無敵，高踢對空，擊倒',
    },
    super: area('rin', 'Azure Dragon Cyclone', 'HK', 21, 49, '滿能量，水龍環身四段，後退可避', [8, -74, 46, 40], { from: 7, to: 36, height: 58 }),
  }),
};

export const KENJI: CharDef = {
  id: 'kenji', name: 'KENJI', style: '剛柔空手', walkF: 1.55, walkB: 1.2, normals: NORMAL_IDS,
  ...kit('kenji', {
    motions: [[QCF, 'LP'], [DP, 'HP'], [QCB, 'HK']], sup: 'HP',
    s1: {
      // 傷害只由飛行物造成，本體沒有攻擊框；數值集中在 core/chi.mjs
      name: CHI.name, en: 'Crimson Thunder Wave', command: CHI.command, startup: CHI.release, active: 5, recovery: CHI.duration - CHI.release - 5, guard: 'mid',
      box: null, limb: [12, -112, 36, 28], hits: [seg(1, 5, CHI.damage, 12)], projectile: 'chi', note: '飛行氣功波，場上限一顆',
    },
    s2: {
      name: '破空肘', command: '623+HP', startup: 7, active: 6, recovery: 21, guard: 'mid',
      box: [2, -146, 38, 82], limb: [4, -136, 26, 44], hits: [{ ...seg(1, 6, 115, 12, true), tip: [33, -118] }],
      motion: { from: 5, to: 13, dx: 42 }, invuln: 9, note: '出招無敵，上肘對空，擊倒',
    },
    s3: {
      name: '斷岩足', command: '214+HK', startup: 13, active: 5, recovery: 20, guard: 'low',
      box: [14, -34, 66, 34], limb: [14, -30, 52, 26], hits: [{ ...seg(1, 5, 95, 12, true), tip: [78, -14] }],
      motion: { from: 10, to: 18, dx: 16 }, note: '低段擊倒，起手較慢',
    },
    super: {
      name: NOVA.name, en: 'Crimson Thunder Overdrive', command: NOVA.command, startup: NOVA.release, active: 3, recovery: NOVA.duration - NOVA.release - 3, guard: 'mid', hitstop: 16,
      box: null, limb: [12, -112, 42, 28], hits: [seg(1, 3, NOVA.damage, 36)], projectile: 'nova', freeze: { at: 11, ticks: 32 }, note: '滿能量，橫越全場的巨大氣功波',
    },
  }),
};

export const VICTOR: CharDef = {
  id: 'victor', name: 'VICTOR', style: '軍用格鬥', walkF: 1.55, walkB: 1.1, normals: NORMAL_IDS,
  ...kit('victor', {
    motions: [[QCF, 'HP'], [QCB, 'HP'], [QCF, 'HK']], sup: 'HP',
    s1: {
      name: '鋼肩突進', command: '236+HP', startup: 11, active: 7, recovery: 20, guard: 'mid',
      box: [6, -108, 58, 62], limb: [6, -104, 48, 48], hits: [{ ...seg(1, 7, 130, 14), tip: [52, -92] }],
      motion: { from: 9, to: 18, dx: 56 }, note: '長距離肩撞',
    },
    s2: {
      name: '重錘落', command: '214+HP', startup: 15, active: 6, recovery: 23, guard: 'overhead',
      box: [12, -100, 50, 74], limb: [12, -88, 38, 52], hits: [{ ...seg(1, 6, 125, 12, true), tip: [60, -44] }],
      motion: { from: 12, to: 20, dx: 36 }, note: '中段，須站防，擊倒',
    },
    s3: {
      name: '鐵靴衝', command: '236+HK', startup: 10, active: 5, recovery: 21, guard: 'mid',
      box: [16, -112, 76, 38], limb: [16, -106, 60, 26], hits: [{ ...seg(1, 5, 120, 14), tip: [90, -94] }],
      motion: { from: 8, to: 15, dx: 14 }, note: '長距離前踢',
    },
    super: area('victor', 'Jade Faultline', 'HP', 22, 53, '滿能量，四列岩柱依序向前，可跳過', [0, -66, 40, 60], { from: 11, to: 20, height: 46 }),
  }),
};

export const LUNA: CharDef = {
  id: 'luna', name: 'LUNA', style: '疾風跆拳', walkF: 2, walkB: 1.4, normals: NORMAL_IDS,
  ...kit('luna', {
    motions: [[QCF, 'LK'], [QCB, 'HK'], [DP, 'LK']], sup: 'HK',
    s1: {
      name: '旋風側踢', command: '236+LK', startup: 7, active: 4, recovery: 14, guard: 'mid',
      box: [14, -98, 78, 36], limb: [14, -92, 62, 24], hits: [{ ...seg(1, 4, 95, 12), tip: [90, -80] }],
      motion: { from: 4, to: 11, dx: 34 }, note: '突進側踢',
    },
    s2: {
      name: '星落踵', command: '214+HK', startup: 12, active: 5, recovery: 18, guard: 'overhead',
      box: [4, -144, 42, 104], limb: [6, -130, 28, 66], hits: [{ ...seg(1, 5, 105, 10), tip: [40, -130] }],
      motion: { from: 9, to: 17, dx: 40 }, note: '中段，須站防',
    },
    s3: {
      name: '疾風膝', command: '623+LK', startup: 6, active: 6, recovery: 20, guard: 'mid',
      box: [2, -112, 42, 66], limb: [4, -100, 30, 44], hits: [{ ...seg(1, 6, 105, 12, true), tip: [42, -82] }],
      motion: { from: 5, to: 13, dx: 42 }, lift: { from: 6, to: 28, height: 46 }, invuln: 8, note: '出招無敵，對空飛膝，擊倒',
    },
    super: area('luna', 'Eclipse Crescent', 'HK', 27, 46, '滿能量，中高低三道月弧', [8, -96, 52, 44], { from: 8, to: 35, height: 56 }),
  }),
};

export const DIEGO: CharDef = {
  id: 'diego', name: 'DIEGO', style: '烈陽泰拳', walkF: 1.7, walkB: 1.25, normals: NORMAL_IDS,
  ...kit('diego', {
    motions: [[QCF, 'LP'], [DP, 'HK'], [QCB, 'LK']], sup: 'HK',
    s1: {
      name: '赤焰肘', command: '236+LP', startup: 7, active: 4, recovery: 17, guard: 'mid',
      box: [6, -118, 36, 46], limb: [6, -110, 26, 28], hits: [{ ...seg(1, 4, 90, 12), tip: [36, -98] }],
      motion: { from: 4, to: 11, dx: 56 }, note: '突進橫肘',
    },
    s2: {
      name: '騰龍膝', command: '623+HK', startup: 8, active: 5, recovery: 20, guard: 'mid',
      box: [4, -124, 46, 72], limb: [4, -112, 34, 50], hits: [{ ...seg(1, 5, 115, 12, true), tip: [48, -97] }],
      motion: { from: 6, to: 13, dx: 40 }, invuln: 10, note: '出招無敵，上頂膝對空，擊倒',
    },
    s3: {
      name: '裂風脛', command: '214+LK', startup: 9, active: 5, recovery: 17, guard: 'mid',
      box: [14, -80, 72, 38], limb: [14, -74, 56, 26], hits: [{ ...seg(1, 5, 90, 12), tip: [84, -60] }],
      motion: { from: 7, to: 14, dx: 18 }, note: '長距離掃脛',
    },
    super: area('diego', 'Blazing Phoenix Knee', 'HK', 11, 46, '滿能量，飛膝接火鳳升空，對空', [4, -100, 34, 50], { from: 8, to: 33, height: 60 }),
  }),
};

/** 順序即選角畫面的排列（桌機六欄兩列，手機三欄四列） */
export const CHARS: Record<CharId, CharDef> = { rex: REX, kenji: KENJI, rin: RIN, victor: VICTOR, luna: LUNA, diego: DIEGO, ...TIDE };
export const CHAR_IDS = Object.keys(CHARS) as CharId[];
export const moveOf = (c: CharId, id: string): MoveDef => {
  // 被反射的飛行物仍帶著原本發射者的招式
  const m = CHARS[c].moves[id] ?? CHARS[id.split('_')[0] as CharId]?.moves[id];
  if (!m) throw new Error(`未知招式 ${c}/${id}`);
  return m;
};
export const maxHp = (c: CharId): number => CHARS[c].hp ?? MAX_HP;
export const totalTicks = (m: MoveDef): number => m.startup + m.active + m.recovery;

/** 可取消規則（只在命中後的取消窗有效）。 */
export const CANCELS: Record<string, CancelRule> = {
  '5LP': { normals: ['5HP'], specials: false },
  '5HP': { normals: [], specials: true },
};
export const cancelsOf = (c: CharId): Record<string, CancelRule> => CHARS[c].cancels ?? CANCELS;
