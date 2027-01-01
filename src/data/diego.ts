import { Btn, type ArtDef, type ArtVersion, type AttackButton, type CancelRule, type CharDef, type GuardClass, type HitSegment, type MoveDef, type RushSpec, type Stance } from '../core/types';
import { split } from './kenji';

/**
 * DIEGO（重砲拳擊）：六鍵角色，六個攻擊鍵全部是拳擊。18 種普通技、三招方向技、方向蓄力的突拳、腹拳與上勾拳、
 * 可閃過飛行物的幻步閃拳、按住重拳＋重腳分四級的極限迴旋拳、拳王鬥氣，以及兩招蓄力超必殺。可調數值都在這個檔案。
 * 動畫對應見 tools/art/painted/diego6.py；步數改動時要同步調整那裡的 SEQ。
 */
const QCB = [2, 1, 4], DOWN2 = [2, 5, 2];
/** 一個身寬；位移以此換算 */
const BODY = 44;
const seg = (from: number, to: number, damage: number, push: number, o: Partial<HitSegment> = {}): HitSegment => ({ from, to, damage, push, knockdown: false, ...o });

// ── 普通技 ──
type B6 = AttackButton;
/** [起手, 有效, 收招, 命中硬直, 防禦硬直, 前緣, 框左, 框上, 框高, 推力] */
type Row = readonly [number, number, number, number, number, number, number, number, number, number];
export const DIEGO_DAMAGE: Readonly<Record<B6, number>> = { LP: 35, MP: 60, HP: 110, LK: 40, MK: 75, HK: 115 };
const TABLE: Readonly<Record<Stance, Readonly<Record<B6, Row>>>> = {
  stand: {
    LP: [4, 3, 9, 14, 8, 58, 12, -112, 32, 4], MP: [7, 4, 15, 23, 12, 69, 14, -120, 34, 5], HP: [9, 4, 19, 25, 13, 73, 14, -112, 36, 8],
    LK: [5, 3, 10, 15, 9, 46, 8, -116, 40, 4], MK: [8, 4, 17, 23, 12, 56, 10, -112, 44, 7], HK: [12, 4, 21, 26, 14, 70, 14, -140, 56, 14],
  },
  crouch: {
    LP: [4, 3, 9, 14, 8, 58, 12, -84, 26, 4], MP: [7, 4, 15, 22, 11, 68, 12, -72, 34, 5], HP: [9, 5, 20, 24, 13, 73, 14, -88, 36, 8],
    LK: [5, 3, 11, 14, 9, 56, 12, -70, 30, 5], MK: [8, 4, 17, 23, 12, 54, 10, -66, 38, 5], HK: [11, 4, 22, 22, 13, 60, 12, -74, 44, 10],
  },
  air: {
    LP: [4, 5, 9, 14, 9, 55, 6, -112, 44, 5], MP: [6, 5, 13, 18, 11, 73, 8, -124, 52, 6], HP: [8, 4, 16, 22, 13, 72, 6, -102, 58, 8],
    LK: [5, 6, 11, 15, 9, 52, 4, -124, 50, 5], MK: [8, 6, 14, 20, 11, 60, 6, -118, 54, 7], HK: [9, 7, 17, 25, 14, 60, 4, -124, 74, 6],
  },
};
const BUTTONS: readonly B6[] = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];
const NAME: Readonly<Record<Stance, Readonly<Record<B6, string>>>> = {
  stand: { LP: '左刺拳', MP: '右直拳', HP: '重右勾拳', LK: '快速短勾拳', MK: '中段擺拳', HK: '重型擺拳' },
  crouch: { LP: '低位左刺拳', MP: '腹部直拳', HP: '重上勾拳', LK: '低位短拳', MK: '腹部勾拳', HK: '低位重勾拳' },
  air: { LP: '空中刺拳', MP: '空中直拳', HP: '空中下砸重拳', LK: '空中短勾拳', MK: '空中擺拳', HK: '空中重勾拳' },
};
const POSE: Readonly<Record<Stance, readonly [string, string]>> = { stand: ['5', ''], crouch: ['2', '2+'], air: ['j', '空中 '] };
const STOP = { L: 4, M: 6, H: 8 } as const;

