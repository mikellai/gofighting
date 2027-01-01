import { Btn, type ArtDef, type ArtVersion, type AttackButton, type CancelRule, type CharDef, type GuardClass, type HitSegment, type MoveDef, type Rect, type RushKey, type RushSpec, type Stance } from '../core/types';
import { split } from './kenji';

/**
 * RIN（紫月踢術）：六鍵角色。18 種普通技、四招特殊技、月影步、飛燕踏、三角跳躍、新月劈踢與兩招超必殺。
 * 動畫對應見 tools/art/painted/rin6.py；步數改動時要同步調整那裡的 SEQ。
 */
const QCF = [2, 3, 6], DP = [6, 2, 3], QCB = [2, 1, 4], SUP = [2, 3, 6, 2, 3, 6], DOWN2 = [2, 5, 2];
/** 標準戰鬥視野寬度；移動招以此換算 */
const VIEW = 480;
const seg = (from: number, to: number, damage: number, push: number, o: Partial<HitSegment> = {}): HitSegment => ({ from, to, damage, push, knockdown: false, ...o });

// ── 普通技 ──
type B6 = AttackButton;
/** [起手, 有效, 收招, 命中硬直, 防禦硬直, 前緣, 框左, 框上, 框高, 推力] */
type Row = readonly [number, number, number, number, number, number, number, number, number, number];
export const RIN_DAMAGE: Readonly<Record<B6, number>> = { LP: 25, MP: 45, HP: 75, LK: 35, MK: 70, HK: 105 };
const TABLE: Readonly<Record<Stance, Readonly<Record<B6, Row>>>> = {
  stand: {
    LP: [4, 3, 8, 13, 8, 51, 12, -120, 36, 4], MP: [6, 4, 14, 22, 12, 58, 14, -110, 34, 5], HP: [8, 4, 17, 24, 13, 67, 14, -116, 36, 8],
    LK: [5, 3, 10, 14, 9, 57, 14, -74, 40, 5], MK: [8, 4, 16, 22, 12, 82, 16, -92, 36, 8], HK: [11, 4, 20, 24, 14, 80, 16, -128, 48, 16],
  },
  crouch: {
    LP: [4, 3, 8, 13, 8, 51, 12, -76, 24, 4], MP: [6, 4, 14, 20, 11, 54, 14, -74, 28, 6], HP: [8, 4, 18, 23, 13, 67, 14, -80, 28, 9],
    LK: [5, 3, 10, 14, 9, 57, 14, -26, 24, 5], MK: [7, 4, 15, 22, 11, 60, 14, -26, 24, 4], HK: [10, 4, 20, 22, 13, 77, 16, -24, 24, 10],
  },
  air: {
    LP: [4, 5, 8, 14, 9, 51, 6, -92, 40, 5], MP: [6, 5, 12, 18, 11, 56, 6, -92, 50, 6], HP: [8, 4, 15, 21, 13, 67, 6, -92, 48, 8],
    LK: [5, 6, 10, 15, 9, 57, 6, -78, 50, 5], MK: [7, 6, 13, 21, 11, 62, 8, -82, 50, 5], HK: [8, 8, 16, 25, 14, 77, 8, -80, 56, 6],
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
    box: [left, top, reach - left, h], hits: [seg(1, active, RIN_DAMAGE[b], push, { knockdown: kd })], limb: [left, top + 4, reach - left - 10, h - 8],
    note: guard === 'overhead' ? '中段，須站防' : guard === 'low' ? (kd ? '低段擊倒' : '低段，須蹲防') : '',
  };
}

