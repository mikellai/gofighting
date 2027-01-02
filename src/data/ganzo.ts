import { bladeBounds } from '../core/weapon';
import { Btn, type ArtDef, type ArtVersion, type AttackButton, type BladeTrack, type CancelRule, type CharDef, type ChainSpec, type GuardClass, type HitSegment, type MoveDef, type Rect, type RushSpec, type Stance, type WeaponDef } from '../core/types';
import { GANZO_CHAINS, GANZO_HEADS } from './ganzohammer';
import { VIEW_W } from './constants';
import { split } from './kenji';

/**
 * GANZO（岩藏・鎖鏈重鎚）：六鍵重量級。拳為戰鎚，腳為腹撞與踢擊；鎚頭可以離手，由鎖鏈甩出、旋轉與收回，行為在 core/hammer.ts。
 * 表內傷害已含重量加成。可調數值都在這個檔案；鎚頭與鎖鏈座標在 ganzohammer.ts，動畫對應見 tools/art/painted/ganzo6.py，步數改動時要同步調整那裡的 SEQ。
 */
const QCF = [2, 3, 6], QCB = [2, 1, 4], HCB = [6, 3, 2, 1, 4], DOWN2 = [2, 5, 2];
const seg = (from: number, to: number, damage: number, push: number, o: Partial<HitSegment> = {}): HitSegment => ({ from, to, damage, push, knockdown: false, ...o });

// ── 鎚頭 ──
/** 輕拳沿用原本的圖，鎚頭由圖上量得 */
const POKE: BladeTrack = { s: [], a: [[80, -98, 88, -98]], r: [] }, POKE_LOW: BladeTrack = { s: [], a: [[70, -26, 77, -21]], r: [] };
/** 鎚頭的判定半徑，略小於圖上的半寬 */
const RADIUS = 18;
export const GANZO_WEAPON: WeaponDef = {
  tracks: { ...GANZO_HEADS, '5LP': POKE, '2LP': POKE_LOW, jLP: POKE }, chains: GANZO_CHAINS, radius: RADIUS,
  clash: { move: 'ganzo_clash', ticks: 16, stop: 6, push: 16 }, recoil: { move: 'ganzo_recoil', extra: 10 },
};
type Steel = Pick<MoveDef, 'blade' | 'box' | 'needs' | 'chain'>;
const head = (track: string): Steel => ({ blade: track, box: bladeBounds(GANZO_WEAPON.tracks[track].a, RADIUS), needs: 'hammer' });
/** 鎚頭離手的招式；box 只供電腦與距離估計，實際判定是鎖鏈末端的鎚頭 */
const thrown = (track: string, reach: number, art: ChainSpec['art'], level?: number): Steel => ({ blade: track, chain: { track, reach, art, ...(level !== undefined && { level }) }, box: [20, -130, Math.round(reach + RADIUS) - 20, 120], needs: 'hammer' });
/** 鎚柄與手臂的局部攻擊框：鎚頭在身前很遠，貼身的對手由它補上。離手的招式沒有 */
const SHAFT = {
  '5LP': [14, -112, 58, 34], '2LP': [14, -52, 50, 44], jLP: [8, -112, 62, 38], '5MP': [14, -106, 46, 40], '2MP': [14, -76, 52, 46], jMP: [6, -104, 66, 56], '5HP': [14, -126, 62, 60], jHP: [4, -112, 52, 90],
  split: [14, -124, 48, 104], s4: [14, -126, 62, 60],
} satisfies Record<string, Rect>;
const shaft = (k: keyof typeof SHAFT): { box: Rect } => ({ box: SHAFT[k] });

