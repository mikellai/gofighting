import { bladeBounds } from '../core/weapon';
import { Btn, type ArtDef, type ArtVersion, type AttackButton, type BirdDef, type Blade, type BladeTrack, type CancelRule, type CharDef, type GuardClass, type HitSegment, type MoveDef, type Rect, type RushSpec, type Stance, type WeaponDef } from '../core/types';
import { AKANE_BLADES, AKANE_BUTT, AKANE_PERCH, AKANE_WRISTS, BIRD_POINTS } from './akaneblades';
import { split } from './kenji';

/**
 * AKANE（赤潮薙刀術）：六鍵長兵器角色，與飛鷹朱羽並肩作戰。拳為薙刀、腳為踢擊與長柄；薙刀沿用 NAGI 的刀刃判定。
 * 朱羽可離手突擊、抓住 AKANE 飛行，並參與兩招超必殺；牠沒有回到身邊之前不能再接令。行為在 core/bird.ts。
 * 可調數值都在這個檔案；刀刃、手腕與鳥爪座標在 akaneblades.ts，動畫對應見 tools/art/painted/akane6.py，步數改動時要同步調整那裡的 SEQ。
 */
const QCF = [2, 3, 6], QCB = [2, 1, 4], DP = [6, 2, 3], DOWN2 = [2, 5, 2];
const seg = (from: number, to: number, damage: number, push: number, o: Partial<HitSegment> = {}): HitSegment => ({ from, to, damage, push, knockdown: false, ...o });

// ── 刀刃 ──
/** 輕斬沿用原本的圖，刀刃由圖上量得 */
const POKE: Blade = [78, -100, 103, -114], POKE_LOW: Blade = [66, -24, 98, -17];
const poke = (b: Blade): BladeTrack => ({ s: [], a: [b], r: [] });
const RADIUS = 2.1;
export const AKANE_WEAPON: WeaponDef = {
  tracks: { ...AKANE_BLADES, '5LP': poke(POKE), '2LP': poke(POKE_LOW), jLP: poke(POKE) }, radius: RADIUS,
  clash: { move: 'akane_clash', ticks: 16, stop: 6, push: 16 }, recoil: { move: 'akane_recoil', extra: 8 },
};
const blade = (track: string): Pick<MoveDef, 'blade' | 'box'> => ({ blade: track, box: bladeBounds(AKANE_WEAPON.tracks[track].a, RADIUS) });
/** 柄身的局部攻擊框：刀根在身前很遠，貼身的對手，以及刀身被遮住的那幾步由它補上。前緣都不超過刀根 */
const SHAFT = {
  '5LP': [14, -112, 64, 32], '2LP': [14, -62, 52, 48], jLP: [10, -112, 68, 36], '5MP': [14, -106, 48, 34], '2MP': [14, -72, 44, 40], jMP: [8, -104, 58, 40], '5HP': [12, -128, 54, 82], '2HP': [14, -84, 50, 70], jHP: [6, -112, 54, 64],
  thrust: [14, -104, 50, 34], fell: [14, -120, 44, 84], recant: [14, -92, 36, 54], s1: [14, -100, 58, 48], s2: [10, -124, 36, 100], s4: [14, -98, 40, 72], s5a: [10, -80, 54, 44], sp: [14, -110, 52, 76],
} satisfies Record<string, Rect>;
const shaft = (k: keyof typeof SHAFT): { box: Rect } => ({ box: SHAFT[k] });

