import { Btn, type ArtDef, type ArtVersion, type AttackButton, type CancelRule, type CharDef, type GuardClass, type HitSegment, type MoveDef, type RushKey, type RushSpec, type Stance } from '../core/types';
import { split } from './kenji';

/**
 * REX（烈焰突進）：六鍵角色。18 種普通技、五招特殊技、迅雷連環踢與烈焰疾走兩條派生路線、兩招超必殺。
 * 動畫對應見 tools/art/painted/rex6.py；步數改動時要同步調整那裡的 SEQ。
 */
const QCF = [2, 3, 6], DP = [6, 2, 3], QCB = [2, 1, 4], SUP = [2, 3, 6, 2, 3, 6], DOWN2 = [2, 5, 2];
/** 標準戰鬥視野寬度；移動招以此換算 */
const VIEW = 480;
const seg = (from: number, to: number, damage: number, push: number, o: Partial<HitSegment> = {}): HitSegment => ({ from, to, damage, push, knockdown: false, ...o });

// ── 普通技 ──
type B6 = AttackButton;
/** [起手, 有效, 收招, 命中硬直, 防禦硬直, 前緣, 框左, 框上, 框高, 推力] */
type Row = readonly [number, number, number, number, number, number, number, number, number, number];
export const REX_DAMAGE: Readonly<Record<B6, number>> = { LP: 30, MP: 55, HP: 95, LK: 35, MK: 65, HK: 100 };
const TABLE: Readonly<Record<Stance, Readonly<Record<B6, Row>>>> = {
  stand: {
    LP: [4, 3, 8, 14, 8, 51, 12, -120, 36, 4], MP: [6, 4, 14, 23, 12, 62, 14, -100, 36, 5], HP: [8, 4, 17, 24, 13, 67, 14, -116, 36, 7],
    LK: [5, 3, 10, 14, 9, 57, 14, -74, 40, 5], MK: [8, 4, 16, 21, 12, 70, 16, -104, 40, 8], HK: [11, 4, 20, 24, 14, 77, 16, -128, 48, 16],
  },
  crouch: {
    LP: [4, 3, 8, 13, 8, 51, 12, -76, 24, 4], MP: [7, 4, 14, 21, 11, 50, 10, -88, 46, 6], HP: [8, 4, 18, 23, 13, 67, 14, -80, 28, 9],
    LK: [5, 3, 10, 14, 9, 57, 14, -26, 24, 5], MK: [7, 4, 16, 24, 12, 68, 14, -26, 24, 4], HK: [10, 4, 20, 22, 13, 77, 16, -24, 24, 10],
  },
  air: {
    LP: [4, 5, 8, 14, 9, 51, 6, -92, 40, 5], MP: [6, 5, 12, 18, 11, 52, 6, -96, 50, 6], HP: [8, 4, 15, 21, 13, 67, 6, -92, 48, 8],
    LK: [5, 6, 10, 15, 9, 57, 6, -78, 50, 5], MK: [7, 6, 13, 20, 11, 78, 8, -84, 46, 7], HK: [8, 8, 16, 25, 14, 77, 8, -80, 56, 6],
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
    box: [left, top, reach - left, h], hits: [seg(1, active, REX_DAMAGE[b], push, { knockdown: kd })], limb: [left, top + 4, reach - left - 10, h - 8],
    note: guard === 'overhead' ? '中段，須站防' : guard === 'low' ? (kd ? '低段擊倒' : '低段，須蹲防') : '',
  };
}

// ── 指令技 ──
const special = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard' | 'hitstun' | 'blockstun' | 'hitstop'> & Partial<MoveDef>): MoveDef =>
  ({ kind: 'special', stance: 'stand', guard: 'mid', hitstun: 24, blockstun: 14, hitstop: 7, ...m });