// ── 專屬普通技 ──
/** 新月劈踢：站立時前＋重腳。腳抬到最高後下劈，蹲著擋不住 */
const axe: MoveDef = {
  id: 'rin_axe', name: '新月劈踢', en: 'Crescent Axe', command: '6+HK', kind: 'normal', stance: 'stand', startup: 18, active: 4, recovery: 17, guard: 'overhead', hitstun: 20, blockstun: 12, hitstop: 8,
  box: [12, -118, 58, 100], limb: [14, -96, 46, 60], hits: [seg(1, 4, 95, 8, { tip: [66, -58] })], motion: { from: 8, to: 18, dx: 14 }, note: '中段，須站防',
};
/** 飛燕踏：踩中才反彈，每次離地最多三次；被擋或落空就依重力落下 */
const stomp: MoveDef = {
  id: 'rin_stomp', name: '飛燕踏', en: 'Swallow Step', command: '空中 2+MK', kind: 'normal', stance: 'air', startup: 5, active: 14, recovery: 10, guard: 'overhead', hitstun: 38, blockstun: 12, hitstop: 6,
  box: [-6, -42, 42, 46], limb: [2, -34, 24, 30], hits: [seg(1, 14, 45, 3, { tip: [16, -6] })], hop: { max: 3, vx: 0.9, vy: -3.7 }, landLag: 7, note: '踩中反彈，最多三次',
};

// ── 指令技 ──
const special = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard' | 'hitstun' | 'blockstun' | 'hitstop'> & Partial<MoveDef>): MoveDef =>
  ({ kind: 'special', stance: 'stand', guard: 'mid', hitstun: 24, blockstun: 14, hitstop: 7, ...m });
const EX_COST = 50;
const VERS: readonly ArtVersion[] = ['L', 'M', 'H', 'EX'];
const LABEL: Readonly<Record<ArtVersion, string>> = { L: '輕', M: '中', H: '重', EX: 'EX ' };
const at = <T>(v: ArtVersion, l: readonly [T, T, T, T]): T => l[VERS.indexOf(v)];
const ver = (id: string, v: ArtVersion): string => `rin_${id}_${v.toLowerCase()}`;
const base = (id: string, v: ArtVersion): Pick<MoveDef, 'id' | 'art' | 'cost'> => ({ id: ver(id, v), art: { id, ver: v }, cost: v === 'EX' ? EX_COST : undefined });
/** 尾段較重；其餘各段相同 */
const spread = (total: number, n: number, tail: number): number[] => split(total, Array.from({ length: n }, (_, i) => (i === n - 1 ? tail : 2)));

/** S1 紫月氣功彈：離手後為獨立飛行物，可被擋下、抵消或反射 */
const s1 = (v: ArtVersion): MoveDef => {
  const dmg = split(at(v, [55, 65, 75, 110]), v === 'EX' ? [5, 6] : [1]);
  return special({
    ...base('s1', v), name: `${LABEL[v]}紫月氣功彈`, en: 'Violet Moon Pulse', command: '236+P', anim: 'rin_s1', startup: at(v, [14, 14, 15, 11]), active: 4, recovery: at(v, [22, 22, 22, 16]), hitstun: at(v, [23, 23, 23, 30]), box: null, limb: [12, -102, 26, 22],
    hits: dmg.map((d, i) => seg(1, 4, d, i === dmg.length - 1 ? 9 : 2, { stop: i === dmg.length - 1 ? 7 : 4 })), projectile: 'moon',
    pulse: { speed: at(v, [3, 4.6, 6.3, 8.4]), r: v === 'EX' ? 13 : 11, burst: 34, height: 91, offset: 50, gap: 7 }, note: '',
  });
};