// ── 普通技 ──
type B6 = AttackButton;
export const AKANE_DAMAGE: Readonly<Record<B6, number>> = { LP: 35, MP: 70, HP: 135, LK: 30, MK: 60, HK: 90 };
/** 薙刀三種姿勢共用：[起手, 有效, 收招, 命中硬直, 防禦硬直, 推力, 停頓] */
const SLASH = { LP: [4, 3, 8, 14, 9, 6, 5], MP: [8, 4, 13, 21, 12, 8, 6], HP: [16, 6, 24, 30, 17, 13, 9] } as const;
/** 腳技：[起手, 有效, 收招, 命中硬直, 防禦硬直, 推力, 框, 前端]。輕、重腳沿用原本以長柄出招的圖 */
type Kick = readonly [number, number, number, number, number, number, Rect, readonly [number, number]];
const KICK: Readonly<Record<Stance, Readonly<Record<'LK' | 'MK' | 'HK', Kick>>>> = {
  stand: { LK: [4, 3, 8, 13, 8, 5, [14, -106, 76, 30], [90, -96]], MK: [8, 4, 13, 20, 12, 8, [8, -82, 42, 42], [47, -62]], HK: [16, 6, 24, 27, 15, 13, [14, -112, 98, 34], [112, -98]] },
  crouch: { LK: [4, 3, 8, 13, 8, 5, [14, -36, 66, 34], [80, -16]], MK: [8, 4, 13, 20, 12, 7, [10, -30, 66, 28], [75, -14]], HK: [16, 6, 24, 24, 14, 10, [14, -38, 82, 36], [96, -16]] },
  air: { LK: [4, 6, 8, 14, 9, 5, [8, -62, 74, 56], [84, -22]], MK: [8, 6, 13, 20, 11, 7, [4, -84, 54, 44], [55, -70]], HK: [14, 7, 20, 24, 14, 8, [8, -62, 78, 58], [86, -18]] },
};
const BUTTONS: readonly B6[] = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];
const NAME: Readonly<Record<Stance, Readonly<Record<B6, string>>>> = {
  stand: { LP: '輕刺', MP: '中段刺斬', HP: '旋身重斬', LK: '柄尾點擊', MK: '前踢', HK: '長柄重擊' },
  crouch: { LP: '低位輕刺', MP: '低位刺斬', HP: '低位掃斬', LK: '低位點擊', MK: '低位伸踢', HK: '掃堂' },
  air: { LP: '空中輕刺', MP: '空中刺斬', HP: '空中落斬', LK: '空中點擊', MK: '空中踢', HK: '空中重擊' },
};
const POSE: Readonly<Record<Stance, readonly [string, string]>> = { stand: ['5', ''], crouch: ['2', '2+'], air: ['j', '空中 '] };
/** 握薙刀的手臂：出招與收招前半可被打到；刀身與長柄不是受擊框 */
const ARM: Readonly<Record<Stance, Rect>> = { stand: [12, -106, 30, 28], crouch: [12, -66, 30, 26], air: [8, -98, 30, 28] };
/** 站重斬是垂直下劈，刀身伸不遠：揮刀前踏進一步，讓它比站中斬略長；貼身時不再往前 */
const STEP_IN = { motion: { from: 5, to: 16, dx: 28 }, near: 40 } as const;
function normal(stance: Stance, b: B6): MoveDef {
  const [pre, cmd] = POSE[stance], id = pre + b, high: GuardClass = stance === 'air' ? 'overhead' : 'mid';
  const base = { id, name: NAME[stance][b], command: cmd + b, kind: 'normal', stance } as const;
  if (b === 'LP' || b === 'MP' || b === 'HP') {
    const [startup, active, recovery, hitstun, blockstun, push, hitstop] = SLASH[b];
    return { ...base, startup, active, recovery, guard: high, hitstun, blockstun, hitstop, ...blade(id), hits: [seg(1, active, AKANE_DAMAGE[b], push, shaft(id as '5LP'))], limb: ARM[stance], fury: true, ...(b === 'HP' && { heavy: true }), ...(id === '5HP' && STEP_IN), note: high === 'overhead' ? (b === 'HP' ? '中段，被防彈開' : '中段，須站防') : b === 'HP' ? '被防彈開' : '' };
  }
  const [startup, active, recovery, hitstun, blockstun, push, box, tip] = KICK[stance][b], kd = stance === 'crouch' && b === 'HK', guard: GuardClass = stance === 'crouch' ? 'low' : high;
  return { ...base, startup, active, recovery, guard, hitstun, blockstun, hitstop: { L: 4, M: 6, H: 8 }[b[0] as 'L' | 'M' | 'H'], box, hits: [seg(1, active, AKANE_DAMAGE[b], push, { knockdown: kd, tip })], limb: b === 'MK' ? [box[0], box[1] + 6, box[2] - 10, Math.min(30, box[3] - 8)] : ARM[stance], note: guard === 'low' ? (kd ? '低段擊倒' : '低段，須蹲防') : guard === 'overhead' ? '中段，須站防' : '' };
}