// ── 普通技 ──
type B6 = AttackButton;
export const GANZO_DAMAGE: Readonly<Record<Stance, Readonly<Record<B6, number>>>> = {
  stand: { LP: 45, MP: 85, HP: 170, LK: 40, MK: 80, HK: 115 }, crouch: { LP: 40, MP: 80, HP: 150, LK: 35, MK: 75, HK: 110 }, air: { LP: 45, MP: 85, HP: 165, LK: 40, MK: 85, HK: 120 },
};
/** 地面三種強度：[起手, 有效, 收招, 命中硬直, 防禦硬直, 推力, 停頓] */
const WEIGHT = { L: [5, 3, 10, 14, 9, 6, 5], M: [10, 5, 16, 23, 14, 9, 8], H: [20, 6, 29, 32, 19, 15, 13] } as const;
/** 空中的起手要在落地前打得出來，較地面短 */
const WEIGHT_AIR = { L: [5, 5, 10, 14, 9, 5, 5], M: [9, 6, 14, 21, 12, 8, 8], H: [13, 7, 18, 28, 17, 10, 12] } as const;
/** 腳技：[框, 前端]。輕、重腳沿用原本的圖 */
type Kick = readonly [Rect, readonly [number, number]];
const KICK: Readonly<Record<Stance, Readonly<Record<'LK' | 'MK' | 'HK', Kick>>>> = {
  stand: { LK: [[12, -82, 52, 46], [64, -60]], MK: [[6, -114, 54, 62], [56, -88]], HK: [[12, -128, 70, 62], [82, -98]] },
  crouch: { LK: [[12, -28, 50, 28], [62, -14]], MK: [[14, -36, 76, 34], [88, -16]], HK: [[12, -32, 66, 32], [78, -14]] },
  air: { LK: [[4, -84, 54, 52], [58, -52]], MK: [[2, -108, 58, 62], [54, -80]], HK: [[4, -88, 74, 62], [76, -48]] },
};
const BUTTONS: readonly B6[] = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];
const NAME: Readonly<Record<Stance, Readonly<Record<B6, string>>>> = {
  stand: { LP: '短鎚', MP: '直撞鎚', HP: '橫掃重鎚', LK: '掠擊', MK: '腹撞', HK: '強襲' },
  crouch: { LP: '低位短鎚', MP: '低位直撞', HP: '貼地拋鎖', LK: '低位掠擊', MK: '低位伸踢', HK: '低位橫掃' },
  air: { LP: '空中短鎚', MP: '空中橫鎚', HP: '空中落鎚', LK: '空中掠擊', MK: '空中腹壓', HK: '空中強襲' },
};
const POSE: Readonly<Record<Stance, readonly [string, string]>> = { stand: ['5', ''], crouch: ['2', '2+'], air: ['j', '空中 '] };
/** 握鎚的手臂：出招與收招前半可被打到；鎚頭、鎚柄與鎖鏈不是受擊框 */
const ARM: Readonly<Record<Stance, Rect>> = { stand: [12, -106, 34, 30], crouch: [12, -66, 32, 28], air: [8, -98, 32, 30] };
function normal(stance: Stance, b: B6): MoveDef {
  const [pre, cmd] = POSE[stance], id = pre + b, w = b[0] as 'L' | 'M' | 'H', damage = GANZO_DAMAGE[stance][b], [startup, active, recovery, hitstun, blockstun, push, hitstop] = (stance === 'air' ? WEIGHT_AIR : WEIGHT)[w];
  const guard: GuardClass = stance === 'air' ? 'overhead' : stance === 'crouch' && (b === 'HP' || b[1] === 'K') ? 'low' : 'mid', base = { id, name: NAME[stance][b], command: cmd + b, kind: 'normal', stance, startup, active, recovery, guard, hitstun, blockstun, hitstop, fury: true } as const;
  const say = guard === 'low' ? '低段，須蹲防' : guard === 'overhead' ? '中段，須站防' : '';
  // 蹲重拳：鎚頭沿地面拋出再拉回
  if (id === '2HP') return { ...base, ...thrown('2HP', 150, 'fly', -24), hits: [seg(1, active, damage, push)], limb: ARM.crouch, heavy: true, note: '低段，被防彈開' };
  if (b[1] === 'P') return { ...base, ...head(id), hits: [seg(1, active, damage, push, shaft(id as '5LP'))], limb: ARM[stance], ...(b === 'HP' && { heavy: true }), note: b !== 'HP' ? say : stance === 'air' ? '中段，被防彈開' : '被防彈開' };
  const [box, tip] = KICK[stance][b as 'LK'], kd = stance === 'crouch' && b === 'HK';
  return { ...base, box, hits: [seg(1, active, damage, push, { knockdown: kd, tip })], limb: b === 'MK' ? [box[0], box[1] + 6, box[2] - 8, Math.min(34, box[3] - 8)] : ARM[stance], note: kd ? '低段擊倒' : say };
}

