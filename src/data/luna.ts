import { Btn, type ArtDef, type ArtVersion, type AttackButton, type CancelRule, type CharDef, type GuardClass, type HitSegment, type MoveDef, type RushSpec, type Stance } from '../core/types';
import { split } from './kenji';

/**
 * LUNA（月影跆拳）：六鍵角色。18 種普通技、三招方向技、突進旋踢、升龍踢、可穿過飛行物的突拳、
 * 空中俯衝、有三種分支的空襲、月影集中，以及兩招超必殺。可調數值都在這個檔案。
 * 動畫對應見 tools/art/painted/luna6.py；步數改動時要同步調整那裡的 SEQ。
 */
const QCF = [2, 3, 6], QCB = [2, 1, 4], DP = [6, 2, 3], DOWN2 = [2, 5, 2];
/** 一個身寬與一個身高；位移與離地限制以此換算 */
const BODY = 44, HEIGHT = 132;
const seg = (from: number, to: number, damage: number, push: number, o: Partial<HitSegment> = {}): HitSegment => ({ from, to, damage, push, knockdown: false, ...o });

// ── 普通技 ──
type B6 = AttackButton;
/** [起手, 有效, 收招, 命中硬直, 防禦硬直, 前緣, 框左, 框上, 框高, 推力] */
type Row = readonly [number, number, number, number, number, number, number, number, number, number];
export const LUNA_DAMAGE: Readonly<Record<B6, number>> = { LP: 25, MP: 50, HP: 90, LK: 30, MK: 65, HK: 100 };
const TABLE: Readonly<Record<Stance, Readonly<Record<B6, Row>>>> = {
  stand: {
    LP: [4, 3, 8, 14, 8, 51, 12, -120, 36, 4], MP: [6, 4, 14, 22, 12, 52, 6, -122, 42, 4], HP: [8, 4, 17, 24, 13, 67, 14, -116, 36, 7],
    LK: [5, 3, 10, 15, 9, 57, 14, -74, 40, 5], MK: [8, 4, 17, 22, 12, 78, 16, -116, 38, 8], HK: [10, 4, 20, 24, 14, 77, 16, -128, 48, 14],
  },
  crouch: {
    LP: [4, 3, 8, 14, 8, 51, 12, -76, 24, 4], MP: [6, 4, 14, 21, 11, 54, 10, -76, 34, 5], HP: [7, 5, 20, 23, 13, 60, 8, -112, 60, 8],
    LK: [5, 3, 10, 14, 9, 57, 14, -26, 24, 5], MK: [7, 4, 17, 23, 12, 80, 14, -34, 30, 5], HK: [10, 4, 21, 22, 13, 77, 16, -24, 24, 10],
  },
  air: {
    LP: [4, 5, 9, 14, 9, 51, 6, -92, 40, 5], MP: [6, 5, 12, 18, 11, 46, 4, -120, 50, 6], HP: [8, 4, 16, 22, 13, 67, 6, -92, 48, 8],
    LK: [5, 6, 11, 15, 9, 57, 6, -78, 50, 5], MK: [7, 6, 14, 20, 11, 80, 8, -72, 38, 7], HK: [9, 7, 17, 24, 14, 77, 8, -80, 54, 6],
  },
};
const BUTTONS: readonly B6[] = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];
const NAME: Readonly<Record<Stance, Readonly<Record<B6, string>>>> = {
  stand: { LP: '快速刺拳', MP: '旋身肘擊', HP: '突進重拳', LK: '快速低踢', MK: '水平側踢', HK: '高位旋踢' },
  crouch: { LP: '低位刺拳', MP: '腹部直拳', HP: '上勾拳', LK: '低位點踢', MK: '低位掃踢', HK: '低位掃堂腿' },
  air: { LP: '空中直拳', MP: '空中肘擊', HP: '空中下砸拳', LK: '空中膝擊', MK: '空中斜踢', HK: '空中重踢' },
};
const POSE: Readonly<Record<Stance, readonly [string, string]>> = { stand: ['5', ''], crouch: ['2', '2+'], air: ['j', '空中 '] };
const STOP = { L: 4, M: 6, H: 8 } as const;

