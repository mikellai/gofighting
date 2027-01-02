import { bladeBounds } from '../core/weapon';
import { Btn, type ArtDef, type ArtVersion, type AttackButton, type Blade, type BladeTrack, type CancelRule, type CharDef, type GuardClass, type HitSegment, type MoveDef, type Rect, type RushSpec, type Stance, type WeaponDef, Surf } from '../core/types';
import { NAGI_BLADES } from './nagiblades';
import { split } from './kenji';

/**
 * NAGI（怒濤一刀流）：六鍵武器角色。拳為斬擊、腳為踢擊；斬擊只在刀刃真的碰到時命中。
 * 四招方向技、地面龍捲、對空與前衝昇斬、跳躍重劈、虛招、飛行物反射、限時強化、精準彈刀與兩招超必殺。
 * 可調數值都在這個檔案；刀刃座標在 nagiblades.ts，動畫對應見 tools/art/painted/nagi6.py，步數改動時要同步調整那裡的 SEQ。
 */
const QCF = [2, 3, 6], QCB = [2, 1, 4], DP = [6, 2, 3], RDP = [4, 2, 1], DOWN2 = [2, 5, 2];
const BODY = 44, HEIGHT = 139;
const seg = (from: number, to: number, damage: number, push: number, o: Partial<HitSegment> = {}): HitSegment => ({ from, to, damage, push, knockdown: false, ...o });

// ── 刀刃 ──
/** 輕斬沿用原本的圖，刀刃由圖上量得；其餘由製圖工具輸出 */
const DRAW: Blade = [44, -103, 84, -110], DRAW_LOW: Blade = [50, -71, 90, -73];
const lone = (b: Blade): BladeTrack => ({ s: [], a: [b], r: [] });
const RADIUS = Math.round(HEIGHT * 0.015 * 10) / 10;
export const NAGI_WEAPON: WeaponDef = {
  tracks: { ...NAGI_BLADES, '5LP': lone(DRAW), '2LP': lone(DRAW_LOW), jLP: lone(DRAW) }, radius: RADIUS,
  clash: { move: 'nagi_clash', ticks: 16, stop: 6, push: 16 }, recoil: { move: 'nagi_recoil', extra: 8 },
};
const blade = (track: string): Pick<MoveDef, 'blade' | 'box'> => ({ blade: track, box: bladeBounds(NAGI_WEAPON.tracks[track].a, RADIUS) });