// ── 方向普通技 ──
const command = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard'> & { guard?: GuardClass }): MoveDef => ({ kind: 'normal', stance: 'stand', guard: 'mid', limb: ARM.stand, ...m });
const THRUST = command({ id: 'akane_thrust', name: '長刺', command: '6+MP', startup: 11, active: 5, recovery: 18, hitstun: 24, blockstun: 13, hitstop: 7, ...blade('akane_thrust'), hits: [seg(1, 5, 85, 9, shaft('thrust'))], motion: { from: 3, to: 12, dx: 24 }, near: 44, fury: true, note: '踏步直刺，距離最長' });
const FELL = command({ id: 'akane_fell', name: '落斬', command: '6+HP', startup: 22, active: 6, recovery: 28, guard: 'overhead', hitstun: 32, blockstun: 18, hitstop: 10, ...blade('akane_fell'), hits: [seg(1, 6, 145, 14, shaft('fell'))], motion: { from: 6, to: 21, dx: 20 }, near: 40, heavy: true, fury: true, note: '中段，須站防，被防彈開' });
const RECANT = command({ id: 'akane_recant', name: '反斬', command: '4+MP', startup: 13, active: 5, recovery: 18, hitstun: 24, blockstun: 13, hitstop: 7, ...blade('akane_recant'), hits: [seg(1, 5, 80, 9, shaft('recant'))], motion: { from: 2, to: 10, dx: -18 }, fury: true, note: '先退再斬' });
/** 柄擊：只有柄尾有判定，刀身在身後 */
const BUTT = command({ id: 'akane_butt', name: '柄擊', command: '4+MK', startup: 9, active: 4, recovery: 14, hitstun: 22, blockstun: 13, hitstop: 7, box: [16, AKANE_BUTT[1] - 16, Math.round(AKANE_BUTT[0]) - 14, 32], limb: [14, -106, 40, 26], hits: [seg(1, 4, 65, 8, { tip: [AKANE_BUTT[0], AKANE_BUTT[1]] })], note: '柄尾，無刀刃' });

// ── 指令技 ──
const special = (m: Omit<MoveDef, 'kind' | 'stance' | 'guard' | 'hitstun' | 'blockstun' | 'hitstop'> & Partial<MoveDef>): MoveDef =>
  ({ kind: 'special', stance: 'stand', guard: 'mid', hitstun: 24, blockstun: 14, hitstop: 8, ...m });
const EX_COST = 50;
const VERS: readonly ArtVersion[] = ['L', 'M', 'H', 'EX'];
const LABEL: Readonly<Record<ArtVersion, string>> = { L: '輕', M: '中', H: '重', EX: 'EX ' };
const at = <T>(v: ArtVersion, l: readonly [T, T, T, T]): T => l[VERS.indexOf(v)];
const ver = (id: string, v: ArtVersion): string => `akane_${id}_${v.toLowerCase()}`;
const base = (id: string, v: ArtVersion): Pick<MoveDef, 'id' | 'art' | 'cost'> => ({ id: ver(id, v), art: { id, ver: v }, cost: v === 'EX' ? EX_COST : undefined });
const even = (total: number, n: number): number[] => split(total, Array<number>(n).fill(1));