function normal(stance: Stance, b: B6): MoveDef {
  const [startup, active, recovery, hitstun, blockstun, reach, left, top, h, push] = TABLE[stance][b], [pre, cmd] = POSE[stance];
  const kd = stance === 'crouch' && b === 'HK', guard: GuardClass = stance === 'air' ? 'overhead' : stance === 'crouch' && b[1] === 'K' ? 'low' : 'mid';
  return {
    id: pre + b, name: NAME[stance][b], command: cmd + b, kind: 'normal', stance, startup, active, recovery, guard, hitstun, blockstun, hitstop: STOP[b[0] as 'L' | 'M' | 'H'],
    box: [left, top, reach - left, h], hits: [seg(1, active, DIEGO_DAMAGE[b], push, { knockdown: kd })], limb: [left, top + 4, reach - left - 10, h - 8],
    note: guard === 'overhead' ? '中段，須站防' : guard === 'low' ? (kd ? '低段擊倒' : '低段，須蹲防') : '',
  };
}

// ── 方向普通技 ──
const command = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard'> & Partial<MoveDef>): MoveDef => ({ kind: 'normal', stance: 'stand', guard: 'mid', ...m });
const STEP = command({ id: 'diego_step', name: '跨步直拳', command: '6+MP', startup: 11, active: 4, recovery: 19, hitstun: 24, blockstun: 13, hitstop: 7, box: [14, -118, 54, 32], limb: [14, -112, 42, 20], hits: [seg(1, 4, 85, 8, { tip: [65, -104] })], motion: { from: 3, to: 12, dx: Math.round(BODY * 0.5) }, near: 36, note: '跨步接近，命中可接特殊技' });
const DROP = command({ id: 'diego_drop', name: '重型下砸拳', command: '6+HP', startup: 20, active: 4, recovery: 20, hitstun: 27, blockstun: 15, hitstop: 10, guard: 'overhead', box: [8, -112, 48, 84], limb: [10, -96, 38, 40], hits: [seg(1, 4, 115, 9, { tip: [50, -66] })], note: '上段，須站防' });
const COUNTER = command({ id: 'diego_counter', name: '後撤反勾拳', command: '4+MP', startup: 14, active: 4, recovery: 15, hitstun: 24, blockstun: 12, hitstop: 7, box: [4, -126, 48, 42], limb: [6, -118, 34, 24], hits: [seg(1, 4, 80, 8, { tip: [44, -108] })], motion: { from: 2, to: 8, dx: -Math.round(BODY * 0.4) }, note: '先後撤再出拳' });

// ── 指令技 ──
const special = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard' | 'hitstun' | 'blockstun' | 'hitstop'> & Partial<MoveDef>): MoveDef =>
  ({ kind: 'special', stance: 'stand', guard: 'mid', hitstun: 24, blockstun: 14, hitstop: 7, ...m });
const EX_COST = 50;
const VERS: readonly ArtVersion[] = ['L', 'M', 'H', 'EX'];
const PLAIN: readonly ArtVersion[] = ['L', 'M', 'H'];
const LABEL: Readonly<Record<ArtVersion, string>> = { L: '輕', M: '中', H: '重', EX: 'EX ' };
const at = <T>(v: ArtVersion, l: readonly [T, T, T, T]): T => l[VERS.indexOf(v)];
const ver = (id: string, v: ArtVersion, plus = false): string => `diego_${id}_${v.toLowerCase()}${plus ? '+' : ''}`;
const base = (id: string, v: ArtVersion, plus: boolean): Pick<MoveDef, 'id' | 'art' | 'cost'> => ({ id: ver(id, v, plus), art: { id, ver: v }, cost: v === 'EX' ? EX_COST : undefined });
/** 拳王鬥氣：出招進行到第 step 步才換成強化版並消耗；EX 沒有強化版 */
const over = (id: string, v: ArtVersion, plus: boolean, step: number): Partial<MoveDef> => (plus || v === 'EX' ? {} : { over: { at: step, move: ver(id, v, true) } });
const spread = (total: number, n: number, tail: number): number[] => split(total, Array.from({ length: n }, (_, i) => (i === n - 1 ? tail : 2)));
/** 強化後的傷害：以百分整數計算，四捨五入 */
const rate = (total: number, pct: number): number => Math.round((total * pct) / 100);

