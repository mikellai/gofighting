import { Btn, type ArtDef, type ArtVersion, type AttackButton, type CancelRule, type CharDef, type GuardClass, type HitSegment, type MoveDef, type RushSpec, type Stance } from '../core/types';
import { split } from './kenji';

/**
 * VICTOR（音速特戰）：六鍵角色。18 種普通技、三招方向技、空中摔、方向蓄力的音速裂空波與閃光翻月踢、
 * 可讓自己的氣彈融合的真空刃盾、音速超載，以及兩招蓄力超必殺。可調數值都在這個檔案。
 * 動畫對應見 tools/art/painted/victor6.py；步數改動時要同步調整那裡的 SEQ。
 */
const QCB = [2, 1, 4], DOWN2 = [2, 5, 2];
/** 標準戰鬥視野寬度；移動招以此換算 */
const VIEW = 480;
/** 一個身寬；刃盾放在身前 1.2 倍處 */
const BODY = 44;
const seg = (from: number, to: number, damage: number, push: number, o: Partial<HitSegment> = {}): HitSegment => ({ from, to, damage, push, knockdown: false, ...o });

// ── 普通技 ──
type B6 = AttackButton;
/** [起手, 有效, 收招, 命中硬直, 防禦硬直, 前緣, 框左, 框上, 框高, 推力] */
type Row = readonly [number, number, number, number, number, number, number, number, number, number];
export const VICTOR_DAMAGE: Readonly<Record<B6, number>> = { LP: 30, MP: 55, HP: 100, LK: 35, MK: 70, HK: 105 };
const TABLE: Readonly<Record<Stance, Readonly<Record<B6, Row>>>> = {
  stand: {
    LP: [4, 3, 9, 14, 8, 51, 12, -120, 36, 4], MP: [7, 4, 15, 24, 12, 70, 14, -118, 34, 5], HP: [9, 4, 18, 25, 13, 67, 14, -116, 36, 7],
    LK: [5, 3, 11, 15, 9, 57, 14, -74, 40, 5], MK: [9, 4, 17, 22, 12, 72, 16, -110, 40, 8], HK: [12, 4, 20, 25, 14, 77, 16, -128, 48, 16],
  },
  crouch: {
    LP: [4, 3, 9, 14, 8, 51, 12, -76, 24, 4], MP: [7, 4, 15, 22, 11, 56, 10, -88, 34, 5], HP: [7, 5, 20, 24, 13, 60, 8, -112, 60, 8],
    LK: [5, 3, 11, 14, 9, 57, 14, -26, 24, 5], MK: [8, 4, 17, 24, 12, 71, 14, -32, 30, 5], HK: [11, 4, 21, 22, 13, 77, 16, -24, 24, 10],
  },
  air: {
    LP: [4, 5, 9, 14, 9, 51, 6, -92, 40, 5], MP: [6, 5, 13, 18, 11, 48, 4, -104, 48, 6], HP: [8, 4, 16, 22, 13, 67, 6, -92, 48, 8],
    LK: [5, 6, 11, 15, 9, 57, 6, -78, 50, 5], MK: [8, 6, 14, 20, 11, 86, 8, -76, 36, 7], HK: [9, 8, 17, 25, 14, 77, 8, -80, 56, 6],
  },
};
const BUTTONS: readonly B6[] = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];
const NAME: Readonly<Record<Stance, Readonly<Record<B6, string>>>> = {
  stand: { LP: '軍式刺拳', MP: '跨步直拳', HP: '強力直拳', LK: '低位快踢', MK: '水平軍靴踢', HK: '高位重踢' },
  crouch: { LP: '低位刺拳', MP: '腹部重拳', HP: '上挑重拳', LK: '蹲姿點踢', MK: '低位掃腿', HK: '旋轉掃堂腿' },
  air: { LP: '空中直拳', MP: '空中肘擊', HP: '雙拳下砸', LK: '空中膝擊', MK: '飛身側踢', HK: '空中重踢' },
};
const POSE: Readonly<Record<Stance, readonly [string, string]>> = { stand: ['5', ''], crouch: ['2', '2+'], air: ['j', '空中 '] };
const STOP = { L: 4, M: 6, H: 8 } as const;