// ── 方向普通技 ──
const command = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard'> & { guard?: GuardClass }): MoveDef => ({ kind: 'normal', stance: 'stand', guard: 'mid', limb: ARM.stand, fury: true, ...m });
const BELLY = command({ id: 'ganzo_belly', name: '巨腹突進', command: '6+MP', startup: 13, active: 6, recovery: 18, hitstun: 25, blockstun: 14, hitstop: 9, box: [6, -116, 56, 74], limb: [8, -108, 40, 56], hits: [seg(1, 6, 95, 13, { tip: [58, -82] })], motion: { from: 5, to: 19, dx: 52 }, near: 34, note: '踏步腹撞，推得很遠' });
const SPLIT = command({ id: 'ganzo_split', name: '開山重鎚', command: '6+HP', startup: 27, active: 6, recovery: 32, guard: 'overhead', hitstun: 34, blockstun: 20, hitstop: 15, ...head('ganzo_split'), hits: [seg(1, 6, 180, 15, shaft('split'))], motion: { from: 8, to: 27, dx: 22 }, near: 40, heavy: true, note: '中段，被防彈開' });
const REAP = command({ id: 'ganzo_reap', name: '鎖鏈逆掃', command: '4+MP', startup: 14, active: 7, recovery: 20, hitstun: 25, blockstun: 14, hitstop: 8, ...thrown('ganzo_reap', 138, 'fly'), hits: [seg(1, 7, 90, 10)], note: '鎚頭由身後甩到身前' });
const STOMP = command({ id: 'ganzo_stomp', name: '震地重踏', command: '6+MK', startup: 15, active: 5, recovery: 22, guard: 'low', hitstun: 26, blockstun: 15, hitstop: 11, box: [8, -30, 74, 30], limb: [14, -52, 34, 44], hits: [seg(1, 5, 100, 11, { tip: [56, -8] })], motion: { from: 6, to: 15, dx: 14 }, near: 36, note: '低段，須蹲防' });

// ── 指令技 ──
const special = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard' | 'hitstun' | 'blockstun' | 'hitstop'> & Partial<MoveDef>): MoveDef =>
  ({ kind: 'special', stance: 'stand', guard: 'mid', hitstun: 25, blockstun: 15, hitstop: 9, ...m });
const EX_COST = 50;
const VERS: readonly ArtVersion[] = ['L', 'M', 'H', 'EX'];
const LABEL: Readonly<Record<ArtVersion, string>> = { L: '輕', M: '中', H: '重', EX: 'EX ' };
const at = <T>(v: ArtVersion, l: readonly [T, T, T, T]): T => l[VERS.indexOf(v)];
const ver = (id: string, v: ArtVersion): string => `ganzo_${id}_${v.toLowerCase()}`;
/** 爆氣加成只給輕、中、重版 */
const base = (id: string, v: ArtVersion): Pick<MoveDef, 'id' | 'art' | 'cost' | 'fury'> => ({ id: ver(id, v), art: { id, ver: v }, cost: v === 'EX' ? EX_COST : undefined, ...(v !== 'EX' && { fury: true }) });
const even = (total: number, n: number): number[] => split(total, Array<number>(n).fill(1));