/** S2 紫電連環腿：每段六步（EX 五步），低、中、高位輪流；前段出腳，後兩步收膝。末段擊退，EX 把對手踢浮空 */
const KICK: readonly { box: Rect; tip: readonly [number, number] }[] = [
  { box: [10, -58, 64, 54], tip: [70, -14] }, { box: [10, -92, 68, 58], tip: [75, -72] }, { box: [6, -124, 64, 88], tip: [57, -102] },
];
const KICK_TICKS: Readonly<Record<ArtVersion, number>> = { L: 6, M: 6, H: 6, EX: 5 };
const s2 = (v: ArtVersion): MoveDef => {
  const n = at(v, [4, 6, 8, 12]), dmg = spread(at(v, [70, 100, 130, 165]), n, 4), t = KICK_TICKS[v], active = n * t;
  return special({
    ...base('s2', v), name: `${LABEL[v]}紫電連環腿`, en: 'Violet Lightning Legs', command: '236+K', startup: at(v, [7, 8, 9, 6]), active, recovery: at(v, [18, 20, 22, 16]), hitstun: 24, blockstun: 14, hitstop: 3,
    box: [6, -124, 72, 120], limb: [10, -92, 50, 40],
    hits: dmg.map((d, i) => {
      const last = i === n - 1, k = KICK[last ? 2 : i % 3], from = 1 + i * t;
      return seg(from, last ? active : from + t - 3, d, last ? 16 : 1, { ...k, stop: last ? 9 : 3, ...(last && v === 'EX' ? { knockdown: true, launch: [0.5, -6.3] as const, juggle: 1 } : {}), ...(last ? {} : { launch: [0.35, -1.7] as const }) });
    }),
    motion: { from: 3, to: at(v, [7, 8, 9, 6]) + 2, dx: 16 }, note: '命中後可接超必殺；EX 浮空',
  });
};

/** S3 月影旋風腿：手撐地旋身前進；位移以視野寬計算，不會穿過對手或場邊 */
const S3_STEP: Readonly<Record<ArtVersion, number>> = { L: 8, M: 7, H: 6, EX: 5 };
const s3 = (v: ArtVersion): MoveDef => {
  const n = at(v, [2, 4, 6, 8]), step = S3_STEP[v], active = n * step, startup = at(v, [9, 10, 11, 8]), dmg = spread(at(v, [75, 105, 135, 170]), n, 4);
  return special({
    ...base('s3', v), name: `${LABEL[v]}月影旋風腿`, en: 'Moonshadow Cyclone', command: '214+K', startup, active, recovery: at(v, [16, 17, 18, 15]), hitstun: 24, blockstun: 14, hitstop: 3,
    box: [-34, -118, 98, 92], limb: [10, -104, 44, 30],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * step, last ? active : (i + 1) * step, d, last ? 14 : 5, { tip: [56, -88], stop: last ? 9 : 3, knockdown: last, launch: last ? [2.4, -4.2] : [1.9, -2] }); }),
    motion: { from: startup - 2, to: startup + active, dx: Math.round(VIEW * at(v, [0.2, 0.35, 0.5, 0.6])) }, front: true, note: '旋身前進，越強越遠',
  });
};

/** S4 飛燕昇月踢：落地後才能動，落空容易被反擊；只有 EX 起手無敵 */
export const RIN_S4_FALL = { L: 9, M: 13, H: 17, EX: 13 } as const, RIN_S4_LAND = { L: 14, M: 16, H: 18, EX: 18 } as const;
const s4 = (v: ArtVersion): MoveDef => {
  const n = at(v, [2, 3, 4, 6]), step = v === 'EX' ? 3 : 4, active = n * step, startup = 5, to = startup + active + RIN_S4_FALL[v], dmg = spread(at(v, [75, 105, 135, 165]), n, 3);
  return special({
    ...base('s4', v), name: `${LABEL[v]}飛燕昇月踢`, en: 'Swallow Moonrise', command: '623+K', startup, active, recovery: RIN_S4_FALL[v] + RIN_S4_LAND[v], hitstun: 24, blockstun: 16,
    box: [0, -152, 54, 112], limb: [4, -136, 28, 60],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * step, last ? active : (i + 1) * step, d, last ? 10 : 2, { tip: [30, -124], stop: last ? 9 : 4, knockdown: true, launch: last ? [1.7, -4.8] : [0.6, -4.9] }); }),
    motion: { from: 3, to: 14, dx: at(v, [30, 36, 42, 42]) }, lift: { from: startup, to, height: at(v, [32, 52, 74, 80]) }, invuln: v === 'EX' ? 6 : undefined, note: '',
  });
};
/** 月影步：沒有攻擊、無敵與消耗；最後三步起可接普通技，不能由取消發動 */
const step = special({ id: 'rin_ch', name: '月影步', en: 'Moonshadow Step', command: '22+P', startup: 15, active: 0, recovery: 0, box: null, hits: [], motion: { from: 2, to: 13, dx: VIEW * 0.2 }, dash: { free: 12 }, art: { id: 'ch', ver: 'L' }, note: '快速前移，沒有無敵' });