// ── 普通技 ──
type B6 = AttackButton;
export const NAGI_DAMAGE: Readonly<Record<B6, number>> = { LP: 45, MP: 85, HP: 165, LK: 30, MK: 60, HK: 95 };
/** 斬擊三種姿勢共用：[起手, 有效, 收招, 命中硬直, 防禦硬直, 推力, 停頓] */
const SLASH = { LP: [5, 3, 9, 15, 9, 6, 5], MP: [10, 4, 16, 24, 13, 7, 6], HP: [20, 6, 30, 32, 18, 12, 9] } as const;
/** 踢擊：[起手, 有效, 收招, 命中硬直, 防禦硬直, 推力, 框, 腳尖] */
type Kick = readonly [number, number, number, number, number, number, Rect, readonly [number, number]];
const KICK: Readonly<Record<Stance, Readonly<Record<'LK' | 'MK' | 'HK', Kick>>>> = {
  stand: { LK: [5, 3, 10, 15, 9, 5, [14, -94, 60, 40], [73, -80]], MK: [8, 4, 17, 22, 12, 8, [14, -102, 64, 46], [76, -88]], HK: [10, 4, 21, 24, 14, 13, [14, -106, 66, 54], [79, -93]] },
  crouch: { LK: [5, 3, 10, 14, 9, 5, [14, -26, 72, 24], [86, -10]], MK: [7, 4, 18, 23, 12, 6, [14, -28, 84, 26], [97, -11]], HK: [10, 4, 23, 22, 13, 10, [14, -28, 88, 26], [102, -12]] },
  air: { LK: [5, 6, 11, 15, 9, 5, [4, -86, 56, 52], [60, -66]], MK: [7, 6, 14, 20, 11, 7, [6, -82, 60, 50], [64, -60]], HK: [9, 7, 17, 24, 14, 8, [6, -84, 62, 58], [66, -56]] },
};
const BUTTONS: readonly B6[] = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];
const NAME: Readonly<Record<Stance, Readonly<Record<B6, string>>>> = {
  stand: { LP: '快速橫斬', MP: '水平拔刀斬', HP: '雙手重劈斬', LK: '快速前踢', MK: '中段側踢', HK: '強力前踢' },
  crouch: { LP: '低位輕斬', MP: '低位橫斬', HP: '逆向重斬', LK: '低位點踢', MK: '低位掃踢', HK: '掃堂腿' },
  air: { LP: '空中輕斬', MP: '空中橫斬', HP: '空中重劈斬', LK: '空中輕踢', MK: '空中側踢', HK: '空中重踢' },
};
const POSE: Readonly<Record<Stance, readonly [string, string]>> = { stand: ['5', ''], crouch: ['2', '2+'], air: ['j', '空中 '] };
/** 握刀的手臂：出刀與收招前半可被打到；刀身不是受擊框 */
const ARM: Readonly<Record<Stance, Rect>> = { stand: [12, -104, 28, 28], crouch: [12, -62, 28, 26], air: [8, -98, 28, 26] };
function normal(stance: Stance, b: B6): MoveDef {
  const [pre, cmd] = POSE[stance], id = pre + b, high: GuardClass = stance === 'air' ? 'overhead' : 'mid';
  const base = { id, name: NAME[stance][b], command: cmd + b, kind: 'normal', stance } as const;
  if (b === 'LP' || b === 'MP' || b === 'HP') {
    const [startup, active, recovery, hitstun, blockstun, push, hitstop] = SLASH[b];
    return { ...base, startup, active, recovery, guard: high, hitstun, blockstun, hitstop, ...blade(id), hits: [seg(1, active, NAGI_DAMAGE[b], push)], limb: ARM[stance], fury: true, ...(b === 'HP' && { heavy: true }), note: [high === 'overhead' && (b === 'HP' ? '須站防' : '中段，須站防'), b === 'HP' && '被防彈開'].filter(Boolean).join('，') };
  }
  const [startup, active, recovery, hitstun, blockstun, push, box, tip] = KICK[stance][b], kd = stance === 'crouch' && b === 'HK', guard: GuardClass = stance === 'crouch' ? 'low' : high;
  return { ...base, startup, active, recovery, guard, hitstun, blockstun, hitstop: { L: 4, M: 6, H: 8 }[b[0] as 'L' | 'M' | 'H'], box, hits: [seg(1, active, NAGI_DAMAGE[b], push, { knockdown: kd, tip })], limb: [box[0], box[1] + 6, box[2] - 12, Math.min(30, box[3] - 8)], note: guard === 'low' ? (kd ? '低段擊倒' : '低段，須蹲防') : guard === 'overhead' ? '中段，須站防' : '' };
}

// ── 方向普通技 ──
const command = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard'> & { guard?: GuardClass }): MoveDef => ({ kind: 'normal', stance: 'stand', guard: 'mid', limb: ARM.stand, ...m });
const THRUST = command({ id: 'nagi_thrust', name: '踏浪突刺', command: '6+MP', startup: 12, active: 4, recovery: 19, hitstun: 25, blockstun: 13, hitstop: 7, ...blade('nagi_thrust'), hits: [seg(1, 4, 95, 9)], motion: { from: 3, to: 12, dx: 22 }, near: 44, note: '踏步直刺' });
const CRASH = command({ id: 'nagi_crash', name: '斷浪重斬', command: '6+HP', startup: 24, active: 6, recovery: 31, guard: 'overhead', hitstun: 34, blockstun: 19, hitstop: 10, ...blade('nagi_crash'), hits: [seg(1, 6, 180, 14)], motion: { from: 6, to: 23, dx: 20 }, near: 40, heavy: true, note: '破蹲防，被防彈開' });
const EBB = command({ id: 'nagi_ebb', name: '退潮反斬', command: '4+MP', startup: 16, active: 5, recovery: 19, hitstun: 25, blockstun: 13, hitstop: 7, ...blade('nagi_ebb'), hits: [seg(1, 5, 90, 9)], motion: { from: 2, to: 10, dx: -18 }, note: '先退再斬' });
/** 柄擊：判定在握柄靠近護手處，刀尖不會命中 */
const HILT = command({ id: 'nagi_hilt', name: '踏步刀柄擊', command: '6+MK', startup: 10, active: 4, recovery: 15, hitstun: 23, blockstun: 14, hitstop: 7, box: [20, -116, 46, 34], limb: [14, -108, 36, 24], hits: [seg(1, 4, 65, 5, { tip: [63, -100] })], motion: { from: 3, to: 12, dx: 26 }, near: 36, note: '近身，無刀刃' });