function normal(stance: Stance, b: B6): MoveDef {
  const [startup, active, recovery, hitstun, blockstun, reach, left, top, h, push] = TABLE[stance][b], [pre, cmd] = POSE[stance];
  const kd = stance === 'crouch' && b === 'HK', guard: GuardClass = stance === 'air' ? 'overhead' : stance === 'crouch' && b[1] === 'K' ? 'low' : 'mid';
  return {
    id: pre + b, name: NAME[stance][b], command: cmd + b, kind: 'normal', stance, startup, active, recovery, guard, hitstun, blockstun, hitstop: STOP[b[0] as 'L' | 'M' | 'H'],
    box: [left, top, reach - left, h], hits: [seg(1, active, VICTOR_DAMAGE[b], push, { knockdown: kd })], limb: [left, top + 4, reach - left - 10, h - 8],
    note: guard === 'overhead' ? '中段，須站防' : guard === 'low' ? (kd ? '低段擊倒' : '低段，須蹲防') : '',
  };
}

// ── 方向普通技 ──
const command = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard'>): MoveDef => ({ kind: 'normal', stance: 'stand', guard: 'mid', ...m });
const STRIKE = command({ id: 'victor_strike', name: '軍式突進拳', command: '6+HP', startup: 13, active: 4, recovery: 19, hitstun: 24, blockstun: 14, hitstop: 9, box: [14, -116, 64, 34], limb: [16, -110, 50, 22], hits: [seg(1, 4, 105, 12, { tip: [76, -101] })], motion: { from: 4, to: 13, dx: Math.round(VIEW * 0.12) }, note: '前進的重拳' });
const KNEE = command({ id: 'victor_knee', name: '戰術飛膝', command: '6+MK', startup: 11, active: 5, recovery: 15, hitstun: 26, blockstun: 13, hitstop: 7, box: [6, -106, 46, 56], limb: [8, -98, 34, 36], hits: [seg(1, 5, 75, 4, { tip: [40, -86] })], motion: { from: 3, to: 13, dx: Math.round(VIEW * 0.15) }, note: '命中後可接輕拳或中拳' });
const REVERSE = command({ id: 'victor_reverse', name: '逆向迴旋踢', command: '4+HK', startup: 14, active: 4, recovery: 20, hitstun: 26, blockstun: 16, hitstop: 10, box: [14, -116, 64, 40], limb: [16, -108, 50, 26], hits: [seg(1, 4, 110, 34, { tip: [75, -96] })], note: '大幅擊退' });

// ── 指令技 ──
const special = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard' | 'hitstun' | 'blockstun' | 'hitstop'> & Partial<MoveDef>): MoveDef =>
  ({ kind: 'special', stance: 'stand', guard: 'mid', hitstun: 24, blockstun: 14, hitstop: 7, ...m });
const EX_COST = 50;
const VERS: readonly ArtVersion[] = ['L', 'M', 'H', 'EX'];
const PLAIN: readonly ArtVersion[] = ['L', 'M', 'H'];
const LABEL: Readonly<Record<ArtVersion, string>> = { L: '輕', M: '中', H: '重', EX: 'EX ' };
const at = <T>(v: ArtVersion, l: readonly [T, T, T, T]): T => l[VERS.indexOf(v)];
const ver = (id: string, v: ArtVersion): string => `victor_${id}_${v.toLowerCase()}`;
const base = (id: string, v: ArtVersion): Pick<MoveDef, 'id' | 'art' | 'cost'> => ({ id: ver(id, v), art: { id, ver: v }, cost: v === 'EX' ? EX_COST : undefined });
/** 尾段較重；其餘各段相同 */
const spread = (total: number, n: number, tail: number): number[] => split(total, Array.from({ length: n }, (_, i) => (i === n - 1 ? tail : 2)));
/** 強化後的傷害：以百分整數計算，四捨五入 */
const rate = (total: number, pct: number): number => Math.round((total * pct) / 100);