function normal(stance: Stance, b: B6): MoveDef {
  const [startup, active, recovery, hitstun, blockstun, reach, left, top, h, push] = TABLE[stance][b], [pre, cmd] = POSE[stance];
  const kd = stance === 'crouch' && b === 'HK', guard: GuardClass = stance === 'air' ? 'overhead' : stance === 'crouch' && b[1] === 'K' ? 'low' : 'mid';
  return {
    id: pre + b, name: NAME[stance][b], command: cmd + b, kind: 'normal', stance, startup, active, recovery, guard, hitstun, blockstun, hitstop: STOP[b[0] as 'L' | 'M' | 'H'],
    box: [left, top, reach - left, h], hits: [seg(1, active, LUNA_DAMAGE[b], push, { knockdown: kd })], limb: [left, top + 4, reach - left - 10, h - 8],
    note: guard === 'overhead' ? '中段，須站防' : guard === 'low' ? (kd ? '低段擊倒' : '低段，須蹲防') : '',
  };
}

// ── 方向普通技 ──
const command = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard'>): MoveDef => ({ kind: 'normal', stance: 'stand', guard: 'mid', ...m });
const ELBOW = command({ id: 'luna_elbow', name: '瞬步肘擊', command: '6+HP', startup: 10, active: 4, recovery: 17, hitstun: 25, blockstun: 14, hitstop: 8, box: [8, -116, 50, 42], limb: [8, -108, 36, 26], hits: [seg(1, 4, 90, 8, { tip: [48, -96] })], motion: { from: 3, to: 11, dx: Math.round(BODY * 0.4) }, note: '跨步，命中可接特殊技' });
const BACKFIST = command({ id: 'luna_backfist', name: '反手截擊', command: '4+MP', startup: 6, active: 5, recovery: 18, hitstun: 22, blockstun: 11, hitstop: 6, box: [0, -156, 50, 68], limb: [4, -132, 34, 26], hits: [seg(1, 5, 65, 8, { tip: [42, -120] })], note: '攻擊框偏上，可對空' });
const KNEE = command({ id: 'luna_knee', name: '疾風膝擊', command: '6+MK', startup: 11, active: 4, recovery: 14, hitstun: 24, blockstun: 14, hitstop: 7, box: [4, -106, 42, 56], limb: [6, -98, 28, 36], hits: [seg(1, 4, 75, 4, { tip: [34, -78] })], motion: { from: 3, to: 13, dx: Math.round(BODY * 0.5) }, note: '前移壓制' });

// ── 指令技 ──
const special = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard' | 'hitstun' | 'blockstun' | 'hitstop'> & Partial<MoveDef>): MoveDef =>
  ({ kind: 'special', stance: 'stand', guard: 'mid', hitstun: 24, blockstun: 14, hitstop: 7, ...m });
const EX_COST = 50;
const VERS: readonly ArtVersion[] = ['L', 'M', 'H', 'EX'];
const PLAIN: readonly ArtVersion[] = ['L', 'M', 'H'];
const LABEL: Readonly<Record<ArtVersion, string>> = { L: '輕', M: '中', H: '重', EX: 'EX ' };
const at = <T>(v: ArtVersion, l: readonly [T, T, T, T]): T => l[VERS.indexOf(v)];
const ver = (id: string, v: ArtVersion, plus = false): string => `luna_${id}_${v.toLowerCase()}${plus ? '+' : ''}`;
const base = (id: string, v: ArtVersion, plus: boolean): Pick<MoveDef, 'id' | 'art' | 'cost'> => ({ id: ver(id, v, plus), art: { id, ver: v }, cost: v === 'EX' ? EX_COST : undefined });
/** 月影集中：出招進行到第 step 步才換成強化版並消耗；EX 沒有強化版 */
const over = (id: string, v: ArtVersion, plus: boolean, step: number): Partial<MoveDef> => (plus || v === 'EX' ? {} : { over: { at: step, move: ver(id, v, true) } });
const spread = (total: number, n: number, tail: number): number[] => split(total, Array.from({ length: n }, (_, i) => (i === n - 1 ? tail : 2)));