const EX_COST = 50;
const VERS: readonly ArtVersion[] = ['L', 'M', 'H', 'EX'];
const PLAIN: readonly ArtVersion[] = ['L', 'M', 'H'];
const LABEL: Readonly<Record<ArtVersion, string>> = { L: '輕', M: '中', H: '重', EX: 'EX ' };
const at = <T>(v: ArtVersion, l: readonly [T, T, T, T]): T => l[VERS.indexOf(v)];
const ver = (id: string, v: ArtVersion): string => `rex_${id}_${v.toLowerCase()}`;
const base = (id: string, v: ArtVersion): Pick<MoveDef, 'id' | 'art' | 'cost'> => ({ id: ver(id, v), art: { id, ver: v }, cost: v === 'EX' ? EX_COST : undefined });
/** 尾段較重；其餘各段相同 */
const spread = (total: number, n: number, tail: number): number[] => split(total, Array.from({ length: n }, (_, i) => (i === n - 1 ? tail : 2)));
/** 疾走中使出的普通版：傷害 1.1 倍（百分整數計算，四捨五入） */
export const runPower = (total: number): number => Math.round((total * 11) / 10);

/** S1 烈焰氣功彈：離手後為獨立飛行物，可被擋下、抵消或反射 */
const s1 = (v: ArtVersion): MoveDef => {
  const dmg = split(at(v, [55, 65, 75, 115]), v === 'EX' ? [5, 6] : [1]);
  return special({
    ...base('s1', v), name: `${LABEL[v]}烈焰氣功彈`, en: 'Blazing Pulse', command: '236+P', anim: 'rex_s1', startup: at(v, [17, 18, 20, 13]), active: 4, recovery: at(v, [20, 20, 20, 16]), hitstun: at(v, [23, 23, 23, 30]), box: null, limb: [12, -96, 30, 24],
    hits: dmg.map((d, i) => seg(1, 4, d, i === dmg.length - 1 ? 9 : 2, { stop: i === dmg.length - 1 ? 7 : 4 })), projectile: 'flame',
    pulse: { speed: at(v, [2.8, 4.4, 6.2, 8.6]), r: v === 'EX' ? 13 : 11, burst: 34, height: 83, offset: 54, gap: 7 }, note: '',
  });
};

/** S2 炎龍昇擊拳：落地後才能動，落空容易被反擊；只有 EX 起手 1～5 步無敵 */
export const REX_S2_FALL = { L: 14, M: 16, H: 20, EX: 16 } as const, REX_S2_LAND = { L: 14, M: 16, H: 18, EX: 18 } as const;
const s2 = (v: ArtVersion, run = false): MoveDef => {
  const n = at(v, [1, 2, 3, 5]), active = at(v, [6, 10, 15, 20]), step = active / n, startup = 5, total = at(v, [85, 115, 145, 180]), dmg = spread(run ? runPower(total) : total, n, 3);
  return special({
    ...base('s2', v), ...(run ? { id: `${ver('s2', v)}_r` } : {}), anim: ver('s2', v), name: `${run ? '疾走・' : ''}${LABEL[v]}炎龍昇擊拳`, en: 'Flame Dragon Upper', command: run ? '疾走中 623+P' : '623+P', startup, active, recovery: REX_S2_FALL[v] + REX_S2_LAND[v], hitstun: 24, blockstun: 16,
    box: [0, -150, 52, 114], limb: [4, -136, 28, 50],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * step, last ? active : (i + 1) * step, d, last ? 10 : 2, { tip: [32, -124], stop: last ? 9 : 4, knockdown: true, launch: last ? [1.7, -4.8] : [0.6, -4.9] }); }),
    motion: { from: 3, to: 14, dx: at(v, [30, 36, 42, 42]) }, lift: { from: startup, to: startup + active + REX_S2_FALL[v], height: at(v, [30, 48, 72, 80]) }, invuln: v === 'EX' ? 5 : undefined, note: '', fire: run ? 2 : v === 'H' || v === 'EX' ? 1 : undefined,
  });
};