/** S1、S2 共用的突進：距離 1／1.7／2.5／2.5 個身寬；EX 比重版快 20% 以上 */
const RUSH_DX = [1, 1.7, 2.5, 2.5] as const, RUSH_TICKS = [10, 12, 15, 12] as const;
const dashOf = (v: ArtVersion): Pick<MoveDef, 'motion' | 'near'> => ({ motion: { from: 4, to: 3 + at(v, RUSH_TICKS), dx: Math.round(BODY * at(v, RUSH_DX)) }, near: 38 });
/** S1 重砲突拳：只有 EX 起手 1～5 步能吸收一次普通攻擊，仍會扣血。強化版總傷 1.2 倍 */
const s1 = (v: ArtVersion, plus = false): MoveDef => {
  const n = at(v, [1, 1, 1, 2]), active = at(v, [4, 4, 4, 6]), dmg = spread(rate(at(v, [85, 115, 145, 180]), plus ? 120 : 100), n, 3);
  return special({
    ...base('s1', v, plus), name: `${LABEL[v]}重砲突拳`, en: 'Cannon Rush', command: '[4]6+P', anim: 'diego_s1', startup: at(v, [13, 16, 19, 15]), active, recovery: at(v, [23, 26, 29, 23]), hitstun: at(v, [24, 25, 26, 29]), blockstun: 15, hitstop: 9, box: [10, -114, 56, 36], limb: [12, -108, 42, 22],
    hits: dmg.map((d, i) => seg(1 + i * 3, i === n - 1 ? active : 3, d, i === n - 1 ? 13 : 1, { tip: [63, -97], stop: i === n - 1 ? 9 : 4 })), ...dashOf(v), ...(v === 'EX' && { armor: 5 }), ...over('s1', v, plus, 4), note: v === 'EX' ? '起手可硬吃一次普通攻擊' : '',
  });
};
/** S2 震地腹拳：下段。強化版命中硬直多 4 步 */
const s2 = (v: ArtVersion, plus = false): MoveDef => {
  const n = at(v, [1, 1, 1, 2]), active = at(v, [4, 4, 4, 6]), dmg = spread(at(v, [75, 105, 135, 165]), n, 3);
  return special({
    ...base('s2', v, plus), name: `${LABEL[v]}震地腹拳`, en: 'Ground Breaker', command: '[4]6+K', anim: 'diego_s2', guard: 'low', startup: at(v, [14, 17, 20, 16]), active, recovery: at(v, [23, 26, 29, 24]), hitstun: at(v, [24, 25, 26, 28]) + (plus ? 4 : 0), blockstun: 14, hitstop: 8, box: [10, -74, 56, 44], limb: [12, -66, 42, 24],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * 3, last ? active : 3, d, last ? 11 : 1, { tip: [61, -56], stop: last ? 9 : 4, ...(v === 'EX' && last && { knockdown: true, launch: [2, -3.8] as const }) }); }), ...dashOf(v), ...over('s2', v, plus, 4), note: '下段，須蹲防',
  });
};
/** S3 雷霆上勾拳：EX 起手 1～5 步無敵；落空有落地硬直。強化版挑空高度多 15% */
export const DIEGO_S3_FALL = { L: 12, M: 14, H: 17, EX: 16 } as const, DIEGO_S3_LAND = { L: 13, M: 15, H: 18, EX: 17 } as const;
const s3 = (v: ArtVersion, plus = false): MoveDef => {
  const n = at(v, [1, 1, 2, 3]), active = at(v, [7, 9, 12, 15]), step = Math.floor(active / n), startup = 5, dmg = spread(at(v, [90, 120, 150, 185]), n, 3), up = plus ? Math.sqrt(1.15) : 1;
  return special({
    ...base('s3', v, plus), name: `${LABEL[v]}雷霆上勾拳`, en: 'Thunder Uppercut', command: '[2]8+P', anim: ver('s3', v), startup, active, recovery: DIEGO_S3_FALL[v] + DIEGO_S3_LAND[v], blockstun: 16, box: [0, -156, 48, 124], limb: [4, -136, 30, 50],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * step, last ? active : (i + 1) * step, d, last ? 10 : 2, { tip: [30, -124], stop: last ? 10 : 4, knockdown: true, launch: last ? [1.4, -5 * up] : [0.5, -4.5] }); }),
    motion: { from: 4, to: 15, dx: at(v, [22, 28, 34, 38]) }, lift: { from: startup, to: startup + active + DIEGO_S3_FALL[v], height: at(v, [24, 34, 46, 54]) }, invuln: v === 'EX' ? 5 : undefined, ...over('s3', v, plus, startup + 1), note: v === 'EX' ? '' : '挑空',
  });
};
/** S4 幻步閃拳：側閃中有 3／5／7／10 步打不到飛行物，出拳前結束。強化版再多 3 步 */
const s4 = (v: ArtVersion, plus = false): MoveDef => {
  const startup = at(v, [14, 17, 20, 18]);
  return special({
    ...base('s4', v, plus), name: `${LABEL[v]}幻步閃拳`, en: 'Phantom Slip', command: '214+P', anim: 'diego_s4', startup, active: 4, recovery: at(v, [23, 25, 27, 20]), hitstun: at(v, [23, 24, 25, 30]), hitstop: 8, box: [8, -116, 56, 36], limb: [10, -108, 42, 22],
    hits: [seg(1, 4, at(v, [80, 105, 130, 160]), 10, { tip: [62, -99] })], motion: { from: 4, to: startup + 1, dx: at(v, [36, 58, 84, 94]) }, near: 38, shotproof: { from: 5, to: 4 + at(v, [3, 5, 7, 10]) + (plus ? 3 : 0) }, ...over('s4', v, plus, 4), note: '側閃中穿過飛行物',
  });
};
/** S5 極限迴旋拳：按住重拳＋重腳的步數決定等級。單段，Lv.4 命中擊倒；強化版 1.15 倍 */
export const WIND_LEVELS = [30, 60, 90, 120] as const;
const S5_DAMAGE = [90, 125, 165, 210] as const;
const s5 = (lv: 1 | 2 | 3 | 4, plus = false): MoveDef => {
  const i = lv - 1, id = `diego_s5_${lv}`;
  return special({
    id: id + (plus ? '+' : ''), art: { id: 's5', ver: PLAIN[Math.min(i, 2)] }, name: `極限迴旋拳 Lv.${lv}`, en: 'Giga Spin Punch', command: '按住 HP+HK 後放開', anim: 'diego_s5', startup: [10, 11, 12, 14][i], active: 4, recovery: [23, 25, 28, 32][i], hitstun: [24, 26, 28, 30][i], blockstun: [14, 15, 17, 19][i], hitstop: [8, 9, 11, 14][i],
    box: [12, -122, 58, 40], limb: [14, -114, 44, 24], hits: [seg(1, 4, rate(S5_DAMAGE[i], plus ? 115 : 100), [11, 13, 16, 20][i], { tip: [66, -102], ...(lv === 4 && { knockdown: true, launch: [3.4, -4.4] as const }) })], motion: { from: 4, to: [10, 11, 12, 14][i], dx: [16, 22, 30, 40][i] }, near: 38,
    ...(!plus && { over: { at: 4, move: `${id}+` } }), note: lv === 4 ? '命中擊倒' : '',
  });
};
/** CH 拳王鬥氣：按住 60 步完成，接著播放結束動作 */
export const SPIRIT_TICKS = 60;
const ch = special({ id: 'diego_ch', name: '拳王鬥氣', en: 'Champion Spirit', command: '22+P（按住）', startup: SPIRIT_TICKS, active: 0, recovery: 12, box: null, hits: [], focus: SPIRIT_TICKS, focusEnd: 12, art: { id: 'ch', ver: 'L' }, note: '強化下一次一般版 S1～S5' });