/** S1 月影旋踢：突進距離 1／1.7／2.4／2.4 個身寬；EX 比重版快 20%，強化版比原版快 20% */
const DASH_TICKS = [12, 12, 18, 15] as const;
const s1 = (v: ArtVersion, plus = false): MoveDef => {
  const n = at(v, [1, 1, 2, 3]), full = at(v, DASH_TICKS), ticks = plus ? (full * 5) / 6 : full, startup = at(v, [10, 11, 13, 11]) - (full - ticks), active = at(v, [5, 5, 8, 9]), dmg = spread(at(v, [70, 100, 130, 160]), n, 3), len = active / n;
  return special({
    ...base('s1', v, plus), name: `${LABEL[v]}月影旋踢`, en: 'Moonshadow Spin', command: '236+K', anim: 'luna_s1', startup, active, recovery: at(v, [20, 22, 24, 21]), box: [10, -92, 76, 84], limb: [14, -62, 56, 26],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + Math.round(i * len), Math.round((i + 1) * len), d, last ? 9 : 1, { tip: [80, -48], stop: last ? 8 : 4, ...(v === 'EX' && last && { knockdown: true, launch: [1.9, -3.9] as const }) }); }),
    motion: { from: 4, to: 3 + ticks, dx: Math.round(BODY * at(v, [1, 1.7, 2.4, 2.4])) }, near: 40, ...over('s1', v, plus, 4), note: v === 'EX' ? '命中擊倒' : '',
  });
};
/** S2 弦月升龍踢：EX 起手 1～5 步無敵；落空有落地硬直。強化版總傷 1.15 倍 */
export const LUNA_S2_FALL = { L: 13, M: 15, H: 18, EX: 17 } as const, LUNA_S2_LAND = { L: 13, M: 15, H: 17, EX: 17 } as const;
const s2 = (v: ArtVersion, plus = false): MoveDef => {
  const n = at(v, [1, 2, 2, 3]), active = at(v, [7, 10, 12, 15]), step = Math.floor(active / n), startup = 5, total = at(v, [80, 110, 140, 175]), dmg = spread(plus ? Math.round((total * 115) / 100) : total, n, 3);
  return special({
    ...base('s2', v, plus), name: `${LABEL[v]}弦月升龍踢`, en: 'Crescent Rising Kick', command: '623+K', anim: ver('s2', v), startup, active, recovery: LUNA_S2_FALL[v] + LUNA_S2_LAND[v], blockstun: 16, box: [0, -152, 54, 126], limb: [4, -126, 36, 56],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * step, last ? active : (i + 1) * step, d, last ? 10 : 2, { tip: [46, -112], stop: last ? 9 : 4, knockdown: true, launch: last ? [1.5, -4.8] : [0.6, -4.5] }); }),
    motion: { from: 4, to: 16, dx: at(v, [24, 30, 36, 40]) }, lift: { from: startup, to: startup + active + LUNA_S2_FALL[v], height: at(v, [32, 44, 58, 66]) }, invuln: v === 'EX' ? 5 : undefined, ...over('s2', v, plus, startup + 1), note: '',
  });
};
/** S3 幻影突拳：突進中有 3／5／7／10 步打不到飛行物，出拳前結束。強化版再多 3 步 */
const s3 = (v: ArtVersion, plus = false): MoveDef => {
  const startup = at(v, [11, 13, 15, 14]);
  return special({
    ...base('s3', v, plus), name: `${LABEL[v]}幻影突拳`, en: 'Phantom Lunge', command: '214+P', anim: 'luna_s3', startup, active: 4, recovery: at(v, [19, 20, 21, 17]), hitstun: at(v, [23, 24, 25, 30]), box: [8, -114, 58, 38], limb: [10, -106, 44, 22],
    hits: [seg(1, 4, at(v, [65, 90, 115, 145]), 10, { tip: [60, -95] })], motion: { from: 4, to: startup + 1, dx: at(v, [44, 66, 92, 104]) }, near: 40, shotproof: { from: 5, to: 4 + at(v, [3, 5, 7, 10]) + (plus ? 3 : 0) }, ...over('s3', v, plus, 4), note: '突進中穿過飛行物',
  });
};
/** S4 月刃俯衝：水平向下的角度與速度；每次跳躍一次，離地 0.3 個身高以上才能用 */
export const LUNA_DIVE = { angle: [65, 45, 30, 45], speed: [7, 7, 7, 8.4], ready: 5 } as const;
const S4_LAND = [12, 12, 13, 10] as const;
const s4 = (v: ArtVersion, plus = false): MoveDef => {
  const r = (at(v, LUNA_DIVE.angle) * Math.PI) / 180, q = at(v, LUNA_DIVE.speed), cut = (n: number): number => Math.round(n * 1000) / 1000;
  return special({
    ...base('s4', v, plus), name: `${LABEL[v]}月刃俯衝`, en: 'Moon Blade Dive', command: '空中 214+K', anim: 'luna_s4', stance: 'air', startup: LUNA_DIVE.ready, active: 24, recovery: 1, hitstun: at(v, [25, 25, 25, 28]), blockstun: 12, box: [6, -58, 66, 54], limb: [12, -48, 48, 32],
    hits: [seg(1, 24, at(v, [60, 85, 110, 145]), 7, { tip: [68, -19] })], leap: { at: LUNA_DIVE.ready + 1, vx: cut(q * Math.cos(r)), vy: cut(q * Math.sin(r)), straight: true, near: 32 }, minHeight: Math.round(HEIGHT * 0.3), landTo: ver('s4l', v, plus), ...over('s4', v, plus, LUNA_DIVE.ready + 1), note: '每次跳躍一次',
  });
};
const s4land = (v: ArtVersion, plus = false): MoveDef => { const n = at(v, S4_LAND); return special({ id: ver('s4l', v, plus), name: `${LABEL[v]}月刃俯衝`, command: '', anim: 'luna_s4_land', startup: 0, active: 0, recovery: plus ? Math.max(1, Math.round(n * 0.75)) : n, box: null, hits: [], note: '' }); };