/** S3 爆炎旋風踢；地面版離地越過低段，空中版每次離地限用一次 */
const S3_STEP: Readonly<Record<ArtVersion, number>> = { L: 9, M: 8, H: 7, EX: 6 };
type S3Mode = 'ground' | 'air' | 'run';
const s3 = (v: ArtVersion, mode: S3Mode): MoveDef => {
  const run = mode === 'run', air = mode === 'air', n = at(v, [2, 3, 5, 7]) + (run ? 1 : 0), total = at(v, [70, 100, 135, 170]), dmg = spread(run ? runPower(total) : total, n, 3);
  const step = S3_STEP[v], active = n * step, startup = air ? 6 : at(v, [10, 11, 12, 8]), dx = Math.round(VIEW * at(v, [0.25, 0.4, 0.55, 0.65]));
  return special({
    ...base('s3', v), ...(run ? { id: `${ver('s3', v)}_r` } : air ? { id: ver('s3a', v) } : {}), name: `${run ? '疾走・' : ''}${LABEL[v]}爆炎旋風踢`, en: 'Blaze Cyclone', command: `${run ? '疾走中 ' : air ? '空中 ' : ''}214+K`, startup, active, recovery: air ? 14 : at(v, [16, 17, 18, 15]),
    box: [0, -104, 62, 66], limb: [6, -92, 42, 36], hitstop: 4,
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * step, last ? active : (i + 1) * step - 2, d, last ? 14 : 8, { tip: [57, -64], stop: last ? 9 : 4, knockdown: last, launch: last ? [2.8, -4.4] : [2.2, -2.5] }); }),
    ...(air ? { stance: 'air' as const, glide: { from: startup, to: startup + active, vx: dx / (active + 1), gravity: 0.25 }, landLag: 12 }
      : { motion: { from: startup - 1, to: startup + active, dx }, lift: { from: startup - 3, to: startup + active + 5, height: 26 }, front: true }), note: '', fire: run ? 2 : undefined,
  });
};

/** S4 飛龍烈焰踢：弧形躍起後下劈。中版命中硬直長，重版擊倒，EX 砸地反彈（每套連段一次） */
const s4 = (v: ArtVersion): MoveDef => {
  const startup = at(v, [17, 19, 22, 17]), active = 5, kd = v === 'H' || v === 'EX';
  return special({
    ...base('s4', v), anim: 'rex_s4', name: `${LABEL[v]}飛龍烈焰踢`, en: 'Dragon Flame Kick', command: '623+K', startup, active, recovery: at(v, [12, 15, 18, 14]), guard: 'overhead', hitstun: at(v, [22, 32, 24, 24]), blockstun: at(v, [14, 15, 16, 16]), hitstop: 9,
    box: [4, -84, 54, 84], limb: [8, -70, 36, 50],
    hits: [seg(1, active, at(v, [75, 95, 120, 155]), at(v, [8, 6, 14, 6]), { tip: [50, -24], knockdown: kd, ...(v === 'H' ? { launch: [2, -3.4] as const } : v === 'EX' ? { launch: [0.5, -1.2] as const } : {}) })],
    motion: { from: 4, to: startup, dx: Math.round(VIEW * at(v, [0.2, 0.35, 0.5, 0.55])) }, lift: { from: 3, to: startup + 3, height: at(v, [44, 52, 62, 54]) }, front: true, near: 46, slam: v === 'EX' ? true : undefined, note: '中段；EX 砸地反彈',
  });
};

/** S5 迅雷連環踢：第一段命中或被擋後 12 個有效步內，新按下的腳鍵接一種派生 */
export const REX_FOLLOW = 12;
const s5 = (v: ArtVersion): MoveDef => special({
  ...base('s5', v), anim: 'rex_s5', name: `${LABEL[v]}迅雷連環踢`, en: 'Lightning Chain Kick', command: '236+K', startup: at(v, [9, 12, 15, 7]), active: 4, recovery: 22, hitstun: 26, blockstun: 18, hitstop: 6,
  box: [10, -104, 58, 48], limb: [12, -94, 44, 28], hits: [seg(1, 4, at(v, [45, 55, 65, 80]), 5, { tip: [66, -80] })], motion: { from: 3, to: at(v, [9, 12, 15, 7]), dx: at(v, [16, 24, 32, 24]) }, front: true,
  follow: { ticks: REX_FOLLOW, moves: { LK: 'rex_s5_lk', MK: 'rex_s5_mk', HK: 'rex_s5_hk' } }, note: '命中或被擋後按 LK 下段、MK 破蹲防、HK 挑空',
});
const chain = (m: Parameters<typeof special>[0]): MoveDef => special({ motion: { from: 2, to: 8, dx: 16 }, front: true, ...m });
const S5_LK = chain({ id: 'rex_s5_lk', name: '迅雷下段踢', command: '236+K → LK', startup: 7, active: 4, recovery: 18, guard: 'low', hitstun: 22, blockstun: 13, hitstop: 7, box: [10, -30, 60, 28], limb: [14, -26, 44, 20], hits: [seg(1, 4, 45, 10, { tip: [64, -12], knockdown: true })], note: '低段掃倒' });
const S5_MK = chain({ id: 'rex_s5_mk', name: '迅雷中段踢', command: '236+K → MK', startup: 12, active: 4, recovery: 16, guard: 'overhead', hitstun: 22, blockstun: 13, hitstop: 8, box: [10, -116, 56, 84], limb: [14, -100, 40, 50], hits: [seg(1, 4, 55, 10, { tip: [58, -84] })], motion: { from: 2, to: 12, dx: 18 }, note: '中段，破蹲防' });
const S5_HK = chain({ id: 'rex_s5_hk', name: '迅雷上段踢', command: '236+K → HK', startup: 8, active: 4, recovery: 18, hitstun: 24, blockstun: 14, hitstop: 8, box: [8, -138, 56, 90], limb: [12, -120, 40, 50], hits: [seg(1, 4, 75, 8, { tip: [54, -106], knockdown: true, launch: [0.5, -6], juggle: 1 })], note: '挑空，可接炎龍昇擊拳' });

