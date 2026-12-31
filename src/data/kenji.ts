import { Btn, type ArtDef, type ArtVersion, type AttackButton, type CancelRule, type CharDef, type GuardClass, type HitSegment, type MoveDef, type RushSpec, type Stance } from '../core/types';
import { BOOST_RATE } from './constants';

/**
 * KENJI（蒼雷武者）：唯一的六鍵角色。18 種普通技、四招特殊技、雷氣凝聚與兩招超必殺全部集中在這裡。
 * 其他角色要升級為六鍵時照同樣格式宣告：layout、normals 補上 MP／MK，指令技放進 arts。
 */
const QCF = [2, 3, 6], DP = [6, 2, 3], QCB = [2, 1, 4], SUP = [2, 3, 6, 2, 3, 6], DOWN2 = [2, 5, 2];
/** 標準戰鬥視野寬度；旋踢位移以此換算 */
const VIEW = 480;
const seg = (from: number, to: number, damage: number, push: number, o: Partial<HitSegment> = {}): HitSegment => ({ from, to, damage, push, knockdown: false, ...o });

// ── 普通技 ──
type B6 = AttackButton;
/** [起手, 有效, 收招, 命中硬直, 防禦硬直, 前緣, 框左, 框上, 框高, 推力] */
type Row = readonly [number, number, number, number, number, number, number, number, number, number];
/** 傷害三種姿勢相同；其餘依姿勢個別設定 */
export const KENJI_DAMAGE: Readonly<Record<B6, number>> = { LP: 30, MP: 55, HP: 90, LK: 35, MK: 65, HK: 100 };
const TABLE: Readonly<Record<Stance, Readonly<Record<B6, Row>>>> = {
  stand: {
    LP: [4, 3, 8, 13, 8, 51, 12, -120, 36, 5], MP: [6, 4, 16, 23, 12, 68, 14, -110, 38, 7], HP: [8, 4, 17, 25, 14, 68, 14, -116, 36, 10],
    LK: [5, 3, 10, 14, 9, 57, 14, -74, 40, 5], MK: [8, 4, 16, 23, 12, 80, 16, -98, 40, 8], HK: [11, 4, 20, 24, 14, 82, 16, -128, 48, 18],
  },
  crouch: {
    LP: [4, 3, 8, 13, 8, 51, 12, -76, 24, 5], MP: [6, 4, 14, 21, 11, 62, 14, -80, 28, 7], HP: [8, 4, 18, 23, 13, 68, 14, -84, 32, 10],
    LK: [5, 3, 10, 14, 9, 57, 14, -26, 24, 5], MK: [7, 4, 15, 22, 11, 76, 14, -26, 24, 6], HK: [10, 4, 20, 22, 13, 80, 16, -24, 24, 10],
  },
  air: {
    LP: [4, 5, 8, 14, 9, 51, 6, -92, 40, 5], MP: [6, 5, 12, 18, 11, 72, 6, -92, 44, 6], HP: [8, 4, 15, 21, 13, 68, 6, -92, 48, 9],
    LK: [5, 6, 10, 15, 9, 57, 6, -78, 50, 5], MK: [7, 6, 13, 19, 11, 82, 8, -80, 52, 6], HK: [8, 8, 16, 25, 14, 80, 8, -80, 58, 8],
  },
};
const BUTTONS: readonly B6[] = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];
const NAME: Readonly<Record<B6, string>> = { LP: '輕拳', MP: '中拳', HP: '重拳', LK: '輕腳', MK: '中腳', HK: '重腳' };
const POSE: Readonly<Record<Stance, readonly [string, string, string]>> = { stand: ['5', '', ''], crouch: ['2', '蹲姿', '2+'], air: ['j', '跳躍', '空中 '] };
const STOP = { L: 4, M: 6, H: 8 } as const;