/** S5 幻月空襲：本身沒有攻擊判定；翻轉後才能輸入分支。EX 與強化版的空中速度為 1.15 倍 */
export const LUNA_RAID = { hop: 8, air: 42, branch: 20 } as const;
const s5 = (v: ArtVersion, plus = false): MoveDef => special({
  ...base('s5', v, plus), name: `${LABEL[v]}幻月空襲`, en: 'Phantom Moon Raid', command: '236+P', anim: 'luna_s5', stance: 'air', startup: LUNA_RAID.hop - 1, active: 0, recovery: LUNA_RAID.air, box: null, hits: [],
  leap: { at: LUNA_RAID.hop, vx: Math.round(at(v, [1.7, 2.5, 3.3, 3.3 * 1.15]) * (plus ? 1.15 : 1) * 1000) / 1000, vy: -5.3, near: 36 }, branch: { from: LUNA_RAID.branch, low: 'luna_s5b', kick: 'luna_s5a', grab: 'luna_s5c' }, landLag: 10, ...over('s5', v, plus, LUNA_RAID.hop), note: '翻轉後接三種分支',
});
const S5A = special({ id: 'luna_s5a', name: '空中下劈', command: 'S5 中 K', stance: 'air', guard: 'overhead', startup: 10, active: 10, recovery: 10, hitstun: 42, blockstun: 16, hitstop: 9, box: [4, -100, 64, 118], limb: [8, -60, 48, 36], hits: [seg(1, 10, 100, 8, { tip: [66, -24] })], leap: { at: 1, vx: 1.2, vy: -2.2, near: 36 }, landTo: 'luna_s5a_land', note: '上段，須站防' });
const S5A_LAND = special({ id: 'luna_s5a_land', name: S5A.name, command: '', startup: 0, active: 0, recovery: 14, box: null, hits: [], note: '' });
const S5B = special({ id: 'luna_s5b', name: '低位滑踢', command: 'S5 中 2+K', stance: 'air', startup: 12, active: 0, recovery: 4, box: null, hits: [], leap: { at: 1, vx: 2.2, vy: 4, near: 44 }, landTo: 'luna_s5b_slide', note: '下段，須蹲防' });
const S5B_SLIDE = special({ id: 'luna_s5b_slide', name: S5B.name, command: '', guard: 'low', startup: 4, active: 8, recovery: 20, hitstun: 26, blockstun: 13, box: [8, -34, 66, 32], limb: [10, -30, 54, 24], hits: [seg(1, 8, 85, 8, { tip: [70, -16] })], motion: { from: 1, to: 11, dx: 56 }, near: 40, note: S5B.note });
const S5C = special({ id: 'luna_s5c', name: '月影投摔', command: 'S5 中 HP', stance: 'air', startup: 4, active: 5, recovery: 16, box: null, limb: [8, -104, 48, 26], hits: [], leap: { at: 1, vx: 1.2, vy: 0.6, near: 36 }, airGrab: { reach: 56, height: 76, hold: 'luna_s5c_hold', ground: true }, landLag: 18, note: '近距投技，防不住' });
/** 動作格與 S5_C 的九張相同；LUNA 由抓住時的高度降到地面，對手全程由 track 指定 */
const TOSS: RushSpec = {
  track: [[0, 2, 0, 'recoil', 46, 0], [6, 3, 0, 'mid-07', 34, 8], [12, 3, 4, 'fall', 22, 36], [18, 4, 6, 'mid-08', 32, 48], [24, 5, 4, 'mid-08', 50, 26], [30, 6, 0, 'down', 64, 0], [40, 7, 0, 'down', 64, 0], [47, 8, 0, 'down', 64, 0]],
  beats: [30], damage: [150], free: 31, sink: { from: 2, to: 16, own: true },
};
const S5C_HOLD = special({ id: 'luna_s5c_hold', name: S5C.name, command: '', startup: 0, active: 0, recovery: 54, box: null, hits: [], hitstop: 0, rush: TOSS, note: '' });
/** CH 月影集中：按住 45 步完成，接著播放結束動作 */
export const FOCUS_TICKS = 45;
const ch = special({ id: 'luna_ch', name: '月影集中', en: 'Moonshadow Focus', command: '22+P（按住）', startup: FOCUS_TICKS, active: 0, recovery: 9, box: null, hits: [], focus: FOCUS_TICKS, focusEnd: 9, art: { id: 'ch', ver: 'L' }, note: '強化下一次一般版 S1～S5' });