// ── 烈焰疾走 ──
/** 一結束就回到可行動；期間只接受新輸入的派生，不能再接自己 */
const RUN_TICKS = 24;
const ch = special({
  id: 'rex_ch', name: '烈焰疾走', en: 'Blazing Dash', command: '22+P', startup: RUN_TICKS, active: 0, recovery: 0, box: null, hits: [], motion: { from: 1, to: RUN_TICKS, dx: VIEW * 0.35 }, dash: { free: 999 }, art: { id: 'ch', ver: 'L' }, note: '派生：拳、LK 煞停、MK、HK、昇擊、旋風踢',
  run: {
    strikes: { LP: 'rex_ch_p', MP: 'rex_ch_p', HP: 'rex_ch_p', LK: 'rex_ch_stop', MK: 'rex_ch_mk', HK: 'rex_ch_hk' },
    arts: { s2: { ...Object.fromEntries(PLAIN.map((v) => [v, `${ver('s2', v)}_r`])), EX: 'rex_s2_ex' }, s3: { ...Object.fromEntries(PLAIN.map((v) => [v, `${ver('s3', v)}_r`])), EX: 'rex_s3_ex' } },
  },
});
const CH_STOP = special({ id: 'rex_ch_stop', name: '煞停', command: '疾走中 LK', startup: 0, active: 0, recovery: 7, box: null, hits: [], note: '停止前進' });
const CH_P = chain({ id: 'rex_ch_p', name: '疾走重拳', command: '疾走中 拳', startup: 8, active: 4, recovery: 17, hitstun: 26, blockstun: 14, hitstop: 8, box: [10, -92, 58, 42], limb: [12, -84, 44, 26], hits: [seg(1, 4, 80, 5, { tip: [64, -66] })], motion: { from: 1, to: 8, dx: 28 }, note: '可接中拳' });
const CH_MK = chain({ id: 'rex_ch_mk', name: '疾走飛膝', command: '疾走中 MK', startup: 8, active: 5, recovery: 17, hitstun: 24, blockstun: 14, hitstop: 8, box: [4, -100, 46, 72], limb: [8, -84, 30, 40], hits: [seg(1, 5, 85, 7, { tip: [38, -60], knockdown: true, launch: [0.6, -5.2], juggle: 1 })], motion: { from: 1, to: 10, dx: 44 }, note: '可接炎龍昇擊拳' });
const CH_HK = chain({ id: 'rex_ch_hk', name: '疾走重踢', command: '疾走中 HK', startup: 11, active: 4, recovery: 20, hitstun: 24, blockstun: 16, hitstop: 10, box: [10, -130, 68, 60], limb: [14, -116, 50, 34], hits: [seg(1, 4, 100, 18, { tip: [74, -100], knockdown: true, launch: [4.2, -4.4] })], motion: { from: 1, to: 10, dx: 34 }, note: '高位擊退' });