// ── 超必殺 ──
/** SP1：直拳、直拳、腹拳、擺拳各一段，下砸與上勾各兩段；開場停頓 20 步＋動作 100 步＝兩秒 */
const COMBO = split(280, [30, 30, 30, 30, 32, 32, 34, 62]), BEAT = [1, 11, 21, 31, 41, 48, 55, 62] as const, TIP = [[62, -106], [62, -106], [42, -82], [42, -92], [46, -112], [46, -96], [30, -104], [30, -126]] as const;
const sp1 = special({
  id: 'diego_sp1', name: '百裂重砲拳', en: 'Hundred Cannon Barrage', command: '[4]646+P', kind: 'super', startup: 12, active: 70, recovery: 18, cost: 100, hitstun: 28, blockstun: 18, hitstop: 3, freeze: { at: 0, ticks: 20 },
  box: [4, -138, 68, 112], limb: [10, -112, 44, 40], motion: { from: 4, to: 19, dx: 168 }, near: 36,
  hits: COMBO.map((d, i) => { const last = i === COMBO.length - 1; return seg(BEAT[i], BEAT[i] + 4, d, last ? 22 : 0, { tip: TIP[i], stop: last ? 11 : 3, ...(last && { knockdown: true, launch: [2.8, -5] as const }) }); }), note: '突進八段',
});
/** SP2：第一段命中才進入 rush；連同首擊共 15 段、460 傷害 */
const VERDICT = [26, 22, 22, 24, 24, 24, 24, 26, 26, 28, 30, 32, 34, 36, 82];
const sp2 = special({
  id: 'diego_sp2', name: '拳王終極審判', en: 'Final Judgment', command: '[1]319+P', kind: 'super', startup: 9, active: 8, recovery: 34, cost: 300, hitstun: 26, blockstun: 16, hitstop: 8, freeze: { at: 0, ticks: 20 },
  box: [10, -112, 56, 40], limb: [12, -104, 44, 24], motion: { from: 3, to: 17, dx: 124 }, hits: [seg(1, 8, VERDICT[0], 10, { tip: [64, -96] })], lockTo: 'diego_sp2_rush', note: '近身突進，首擊命中才進入連打',
});
/** 動作格：0 防守、1 直拳突進、2 左腹勾、3 右腹勾、4 高位直拳、5 重擺拳、6 上勾挑空、7 終結蓄力、8 重砲收尾 */
const RUSH: RushSpec = {
  track: [
    [0, 1, 0, 'recoil', 62, 0], [6, 2, 0, 'recoil', 44, 0], [14, 0, 0, 'recoil', 42, 0], [17, 2, 0, 'recoil', 42, 0], [25, 3, 0, 'recoil', 44, 0], [33, 0, 0, 'recoil', 44, 0], [36, 3, 0, 'recoil', 46, 0],
    [44, 4, 0, 'recoil', 64, 0], [52, 0, 0, 'recoil', 64, 0], [55, 4, 0, 'recoil', 66, 0], [63, 5, 0, 'recoil', 66, 0], [71, 3, 0, 'recoil', 58, 0], [75, 5, 0, 'recoil', 64, 0], [83, 2, 0, 'recoil', 54, 0], [87, 5, 0, 'recoil', 64, 0],
    [96, 6, 0, 'recoil', 40, 0], [101, 6, 2, 'mid-07', 42, 10], [110, 6, 14, 'fall', 46, 46], [122, 6, 4, 'mid-08', 56, 62], [127, 7, 0, 'mid-08', 62, 58], [136, 7, 0, 'mid-07', 66, 36], [144, 7, 0, 'fall', 70, 6], [147, 8, 0, 'recoil', 76, 0], [164, 8, 0, 'recoil', 80, 0], [180, 0, 0, 'recoil', 80, 0],
  ],
  beats: [10, 19, 29, 38, 48, 57, 67, 78, 90, 100, 109, 149, 156, 164], damage: VERDICT.slice(1), free: 166, vary: true, blast: [5, -5.2],
};
/** 上勾弧光與終結爆發出現的步數 */
export const VERDICT_FX = { rise: 100, final: 164 } as const;
const rush = special({ id: 'diego_sp2_rush', name: sp2.name, en: sp2.en, command: sp2.command, kind: 'super', startup: 0, active: 0, recovery: 180, cost: 0, box: null, hits: [], hitstop: 0, rush: RUSH, note: '' });