// ── 超必殺 ──
/** SP1：低、中、高三種踢擊共七段；開場停頓 20 步＋動作 88 步＝108 步 */
const KICKS = split(250, [28, 28, 30, 30, 36, 36, 62]), BEAT = [1, 7, 15, 21, 33, 39, 45] as const, TIP = [[70, -12], [70, -12], [78, -78], [78, -78], [60, -116], [60, -116], [60, -116]] as const;
const sp1 = special({
  id: 'luna_sp1', name: '銀月極速踢', en: 'Silver Moon Rush', command: '236236+K', kind: 'super', startup: 12, active: 48, recovery: 28, cost: 100, hitstun: 26, blockstun: 16, hitstop: 3, freeze: { at: 0, ticks: 20 },
  box: [8, -132, 76, 128], limb: [12, -96, 50, 40], motion: { from: 4, to: 15, dx: 118 }, near: 42,
  hits: KICKS.map((d, i) => { const last = i === KICKS.length - 1; return seg(BEAT[i], BEAT[i] + 3, d, last ? 24 : 0, { tip: TIP[i], stop: last ? 10 : 3, ...(last && { knockdown: true, launch: [3.2, -4.6] as const }) }); }), note: '突進七段',
});
/** SP2：第一段命中才進入 rush；連同首擊共 12 段、430 傷害 */
const DAWN = [28, 24, 26, 28, 30, 32, 32, 30, 30, 32, 38, 100];
const sp2 = special({
  id: 'luna_sp2', name: '緋月破曉', en: 'Scarlet Moon Daybreak', command: '214214+K', kind: 'super', startup: 9, active: 8, recovery: 34, cost: 300, hitstun: 26, blockstun: 16, hitstop: 8, freeze: { at: 0, ticks: 24 },
  box: [8, -110, 46, 60], limb: [10, -100, 34, 30], motion: { from: 3, to: 17, dx: 120 }, hits: [seg(1, 8, DAWN[0], 10, { tip: [44, -88] })], lockTo: 'luna_sp2_rush', note: '近身突進，首擊命中才進入連技',
});
/** 動作格：0 起勢、1 突進、2 肘拳、3 膝擊、4 上踢、5 空中收腿、6 空中踢、7 俯衝、8 落地 */
const RUSH: RushSpec = {
  track: [
    [0, 2, 0, 'recoil', 48, 0], [5, 1, 0, 'recoil', 46, 0], [8, 2, 0, 'recoil', 46, 0], [14, 3, 0, 'recoil', 40, 0], [21, 2, 0, 'recoil', 42, 0], [24, 3, 0, 'recoil', 40, 0], [32, 4, 0, 'recoil', 56, 0], [40, 4, 2, 'mid-07', 56, 12],
    [50, 5, 20, 'fall', 50, 44], [61, 5, 44, 'mid-08', 52, 66], [70, 6, 52, 'mid-07', 62, 66], [76, 5, 54, 'fall', 58, 68], [80, 6, 56, 'mid-08', 62, 68], [86, 5, 58, 'mid-07', 58, 70], [89, 6, 60, 'fall', 62, 72],
    [98, 5, 70, 'mid-08', 54, 70], [110, 7, 72, 'mid-07', 52, 54], [122, 7, 34, 'fall', 56, 26], [131, 8, 0, 'down', 66, 0], [162, 0, 0, 'down', 66, 0],
  ],
  beats: [9, 16, 26, 33, 42, 56, 72, 81, 90, 114, 131], damage: DAWN.slice(1), free: 133, vary: true,
};
/** 上踢弧光與俯衝氣流出現的步數 */
export const DAWN_FX = { rise: 32, dive: 110 } as const;
const rush = special({ id: 'luna_sp2_rush', name: sp2.name, en: sp2.en, command: sp2.command, kind: 'super', startup: 0, active: 0, recovery: 152, cost: 0, box: null, hits: [], hitstop: 0, rush: RUSH, note: '' });