/** S1 赤帆疾突：貼地突刺，距離隨強度增加；被防後收招長，可被反擊 */
const s1 = (v: ArtVersion): MoveDef => {
  const n = at(v, [1, 1, 2, 3]), active = at(v, [8, 9, 12, 15]), step = active / n, startup = at(v, [10, 11, 12, 9]), dmg = even(at(v, [75, 100, 125, 160]), n);
  return special({
    ...base('s1', v), name: `${LABEL[v]}赤帆疾突`, en: 'Crimson Sail Lunge', command: '236+P', anim: 'akane_s1', startup, active, recovery: at(v, [20, 22, 24, 22]), ...blade('akane_s1'), limb: [12, -92, 34, 30],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * step, (i + 1) * step, d, last ? 10 : 1, { ...shaft('s1'), stop: last ? 8 : 4, stand: !last, ...(last && v === 'EX' && { knockdown: true, launch: [2.2, -3.2] as const }) }); }),
    motion: { from: 4, to: startup + active, dx: at(v, [50, 76, 102, 118]) }, near: 56, note: `貼地突刺${v === 'EX' ? '，擊倒' : ''}`,
  });
};
/** S2 飛燕昇斬：EX 第 1～4 步無敵；落空有落地硬直 */
export const AKANE_S2_FALL = { L: 14, M: 15, H: 17, EX: 17 } as const, AKANE_S2_LAND = { L: 15, M: 17, H: 19, EX: 18 } as const;
const s2 = (v: ArtVersion): MoveDef => {
  const n = at(v, [1, 2, 2, 3]), active = at(v, [6, 8, 10, 12]), step = active / n, startup = 6, dmg = even(at(v, [85, 110, 140, 175]), n);
  return special({
    ...base('s2', v), name: `${LABEL[v]}飛燕昇斬`, en: 'Swallow Ascent', command: '623+P', anim: 'akane_s2', startup, active, recovery: AKANE_S2_FALL[v] + AKANE_S2_LAND[v], blockstun: 16, ...blade('akane_s2'), limb: [6, -128, 32, 50],
    hits: dmg.map((d, i) => { const last = i === n - 1; return seg(1 + i * step, (i + 1) * step, d, last ? 10 : 1, { ...shaft('s2'), stop: last ? 9 : 4, knockdown: true, launch: last ? [1.6, -4.8] : [0.2, at(v, [-4.4, -4.4, -5.4, -6.2])] }); }),
    motion: { from: 2, to: 11, dx: at(v, [20, 30, 36, 40]) }, near: 44, lift: { from: startup - 1, to: startup + active + AKANE_S2_FALL[v], height: at(v, [32, 44, 58, 64]) }, invuln: v === 'EX' ? 4 : undefined, note: v === 'EX' ? '起手無敵' : '對空',
  });
};
/** S3 朱羽召喚：第 startup 步離手，之後雙方各自行動。落點在發令時鎖定；各段由朱羽打出 */
const s3 = (v: ArtVersion): MoveDef => {
  const dmg = even(at(v, [60, 80, 100, 145]), at(v, [1, 1, 2, 3]));
  return special({
    ...base('s3', v), name: `${LABEL[v]}朱羽召喚`, en: 'Vermilion Call', command: '214+P', anim: 'akane_s3', startup: 14, active: 3, recovery: at(v, [13, 13, 14, 10]), hitstun: at(v, [26, 26, 27, 30]), blockstun: 15, hitstop: 6, box: null, needs: 'bird', escort: 'send',
    hits: dmg.map((d, i) => { const last = i === dmg.length - 1; return seg(1, 3, d, last ? 8 : 1, { stop: last ? 6 : 3, ...(last && v === 'EX' && { launch: [1.4, -4.2] as const }) }); }), note: at(v, ['近距陡降', '中距斜衝', '遠距滑翔', '迴旋連擊，擊倒']),
  });
};
/** S4 旋羽返：斬擊本身有傷害，同時彈回一顆普通飛行物 */
const s4 = (v: ArtVersion): MoveDef => {
  const active = at(v, [5, 7, 10, 14]);
  return special({
    ...base('s4', v), name: `${LABEL[v]}旋羽返`, en: 'Feather Riposte', command: '214+K', anim: 'akane_s4', startup: 5, active, recovery: at(v, [20, 21, 22, 18]), ...blade('akane_s4'), limb: ARM.stand,
    hits: [seg(1, active, at(v, [45, 60, 80, 110]), 11, shaft('s4'))], reflect: 66, rate: at(v, [1, 1.05, 1.1, 1.25]), note: '反彈普通飛行物，近身有傷害',
  });
};
/** S5 翔空：朱羽抓住手腕起飛；height 為起飛後的高度、top 為最高，再高朱羽會被生命條遮住。飛行中不能防禦，落地前不能再飛 */
export const AKANE_FLIGHT = { L: 72, M: 90, H: 108, EX: 150, height: 42, top: 84 } as const;
const s5 = (v: ArtVersion): MoveDef => special({ ...base('s5', v), name: `${LABEL[v]}翔空`, en: 'Skyward Wing', command: '236+K', anim: 'akane_s5', startup: 20, active: 0, recovery: 0, box: null, hits: [], needs: 'bird', takeoff: { from: 15, height: AKANE_FLIGHT.height, move: 'akane_fly', ticks: AKANE_FLIGHT[v] }, note: `飛行 ${(AKANE_FLIGHT[v] / 60).toFixed(1)} 秒` });
const STR = ['L', 'M', 'H'] as const, trio = (id: string): Record<string, string> => Object.fromEntries(STR.map((v) => [v, ver(id, v)]));
/** 一輪飛行動畫的步數 */
export const AKANE_FLAP = 45;
const fly = special({ id: 'akane_fly', name: '翔空', command: '', stance: 'air', startup: 0, active: 0, recovery: AKANE_FLAP, box: null, hits: [], fly: { speed: 3, low: -22, high: -AKANE_FLIGHT.top, punch: trio('s5_a'), drop: trio('s5_b'), kick: trio('s5_c') }, note: '' });
/** 空中分支沒有固定時間，落地才結束；有效期留得夠長 */
const FALL = 90;
const air = (m: Parameters<typeof special>[0]): MoveDef => special({ stance: 'air', ...m });
/** S5-A：向前下方 65／45／30 度俯衝 */
const s5a = (v: (typeof STR)[number]): MoveDef => { const i = STR.indexOf(v), a = ([65, 45, 30][i] * Math.PI) / 180, speed = 7.4; return air({ id: ver('s5_a', v), name: `${LABEL[v]}翔空・俯衝斬`, command: '飛行中 P', anim: 'akane_s5_a', startup: 8, active: FALL, recovery: 1, guard: 'overhead', hitstop: 8, blockstun: 15, ...blade('akane_s5_a'), limb: ARM.air, hits: [seg(1, FALL, [85, 110, 135][i], 11, shaft('s5a'))], leap: { at: 9, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, straight: true, near: 56 }, landTo: 'akane_s5_a_land', note: '中段，須站防' }); };
/** S5-B：垂直落刃，命中擊倒 */
const s5b = (v: (typeof STR)[number]): MoveDef => { const i = STR.indexOf(v); return air({ id: ver('s5_b', v), name: `${LABEL[v]}翔空・落刃`, command: '飛行中 2+P', anim: 'akane_s5_b', startup: [9, 11, 13][i], active: FALL, recovery: 1, guard: 'overhead', hitstop: 9, blockstun: 16, ...blade('akane_s5_b'), limb: ARM.air, hits: [seg(1, FALL, [95, 120, 150][i], 12, { knockdown: true, launch: [1.8, -3.2] })], leap: { at: [10, 12, 14][i], vx: 0, vy: 9, straight: true }, landTo: 'akane_s5_b_land', note: '垂直下墜，擊倒' }); };
/** S5-C：向後／原地／向前翻身脫離，沒有傷害 */
const s5c = (v: (typeof STR)[number]): MoveDef => { const i = STR.indexOf(v); return air({ id: ver('s5_c', v), name: `${LABEL[v]}翔空・翻身`, command: '飛行中 K', anim: 'akane_s5_c', startup: 6, active: 0, recovery: 26, box: null, hits: [], leap: { at: 3, vx: [-2.6, 0, 2.6][i], vy: -2.6 }, landTo: 'akane_s5_c_land', note: ['向後翻', '原地翻', '向前翻'][i] }); };
/** CH 朱羽共鳴：按住 60 步完成；不耗氣，冷卻由啟動時起算。EX 與超必殺不加成 */
export const AKANE_SURGE = { ticks: 480, cool: 720, rate: 1.1, early: true, haste: 1.1, flight: 1.25, bird: { speed: 1.3, damage: 1.2, home: 0.7 } } as const, CHANT = 60;
const ch = special({ id: 'akane_ch', name: '朱羽共鳴', en: 'Vermilion Resonance', command: '22+P（按住）', startup: CHANT, active: 0, recovery: 12, box: null, hits: [], focus: CHANT, focusEnd: 12, surge: true, needs: 'bird', art: { id: 'ch', ver: 'L' }, note: '8 秒內人與鷹加速，普通斬擊與朱羽傷害提高' });
/** 精準彈刀：與 NAGI 相同，6 步有效；落空自己硬直 24 步 */
export const AKANE_PARRY = { startup: 3, active: 6, miss: 24, stun: 20 } as const;
const parry = special({ id: 'akane_parry', name: '精準彈刀', en: 'Blade Parry', command: '6+LP+MP', startup: AKANE_PARRY.startup, active: AKANE_PARRY.active, recovery: AKANE_PARRY.miss, box: null, hits: [seg(1, AKANE_PARRY.active, 0, 0)], deflect: { stun: AKANE_PARRY.stun, win: 'akane_parry_ok' }, art: { id: 'parry', ver: 'M' }, note: '只接普通刀刃斬擊' });
/** 由武器互動或落地接續的動作 */
const reaction = (id: string, name: string, recovery: number, o: Partial<MoveDef> = {}): MoveDef => special({ id, name, command: '', startup: 0, active: 0, recovery, box: null, hits: [], react: true, note: '', ...o });
const landing = (id: string, name: string, recovery: number): MoveDef => reaction(id, name, recovery, { react: false });