/** S1 中版彈速與各強度的倍率；融合後沿用 */
export const SONIC_SPEED = 4.8;
const speed = (v: ArtVersion): number => Math.round(SONIC_SPEED * at(v, [0.7, 1, 1.35, 1.6]) * 100) / 100;
const S1_RECOVERY = [24, 23, 22, 17] as const;
/** S1 音速裂空波。plus 為超載強化：出彈那一步才換成強化版，總傷 1.2 倍並多一段 */
const s1 = (v: ArtVersion, plus = false): MoveDef => {
  const total = at(v, [60, 65, 70, 120]), n = (v === 'EX' ? 2 : 1) + (plus ? 1 : 0), dmg = spread(plus ? rate(total, 120) : total, n, 3), startup = at(v, [12, 12, 12, 9]);
  return special({
    ...base('s1', v), ...(plus && { id: `${ver('s1', v)}+` }), name: `${LABEL[v]}音速裂空波`, en: 'Sonic Rift', command: '[4]6+P', anim: 'victor_s1', startup, active: 4, recovery: at(v, S1_RECOVERY), hitstun: at(v, [23, 23, 23, 30]), box: null, limb: [12, -106, 44, 22],
    hits: dmg.map((d, i) => seg(1, 4, d, i === n - 1 ? 9 : 2, { stop: i === n - 1 ? 7 : 4 })), projectile: 'sonic', pulse: { speed: speed(v), r: v === 'EX' ? 14 : 12, burst: 34, height: 88, offset: 56, gap: 7 },
    ...(!plus && v !== 'EX' && { over: { at: startup + 1, move: `${ver('s1', v)}+` } }), fuse: `${ver('s4', v)}${plus ? '+' : ''}`, pose: `victor_s4p_${v.toLowerCase()}`, note: '',
  });
};
/** S4 十字音爆波：只能由融合產生。段數固定，超載的氣彈融合後為 1.15 倍 */
const s4 = (v: ArtVersion, plus = false): MoveDef => {
  const total = at(v, [100, 115, 130, 175]), n = at(v, [2, 2, 3, 4]), dmg = spread(plus ? rate(total, 115) : total, n, 3);
  return special({
    ...base('s4', v), ...(plus && { id: `${ver('s4', v)}+` }), name: `${LABEL[v]}十字音爆波`, en: 'Cross Sonic Boom', command: 'S1 穿過 S3', anim: 'victor_s4', startup: 0, active: 4, recovery: 20, hitstun: at(v, [26, 26, 26, 30]), blockstun: 16, box: null,
    hits: dmg.map((d, i) => seg(1, 4, d, i === n - 1 ? 14 : 2, { stop: i === n - 1 ? 9 : 4 })), projectile: 'cross', pulse: { speed: speed(v), r: 17, burst: 42, height: 88, offset: 56, gap: 6 }, note: '氣彈穿過自己的刃盾',
  });
};
/** 融合當下仍在收招的發射者接上的動作；步數與 S1 完全相同，不會延長或縮短 */
const s4pose = (v: ArtVersion): MoveDef => { const q = s1(v); return special({ id: q.pose!, name: `${LABEL[v]}十字音爆波`, command: '', anim: 'victor_s4', startup: q.startup, active: q.active, recovery: q.recovery, box: null, limb: q.limb, hits: [], cost: q.cost, resume: true, note: '' }); };