// ── 超必殺 ──
/** SP1：腹拳、第一次昇擊兩段、落地再發力、第二次昇擊四段；連同開場停頓約 2 秒 */
const TWIN = split(255, [45, 30, 35, 25, 30, 35, 55]);
const sp1 = special({
  id: 'rex_sp1', name: '雙龍爆炎拳', en: 'Twin Dragon Blaze', command: '236236+P', kind: 'super', startup: 8, active: 66, recovery: 30, cost: 100, hitstun: 30, blockstun: 20, hitstop: 4, freeze: { at: 0, ticks: 22 },
  box: [0, -150, 66, 130], limb: [6, -110, 34, 50],
  hits: ([[1, 6], [18, 22], [23, 30], [51, 54], [55, 58], [59, 62], [63, 66]] as const).map(([a, b], i) => {
    const last = i === 6, air = i > 0;
    return seg(a, b, TWIN[i], i === 0 ? 2 : last ? 24 : 1, { box: i === 0 ? [8, -98, 62, 46] : [-8, -168, 76, 168], tip: i === 0 ? [64, -78] : [36, -112], stop: last ? 13 : i === 0 ? 8 : 4, ...(air ? { knockdown: true, launch: last ? [2.6, -5.4] as const : i === 2 ? [0.1, -6.2] as const : [0.15, -3.6] as const } : {}) });
  }),
  motion: { from: 3, to: 32, dx: 64 }, lift: { from: 25, to: 50, height: 46 }, relift: { from: 58, to: 90, height: 84 }, front: true, near: 34, note: '兩段昇擊，七段', fire: 1,
});
/** SP2：第一段命中才進入 rush；共 18 段、430 傷害 */
const DANCE = [25, ...Array<number>(11).fill(17), 24, 24, 30, 25, 25, 90];
const sp2 = special({
  id: 'rex_sp2', name: '紅蓮炎龍亂舞', en: 'Crimson Dragon Dance', command: '236236+K', kind: 'super', startup: 8, active: 9, recovery: 34, cost: 300, hitstun: 26, blockstun: 16, hitstop: 8, freeze: { at: 0, ticks: 24 },
  box: [8, -100, 58, 60], limb: [10, -88, 44, 36], motion: { from: 3, to: 17, dx: 134 }, hits: [seg(1, 9, DANCE[0], 12, { tip: [66, -80] })], lockTo: 'rex_sp2_rush', note: '近距離突進，首擊命中才亂舞',
});
/** 連拳每三步一記。動作格 0～8 為亂舞九張，9 疾走重拳、10 側踢、11 飛膝、12 昇擊起手、13／14 旋風踢 */
const BEAT = 3, FISTS = [3, 2, 9, 2, 3, 9, 2, 3, 9, 3, 2], LEGS = [4, 10];
const kicks = FISTS.length * BEAT + 2;
const RUSH: RushSpec = {
  track: [
    [0, 2, 0, 'recoil', 54, 0], ...FISTS.map((c, i): RushKey => [1 + i * BEAT, c, 0, 'recoil', i % 2 ? 50 : 54, 0]),
    ...LEGS.map((c, i): RushKey => [kicks + i * 7, c, 0, 'recoil', 54, 0]),
    [kicks + 14, 1, 0, 'recoil', 44, 0], [kicks + 18, 5, 2, 'mid-07', 38, 4], [kicks + 24, 11, 14, 'fall', 42, 34],
    [kicks + 30, 13, 34, 'fall', 48, 48], [kicks + 38, 14, 46, 'mid-08', 48, 56], [kicks + 46, 6, 18, 'fall', 46, 40], [kicks + 51, 6, 0, 'fall', 44, 26],
    [kicks + 54, 12, 2, 'fall', 40, 24], [kicks + 57, 7, 18, 'mid-08', 42, 34], [kicks + 71, 7, 62, 'fall', 50, 66], [kicks + 80, 7, 20, 'fall', 54, 16], [kicks + 84, 8, 0, 'down', 56, 0], [kicks + 96, 8, 0, 'down', 56, 0],
  ],
  beats: [...FISTS.map((_, i) => (i + 1) * BEAT), kicks + 3, kicks + 10, kicks + 20, kicks + 32, kicks + 40, kicks + 84], damage: DANCE.slice(1), free: kicks + 86,
};
const rush = special({ id: 'rex_sp2_rush', name: sp2.name, en: sp2.en, command: sp2.command, kind: 'super', startup: 0, active: 0, recovery: kicks + 100, cost: 0, box: null, hits: [], hitstop: 0, rush: RUSH, note: '' });