// ── 超必殺 ──
/** SP1：十段、每五步一段，氣場逐段變大；連同開場停頓約 1.8 秒 */
const FIELD = spread(240, 10, 6);
/** 第 i 段氣場的中心與半徑（邏輯單位），繪圖也使用這組數值 */
export const rinField = (i: number): { x: number; y: number; r: number } => ({ x: 46 + i * 5, y: -80, r: 26 + i * 4.5 });
const sp1 = special({
  id: 'rin_sp1', name: '紫月氣功陣', en: 'Violet Moon Array', command: '236236+P', kind: 'super', startup: 10, active: 50, recovery: 22, cost: 100, hitstun: 26, blockstun: 18, hitstop: 3, freeze: { at: 0, ticks: 26 },
  box: [6, -148, 154, 136], limb: [12, -96, 28, 28],
  hits: FIELD.map((d, i) => { const last = i === FIELD.length - 1, q = rinField(i); return seg(1 + i * 5, last ? 50 : (i + 1) * 5, d, last ? 24 : 1, { box: [6, q.y - q.r, q.x + q.r - 6, q.r * 2], tip: [q.x, q.y], stop: last ? 12 : 2, knockdown: last, launch: last ? [3.2, -5] : [0.15, -1.15] }); }), note: '身前氣場，十段',
});
/** SP2：第一段命中才進入 rush；共 20 段、410 傷害 */
const DANCE = [20, ...Array<number>(15).fill(14), 30, 30, 30, 90];
const sp2 = special({
  id: 'rin_sp2', name: '鳳凰亂舞', en: 'Phoenix Dance', command: '236236+K', kind: 'super', startup: 8, active: 9, recovery: 34, cost: 300, hitstun: 26, blockstun: 16, hitstop: 8, freeze: { at: 0, ticks: 24 },
  box: [8, -96, 52, 62], limb: [10, -84, 36, 40], motion: { from: 3, to: 17, dx: 134 }, hits: [seg(1, 9, DANCE[0], 12, { tip: [56, -72] })], lockTo: 'rin_sp2_rush', note: '近距離突進，首擊命中才亂舞',
});
/** 連踢段每四步一腳。動作格 0～8 為鳳凰亂舞九張，9～13 為連環腿、14～16 為昇月踢 */
const BEAT = 4, CELS = [9, 11, 13, 2, 3, 4, 11, 13, 2, 9, 11, 4, 2, 13, 3];
const kicks = CELS.map((c, i): RushKey => [2 + i * BEAT, c, 0, 'recoil', i % 2 ? 50 : 54, 0]);
const RUSH: RushSpec = {
  track: [
    [0, 2, 0, 'recoil', 52, 0], ...kicks,
    [64, 14, 0, 'mid-07', 46, 0], [69, 15, 6, 'mid-07', 44, 14], [76, 4, 26, 'fall', 46, 44], [84, 5, 42, 'fall', 46, 58], [89, 6, 50, 'mid-08', 48, 64], [99, 7, 58, 'mid-08', 48, 58], [107, 7, 20, 'fall', 52, 8], [109, 8, 0, 'down', 54, 0], [130, 8, 0, 'down', 54, 0],
  ],
  beats: [...CELS.map((_, i) => (i + 1) * BEAT), 70, 80, 91, 109], damage: DANCE.slice(1), free: 111,
};
const rush = special({ id: 'rin_sp2_rush', name: sp2.name, en: sp2.en, command: sp2.command, kind: 'super', startup: 0, active: 0, recovery: 142, cost: 0, box: null, hits: [], hitstop: 0, rush: RUSH, note: '' });