/** S2 閃光翻月踢：落空有落地硬直；只有 EX 起手 1～5 步無敵 */
export const VICTOR_S2_FALL = { L: 14, M: 16, H: 20, EX: 18 } as const, VICTOR_S2_LAND = { L: 14, M: 16, H: 18, EX: 18 } as const;
const s2 = (v: ArtVersion, plus = false): MoveDef => {
  const n = at(v, [1, 2, 3, 4]), active = at(v, [7, 10, 15, 18]), step = Math.floor(active / n), startup = 5, total = at(v, [90, 120, 150, 185]), dmg = spread(plus ? rate(total, 115) : total, n, 3), up = plus ? 1.2 : 1;
  return special({
    ...base('s2', v), ...(plus && { id: `${ver('s2', v)}+` }), name: `${LABEL[v]}閃光翻月踢`, en: 'Flash Moon Kick', command: '[2]8+K', anim: ver('s2', v), startup, active, recovery: VICTOR_S2_FALL[v] + VICTOR_S2_LAND[v], hitstun: 24, blockstun: 16,
    box: [0, -158, 56, 126], limb: [4, -130, 34, 56],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * step, last ? active : (i + 1) * step, d, last ? 10 : 2, { tip: [42, -126], stop: last ? 9 : 4, knockdown: true, launch: last ? [1.5, -4.9 * up] : [0.6, -4.6] }); }),
    motion: { from: 4, to: 16, dx: at(v, [26, 32, 38, 42]) }, lift: { from: startup, to: startup + active + VICTOR_S2_FALL[v], height: at(v, [30, 46, 64, 76]) }, invuln: v === 'EX' ? 5 : undefined,
    ...(!plus && v !== 'EX' && { over: { at: startup + 1, move: `${ver('s2', v)}+` } }), note: '',
  });
};

/** S3 真空刃盾：固定在場上，同時只能有一面。超載只延長存在時間 */
const s3 = (plus = false): MoveDef => special({
  id: plus ? 'victor_s3+' : 'victor_s3', art: { id: 's3', ver: 'M' }, name: '真空刃盾', en: 'Vacuum Blade Shield', command: '214+P', anim: 'victor_s3', startup: 13, active: 4, recovery: 15, hitstun: 24, blockstun: 15, box: null, limb: [12, -116, 34, 22], hits: [seg(1, 4, 50, 10)],
  projectile: 'shield', shield: { life: plus ? 150 : 90, half: 12, height: 122, offset: Math.round(BODY * 1.2) }, ...(!plus && { over: { at: 14, move: 'victor_s3+' } }), note: '一面刃盾，可擋一枚氣彈',
});
/** CH 音速超載：按住 60 步完成，接著播放結束動作 */
export const OVERLOAD_TICKS = 60;
const ch = special({ id: 'victor_ch', name: '音速超載', en: 'Sonic Overload', command: '22+P（按住）', startup: OVERLOAD_TICKS, active: 0, recovery: 12, box: null, hits: [], focus: OVERLOAD_TICKS, focusEnd: 12, art: { id: 'ch', ver: 'L' }, note: '強化下一次一般版 S1、S2 或 S3' });

// ── 空中摔 ──
const AIRTHROW = special({ id: 'victor_airthrow', name: '空中制壓摔', en: 'Air Lockdown', command: '空中 LP+LK', stance: 'air', startup: 4, active: 4, recovery: 16, box: null, limb: [8, -124, 52, 24], hits: [], airGrab: { reach: 66, height: 46, hold: 'victor_airthrow_hold' }, landLag: 10, note: '雙方都在空中才抓得到' });
/** 動作格 0～8 為空中摔九張，9 為落地蹲姿 */
const SLAM: RushSpec = {
  track: [[0, 2, 0, 'mid-07', 46, 0], [4, 3, 0, 'mid-07', 36, 2], [9, 4, 2, 'fall', 26, 14], [14, 5, 4, 'fall', 8, 40], [20, 6, 4, 'mid-08', 38, 30], [26, 7, 2, 'mid-08', 54, 16], [29, 8, 1, 'mid-08', 62, 8], [32, 9, 0, 'down', 68, 0], [44, 9, 0, 'down', 68, 0]],
  beats: [32], damage: [150], free: 33, sink: { from: 10, to: 31 },
};
const AIRTHROW_HOLD = special({ id: 'victor_airthrow_hold', name: AIRTHROW.name, command: '', startup: 0, active: 0, recovery: 44, box: null, hits: [], hitstop: 0, rush: SLAM, note: '' });