// ── 指令技 ──
const special = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard' | 'hitstun' | 'blockstun' | 'hitstop'> & Partial<MoveDef>): MoveDef =>
  ({ kind: 'special', stance: 'stand', guard: 'mid', hitstun: 24, blockstun: 14, hitstop: 8, ...m });
const EX_COST = 50;
const VERS: readonly ArtVersion[] = ['L', 'M', 'H', 'EX'];
const LABEL: Readonly<Record<ArtVersion, string>> = { L: '輕', M: '中', H: '重', EX: 'EX ' };
const at = <T>(v: ArtVersion, l: readonly [T, T, T, T]): T => l[VERS.indexOf(v)];
const ver = (id: string, v: ArtVersion): string => `nagi_${id}_${v.toLowerCase()}`;
/** 怒濤只強化一般版 */
const base = (id: string, v: ArtVersion, fury = true): Pick<MoveDef, 'id' | 'art' | 'cost' | 'fury'> => ({ id: ver(id, v), art: { id, ver: v }, cost: v === 'EX' ? EX_COST : undefined, ...(fury && v !== 'EX' && { fury: true }) });
const even = (total: number, n: number): number[] => split(total, Array<number>(n).fill(1));

/** S1 蒼嵐裂海斬：貼地前進的龍捲，多段停在接觸點逐段打出。重與 EX 最後一段浮空，可再追打一次 */
export const NAGI_TORRENT = { startup: 16, r: 18, ex: 1.3, height: 64 } as const;
const s1 = (v: ArtVersion): MoveDef => {
  const dmg = even(at(v, [70, 90, 110, 150]), at(v, [1, 2, 3, 5])), up = v === 'H' || v === 'EX';
  return special({
    ...base('s1', v), name: `${LABEL[v]}蒼嵐裂海斬`, en: 'Azure Gale', command: '236+P', anim: 'nagi_s1', startup: NAGI_TORRENT.startup, active: 3, recovery: at(v, [24, 24, 25, 20]), hitstun: at(v, [23, 24, 26, 28]), box: null, limb: ARM.stand,
    hits: dmg.map((d, i) => { const last = i === dmg.length - 1; return seg(1, 3, d, last ? 9 : 1, { stop: last ? 7 : 3, ...(last && up && { launch: [1.2, -5.2] as const, juggle: 1 }) }); }),
    projectile: 'torrent', pulse: { speed: at(v, [3.1, 4.7, 6.4, 6.6]), r: NAGI_TORRENT.r * (v === 'EX' ? NAGI_TORRENT.ex : 1), burst: 44, height: NAGI_TORRENT.height, offset: 62, gap: 6 }, note: '重與 EX 最後一段浮空',
  });
};
/** S2 逆浪昇月斬：EX 起手 1～5 步無敵；落空有落地硬直 */
export const NAGI_S2_FALL = { L: 14, M: 15, H: 17, EX: 17 } as const, NAGI_S2_LAND = { L: 15, M: 17, H: 19, EX: 18 } as const;
const s2 = (v: ArtVersion): MoveDef => {
  const n = at(v, [1, 2, 2, 3]), active = at(v, [6, 8, 10, 12]), step = active / n, startup = 6, dmg = even(at(v, [95, 125, 155, 190]), n), id = ver('s2', v);
  return special({
    ...base('s2', v), name: `${LABEL[v]}逆浪昇月斬`, en: 'Rising Moon Breaker', command: '623+P', anim: id, startup, active, recovery: NAGI_S2_FALL[v] + NAGI_S2_LAND[v], blockstun: 16, ...blade(id), limb: [6, -128, 30, 50],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * step, (i + 1) * step, d, last ? 10 : 1, { stop: last ? 9 : 4, knockdown: true, launch: last ? [1.5, -4.8] : [0.2, at(v, [-4.4, -4.4, -5.4, -6.4])] }); }),
    motion: { from: 2, to: 11, dx: at(v, [18, 28, 34, 38]) }, near: 34, lift: { from: startup - 1, to: startup + active + NAGI_S2_FALL[v], height: at(v, [32, 44, 60, 66]) }, invuln: v === 'EX' ? 5 : undefined, note: v === 'EX' ? '起手無敵' : '對空',
  });
};
/** S3 疾風破浪斬：只在前衝中成立；斜前上突進 0.7／1.2／1.7／2.2 個身寬 */
const s3 = (v: ArtVersion): MoveDef => special({
  ...base('s3', v), name: `${LABEL[v]}疾風破浪斬`, en: 'Gale Wavebreaker', command: '前衝中 623+P', anim: 'nagi_s3', startup: 9, active: 8, recovery: at(v, [24, 25, 27, 23]), blockstun: 15, hitstop: 9, ...blade('nagi_s3'), limb: [10, -112, 30, 40],
  hits: [seg(1, 8, at(v, [100, 130, 160, 195]), 10, { knockdown: true, launch: [1.7, -4.3] })], motion: { from: 3, to: 15, dx: Math.round(BODY * at(v, [0.7, 1.2, 1.7, 2.2])) }, near: 34, lift: { from: 10, to: 21, height: at(v, [16, 20, 24, 28]) }, note: '前衝派生，命中擊倒',
});
/** S4 落地的裂地衝擊：與刀刃共用同一段。cels 量自 nagi_tide.webp 第 6 列，不含飛石 */
const S4_SURF = (at: number, size: number): Surf => ({
  art: 'crack', sit: 0.33, at: [at], size: [size], cell: 148.2, gap: 16, push: 0, life: 18, live: [2, 9],
  cels: [[-0.04, 0.07, 0.16, 0.23], [-0.16, 0.13, 0.08, 0.23], [-0.23, 0.23, -0.02, 0.25], [-0.31, 0.29, -0.09, 0.31], [-0.43, 0.41, -0.23, 0.35], [-0.36, 0.4, -0.16, 0.33], [-0.37, 0.33, -0.11, 0.33], [-0.31, 0.29, 0.05, 0.32], [-0.25, 0.27, 0.15, 0.31]],
});
/** S4 震海裂地斬：向前躍出後重劈，打中距離。起跳到落地前都算空中，可以被對空攔下 */
const s4 = (v: ArtVersion): MoveDef => {
  const startup = at(v, [18, 20, 22, 18]), down = v === 'H' || v === 'EX';
  return special({
    ...base('s4', v), name: `${LABEL[v]}震海裂地斬`, en: 'Seaquake Cleaver', command: '421+P', anim: 'nagi_s4', guard: 'overhead', startup, active: 6, recovery: at(v, [25, 26, 28, 23]), hitstun: at(v, [26, 28, 28, 28]), blockstun: 16, hitstop: 10, ...blade('nagi_s4'), surf: S4_SURF(startup + 3, v === 'EX' ? 1.1 : 0.9), limb: [10, -80, 30, 36],
    hits: [seg(1, 6, at(v, [100, 130, 165, 200]), 12, down ? { knockdown: true, launch: [1.8, -3.4] } : {})], motion: { from: 5, to: startup + 2, dx: at(v, [34, 54, 76, 64]) }, near: 40, lift: { from: 5, to: startup + 3, height: 30 }, note: `中距離，破蹲防，須站防${down ? '；命中擊倒' : ''}`,
  });
};
/** S5 虛嵐之構：前三格與時間都和 S1 相同，之後直接收刀。沒有判定與飛行物 */
const S5_TOTAL = { L: 15, M: 20, H: 25 } as const, S5_SHARED = NAGI_TORRENT.startup / 2;
const s5 = (v: 'L' | 'M' | 'H'): MoveDef => special({ id: ver('s5', v), art: { id: 's5', ver: v }, name: `${LABEL[v]}虛嵐之構`, en: 'Hollow Gale', command: '236+K', anim: 'nagi_s5', startup: S5_SHARED, active: 0, recovery: S5_TOTAL[v] - S5_SHARED, box: null, hits: [], note: '假動作，沒有攻擊判定' });
/** S6 逆潮返：有效期內彈回一顆普通飛行物，傷害依倍率提高；擋不了近戰與超必殺 */
const s6 = (v: ArtVersion): MoveDef => { const active = at(v, [5, 7, 9, 14]); return special({ ...base('s6', v, false), name: `${LABEL[v]}逆潮返`, en: 'Counter Tide', command: '214+K', anim: 'nagi_s6', startup: 4, active, recovery: at(v, [21, 22, 23, 18]), box: null, hits: [seg(1, active, 0, 0)], reflect: 62, rate: at(v, [1, 1.05, 1.1, 1.25]), note: '反彈普通飛行物' }); };
/** CH 怒濤解放：按住 60 步完成；不耗氣 */
export const NAGI_SURGE = { ticks: 480, cool: 720, rate: 1.2 } as const, SURGE_TICKS = 60;
const ch = special({ id: 'nagi_ch', name: '怒濤解放', en: 'Raging Tide', command: '22+P（按住）', startup: SURGE_TICKS, active: 0, recovery: 12, box: null, hits: [], focus: SURGE_TICKS, focusEnd: 12, surge: true, art: { id: 'ch', ver: 'L' }, note: '8 秒內斬擊與一般版 S1～S4 傷害 1.2 倍' });
/** 精準彈刀：6 步有效；落空自己硬直 24 步 */
export const NAGI_PARRY = { startup: 3, active: 6, miss: 24, stun: 20 } as const;
const parry = special({ id: 'nagi_parry', name: '精準彈刀', en: 'Blade Parry', command: '6+LP+MP', startup: NAGI_PARRY.startup, active: NAGI_PARRY.active, recovery: NAGI_PARRY.miss, box: null, hits: [seg(1, NAGI_PARRY.active, 0, 0)], deflect: { stun: NAGI_PARRY.stun, win: 'nagi_parry_ok' }, art: { id: 'parry', ver: 'M' }, note: '只接普通刀刃斬擊' });
const reaction = (id: string, name: string, recovery: number, o: Partial<MoveDef> = {}): MoveDef => special({ id, name, command: '', startup: 0, active: 0, recovery, box: null, hits: [], react: true, note: '', ...o });