// ── 超必殺 ──
/** SP1：朱羽突襲、六斬、旋風終結，共 8 段 270；開場停頓 20 步＋動作 120 步 */
const SP1_AT = 15, SP1_STEP = 9;
const sp1 = special({
  id: 'akane_sp1', name: '朱潮千輪', en: 'Vermilion Thousand Wheel', command: '236236+P', kind: 'super', startup: 12, active: 84, recovery: 24, cost: 100, hitstun: 36, blockstun: 20, hitstop: 5, freeze: { at: 0, ticks: 20 }, needs: 'bird', escort: 'vortex',
  ...blade('akane_sp1'), limb: [12, -108, 34, 40], motion: { from: 8, to: 84, dx: 150 }, near: 52,
  hits: [
    seg(1, 12, 30, 1, { bird: true, stop: 6, stand: true }),
    ...Array.from({ length: 6 }, (_, i) => seg(SP1_AT + i * SP1_STEP, SP1_AT + (i + 1) * SP1_STEP - 1, 25, 1, { ...shaft('sp'), stop: 4, stand: true })),
    seg(73, 82, 90, 22, { wide: true, box: [-44, -150, 156, 150], stop: 14, knockdown: true, launch: [3, -4.6] }),
  ], note: '朱羽突襲接六斬與旋風',
});
/** SP2：首擊命中才鎖定，落空或被擋直接收招。連同首擊共 13 段 440 */
const sp2 = special({
  id: 'akane_sp2', name: '朱雀天翔陣', en: 'Suzaku Skyward Array', command: '214214+P', kind: 'super', startup: 9, active: 8, recovery: 36, cost: 300, hitstun: 30, blockstun: 18, hitstop: 8, freeze: { at: 0, ticks: 24 }, needs: 'bird', escort: 'vortex',
  ...blade('akane_sp2'), limb: [12, -96, 34, 30], motion: { from: 2, to: 15, dx: 78 }, hits: [seg(1, 8, 40, 10, shaft('sp'))], lockTo: 'akane_sp2_rush', note: '近身首斬命中才鎖定',
});
/** 動作格 0～8 為 SP2_A、9～17 為 SP2_B：7 挑空、9～10 蹲身起跳、11～13 抓住朱羽、14 俯衝、15～17 落地刺入 */
const RUSH: RushSpec = {
  track: [
    [0, 2, 0, 'recoil', 66, 0], [7, 1, 0, 'recoil', 66, 0], [34, 2, 0, 'recoil', 66, 0], [45, 4, 0, 'recoil', 66, 0], [56, 3, 0, 'recoil', 66, 0], [67, 5, 0, 'recoil', 66, 0], [78, 7, 0, 'recoil', 66, 0], [89, 6, 0, 'recoil', 66, 0], [100, 8, 0, 'recoil', 66, 0], [110, 2, 0, 'recoil', 62, 0],
    [118, 7, 0, 'mid-07', 56, 10], [126, 9, 0, 'fall', 54, 52], [134, 10, 12, 'mid-08', 52, 74], [140, 11, 44, 'fall', 50, 80], [149, 12, 72, 'fall', 48, 78], [158, 13, 74, 'mid-08', 46, 66], [167, 14, 54, 'fall', 48, 44], [179, 15, 14, 'mid-07', 54, 14], [186, 16, 0, 'down', 60, 0], [198, 17, 0, 'down', 60, 0],
  ],
  beats: [12, 24, 38, 49, 60, 71, 82, 93, 104, 120, 168, 186], damage: [20, 20, 25, 25, 25, 25, 25, 25, 25, 45, 40, 100], free: 192, vary: true,
};
/** 演出中各種特效出現的步數；朱羽夾擊的兩下在 bird */
export const AKANE_RUSH_FX = { bird: [12, 24], slash: [38, 49, 60, 71, 82, 93, 104], rise: 120, wings: 138, dive: 168, final: 186 } as const;
const rush = special({ id: 'akane_sp2_rush', name: sp2.name, en: sp2.en, command: sp2.command, kind: 'super', startup: 0, active: 0, recovery: 214, cost: 0, box: null, hits: [], hitstop: 0, rush: RUSH, escort: 'rush', note: '' });