const LIST: MoveDef[] = [
  ...(['stand', 'crouch', 'air'] as const).flatMap((s) => BUTTONS.map((b) => normal(s, b))), axe, stomp,
  ...VERS.flatMap((v) => [s1(v), s2(v), s3(v), s4(v)]), step, sp1, sp2, rush,
];
const row = (pre: string): Record<B6, string> => Object.fromEntries(BUTTONS.map((b) => [b, pre + b])) as Record<B6, string>;
const table = (id: string): Record<ArtVersion, string> => Object.fromEntries(VERS.map((v) => [v, ver(id, v)])) as Record<ArtVersion, string>;
const only = (id: string): Partial<Record<ArtVersion, string>> => ({ L: id, M: id, H: id });

/** 依比對順序排列：完整超必殺、特殊技、月影步 */
export const RIN_ARTS: readonly ArtDef[] = [
  { id: 'sp1', motion: SUP, key: 'P', shortcut: Btn.SP, super: true, ground: only('rin_sp1') },
  { id: 'sp2', motion: SUP, key: 'K', shortcut: Btn.SP, super: true, ground: only('rin_sp2') },
  { id: 's4', motion: DP, key: 'K', shortcut: Btn.S4, ground: table('s4') },
  { id: 's1', motion: QCF, key: 'P', shortcut: Btn.S1, ground: table('s1') },
  { id: 's2', motion: QCF, key: 'K', shortcut: Btn.S2, ground: table('s2') },
  { id: 's3', motion: QCB, key: 'K', shortcut: Btn.S3, ground: table('s3') },
  { id: 'ch', motion: DOWN2, key: 'P', shortcut: Btn.CH, ground: only('rin_ch') },
];
const CANCELS: Record<string, CancelRule> = {
  '5LP': { normals: ['5MP', '5HP'], specials: true }, '5LK': { normals: ['5MK'], specials: true }, '2LP': { normals: ['2MP'], specials: true }, '2LK': { normals: ['2MK'], specials: true },
  '5MP': { normals: ['5HP', '5HK'], specials: true },
  ...Object.fromEntries(['5MK', '5HP', '5HK', '2MP', '2MK', '2HP'].map((id) => [id, { normals: [], specials: true }])),
  // 連環腿命中後只能再接超必殺
  ...Object.fromEntries(VERS.map((v) => [ver('s2', v), { normals: [], specials: false, supers: true }])),
};

export const RIN: CharDef = {
  id: 'rin', name: 'RIN', style: '紫月踢術', walkF: 1.85, walkB: 1.35, layout: 'sixKey',
  normals: { stand: row('5'), crouch: row('2'), air: row('j') },
  commands: [{ stance: 'stand', dirs: [6], button: 'HK', move: 'rin_axe' }, { stance: 'air', dirs: [1, 2, 3], button: 'MK', move: 'rin_stomp' }],
  wallJump: { stick: 5, vx: 2.9, vy: -5.1 },
  // 電腦、訓練假人與一般說明使用的代表指令；實際辨識一律走 arts
  specials: [{ move: 'rin_s1_m', motion: QCF, button: 'MP' }, { move: 'rin_s2_m', motion: QCF, button: 'MK' }, { move: 'rin_s4_h', motion: DP, button: 'HK' }],
  supers: [{ move: 'rin_sp1', motion: SUP, button: 'HP' }, { move: 'rin_sp2', motion: SUP, button: 'HK' }],
  moves: Object.fromEntries(LIST.map((m) => [m.id, m])),
  // 舊招式編號仍可查到對應的新招；舊招本身已不存在，不會同時生效
  alias: { rin_special1: 'rin_s3_l', rin_special2: 'rin_s1_l', rin_special3: 'rin_s4_h', rin_super: 'rin_sp2' },
  arts: RIN_ARTS, cancels: CANCELS, cancelWindow: 9, comboMin: 0.3,
};