// ── 超必殺 ──
/** SP1 的海浪劍氣：與三段斬擊同步，一道比一道大。cels 量自 nagi_tide.webp 第 9 列左右翻轉後的水體，不含飛濺的水珠 */
const SP1_SURF: Surf = {
  art: 'wave', sit: 0.42, at: [15, 30, 53], size: [0.9, 1.05, 1.25], cell: 148.2, gap: 18, push: 1.6, life: 22, live: [2, 17],
  cels: [[-0.23, 0.21, 0.07, 0.29], [-0.23, 0.29, -0.07, 0.29], [-0.36, 0.32, -0.22, 0.29], [-0.42, 0.36, -0.32, 0.3], [-0.46, 0.46, -0.44, 0.32], [-0.42, 0.45, -0.29, 0.32], [-0.39, 0.43, -0.28, 0.3], [-0.37, 0.43, -0.15, 0.3], [0, 0.36, -0.1, 0.29]],
};
/** SP1：橫斬、挑斬、落斬；開場停頓 20 步＋動作 100 步 */
const sp1 = special({
  id: 'nagi_sp1', name: '天海霸斬', en: 'Heaven Sea Sovereign', command: '236236+P', kind: 'super', startup: 14, active: 52, recovery: 34, cost: 100, hitstun: 34, blockstun: 18, hitstop: 7, freeze: { at: 0, ticks: 20 },
  ...blade('nagi_sp1'), surf: SP1_SURF, limb: [12, -108, 34, 40], motion: { from: 5, to: 42, dx: 96 }, near: 44,
  hits: [seg(1, 13, 60, 2, { stop: 7, stand: true }), seg(16, 22, 80, 2, { stop: 8 }), seg(39, 46, 150, 22, { stop: 14, knockdown: true, launch: [3, -4.4] })], note: '跨步三段斬，海浪也有判定',
});
/** SP2：首擊命中才鎖定。連同首擊共 9 段：前八段各 40，收刀後的終結 150 */
const sp2 = special({
  id: 'nagi_sp2', name: '海天一線・極', en: 'Horizon Sever Zero', command: '214214+P', kind: 'super', startup: 8, active: 10, recovery: 36, cost: 300, hitstun: 30, blockstun: 18, hitstop: 8, freeze: { at: 0, ticks: 24 },
  ...blade('nagi_sp2'), limb: [12, -104, 34, 30], motion: { from: 1, to: 15, dx: 124 }, hits: [seg(1, 10, 40, 10)], lockTo: 'nagi_sp2_rush', note: '突進首斬命中才進入九連斬',
});
/** 動作格 0～8 為 SP2_A、9～17 為 SP2_B：3～4 連斬、5 挑空、6～8 空中追斬、9 突刺、10～12 躍起下劈、13～14 低斬、15 穿越、16～17 收刀 */
const RUSH: RushSpec = {
  track: [
    [0, 2, 0, 'recoil', 66, 0], [12, 3, 0, 'recoil', 58, 0], [25, 4, 0, 'recoil', 58, 0], [38, 9, 0, 'recoil', 66, 0], [52, 4, 0, 'recoil', 56, 0], [60, 5, 0, 'mid-07', 52, 8],
    [70, 6, 30, 'fall', 50, 50], [84, 7, 54, 'mid-08', 54, 62], [96, 6, 56, 'fall', 52, 62], [102, 8, 54, 'mid-07', 64, 60], [114, 10, 50, 'fall', 56, 58], [122, 11, 58, 'mid-08', 54, 56], [132, 12, 28, 'fall', 56, 24],
    [139, 13, 0, 'mid-05', 60, 0], [147, 14, 0, 'mid-05', 60, 0], [156, 15, 0, 'mid-05', 60, 0], [169, 16, 0, 'mid-05', 60, 0], [179, 17, 0, 'mid-05', 60, 0], [190, 17, 0, 'down', 60, 0],
  ],
  beats: [14, 28, 41, 62, 87, 105, 134, 190], damage: [40, 40, 40, 40, 40, 40, 40, 150], free: 192, vary: true, cross: { from: 156, to: 167, past: 64 },
};
/** 連斬交叉與終結銀線出現的步數 */
export const SP2_FX = { cross: [14, 28, 41, 87, 105], rise: 60, quake: 139, final: 190 } as const;
const rush = special({ id: 'nagi_sp2_rush', name: sp2.name, en: sp2.en, command: sp2.command, kind: 'super', startup: 0, active: 0, recovery: 204, cost: 0, box: null, hits: [], hitstop: 0, rush: RUSH, note: '' });