const LIST: MoveDef[] = [
  ...(['stand', 'crouch', 'air'] as const).flatMap((s) => BUTTONS.map((b) => normal(s, b))), THRUST, FELL, RECANT, BUTT,
  ...VERS.flatMap((v) => [s1(v), s2(v), s3(v), s4(v), s5(v)]), fly, ...STR.flatMap((v) => [s5a(v), s5b(v), s5c(v)]),
  landing('akane_s5_a_land', '俯衝收招', 20), landing('akane_s5_b_land', '落刃收招', 24), landing('akane_s5_c_land', '翻身落地', 8), ch, parry,
  reaction('akane_parry_ok', '精準彈刀', 9, { anim: 'akane_parry_ok' }), reaction('akane_recoil', '反彈', 40), reaction('akane_clash', '刀刃相交', AKANE_WEAPON.clash.ticks), sp1, sp2, rush,
];
const row = (pre: string): Record<B6, string> => Object.fromEntries(BUTTONS.map((b) => [b, pre + b])) as Record<B6, string>;
const table = (id: string): Partial<Record<ArtVersion, string>> => Object.fromEntries(VERS.map((v) => [v, ver(id, v)]));
const only = (id: string): Partial<Record<ArtVersion, string>> => ({ L: id, M: id, H: id });