function normal(stance: Stance, b: B6): MoveDef {
  const [startup, active, recovery, hitstun, blockstun, reach, left, top, h, push] = TABLE[stance][b], [pre, zh, cmd] = POSE[stance];
  const kd = stance === 'crouch' && b === 'HK', guard: GuardClass = stance === 'air' ? 'overhead' : stance === 'crouch' && b[1] === 'K' ? 'low' : 'mid';
  return {
    id: pre + b, name: zh + NAME[b], command: cmd + b, kind: 'normal', stance, startup, active, recovery, guard, hitstun, blockstun, hitstop: STOP[b[0] as 'L' | 'M' | 'H'],
    box: [left, top, reach - left, h], hits: [seg(1, active, KENJI_DAMAGE[b], push, { knockdown: kd })], limb: [left, top + 4, reach - left - 10, h - 8],
    note: guard === 'overhead' ? '中段，須站防' : guard === 'low' ? (kd ? '低段擊倒' : '低段，須蹲防') : '',
  };
}

// ── 指令技 ──
/** 依比例分配整招傷害，最後一段補足取整差額 */
export function split(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0), out = weights.map((w) => Math.floor((total * w) / sum));
  out[out.length - 1] += total - out.reduce((a, b) => a + b, 0);
  return out;
}
const special = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard' | 'hitstun' | 'blockstun' | 'hitstop'> & Partial<MoveDef>): MoveDef =>
  ({ kind: 'special', stance: 'stand', guard: 'mid', hitstun: 24, blockstun: 14, hitstop: 7, ...m });
const EX_COST = 50;
const VERS: readonly ArtVersion[] = ['L', 'M', 'H', 'EX'];
const LABEL: Readonly<Record<ArtVersion, string>> = { L: '輕', M: '中', H: '重', EX: 'EX ' };
const at = <T>(v: ArtVersion, l: readonly [T, T, T, T]): T => l[VERS.indexOf(v)];
const ver = (id: string, v: ArtVersion): string => `kenji_${id}_${v.toLowerCase()}`;
const boosted = (n: number): number => Math.round(n * BOOST_RATE);
/** 同一招的一般版與雷氣強化版（id 加上 +）；EX 沒有強化版，雷氣只免除消耗 */
function both(id: string, v: ArtVersion, make: (id: string, plus: boolean) => MoveDef): MoveDef[] {
  const art = { id, ver: v }, cost = v === 'EX' ? EX_COST : undefined, base = { ...make(ver(id, v), false), art, cost };
  return v === 'EX' ? [base] : [base, { ...make(ver(id, v) + '+', true), art }];
}

/** S1 蒼雷彈 */
const s1 = (v: ArtVersion): MoveDef[] => both('s1', v, (id, plus) => {
  const total = at(v, [60, 70, 80, 120]), n = (v === 'EX' ? 2 : 1) + (plus ? 1 : 0), startup = at(v, [15, 15, 18, 12]);
  const dmg = split(plus ? boosted(total) : total, v === 'EX' ? [5, 7] : Array<number>(n).fill(1));
  return special({
    id, name: `${LABEL[v]}蒼雷彈`, en: 'Thunder Pulse', command: '236+P', anim: 'kenji_s1', startup, active: 4, recovery: at(v, [22, 21, 22, 16]), hitstun: at(v, [23, 23, 23, 30]), box: null, limb: [12, -100, 40, 24],
    hits: dmg.map((d, i) => seg(1, 4, d, i === dmg.length - 1 ? 9 : 2, { stop: i === dmg.length - 1 ? 7 : 4 })), projectile: 'pulse',
    pulse: { speed: at(v, [3.6, 5.2, 6.8, 8.6]), r: v === 'EX' ? 12 : 10, burst: 34, height: 88, offset: 58, gap: 7 }, note: '',
  });
});