const LIST: MoveDef[] = [
  ...(['stand', 'crouch', 'air'] as const).flatMap((s) => BUTTONS.map((b) => normal(s, b))), THRUST, CRASH, EBB, HILT,
  ...VERS.flatMap((v) => [s1(v), s2(v), s3(v), s4(v), ...(v === 'EX' ? [] : [s5(v)]), s6(v)]), ch, parry,
  reaction('nagi_parry_ok', '精準彈刀', 9, { anim: 'nagi_parry_ok' }), reaction('nagi_recoil', '反彈', 40), reaction('nagi_clash', '刀刃相交', NAGI_WEAPON.clash.ticks), sp1, sp2, rush,
];
const row = (pre: string): Record<B6, string> => Object.fromEntries(BUTTONS.map((b) => [b, pre + b])) as Record<B6, string>;
const table = (id: string, vs = VERS): Partial<Record<ArtVersion, string>> => Object.fromEntries(vs.map((v) => [v, ver(id, v)]));
const only = (id: string): Partial<Record<ArtVersion, string>> => ({ L: id, M: id, H: id });

/** 依比對順序排列：完整超必殺、前衝昇斬、昇斬、其餘特殊技、彈刀、怒濤。S3 在 S2 之前，只有前衝中才成立 */
export const NAGI_ARTS: readonly ArtDef[] = [
  { id: 'sp1', motion: [2, 3, 6, 2, 3, 6], key: 'P', shortcut: Btn.SP, super: true, ground: only('nagi_sp1') },
  { id: 'sp2', motion: [2, 1, 4, 2, 1, 4], key: 'P', shortcut: Btn.SP, quick: 'K', super: true, ground: only('nagi_sp2') },
  { id: 's3', motion: DP, key: 'P', shortcut: Btn.S3, dash: true, ground: table('s3') },
  { id: 's2', motion: DP, key: 'P', shortcut: Btn.S2, ground: table('s2') },
  { id: 's1', motion: QCF, key: 'P', shortcut: Btn.S1, ground: table('s1') },
  { id: 's4', motion: RDP, key: 'P', shortcut: Btn.S4, ground: table('s4') },
  { id: 's5', motion: QCF, key: 'K', shortcut: Btn.S5, ground: table('s5', ['L', 'M', 'H']) },
  { id: 's6', motion: QCB, key: 'K', shortcut: Btn.S6, ground: table('s6') },
  { id: 'parry', motion: [6], key: 'P', shortcut: 0, duo: ['LP', 'MP'], ground: only('nagi_parry') },
  { id: 'ch', motion: DOWN2, key: 'P', shortcut: Btn.CH, ground: only('nagi_ch') },
];
const CANCELS: Record<string, CancelRule> = {
  '5LP': { normals: ['5MP', '5HP'], specials: true }, '5LK': { normals: ['5MK'], specials: true }, '2LP': { normals: ['2MP'], specials: true }, '2LK': { normals: ['2MK'], specials: true },
  ...Object.fromEntries(['5MP', '5MK', '5HP', '5HK', '2MP', '2MK', '2HP', 'nagi_thrust', 'nagi_ebb', 'nagi_hilt'].map((id) => [id, { normals: [], specials: true }])),
};