// ── 超必殺 ──
/** SP1：旋風每 7 步打一段並往前推；只吸附已經打中的對手，尾段擊退 */
export const STORM = { from: 96, step: 12, gap: 7, hits: 8 } as const;
const GALE = split(250, [28, 28, 28, 28, 28, 28, 28, 54]);
const sp1 = special({
  id: 'victor_sp1', name: '音爆颶風', en: 'Sonic Hurricane', command: '[4]646+P', kind: 'super', startup: 10, active: 56, recovery: 24, cost: 100, hitstun: 26, blockstun: 16, hitstop: 2, freeze: { at: 0, ticks: 20 },
  box: [16, -152, 124, 152], limb: [10, -106, 46, 26],
  hits: GALE.map((d, i) => {
    const last = i === STORM.hits - 1, x = STORM.from + i * STORM.step;
    return seg(1 + i * STORM.gap, 5 + i * STORM.gap, d, last ? 26 : 1, { box: [16, -152, x + 28, 152], tip: [x, -84], stop: last ? 9 : 2, knockdown: true, launch: last ? [4, -4.6] : [0, i ? -1.1 : -4.4], ...(!last && { draw: { at: x + STORM.step, ticks: STORM.gap } }) });
  }), note: '中距離旋風，八段',
});
/** SP2：第一段命中才進入 rush；連同首擊共 12 段、425 傷害 */
const FLASH = [28, 24, 24, 28, 28, 30, 30, 32, 32, 36, 36, 97];
const sp2 = special({
  id: 'victor_sp2', name: '天空破滅閃', en: 'Sky Breaker Flash', command: '[1]319+K', kind: 'super', startup: 8, active: 9, recovery: 34, cost: 300, hitstun: 26, blockstun: 16, hitstop: 8, freeze: { at: 0, ticks: 24 },
  box: [8, -104, 62, 54], limb: [10, -94, 52, 28], motion: { from: 3, to: 17, dx: 126 }, hits: [seg(1, 9, FLASH[0], 12, { tip: [72, -84] })], lockTo: 'victor_sp2_rush', note: '近身突進，首擊命中才進入連技',
});
/** 動作格：0 防備、1 突進、2 腹拳、3 肘擊、4 胸踢、5 後翻挑空、6 落地、7 再起跳、8 最終踢 */
const RUSH: RushSpec = {
  track: [
    [0, 2, 0, 'recoil', 62, 0], [7, 3, 0, 'recoil', 46, 0], [23, 4, 0, 'recoil', 68, 0], [41, 5, 4, 'mid-07', 54, 6], [48, 5, 22, 'fall', 56, 40], [56, 5, 12, 'mid-08', 64, 72],
    [61, 6, 0, 'fall', 66, 84], [69, 6, 0, 'mid-07', 66, 88], [71, 7, 22, 'mid-08', 56, 88], [82, 7, 58, 'fall', 44, 82], [91, 8, 64, 'mid-08', 54, 84], [100, 8, 66, 'mid-07', 56, 80],
    [111, 8, 62, 'fall', 60, 76], [120, 8, 34, 'mid-08', 84, 40], [127, 6, 4, 'down', 100, 6], [129, 6, 0, 'down', 102, 0], [144, 0, 0, 'down', 102, 0],
  ],
  beats: [10, 17, 26, 34, 44, 51, 76, 84, 95, 103, 129], damage: FLASH.slice(1), free: 131, vary: true,
};
/** 終結月牙出現的步數 */
export const CRESCENT_AT = 111;
const rush = special({ id: 'victor_sp2_rush', name: sp2.name, en: sp2.en, command: sp2.command, kind: 'super', startup: 0, active: 0, recovery: 144, cost: 0, box: null, hits: [], hitstop: 0, rush: RUSH, note: '' });