const LIST: MoveDef[] = [
  ...(['stand', 'crouch', 'air'] as const).flatMap((s) => BUTTONS.map((b) => normal(s, b))), ELBOW, BACKFIST, KNEE,
  ...VERS.flatMap((v) => [s1(v), s2(v), s3(v), s4(v), s4land(v), s5(v)]), ...PLAIN.flatMap((v) => [s1(v, true), s2(v, true), s3(v, true), s4(v, true), s4land(v, true), s5(v, true)]),
  S5A, S5A_LAND, S5B, S5B_SLIDE, S5C, S5C_HOLD, ch, sp1, sp2, rush,
];
const row = (pre: string): Record<B6, string> => Object.fromEntries(BUTTONS.map((b) => [b, pre + b])) as Record<B6, string>;
const table = (id: string): Record<ArtVersion, string> => Object.fromEntries(VERS.map((v) => [v, ver(id, v)])) as Record<ArtVersion, string>;
const only = (id: string): Partial<Record<ArtVersion, string>> => ({ L: id, M: id, H: id });

/** 依比對順序排列：完整超必殺、升龍、突進、集中。S4 只有空中版 */
export const LUNA_ARTS: readonly ArtDef[] = [
  { id: 'sp1', motion: [2, 3, 6, 2, 3, 6], key: 'K', shortcut: Btn.SP, quick: 'P', super: true, ground: only('luna_sp1') },
  { id: 'sp2', motion: [2, 1, 4, 2, 1, 4], key: 'K', shortcut: Btn.SP, super: true, ground: only('luna_sp2') },
  { id: 's2', motion: DP, key: 'K', shortcut: Btn.S2, ground: table('s2') },
  { id: 's1', motion: QCF, key: 'K', shortcut: Btn.S1, ground: table('s1') },
  { id: 's5', motion: QCF, key: 'P', shortcut: Btn.S5, ground: table('s5') },
  { id: 's3', motion: QCB, key: 'P', shortcut: Btn.S3, ground: table('s3') },
  { id: 's4', motion: QCB, key: 'K', shortcut: Btn.S4, ground: {}, air: table('s4') },
  { id: 'ch', motion: DOWN2, key: 'P', shortcut: Btn.CH, ground: only('luna_ch') },
];
const CANCELS: Record<string, CancelRule> = {
  '5LP': { normals: ['5MP', '5HP'], specials: true }, '5LK': { normals: ['5MK'], specials: true }, '2LP': { normals: ['2MP'], specials: true }, '2LK': { normals: ['2MK'], specials: true },
  ...Object.fromEntries(['5MP', '5MK', '5HP', '5HK', '2MP', '2MK', '2HP', 'luna_elbow', 'luna_backfist'].map((id) => [id, { normals: [], specials: true }])),
};