const LIST: MoveDef[] = [
  ...(['stand', 'crouch', 'air'] as const).flatMap((s) => BUTTONS.map((b) => normal(s, b))),
  ...VERS.flatMap((v) => [s1(v), s2(v), s3(v, 'ground'), s3(v, 'air'), s4(v), s5(v)]), ...PLAIN.flatMap((v) => [s2(v, true), s3(v, 'run')]),
  S5_LK, S5_MK, S5_HK, ch, CH_STOP, CH_P, CH_MK, CH_HK, sp1, sp2, rush,
];
const row = (pre: string): Record<B6, string> => Object.fromEntries(BUTTONS.map((b) => [b, pre + b])) as Record<B6, string>;
const table = (id: string): Record<ArtVersion, string> => Object.fromEntries(VERS.map((v) => [v, ver(id, v)])) as Record<ArtVersion, string>;
const only = (id: string): Partial<Record<ArtVersion, string>> => ({ L: id, M: id, H: id });

/** 依比對順序排列：完整超必殺、昇擊指令、四分之一圈、疾走 */
export const REX_ARTS: readonly ArtDef[] = [
  { id: 'sp1', motion: SUP, key: 'P', shortcut: Btn.SP, super: true, ground: only('rex_sp1') },
  { id: 'sp2', motion: SUP, key: 'K', shortcut: Btn.SP, super: true, ground: only('rex_sp2') },
  { id: 's2', motion: DP, key: 'P', shortcut: Btn.S2, ground: table('s2') },
  { id: 's4', motion: DP, key: 'K', shortcut: Btn.S4, ground: table('s4') },
  { id: 's1', motion: QCF, key: 'P', shortcut: Btn.S1, ground: table('s1') },
  { id: 's5', motion: QCF, key: 'K', shortcut: Btn.S5, ground: table('s5') },
  { id: 's3', motion: QCB, key: 'K', shortcut: Btn.S3, ground: table('s3'), air: table('s3a') },
  { id: 'ch', motion: DOWN2, key: 'P', shortcut: Btn.CH, ground: only('rex_ch') },
];
const CANCELS: Record<string, CancelRule> = {
  '5LP': { normals: ['5MP', '5HP'], specials: true }, '5LK': { normals: ['5MK'], specials: true }, '2LP': { normals: ['2MP'], specials: true }, '2LK': { normals: ['2MK'], specials: true },
  ...Object.fromEntries(['5MP', '5MK', '5HP', '5HK', '2MP', '2MK', '2HP'].map((id) => [id, { normals: [], specials: true }])),
  // 迅雷第一段命中後可直接接超必殺；其餘只能走派生
  ...Object.fromEntries(VERS.map((v) => [ver('s5', v), { normals: [], specials: false, supers: true }])),
  rex_s5_hk: { normals: [], specials: false, arts: ['s2'] }, rex_ch_p: { normals: ['5MP'], specials: false }, rex_ch_mk: { normals: [], specials: false, arts: ['s2'] },
};

export const REX: CharDef = {
  id: 'rex', name: 'REX', style: '烈焰突進', walkF: 1.67, walkB: 1.24, jump: 1.12, layout: 'sixKey',
  normals: { stand: row('5'), crouch: row('2'), air: row('j') },
  // 電腦、訓練假人與一般說明使用的代表指令；實際辨識一律走 arts
  specials: [{ move: 'rex_s1_m', motion: QCF, button: 'MP' }, { move: 'rex_s2_h', motion: DP, button: 'HP' }, { move: 'rex_s3_m', motion: QCB, button: 'MK' }],
  supers: [{ move: 'rex_sp1', motion: SUP, button: 'HP' }, { move: 'rex_sp2', motion: SUP, button: 'HK' }],
  moves: Object.fromEntries(LIST.map((m) => [m.id, m])),
  // 舊招式編號仍可查到對應的新招；舊招本身已不存在，不會同時生效
  alias: { rex_special1: 'rex_s1_m', rex_special2: 'rex_s2_h', rex_special3: 'rex_s3_m', rex_super: 'rex_sp1' },
  arts: REX_ARTS, cancels: CANCELS, cancelWindow: 9, comboMin: 0.3,
};