const LEVELS = [1, 2, 3, 4] as const;
const LIST: MoveDef[] = [
  ...(['stand', 'crouch', 'air'] as const).flatMap((s) => BUTTONS.map((b) => normal(s, b))), STEP, DROP, COUNTER,
  ...VERS.flatMap((v) => [s1(v), s2(v), s3(v), s4(v)]), ...PLAIN.flatMap((v) => [s1(v, true), s2(v, true), s3(v, true), s4(v, true)]), ...LEVELS.flatMap((n) => [s5(n), s5(n, true)]), ch, sp1, sp2, rush,
];
const row = (pre: string): Record<B6, string> => Object.fromEntries(BUTTONS.map((b) => [b, pre + b])) as Record<B6, string>;
const table = (id: string): Record<ArtVersion, string> => Object.fromEntries(VERS.map((v) => [v, ver(id, v)])) as Record<ArtVersion, string>;
const only = (id: string): Partial<Record<ArtVersion, string>> => ({ L: id, M: id, H: id });

/** 依比對順序排列：完整超必殺、蓄力技、閃拳、鬥氣。S5 不是方向指令，見 CharDef.wind */
export const DIEGO_ARTS: readonly ArtDef[] = [
  { id: 'sp1', motion: [4, 6, 4, 6], charge: { kind: 'back', ticks: 60 }, key: 'P', shortcut: Btn.SP, super: true, ground: only('diego_sp1') },
  // 左下到右下必經下；左下到右上可能短暫經過上或前
  { id: 'sp2', motion: [1, 3, 1, 9], charge: { kind: 'diag', ticks: 60, via: [2, 6, 8] }, key: 'P', shortcut: Btn.SP, quick: 'K', super: true, ground: only('diego_sp2') },
  { id: 's1', motion: [4, 6], charge: { kind: 'back', ticks: 45, end: [6] }, key: 'P', shortcut: Btn.S1, ground: table('s1') },
  { id: 's2', motion: [4, 6], charge: { kind: 'back', ticks: 45, end: [6] }, key: 'K', shortcut: Btn.S2, ground: table('s2') },
  { id: 's3', motion: [2, 8], charge: { kind: 'down', ticks: 45, end: [7, 8, 9] }, key: 'P', shortcut: Btn.S3, ground: table('s3') },
  { id: 's4', motion: QCB, key: 'P', shortcut: Btn.S4, ground: table('s4') },
  { id: 'ch', motion: DOWN2, key: 'P', shortcut: Btn.CH, ground: only('diego_ch') },
];
const CANCELS: Record<string, CancelRule> = {
  '5LP': { normals: ['5MP', '5HP'], specials: true }, '5LK': { normals: ['5MK'], specials: true }, '2LP': { normals: ['2MP'], specials: true }, '2LK': { normals: ['2MK'], specials: true },
  ...Object.fromEntries(['5MP', '5MK', '5HP', '5HK', '2MP', '2MK', '2HP', 'diego_step', 'diego_counter'].map((id) => [id, { normals: [], specials: true }])),
};