export const LUNA: CharDef = {
  id: 'luna', name: 'LUNA', style: '月影跆拳', walkF: 1.95, walkB: 1.4, dashRate: 1.3, layout: 'sixKey', hp: 950,
  normals: { stand: row('5'), crouch: row('2'), air: row('j') },
  // 電腦、訓練假人與一般說明使用的代表指令；實際辨識一律走 arts
  specials: [{ move: 'luna_s1_m', motion: QCF, button: 'MK' }, { move: 'luna_s3_m', motion: QCB, button: 'MP' }, { move: 'luna_s2_h', motion: DP, button: 'HK' }],
  supers: [{ move: 'luna_sp1', motion: [2, 3, 6, 2, 3, 6], button: 'HK' }, { move: 'luna_sp2', motion: [2, 1, 4, 2, 1, 4], button: 'HK' }],
  moves: Object.fromEntries(LIST.map((m) => [m.id, m])),
  commands: [{ stance: 'stand', dirs: [6], button: 'HP', move: 'luna_elbow' }, { stance: 'stand', dirs: [4], button: 'MP', move: 'luna_backfist' }, { stance: 'stand', dirs: [6], button: 'MK', move: 'luna_knee' }],
  // 舊招式編號仍可查到對應的新招；舊招本身已不存在，不會同時生效
  alias: { luna_special1: 'luna_s1_m', luna_special2: 'luna_s5a', luna_special3: 'luna_s2_h', luna_super: 'luna_sp1' },
  arts: LUNA_ARTS, cancels: CANCELS, cancelWindow: 9, comboMin: 0.3, overload: true,
};