export const NAGI: CharDef = {
  // 移速為標準角色（RYU 型的 KENJI、VICTOR 為 1.55）的 95%
  id: 'nagi', name: 'NAGI', style: '怒濤一刀流', walkF: 1.47, walkB: 1.14, dashRate: 1.2, layout: 'sixKey', hp: 1050,
  normals: { stand: row('5'), crouch: row('2'), air: row('j') },
  // 電腦、訓練假人與一般說明使用的代表指令；實際辨識一律走 arts
  specials: [{ move: 'nagi_s1_m', motion: QCF, button: 'MP' }, { move: 'nagi_s4_m', motion: RDP, button: 'MP' }, { move: 'nagi_s2_h', motion: DP, button: 'HP' }],
  supers: [{ move: 'nagi_sp1', motion: [2, 3, 6, 2, 3, 6], button: 'HP' }, { move: 'nagi_sp2', motion: [2, 1, 4, 2, 1, 4], button: 'HP' }],
  moves: Object.fromEntries(LIST.map((m) => [m.id, m])),
  commands: [{ stance: 'stand', dirs: [6], button: 'MP', move: 'nagi_thrust' }, { stance: 'stand', dirs: [6], button: 'HP', move: 'nagi_crash' }, { stance: 'stand', dirs: [4], button: 'MP', move: 'nagi_ebb' }, { stance: 'stand', dirs: [6], button: 'MK', move: 'nagi_hilt' }],
  // 舊招式編號仍可查到對應的新招；舊招本身已不存在，不會同時生效
  alias: { nagi_special1: 'nagi_s1_m', nagi_special2: 'nagi_s4_m', nagi_special3: 'nagi_s2_h', nagi_super: 'nagi_sp1' },
  arts: NAGI_ARTS, cancels: CANCELS, cancelWindow: 9, comboMin: 0.3, overload: true, weapon: NAGI_WEAPON, surge: NAGI_SURGE,
};