/** S1 熔鐵狂輪：九步轉一圈，每圈一段；圈數與 ganzo6.py 的 S1 格數相同 */
export const GANZO_S1 = { turn: 9, hits: { L: 3, M: 5, H: 7, EX: 10 } } as const;
const s1 = (v: ArtVersion): MoveDef => {
  const n = GANZO_S1.hits[v], T = GANZO_S1.turn, startup = at(v, [14, 16, 18, 12]), dmg = even(at(v, [90, 125, 160, 210]), n);
  return special({
    ...base('s1', v), name: `${LABEL[v]}熔鐵狂輪`, en: 'Molten Maelstrom', command: '6+P 連按', startup, active: n * T, recovery: at(v, [20, 23, 32, 22]), hitstun: 27, ...thrown(ver('s1', v), 128, 'spin'), limb: ARM.stand,
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * T, (i + 1) * T, d, last ? 18 : 0, { stop: last ? 9 : 2, stand: !last }); }),
    ...(v === 'EX' && { motion: { from: startup, to: startup + n * T, dx: 56 }, near: 58 }), quench: { reach: 120, once: true }, note: `${n} 段，抵消一顆飛行物${v === 'EX' ? '，緩慢前進' : ''}`,
  });
};
/** S2 泰山震落：命中後再按 K 彈起，最多 1／2／3／4 次。每一次是一組下壓、落地與彈起的招式，沿用同一次出招 */
export const GANZO_S2 = { L: 1, M: 2, H: 3, EX: 4 } as const;
const s2 = (v: ArtVersion): MoveDef[] => {
  const n = GANZO_S2[v], dmg = even(at(v, [100, 145, 185, 235]), n), id = (i: number): string => ver('s2', v) + (i ? `_${i + 1}` : ''), b = base('s2', v), name = `${LABEL[v]}泰山震落`;
  return dmg.flatMap((d, i) => {
    const next = i < n - 1 ? { stomp: { ticks: 20, up: `${id(i)}_up` } } : {}, startup = i ? 4 : at(v, [8, 9, 10, 7]);
    return [
      special({ ...b, id: id(i), name, en: 'Mount Tai Quake', command: '空中 2+K', stance: 'air', anim: 'ganzo_s2', startup, active: 60, recovery: 1, guard: 'overhead', hitstun: i === n - 1 ? 27 : 38, blockstun: 18, hitstop: 10, box: [-26, -52, 64, 58], hits: [seg(1, 60, d, i === n - 1 ? 14 : 2)], leap: { at: startup + 1, vx: 0, vy: 9, straight: true }, landTo: `${id(i)}_land`, minHeight: 14, ...next, note: `中段，須站防${n > 1 ? `，命中再按 K 彈起，最多 ${n} 次` : ''}` }),
      special({ ...b, id: `${id(i)}_land`, name, command: '', anim: 'ganzo_s2_land', startup: 0, active: 0, recovery: at(v, [20, 22, 24, 20]), box: null, hits: [], ...next, note: '' }),
      ...(i < n - 1 ? [special({ ...b, id: `${id(i)}_up`, name, command: '', stance: 'air', anim: 'ganzo_s2_up', startup: 0, active: 0, recovery: 30, box: null, hits: [], leap: { at: 1, vx: 0, vy: -4.9 }, steer: 1.7, fallTo: id(i + 1), note: '' })] : []),
    ];
  });
};
/** S3 煉獄吐息：射程為畫面寬度的 25／35／45／55% */
export const GANZO_BREATH = { L: VIEW_W * 0.25, M: VIEW_W * 0.35, H: VIEW_W * 0.45, EX: VIEW_W * 0.55 } as const;
const s3 = (v: ArtVersion): MoveDef => {
  const n = at(v, [2, 3, 5, 7]), step = at(v, [8, 7, 6, 6]), reach = GANZO_BREATH[v], dmg = even(at(v, [80, 115, 155, 200]), n);
  return special({
    ...base('s3', v), name: `${LABEL[v]}煉獄吐息`, en: 'Purgatory Breath', command: '214+P', anim: 'ganzo_s3', startup: at(v, [15, 18, 21, 14]), active: n * step, recovery: at(v, [22, 25, 30, 24]), box: [14, -142, reach - 14, 98], limb: [8, -134, 34, 40],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * step, (i + 1) * step, d, last ? 15 : 0, { wide: true, stop: last ? 7 : 2, stand: !last, ...(last && v === 'EX' && { knockdown: true, launch: [2.4, -3.2] as const }) }); }), quench: { reach }, note: `射程為畫面 ${Math.round((reach / VIEW_W) * 100)}%，抵消普通飛行物`,
  });
};
/** S4 鍛影分身：煙霧中短暫無敵，現身仍有起手。輕版只移動，不帶傷害 */
const S4_OUT = { startup: 20, ghost: { from: 10, to: 20 } } as const;
const s4 = (v: ArtVersion): MoveDef => special({
  ...base('s4', v), name: `${LABEL[v]}鍛影分身`, en: 'Forged Phantom', command: '63214+K', anim: 'ganzo_s4', ...S4_OUT, active: 0, recovery: 0, box: null, hits: [],
  warp: { side: v === 'H' ? 'back' : 'front', gap: at(v, [84, 62, 66, 62]), move: ver('s4', v) + '_in', ...(v === 'H' && { instead: ver('s4', v) + '_face' }) }, note: at(v, ['假動作，沒有傷害', '正面現身腹撞', '背後現身橫擊', '前後分身夾擊']),
});
const front = (id: string, v: ArtVersion, damage: number): MoveDef => special({
  ...base('s4', v), id, name: `${LABEL[v]}鍛影分身`, command: '', anim: 'ganzo_s4_front', startup: 11, active: 8, recovery: 24, hitstop: 10, box: [4, -112, 62, 78], limb: [8, -104, 40, 56], motion: { from: 6, to: 19, dx: 36 }, near: 34, note: '',
  hits: v === 'EX' ? [seg(1, 4, damage - 93, 0, { stop: 6, stand: true, tip: [58, -80] }), seg(5, 8, 93, 16, { wide: true, box: [4, -120, 132, 100], stop: 11, knockdown: true, launch: [2.2, -3.8] })] : [seg(1, 8, damage, 15, { tip: [58, -80] })],
});
const S4_IN: MoveDef[] = [
  special({ ...base('s4', 'L'), id: 'ganzo_s4_l_in', name: '輕鍛影分身', command: '', anim: 'ganzo_s4_feint', startup: 0, active: 0, recovery: 14, box: null, hits: [], note: '' }), front('ganzo_s4_m_in', 'M', 100),
  special({ ...base('s4', 'H'), id: 'ganzo_s4_h_in', name: '重鍛影分身', command: '', anim: 'ganzo_s4_back', startup: 15, active: 6, recovery: 30, hitstun: 30, hitstop: 12, ...head('ganzo_s4_back'), limb: ARM.stand, hits: [seg(1, 6, 135, 16, { ...shaft('s4'), knockdown: true, launch: [2, -3.4] })], note: '' }),
  front('ganzo_s4_h_face', 'H', 135), front('ganzo_s4_ex_in', 'EX', 185),
];
/** S5 爆爐重摔：地面指令投；抓取範圍以雙方中心計算，普通投為 76 */
export const GANZO_GRAB_REACH = { L: 64, M: 72, H: 82, EX: 92 } as const;
const s5 = (v: ArtVersion): MoveDef => special({ ...base('s5', v), name: `${LABEL[v]}爆爐重摔`, en: 'Furnace Breaker', command: '236+K', anim: 'ganzo_s5', startup: at(v, [8, 9, 10, 7]), active: 4, recovery: 36, box: null, hits: [], limb: [14, -116, 54, 26], airGrab: { reach: GANZO_GRAB_REACH[v], height: 20, hold: ver('s5', v) + '_hold', stand: true }, note: '不可防，可跳避，抓空有硬直' });
/** 動作格 0～8 為 S5_GRAB、9～17 為 S5_SLAM。守方的離地高度讓胸口對準手掌 */
const GRAB_TRACK: RushSpec['track'] = [
  [0, 3, 0, 'recoil', 64, 0], [5, 4, 0, 'recoil', 46, 12], [10, 5, 0, 'mid-07', 36, 42], [15, 6, 0, 'mid-07', 38, 56], [20, 7, 0, 'mid-08', 32, 112], [26, 8, 0, 'mid-08', 32, 118], [32, 9, 0, 'mid-08', 22, 122], [37, 11, 0, 'mid-08', 25, 108], [41, 12, 0, 'mid-08', 24, 112],
  [45, 13, 0, 'fall', 50, 62], [48, 14, 0, 'fall', 55, 12], [51, 16, 0, 'down', 52, 0], [64, 17, 0, 'down', 52, 0],
];
const s5hold = (v: ArtVersion): MoveDef => {
  const total = at(v, [140, 165, 190, 240]), ex = v === 'EX';
  return special({ ...base('s5', v), id: ver('s5', v) + '_hold', name: `${LABEL[v]}爆爐重摔`, command: '', anim: 'ganzo_s5_hold', cost: 0, startup: 0, active: 0, recovery: 84, box: null, hits: [], hitstop: 0, rush: { track: GRAB_TRACK, beats: ex ? [51, 62] : [51], damage: ex ? [165, 75] : [total], free: ex ? 64 : 54 }, note: '' });
};
/** S6 鎖鏈破城鎚：最遠為畫面寬度的 30／45／65／65%；鎚頭降到站、蹲都打得到的高度 */
export const GANZO_THROW = { L: VIEW_W * 0.3, M: VIEW_W * 0.45, H: VIEW_W * 0.65, EX: VIEW_W * 0.65 } as const;
const s6 = (v: ArtVersion): MoveDef => {
  const ex = v === 'EX', kd = { knockdown: true, launch: [1.8, -3.8] } as const;
  return special({
    ...base('s6', v), name: `${LABEL[v]}鎖鏈破城鎚`, en: 'Chain Siege Hammer', command: '236+P', anim: ex ? 'ganzo_s6_ex' : 'ganzo_s6', startup: at(v, [14, 17, 20, 14]), active: at(v, [9, 12, 15, 37]), recovery: at(v, [22, 31, 38, 12]), hitstun: 30, hitstop: 11, ...thrown(ex ? 'ganzo_s6_ex' : 'ganzo_s6', GANZO_THROW[v], 'fly', -74), limb: ARM.stand,
    hits: ex ? [seg(1, 15, 100, 0, { stand: true, stop: 8 }), seg(16, 37, 100, 10, kd)] : [seg(1, at(v, [9, 12, 15, 0]), at(v, [90, 120, 155, 0]), at(v, [8, 20, 12, 0]), v === 'H' ? kd : {})], note: at(v, ['近距，收得快', '中距，擊退', '遠距，擊倒', '去回各一段，擊倒']),
  });
};
/** CH 熔爐爆氣：按住 72 步完成，不耗氣；冷卻由啟動時起算。EX 與超必殺不加成 */
export const GANZO_SURGE = { ticks: 480, cool: 900, rate: 1.15, early: true, chip: 1.2, chain: 1.1, armor: true } as const, CHANT = 72;
const ch = special({ id: 'ganzo_ch', name: '熔爐爆氣', en: 'Furnace Overdrive', command: '22+P（按住）', startup: CHANT, active: 0, recovery: 12, box: null, hits: [], focus: CHANT, focusEnd: 12, surge: true, art: { id: 'ch', ver: 'L' }, note: '8 秒內普通技與一般必殺 1.15 倍，鎖鏈更長，重攻擊起手可扛一擊' });
/** 精準彈刀：與其他兵器角色相同，6 步有效；落空自己硬直 24 步 */
export const GANZO_PARRY = { startup: 3, active: 6, miss: 24, stun: 20 } as const;
const parry = special({ id: 'ganzo_parry', name: '精準彈刀', en: 'Blade Parry', command: '6+LP+MP', startup: GANZO_PARRY.startup, active: GANZO_PARRY.active, recovery: GANZO_PARRY.miss, box: null, hits: [seg(1, GANZO_PARRY.active, 0, 0)], needs: 'hammer', deflect: { stun: GANZO_PARRY.stun, win: 'ganzo_parry_ok' }, art: { id: 'parry', ver: 'M' }, note: '只接普通刀刃斬擊' });
/** 由武器互動接續的動作 */
const reaction = (id: string, name: string, recovery: number, o: Partial<MoveDef> = {}): MoveDef => special({ id, name, command: '', startup: 0, active: 0, recovery, box: null, hits: [], react: true, note: '', ...o });