/** 依比對順序排列：完整超必殺、昇斬、其餘特殊技、彈刀、共鳴 */
export const AKANE_ARTS: readonly ArtDef[] = [
  { id: 'sp1', motion: [2, 3, 6, 2, 3, 6], key: 'P', shortcut: Btn.SP, super: true, ground: only('akane_sp1') },
  { id: 'sp2', motion: [2, 1, 4, 2, 1, 4], key: 'P', shortcut: Btn.SP, quick: 'K', super: true, ground: only('akane_sp2') },
  { id: 's2', motion: DP, key: 'P', shortcut: Btn.S2, ground: table('s2') },
  { id: 's1', motion: QCF, key: 'P', shortcut: Btn.S1, ground: table('s1') },
  { id: 's3', motion: QCB, key: 'P', shortcut: Btn.S3, ground: table('s3') },
  { id: 's4', motion: QCB, key: 'K', shortcut: Btn.S4, ground: table('s4') },
  { id: 's5', motion: QCF, key: 'K', shortcut: Btn.S5, ground: table('s5') },
  { id: 'parry', motion: [6], key: 'P', shortcut: 0, duo: ['LP', 'MP'], ground: only('akane_parry') },
  { id: 'ch', motion: DOWN2, key: 'P', shortcut: Btn.CH, ground: only('akane_ch') },
];
const CANCELS: Record<string, CancelRule> = {
  '5LP': { normals: ['5MP', '5HP'], specials: true }, '5LK': { normals: ['5MK'], specials: true }, '2LP': { normals: ['2MP'], specials: true }, '2LK': { normals: ['2MK'], specials: true },
  ...Object.fromEntries(['5MP', '5MK', '5HP', '5HK', '2MP', '2MK', '2HP', 'akane_thrust', 'akane_recant', 'akane_butt'].map((id) => [id, { normals: [], specials: true }])),
};
/** 朱羽：攻擊半徑、可被打斷的範圍與各版本的最遠距離 */
export const AKANE_BIRD: BirdDef = { points: BIRD_POINTS, wrists: AKANE_WRISTS, perch: AKANE_PERCH, r: 22, burst: 46, gap: 7, body: 17, stun: 90, reach: { L: 130, M: 230, H: 380, EX: 280 } };