/** S2 雷牙昇擊。離地後落地收招很長，落空容易被反擊 */
const s2 = (v: ArtVersion): MoveDef[] => both('s2', v, (id, plus) => {
  const total = at(v, [80, 110, 140, 170]), n = at(v, [1, 2, 3, 4]), startup = 5, active = at(v, [8, 11, 14, 17]), rise = at(v, [24, 32, 40, 42]), step = 4, k = plus ? 1.2 : 1;
  const dmg = split(plus ? boosted(total) : total, Array.from({ length: n }, (_, i) => (i === n - 1 ? 3 : 2)));
  return special({
    id, name: `${LABEL[v]}雷牙昇擊`, en: 'Thunder Fang', command: '623+P', anim: 'kenji_s2', startup, active, recovery: rise + 5 + at(v, [16, 18, 20, 20]) - startup - active, hitstun: 24, blockstun: 16,
    box: [2, -146, 42, 96], limb: [4, -136, 28, 48],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * step, last ? active : (i + 1) * step, d, last ? 10 : 2, { tip: [36, -128], stop: last ? 9 : 4, knockdown: true, launch: last ? [1.7, -5 * k] : [0.7, -5.4 * k] }); }),
    motion: { from: 3, to: 12, dx: at(v, [38, 42, 46, 46]) }, lift: { from: 6, to: 6 + rise, height: at(v, [34, 54, 74, 78]) }, invuln: v === 'EX' ? 5 : undefined, note: '',
  });
});

/** S3 疾風雷旋踢；地面版離地越過低段，空中版每次離地限用一次 */
const S3_SEG: Readonly<Record<ArtVersion, readonly (readonly [number, number])[]>> = {
  L: [[1, 10]], M: [[1, 9], [12, 20]], H: [[1, 8], [11, 18], [21, 28]], EX: [[1, 5], [7, 11], [13, 17], [19, 23], [25, 31]],
};
const s3 = (v: ArtVersion, air: boolean): MoveDef[] => both('s3', v, (id, plus) => {
  const total = at(v, [70, 100, 130, 160]), spans = S3_SEG[v], n = spans.length, active = spans[n - 1][1], startup = air ? 6 : at(v, [8, 9, 10, 8]);
  const dx = Math.round(VIEW * at(v, [0.2, 0.35, 0.5, 0.6])), dmg = split(plus ? boosted(total) : total, Array.from({ length: n }, (_, i) => (i === n - 1 ? 3 : 2)));
  const base: Partial<MoveDef> = air
    ? { stance: 'air', command: '空中 214+K', glide: { from: startup, to: startup + active, vx: dx / (active + 1), gravity: 0.25 }, landLag: 12 }
    : { motion: { from: startup - 1, to: startup + active, dx }, lift: { from: startup - 3, to: startup + active + 5, height: 26 } };
  return special({
    id: air ? id.replace(/\+?$/, (p) => `_air${p}`) : id, name: `${LABEL[v]}疾風雷旋踢`, en: 'Storm Kick', command: '214+K', anim: `${ver('s3', v)}${air ? '_air' : ''}`, startup, active, recovery: air ? 14 : at(v, [15, 16, 18, 15]), hitstun: 24,
    box: [2, -100, 62, 62], limb: [6, -96, 44, 44],
    hits: spans.map(([a, b], i) => { const last = i === n - 1; return seg(a, b, dmg[i], last ? 14 : 9, { tip: [58, -78], stop: last ? 9 : 4, knockdown: last, launch: last ? [2.6, -4.4] : [2.2, -2.6] }); }),
    note: '', ...base,
  });
});