// ── 超必殺 ──
/** SP1：六圈、轟出、爆炸，共 8 段 290；開場停頓 20 步＋動作 134 步。前 60 個有效步與 ganzo6.py 的六圈相同 */
const SP1_TURN = 10;
const sp1 = special({
  id: 'ganzo_sp1', name: '炎獄霸王鎚', en: 'Inferno Overlord Hammer', command: '236236+P', kind: 'super', startup: 14, active: 88, recovery: 32, cost: 100, hitstun: 38, blockstun: 22, hitstop: 5, freeze: { at: 0, ticks: 20 },
  ...thrown('ganzo_sp1', 250, 'blaze'), limb: ARM.stand,
  hits: [
    ...Array.from({ length: 6 }, (_, i) => seg(1 + i * SP1_TURN, (i + 1) * SP1_TURN, 25, 0, { stop: 3, stand: true })),
    seg(61, 74, 80, 0, { stop: 9, stand: true }), seg(75, 88, 60, 24, { wide: true, box: [10, -170, 268, 170], stop: 15, knockdown: true, launch: [3, -4.8] }),
  ], note: '六圈接轟擊與爆炸，擊倒',
});
/** SP2：鎖鏈首擊命中才鎖定，落空或被擋直接收招。連同首擊共 11 段 480 */
const sp2 = special({
  id: 'ganzo_sp2', name: '天崩熔界', en: 'Heavenfall Crucible', command: '214214+P', kind: 'super', startup: 11, active: 11, recovery: 42, cost: 300, hitstun: 30, blockstun: 20, hitstop: 9, freeze: { at: 0, ticks: 24 },
  ...thrown('ganzo_sp2', 236, 'fly', -80), limb: ARM.stand, hits: [seg(1, 11, 40, 8)], lockTo: 'ganzo_sp2_rush', note: '鎖鏈首擊命中才鎖定',
});
/** 動作格 0～4 為 SP2_A 拉回、5～13 為 SP2_B 連鎚、14～22 為 SP2_C 追擊與震落、23～24 為腹撞 */
const SP2_RUSH: RushSpec = {
  track: [
    [0, 0, 0, 'recoil', 78, 0], [6, 1, 0, 'recoil', 78, 0], [12, 2, 0, 'recoil', 76, 0], [18, 3, 0, 'recoil', 74, 0], [24, 4, 0, 'recoil', 72, 0], [29, 23, 0, 'recoil', 64, 0], [34, 24, 0, 'recoil', 56, 0],
    [44, 5, 0, 'recoil', 62, 0], [48, 7, 0, 'recoil', 62, 0], [55, 8, 0, 'recoil', 62, 0], [59, 6, 0, 'recoil', 62, 0], [66, 9, 0, 'recoil', 62, 0], [70, 10, 0, 'recoil', 62, 0], [77, 11, 0, 'recoil', 62, 0], [81, 8, 0, 'recoil', 62, 0], [88, 12, 0, 'recoil', 62, 0], [92, 13, 0, 'recoil', 62, 0],
    [102, 11, 0, 'recoil', 58, 0], [106, 6, 0, 'mid-07', 58, 8], [114, 14, 0, 'fall', 56, 40], [120, 15, 12, 'mid-08', 54, 74], [128, 16, 36, 'fall', 52, 46], [136, 17, 50, 'mid-08', 50, 78], [144, 18, 52, 'fall', 50, 40], [151, 19, 38, 'mid-08', 50, 62], [158, 20, 10, 'mid-07', 56, 8], [164, 21, 0, 'down', 56, 0], [178, 22, 0, 'down', 56, 0],
  ],
  beats: [35, 49, 60, 71, 82, 93, 107, 137, 160, 176], damage: [50, 25, 25, 25, 25, 25, 45, 60, 110, 50], free: 182, vary: true, reel: 27,
};
/** 演出中各種特效出現的步數 */
export const GANZO_RUSH_FX = { reel: 27, belly: 35, smash: [49, 60, 71, 82, 93], rise: 107, chase: 137, slam: 160, lava: 176 } as const;
const rush = special({ id: 'ganzo_sp2_rush', name: sp2.name, en: sp2.en, command: sp2.command, kind: 'super', startup: 0, active: 0, recovery: 208, cost: 0, box: null, hits: [], hitstop: 0, rush: SP2_RUSH, note: '' });