const LIST: MoveDef[] = [
  ...(['stand', 'crouch', 'air'] as const).flatMap((s) => BUTTONS.map((b) => normal(s, b))), STRIKE, KNEE, REVERSE, AIRTHROW, AIRTHROW_HOLD,
  ...VERS.flatMap((v) => [s1(v), s2(v), s4(v), s4pose(v)]), ...PLAIN.flatMap((v) => [s1(v, true), s2(v, true), s4(v, true)]), s3(), s3(true), ch, sp1, sp2, rush,
];
const row = (pre: string): Record<B6, string> => Object.fromEntries(BUTTONS.map((b) => [b, pre + b])) as Record<B6, string>;
const table = (id: string): Record<ArtVersion, string> => Object.fromEntries(VERS.map((v) => [v, ver(id, v)])) as Record<ArtVersion, string>;
const only = (id: string): Partial<Record<ArtVersion, string>> => ({ L: id, M: id, H: id });

/** 依比對順序排列：完整超必殺、蓄力技、刃盾、超載 */
export const VICTOR_ARTS: readonly ArtDef[] = [
  { id: 'sp1', motion: [4, 6, 4, 6], charge: { kind: 'back', ticks: 60 }, key: 'P', shortcut: Btn.SP, super: true, ground: only('victor_sp1') },
  // 左下到右下必經下；左下到右上可能短暫經過上或前
  { id: 'sp2', motion: [1, 3, 1, 9], charge: { kind: 'diag', ticks: 60, via: [2, 6, 8] }, key: 'K', shortcut: Btn.SP, super: true, ground: only('victor_sp2') },
  { id: 's1', motion: [4, 6], charge: { kind: 'back', ticks: 45, end: [6] }, key: 'P', shortcut: Btn.S1, ground: table('s1') },
  { id: 's2', motion: [2, 8], charge: { kind: 'down', ticks: 45, end: [7, 8, 9] }, key: 'K', shortcut: Btn.S2, ground: table('s2') },
  { id: 's3', motion: QCB, key: 'P', shortcut: Btn.S3, ground: only('victor_s3') },
  { id: 'ch', motion: DOWN2, key: 'P', shortcut: Btn.CH, ground: only('victor_ch') },
];
const CANCELS: Record<string, CancelRule> = {
  '5LP': { normals: ['5MP', '5HP'], specials: true }, '5LK': { normals: ['5MK'], specials: true }, '2LP': { normals: ['2MP'], specials: true }, '2LK': { normals: ['2MK'], specials: true },
  ...Object.fromEntries(['5MP', '5MK', '5HP', '5HK', '2MP', '2MK', '2HP'].map((id) => [id, { normals: [], specials: true }])),
  victor_knee: { normals: ['5LP', '5MP'], specials: false },
};

export const VICTOR: CharDef = {
  id: 'victor', name: 'VICTOR', style: '軍用格鬥', walkF: 1.55, walkB: 1.1, layout: 'sixKey',
  normals: { stand: row('5'), crouch: row('2'), air: row('j') },
  // 電腦、訓練假人與一般說明使用的代表指令；實際辨識一律走 arts
  specials: [{ move: 'victor_s1_m', motion: [4, 6], button: 'MP' }, { move: 'victor_s2_h', motion: [2, 8], button: 'HK' }, { move: 'victor_s3', motion: QCB, button: 'MP' }],
  supers: [{ move: 'victor_sp1', motion: [4, 6, 4, 6], button: 'HP' }, { move: 'victor_sp2', motion: [1, 3, 1, 9], button: 'HK' }],
  moves: Object.fromEntries(LIST.map((m) => [m.id, m])),
  commands: [{ stance: 'stand', dirs: [6], button: 'HP', move: 'victor_strike' }, { stance: 'stand', dirs: [6], button: 'MK', move: 'victor_knee' }, { stance: 'stand', dirs: [4], button: 'HK', move: 'victor_reverse' }],
  // 舊招式編號仍可查到對應的新招；舊招本身已不存在，不會同時生效
  alias: { victor_special1: 'victor_strike', victor_special2: 'victor_s3', victor_special3: 'victor_s2_h', victor_super: 'victor_sp1' },
  arts: VICTOR_ARTS, cancels: CANCELS, cancelWindow: 9, comboMin: 0.3, overload: true, airThrow: 'victor_airthrow',
};