/** S4 震地雷掌：架式放開後依按住步數出掌 */
const S4_LEVEL = [
  { damage: 90, startup: 7, recovery: 17, hitstun: 33, push: 20, note: '擊退' },
  { damage: 120, startup: 7, recovery: 18, hitstun: 42, push: 14, note: '延長命中硬直' },
  { damage: 160, startup: 7, recovery: 16, hitstun: 48, push: 8, note: '擊破防禦' },
] as const;
const PALM: Pick<MoveDef, 'box' | 'limb' | 'active' | 'en' | 'anim'> = { box: [8, -100, 80, 92], limb: [12, -88, 40, 40], active: 5, en: 'Thunder Break', anim: 'kenji_s4_hit' };
const s4 = (): MoveDef[] => [
  special({ id: 'kenji_s4', name: '震地雷掌（蓄力）', en: PALM.en, command: '214+P', startup: 60, active: 0, recovery: 0, box: null, hits: [], anim: 'kenji_s4', art: { id: 's4', ver: 'L' }, note: '',
    charge: { levels: [30, 60], boosted: [15, 30], strikes: ['kenji_s4_0', 'kenji_s4_1', 'kenji_s4_2'] } }),
  ...S4_LEVEL.flatMap((q, i) => [false, true].map((plus) => special({
    ...PALM, id: `kenji_s4_${i}${plus ? '+' : ''}`, name: ['震地雷掌', '一段震地雷掌', '二段震地雷掌'][i], command: '214+P', startup: q.startup, recovery: q.recovery, hitstun: q.hitstun, blockstun: 15, hitstop: 9 + i * 2,
    hits: [seg(1, 5, plus ? boosted(q.damage) : q.damage, q.push, { tip: [78, -70] })], crush: i === 2, art: { id: 's4', ver: (['L', 'M', 'H'] as const)[i] }, note: q.note,
  }))),
  special({ ...PALM, id: 'kenji_s4_ex', name: 'EX 震地雷掌', command: '214+PP', startup: 9, recovery: 15, hitstun: 30, blockstun: 16, hitstop: 12,
    hits: [seg(1, 5, 150, 16, { tip: [78, -70], knockdown: true, launch: [8, -4.2] })], bounce: true, cost: EX_COST, art: { id: 's4', ver: 'EX' }, note: '牆壁反彈' }),
];
const focus = special({ id: 'kenji_ch', name: '雷氣凝聚', en: 'Thunder Charge', command: '22+P（按住）', startup: 72, active: 0, recovery: 0, box: null, hits: [], focus: 72, note: '' });

// ── 超必殺 ──
/** SP1：雷砲附在身上，本體被打斷就消失。六段、每 8 步一段，連同開場停頓約 1.8 秒 */
const CANNON = [35, 35, 35, 40, 40, 65];
const sp1 = special({
  id: 'kenji_sp1', name: '蒼雷轟滅砲', en: 'Azure Thunder Cannon', command: '236236+P', kind: 'super', startup: 12, active: 49, recovery: 22, cost: 100, hitstun: 26, blockstun: 18, hitstop: 3, freeze: { at: 0, ticks: 28 },
  box: [18, -100, 440, 46], limb: [12, -96, 34, 28],
  hits: CANNON.map((d, i) => { const last = i === CANNON.length - 1; return seg(1 + i * 8, last ? 49 : (i + 1) * 8, d, last ? 24 : 1, { tip: [60, -78], stop: last ? 12 : 3, knockdown: last, launch: last ? [3.4, -4.6] : [0.3, -1.05] }); }), note: '',
});
/** SP2：第一段命中才進入 rush；八段合計 420 */
const FISTS = [50, 40, 40, 40, 40, 40, 70, 100];
const sp2 = special({
  id: 'kenji_sp2', name: '天雷極限拳', en: 'Heaven’s Limit', command: '236236+K', kind: 'super', startup: 7, active: 9, recovery: 34, cost: 300, hitstun: 26, blockstun: 16, hitstop: 8, freeze: { at: 0, ticks: 24 },
  box: [8, -112, 46, 66], limb: [10, -100, 36, 34], motion: { from: 3, to: 16, dx: 128 }, hits: [seg(1, 9, FISTS[0], 12, { tip: [52, -80] })], lockTo: 'kenji_sp2_rush', note: '',
});
/** [步數, 動作格, 攻方離地, 守方姿勢, 守方距離, 守方離地] */
const RUSH: RushSpec = {
  track: [
    [0, 2, 0, 'recoil', 50, 0], [9, 3, 0, 'recoil', 48, 0], [16, 3, 0, 'recoil', 52, 0], [21, 4, 0, 'recoil', 49, 0], [28, 4, 0, 'recoil', 53, 0], [33, 3, 0, 'recoil', 49, 0], [40, 3, 0, 'recoil', 53, 0],
    [45, 4, 0, 'recoil', 49, 0], [52, 4, 0, 'recoil', 53, 0], [57, 3, 0, 'recoil', 49, 0], [66, 5, 0, 'mid-07', 46, 0], [76, 5, 18, 'mid-07', 44, 26], [98, 6, 44, 'fall', 46, 66], [112, 6, 54, 'mid-08', 48, 60],
    [118, 7, 50, 'mid-08', 48, 50], [126, 7, 30, 'fall', 50, 12], [128, 8, 0, 'down', 52, 0], [150, 8, 0, 'down', 52, 0],
  ],
  beats: [12, 24, 36, 48, 60, 74, 128], damage: FISTS.slice(1), free: 130,
};
const rush = special({ id: 'kenji_sp2_rush', name: sp2.name, en: sp2.en, command: sp2.command, kind: 'super', startup: 0, active: 0, recovery: 160, cost: 0, box: null, hits: [], hitstop: 0, rush: RUSH, note: '' });