const LIST: MoveDef[] = [
  ...(['stand', 'crouch', 'air'] as const).flatMap((s) => BUTTONS.map((b) => normal(s, b))), BELLY, SPLIT, REAP, STOMP,
  ...VERS.flatMap((v) => [s1(v), ...s2(v), s3(v), s4(v), s5(v), s5hold(v), s6(v)]), ...S4_IN, ch, parry,
  reaction('ganzo_parry_ok', '精準彈刀', 9, { anim: 'ganzo_parry_ok' }), reaction('ganzo_recoil', '反彈', 48), reaction('ganzo_clash', '兵器相交', GANZO_WEAPON.clash.ticks), sp1, sp2, rush,
];
const row = (pre: string): Record<B6, string> => Object.fromEntries(BUTTONS.map((b) => [b, pre + b])) as Record<B6, string>;
const table = (id: string): Partial<Record<ArtVersion, string>> => Object.fromEntries(VERS.map((v) => [v, ver(id, v)]));
const only = (id: string): Partial<Record<ArtVersion, string>> => ({ L: id, M: id, H: id });

/** 依比對順序排列：完整超必殺、空中專用、特殊技、彈刀、爆氣 */
export const GANZO_ARTS: readonly ArtDef[] = [
  { id: 'sp1', motion: [2, 3, 6, 2, 3, 6], key: 'P', shortcut: Btn.SP, super: true, ground: only('ganzo_sp1') },
  { id: 'sp2', motion: [2, 1, 4, 2, 1, 4], key: 'P', shortcut: Btn.SP, quick: 'K', super: true, ground: only('ganzo_sp2') },
  { id: 's2', motion: [2], key: 'K', shortcut: Btn.S2, ground: {}, air: table('s2') },
  { id: 's4', motion: HCB, key: 'K', shortcut: Btn.S4, ground: table('s4') },
  { id: 's6', motion: QCF, key: 'P', shortcut: Btn.S6, ground: table('s6') },
  { id: 's5', motion: QCF, key: 'K', shortcut: Btn.S5, ground: table('s5') },
  { id: 's3', motion: QCB, key: 'P', shortcut: Btn.S3, ground: table('s3') },
  { id: 's1', motion: [6], key: 'P', shortcut: Btn.S1, taps: { n: 3, ticks: 18 }, ground: table('s1') },
  { id: 'parry', motion: [6], key: 'P', shortcut: 0, duo: ['LP', 'MP'], ground: only('ganzo_parry') },
  { id: 'ch', motion: DOWN2, key: 'P', shortcut: Btn.CH, ground: only('ganzo_ch') },
];
const CANCELS: Record<string, CancelRule> = {
  '5LP': { normals: ['5MP', '5HP'], specials: true }, '5LK': { normals: ['5MK'], specials: true }, '2LP': { normals: ['2MP'], specials: true }, '2LK': { normals: ['2MK'], specials: true },
  ...Object.fromEntries(['5MP', '5MK', '5HP', '5HK', '2MP', '2MK', 'ganzo_belly', 'ganzo_stomp'].map((id) => [id, { normals: [], specials: true }])),
};