export const DIEGO: CharDef = {
  id: 'diego', name: 'DIEGO', style: '重砲拳擊', walkF: 1.6, walkB: 1.15, dashRate: 1.3, layout: 'sixKey', hp: 1050,
  normals: { stand: row('5'), crouch: row('2'), air: row('j') },
  // 電腦、訓練假人與一般說明使用的代表指令；實際辨識一律走 arts
  specials: [{ move: 'diego_s1_m', motion: [4, 6], button: 'MP' }, { move: 'diego_s4_m', motion: QCB, button: 'MP' }, { move: 'diego_s3_h', motion: [2, 8], button: 'HP' }],
  supers: [{ move: 'diego_sp1', motion: [4, 6, 4, 6], button: 'HP' }, { move: 'diego_sp2', motion: [1, 3, 1, 9], button: 'HP' }],
  moves: Object.fromEntries(LIST.map((m) => [m.id, m])),
  commands: [{ stance: 'stand', dirs: [6], button: 'MP', move: 'diego_step' }, { stance: 'stand', dirs: [6], button: 'HP', move: 'diego_drop' }, { stance: 'stand', dirs: [4], button: 'MP', move: 'diego_counter' }],
  // 舊招式編號仍可查到對應的新招；舊招本身已不存在，不會同時生效
  alias: { diego_special1: 'diego_s1_m', diego_special2: 'diego_s3_h', diego_special3: 'diego_s2_m', diego_super: 'diego_sp1' },
  arts: DIEGO_ARTS, cancels: CANCELS, cancelWindow: 9, comboMin: 0.3, overload: true,
  wind: { keys: ['HP', 'HK'], levels: WIND_LEVELS, moves: LEVELS.map((n) => `diego_s5_${n}`) },
};