const LIST: MoveDef[] = [
  ...(['stand', 'crouch', 'air'] as const).flatMap((s) => BUTTONS.map((b) => normal(s, b))),
  ...VERS.flatMap((v) => [...s1(v), ...s2(v), ...s3(v, false), ...s3(v, true)]), ...s4(), focus, sp1, sp2, rush,
];
const row = (pre: string): Record<B6, string> => Object.fromEntries(BUTTONS.map((b) => [b, pre + b])) as Record<B6, string>;
const table = (id: string, tail = ''): Record<ArtVersion, string> => Object.fromEntries(VERS.map((v) => [v, ver(id, v) + tail])) as Record<ArtVersion, string>;
const only = (id: string): Partial<Record<ArtVersion, string>> => ({ L: id, M: id, H: id });

/** 依比對順序排列：完整超必殺、特殊技、集氣 */
export const KENJI_ARTS: readonly ArtDef[] = [
  { id: 'sp1', motion: SUP, key: 'P', shortcut: Btn.SP, super: true, ground: only('kenji_sp1') },
  { id: 'sp2', motion: SUP, key: 'K', shortcut: Btn.SP, super: true, ground: only('kenji_sp2') },
  { id: 's2', motion: DP, key: 'P', shortcut: Btn.S2, ground: table('s2') },
  { id: 's1', motion: QCF, key: 'P', shortcut: Btn.S1, ground: table('s1') },
  { id: 's4', motion: QCB, key: 'P', shortcut: Btn.S4, ground: { ...only('kenji_s4'), EX: 'kenji_s4_ex' } },
  { id: 's3', motion: QCB, key: 'K', shortcut: Btn.S3, ground: table('s3'), air: table('s3', '_air') },
  { id: 'ch', motion: DOWN2, key: 'P', shortcut: Btn.CH, ground: only('kenji_ch') },
];
/** 只在命中後的取消窗有效；特殊技之間不能互相取消，避免循環 */
const CANCELS: Record<string, CancelRule> = {
  '5LP': { normals: ['5MP', '5HP'], specials: true }, '5LK': { normals: ['5MK'], specials: true }, '2LP': { normals: ['2MP'], specials: true }, '2LK': { normals: ['2MK'], specials: true },
  ...Object.fromEntries(['5MP', '5MK', '5HP', '2MP', '2MK', '2HP'].map((id) => [id, { normals: [], specials: true }])),
};

export const KENJI: CharDef = {
  id: 'kenji', name: 'KENJI', style: '雷鳴空手道', walkF: 1.55, walkB: 1.2, layout: 'sixKey',
  normals: { stand: row('5'), crouch: row('2'), air: row('j') },
  // 電腦、訓練假人與一般說明使用的代表指令；實際辨識一律走 arts
  specials: [{ move: 'kenji_s1_m', motion: QCF, button: 'MP' }, { move: 'kenji_s2_h', motion: DP, button: 'HP' }, { move: 'kenji_s3_m', motion: QCB, button: 'MK' }],
  supers: [{ move: 'kenji_sp1', motion: SUP, button: 'HP' }, { move: 'kenji_sp2', motion: SUP, button: 'HK' }],
  moves: Object.fromEntries(LIST.map((m) => [m.id, m])),
  arts: KENJI_ARTS, cancels: CANCELS, cancelWindow: 9, comboMin: 0.3,
};