export const AKANE: CharDef = {
  // 移速與起跳初速為標準角色（KENJI、VICTOR 的 1.55）的 115%
  id: 'akane', name: 'AKANE', style: '赤潮薙刀術', walkF: 1.78, walkB: 1.38, spring: 1.15, layout: 'sixKey', hp: 950, lenient: true,
  normals: { stand: row('5'), crouch: row('2'), air: row('j') },
  // 電腦、訓練假人與一般說明使用的代表指令；實際辨識一律走 arts
  specials: [{ move: 'akane_s1_m', motion: QCF, button: 'MP' }, { move: 'akane_s4_m', motion: QCB, button: 'MK' }, { move: 'akane_s2_h', motion: DP, button: 'HP' }],
  supers: [{ move: 'akane_sp1', motion: [2, 3, 6, 2, 3, 6], button: 'HP' }, { move: 'akane_sp2', motion: [2, 1, 4, 2, 1, 4], button: 'HP' }],
  moves: Object.fromEntries(LIST.map((m) => [m.id, m])),
  commands: [{ stance: 'stand', dirs: [6], button: 'MP', move: 'akane_thrust' }, { stance: 'stand', dirs: [6], button: 'HP', move: 'akane_fell' }, { stance: 'stand', dirs: [4], button: 'MP', move: 'akane_recant' }, { stance: 'stand', dirs: [4], button: 'MK', move: 'akane_butt' }],
  // 舊招式編號仍可查到對應的新招；舊招本身已不存在，不會同時生效
  alias: { akane_special1: 'akane_s1_m', akane_special2: 'akane_s4_m', akane_special3: 'akane_s2_h', akane_super: 'akane_sp1' },
  arts: AKANE_ARTS, cancels: CANCELS, cancelWindow: 9, comboMin: 0.3, overload: true, weapon: AKANE_WEAPON, surge: AKANE_SURGE, bird: AKANE_BIRD,
};