export const GANZO: CharDef = {
  // 步速為標準角色（KENJI、VICTOR 的 1.55）的 75%；跳高 90%（初速的平方），落速 135%
  id: 'ganzo', name: 'GANZO', style: '岩藏・鎖鏈重鎚', walkF: 1.16, walkB: 0.9, dashRate: 0.85, spring: 0.95, fall: 1.35, sturdy: 0.7, layout: 'sixKey', hp: 1200, lenient: true,
  normals: { stand: row('5'), crouch: row('2'), air: row('j') },
  // 電腦、訓練假人與一般說明使用的代表指令；實際辨識一律走 arts
  specials: [{ move: 'ganzo_s6_m', motion: QCF, button: 'MP' }, { move: 'ganzo_s3_m', motion: QCB, button: 'MP' }, { move: 'ganzo_s5_h', motion: QCF, button: 'HK' }],
  supers: [{ move: 'ganzo_sp1', motion: [2, 3, 6, 2, 3, 6], button: 'HP' }, { move: 'ganzo_sp2', motion: [2, 1, 4, 2, 1, 4], button: 'HP' }],
  moves: Object.fromEntries(LIST.map((m) => [m.id, m])),
  commands: [{ stance: 'stand', dirs: [6], button: 'MP', move: 'ganzo_belly' }, { stance: 'stand', dirs: [6], button: 'HP', move: 'ganzo_split' }, { stance: 'stand', dirs: [4], button: 'MP', move: 'ganzo_reap' }, { stance: 'stand', dirs: [6], button: 'MK', move: 'ganzo_stomp' }],
  // 舊招式編號仍可查到對應的新招；舊招本身已不存在，不會同時生效
  alias: { ganzo_special1: 'ganzo_s6_m', ganzo_special2: 'ganzo_s3_m', ganzo_special3: 'ganzo_s5_h', ganzo_super: 'ganzo_sp1' },
  arts: GANZO_ARTS, cancels: CANCELS, cancelWindow: 9, comboMin: 0.3, overload: true, weapon: GANZO_WEAPON, surge: GANZO_SURGE, wallJump: { stick: 8, vx: 2.7, vy: -4.8 },
};
