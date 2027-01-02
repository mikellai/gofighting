import { inputOf, isSix } from '../core/arts';
import { birdReady, birdThreat } from '../core/bird';
import { hammerReady } from '../core/hammer';
import { superSkill } from '../core/casts';
import { charged } from '../core/charge';
import { windLevel } from '../core/wind';
import { canFire, shotSkill } from '../core/projectiles';
import { isPulse } from '../core/pulse';
import { Btn, type AttackButton, type CharId, type FighterState, type InputMask, type MatchState, type ProjectileKind } from '../core/types';
import { CHARS, moveOf, totalTicks } from '../data/moves';
import { isTide } from '../data/tide';
import { MAX_METER, STAGE_MARGIN, STAGE_W } from '../data/constants';
import { Rng } from './rng';

export type Difficulty = 'easy' | 'normal' | 'hard';

interface Tuning { delay: number; interval: number; block: number; antiAir: number; punish: number; combo: number; attack: number; /** 貼身時改用摔技的比例；對手一直防禦時加倍 */ grab: number; /** 被抓後拆摔的機率，與看到自己被抓到按鍵的反應步數 */ tech: number; react: number }
// 相鄰難度對打時，高一級約贏四分之三；調整後請跑 tests/unit/ai.test.ts
export const TUNING: Record<Difficulty, Tuning> = {
  easy: { delay: 18, interval: 19, block: 0.5, antiAir: 0.3, punish: 0.45, combo: 0.38, attack: 0.49, grab: 0.07, tech: 0.15, react: 5 },
  normal: { delay: 15, interval: 16, block: 0.58, antiAir: 0.4, punish: 0.55, combo: 0.5, attack: 0.55, grab: 0.11, tech: 0.32, react: 4 },
  hard: { delay: 12, interval: 13, block: 0.69, antiAir: 0.56, punish: 0.69, combo: 0.69, attack: 0.62, grab: 0.15, tech: 0.5, react: 3 },
};

/** 各角色的打法。勝率以這裡的比例平衡，調整後請跑 tests/unit/ai.test.ts */
interface Plan {
  /** 連段與反擊的主力必殺；飛行物還在場上時改用 mix */
  rush: string; mix: string; antiAir: string;
  /** 中近距離主動使用的必殺與比重，只在搆得到時選用 */
  skills: readonly (readonly [move: string, weight: number])[];
  /** 決定出手時選用必殺（而非普通技）的比例：near 為貼身，poke 為普通技搆不到的中距離 */
  near: number; poke: number;
  /** 拉開後想維持的距離範圍，以及一次攻防後拉開的機率 */
  space: readonly [min: number, max: number]; retreat: number;
  /** 摔技比例的角色倍率，近身型較高 */
  grab: number;
  /** 中遠距離使用的飛行物；zoneRate 為整體出手率，rushZone 為對手正在逼近時的出手率，follow 為發射後跟在後面前進，gap 為最短間隔 */
  /** 普通技比一般角色長多少；長兵器會在較遠處出手 */
  arm?: number;
  zone?: string; zoneRate?: number; rushZone?: number; follow?: boolean; gap?: number;
}
export const PLANS: Record<CharId, Plan> = {
  rex: { rush: 'rex_s2_h', mix: 'rex_s2_h', antiAir: 'rex_s2_h', skills: [['rex_s5_l', 3], ['rex_s3_m', 2], ['rex_s4_m', 1], ['rex_s1_m', 1]], near: 0.25, poke: 0.4, space: [110, 175], retreat: 0.34, grab: 1, zone: 'rex_s1_m', zoneRate: 0.5, gap: 95 },
  rin: { rush: 'rin_s3_l', mix: 'rin_s3_l', antiAir: 'rin_s4_h', skills: [['rin_s2_m', 2], ['rin_s3_m', 2], ['rin_s3_l', 1], ['rin_s1_m', 1]], near: 0.25, poke: 0.6, space: [120, 200], retreat: 0.27, grab: 0.8, zone: 'rin_s1_m', zoneRate: 0.8, gap: 85 },
  kenji: { rush: 'kenji_s3_m', mix: 'kenji_s3_m', antiAir: 'kenji_s2_h', skills: [['kenji_s3_m', 2], ['kenji_s3_l', 1], ['kenji_s4_0', 1], ['kenji_s1_m', 1]], near: 0.2, poke: 0.35, space: [135, 235], retreat: 0.3, grab: 0.9, zone: 'kenji_s1_m', zoneRate: 0.62, gap: 95 },
  victor: { rush: 'victor_s1_h', mix: 'victor_strike', antiAir: 'victor_s2_h', skills: [['victor_s1_m', 4], ['victor_s2_h', 1], ['victor_s3', 0.5]], near: 0.3, poke: 0.6, space: [100, 150], retreat: 0.25, grab: 1.2, zone: 'victor_s1_m', zoneRate: 0.6, rushZone: 0.2, gap: 100 },
  luna: { rush: 'luna_s1_m', mix: 'luna_s1_m', antiAir: 'luna_s2_h', skills: [['luna_s1_m', 2], ['luna_s1_l', 1], ['luna_s3_m', 2], ['luna_s5_l', 0.6]], near: 0.18, poke: 0.42, space: [105, 170], retreat: 0.4, grab: 1 },
  nagi: { rush: 'nagi_s1_m', mix: 'nagi_s2_h', antiAir: 'nagi_s2_h', skills: [['nagi_s1_m', 3], ['nagi_s1_h', 2], ['nagi_s4_m', 1.5]], near: 0.16, poke: 0.25, space: [100, 160], retreat: 0.6, grab: 0.9, arm: 10, zone: 'nagi_s1_m', zoneRate: 0.3, gap: 150 },
  akane: { rush: 'akane_s1_m', mix: 'akane_s2_h', antiAir: 'akane_s2_h', skills: [['akane_s1_m', 2], ['akane_s1_l', 2], ['akane_s3_m', 1]], near: 0.12, poke: 0.18, space: [112, 185], retreat: 0.55, grab: 0.9, arm: 10, zone: 'akane_s3_m', zoneRate: 0.26, gap: 170 },
  ganzo: { rush: 'ganzo_s6_m', mix: 'ganzo_s1_m', antiAir: 'ganzo_s1_m', skills: [['ganzo_s1_m', 2.5], ['ganzo_s3_m', 2], ['ganzo_s6_l', 1.5], ['ganzo_s5_m', 1.5]], near: 0.17, poke: 0.25, space: [105, 165], retreat: 0.5, grab: 1.0, arm: 8, zone: 'ganzo_s6_h', zoneRate: 0.24, rushZone: 0.1, gap: 180 },
  sumire: { rush: 'sumire_special1', mix: 'sumire_special3', antiAir: 'sumire_special3', skills: [['sumire_special1', 2], ['sumire_special3', 1.6]], near: 0.3, poke: 0.45, space: [118, 180], retreat: 0.36, grab: 1, zone: 'sumire_special1', zoneRate: 0.65, gap: 95 },
  hayate: { rush: 'hayate_special2', mix: 'hayate_special2', antiAir: 'hayate_special3', skills: [['hayate_special2', 1], ['hayate_special1', 3]], near: 0.2, poke: 0.35, space: [115, 165], retreat: 0.3, grab: 1, arm: 14, zone: 'hayate_special1', zoneRate: 0.4, rushZone: 0.25, gap: 95 },
  nera: { rush: 'nera_special1', mix: 'nera_special1', antiAir: 'nera_special3', skills: [['nera_special1', 3], ['nera_special2', 0.6]], near: 0.3, poke: 0.6, space: [90, 135], retreat: 0.17, grab: 1.4 },
  diego: { rush: 'diego_s1_h', mix: 'diego_step', antiAir: 'diego_s3_h', skills: [['diego_s1_m', 3], ['diego_s2_m', 2.5], ['diego_s4_m', 1.5]], near: 0.2, poke: 0.35, space: [95, 145], retreat: 0.34, grab: 1 },
};
/** 剛用過的必殺再次被選中的比重折扣，避免一直重複同一招 */
const REPEAT = 0.35;
/** 必殺從多遠出手還打得到：攻擊框前緣＋前移＋對手身體；飛行物不受限 */
const reachOf = (c: CharId, id: string): number => { const m = moveOf(c, id); if (m.parry) return 105; if (m.airGrab?.stand) return m.airGrab.reach; return m.box ? m.box[0] + m.box[2] + (m.motion?.dx ?? 0) + 8 : Infinity; };

const ZONE_MID = 0.6;
/** 對手的可觀測快照；只取畫面上看得到的資訊。 */
interface Seen { x: number; y: number; vy: number; state: string; t: number; move: string | null; moveT: number; shot: { kind: ProjectileKind; move: string; x: number; dir: 1 | -1 } | null }
/** 範圍型超必殺的使用時機：回傳出手機率（再乘上難度的反擊率）。d 為水平距離 */
const open = (o: Seen): boolean => o.state === 'attack' || o.state === 'land';
const throwable = (o: Seen): boolean => grounded(o) && !['hitstun', 'blockstun', 'down', 'wakeup', 'thrown', 'throw', 'ko'].includes(o.state);
const grounded = (o: Seen): boolean => o.y >= 0 && o.state !== 'prejump' && o.state !== 'airhit';
const SUPER_USE: Partial<Record<CharId, (o: Seen, d: number) => number>> = {
  // 雙龍爆炎拳要貼近才打得滿；滿氣時改用亂舞抓破綻
  rex: (o, d) => (d > 112 || !grounded(o) ? 0 : open(o) ? 0.4 : 0.02),
  // 氣場只涵蓋近中距離；滿氣時改用鳳凰亂舞抓破綻
  rin: (o, d) => (d > 122 || !grounded(o) ? 0 : open(o) ? 0.4 : 0.02),
  // 突進重砲拳抓破綻；滿氣時改用拳王終極審判
  diego: (o, d) => (d > 165 || !grounded(o) ? 0 : open(o) ? 0.4 : 0.02),
  // 突進連踢抓破綻；滿氣時改用緋月破曉
  luna: (o, d) => (d > 150 || !grounded(o) ? 0 : open(o) ? 0.35 : 0.02),
  // 跨步三連斬抓破綻；滿氣時改用海天一線・極
  nagi: (o, d) => (d > 150 || !grounded(o) ? 0 : open(o) ? 0.4 : 0.02),
  // 朱羽先突襲再六斬，打得比較遠；滿氣時改用朱雀天翔陣
  akane: (o, d) => (d > 155 || !grounded(o) ? 0 : open(o) ? 0.4 : 0.02),
  // 六圈接爆炸涵蓋中距離；滿氣時改用天崩熔界，鎖鏈首擊打中才鎖定
  ganzo: (o, d) => (d > 190 || !grounded(o) ? 0 : open(o) ? 0.15 : 0.03),
  // 旋風在中距離成形，只有打中才吸得住；滿氣時改用天空破滅閃抓破綻
  victor: (o, d) => (d > 170 || !grounded(o) ? 0 : open(o) ? 0.6 : 0.04),
};
/** 兵器角色的超必殺都是身前的多段斬擊：打得到才用，對手出招或落地時優先 */
const useSuper = (c: CharId): ((o: Seen, d: number) => number) | undefined => SUPER_USE[c] ?? (isTide(c) ? (o, d) => (d > reachOf(c, `${c}_super`) - 6 ? 0 : !grounded(o) ? 0.15 : open(o) ? 0.55 : 0.2) : undefined);
/** 相對面向的方向（九宮格）＋按鍵 */
interface Key { dir: number; btn?: AttackButton; /** 與 btn 同時按下的另一鍵，用於 EX */ also?: AttackButton; /** 輕拳＋輕腳同按 */ grab?: boolean }
/** 出手時的距離上限：略小於抓取距離，留給對手後退的空間 */
const GRAB_AT = 68;
/** 觀察到對手防禦累積到這個值，視為龜防 */
const TURTLE = 40;

/** 電腦對手：只輸出虛擬按鍵，必殺也以真實方向序列輸入。 */
export class CpuPlayer {
  private readonly rng: Rng;
  private readonly t: Tuning;
  private readonly seen: Seen[] = [];
  private queue: Key[] = [];
  private hold = 5;
  private wait = 0;
  private wantCombo = false;
  private blockFor = 0;
  private guardedMove = '';
  /** 眼前這顆飛行物是否已決定過如何應對 */
  private shotJudged = false;
  /** 距離下次可以牽制的步數，避免連續發射 */
  private zoneWait = 0;
  /** 剛放出飛行物，收招後可以跟著前進 */
  private covered = false;
  /** 還要保持距離多少步；0 為主動進攻 */
  private spacing = 0;
  /** 剛結束一次攻防，下次決定時判斷要不要拉開 */
  private exchanged = false;
  private lastSkill = '';
  /** RIN：這次連環腿命中後要接超必殺 */
  private finish = false;
  /** REX：這次派生窗口是否已決定過 */
  private judged = false;
  /** 對手近距離防禦的累積程度 */
  private turtle = 0;
  /** DIEGO：正在按住重拳＋重腳，想蓄到第幾級（0 為沒有），與已按住的步數 */
  private windGoal = 0; private windHeld = 0;
  /** AKANE：飛行中還要保持目前方向幾步，與這趟飛行要不要攻擊 */
  private glide = 0; private glideDir = 5; private flightId = -1; private plumb = false;
  /** 眼前這次飛鷹突擊是否已決定過如何應對 */
  private birdJudged = false;
  /** 正在走近準備摔的剩餘步數 */
  private stalk = 0;

  constructor(private readonly who: 0 | 1, difficulty: Difficulty, seed: number) {
    this.rng = new Rng(seed);
    this.t = TUNING[difficulty];
  }

  reset(): void { this.seen.length = 0; this.queue = []; this.hold = 5; this.wait = 0; this.blockFor = 0; this.guardedMove = ''; this.shotJudged = false; this.zoneWait = 0; this.covered = false; this.spacing = 0; this.exchanged = true; this.lastSkill = ''; this.turtle = 0; this.stalk = 0; this.windGoal = this.windHeld = 0; this.glide = 0; this.birdJudged = false; }

  next(s: MatchState): InputMask {
    const me = s.f[this.who], foe = s.f[1 - this.who];
    if (s.phase !== 'fight') { this.reset(); return 0; }
    // 同時有兩顆時先看最近的
    const q = s.shots.filter((x) => x.owner !== this.who && x.kind !== 'shield').sort((a, b) => Math.abs(a.x - me.x) - Math.abs(b.x - me.x))[0];
    this.seen.push({ shot: q ? { kind: q.kind, move: q.move, x: q.x, dir: q.dir } : null, x: foe.x, y: foe.y, vy: foe.vy, state: foe.state, t: foe.t, move: foe.move, moveT: foe.moveT });
    if (this.zoneWait > 0) this.zoneWait--;
    if (this.spacing > 0) this.spacing--;
    if (this.seen.length > this.t.delay + 1) this.seen.shift();
    const obs = this.seen[0];

    const near = Math.abs(me.x - obs.x) < 130;
    this.turtle = Math.max(0, Math.min(150, this.turtle + (obs.state === 'blockstun' ? 3 : near && (obs.state === 'walkB' || obs.state === 'crouch') ? 1 : obs.state === 'attack' ? -2 : -1)));
    // 被抓住：經過反應時間後決定一次要不要拆
    if (me.state === 'thrown') {
      if (me.t === 0) this.queue = [];
      if (me.t === this.t.react && this.rng.chance(this.t.tech)) this.queue = [{ dir: 5 }, { dir: 5, grab: true }];
      return toMask(this.queue.shift() ?? { dir: 5 }, me.facing);
    }

    if (me.char === 'kenji') this.azure(s, me, foe); else if (me.char === 'rin') this.violet(me, foe); else if (me.char === 'rex') this.blaze(me, foe, obs); else if (me.char === 'victor') this.sentry(me, foe); else if (me.char === 'luna') this.raider(me, foe, obs); else if (me.char === 'diego') this.slugger(me, foe); else if (me.char === 'nagi') this.ronin(me, foe); else if (me.char === 'akane') this.falconer(me, foe, obs); else if (me.char === 'ganzo') this.smith(me, foe); else this.followUp(s, me);
    if (this.queue.length === 0) this.think(s, me, foe, obs);
    // VICTOR 站著不動時改成蹲防，順便累積後與下的蓄力；前方有敵方刃盾時不走進去
    if ((me.char === 'victor' || me.char === 'diego') && this.hold === 5) this.hold = 1;
    if ((this.hold === 6 || this.queue.some((k) => k.dir === 6)) && s.shots.some((x) => x.kind === 'shield' && x.owner !== this.who && (x.x - me.x) * me.facing > 0 && Math.abs(x.x - me.x) < 84)) { this.hold = 1; if (this.queue.every((k) => !k.btn && !k.grab)) this.queue = []; }
    const k = this.queue.shift() ?? { dir: this.hold };
    if (me.wind && this.spin(me, obs)) {
      // 按住兩顆重攻擊時，其餘招式改用中攻擊；移動、防禦與蓄力照常
      const mid = (b?: AttackButton): AttackButton | undefined => (b === 'HP' ? 'MP' : b === 'HK' ? 'MK' : b);
      return toMask({ ...k, btn: mid(k.btn), also: mid(k.also) }, me.facing) | Btn.HP | Btn.HK;
    }
    return toMask(k, me.facing);
  }

  /** 命中確認：依自己的取消窗接招。 */
  private followUp(s: MatchState, me: FighterState): void {
    if (me.move === 'nera_special1' && me.cancelTicks > 0 && this.queue.length === 0 && this.rng.chance(this.t.combo * 0.6)) { this.queue = [{ dir: 5, btn: 'HK' }]; return; }
    if (!this.wantCombo || me.cancelTicks <= 0 || this.queue.length > 0) return;
    // 兵器角色的重斬起手慢，輕斬命中後直接接必殺
    if (me.move === '5LP' && isTide(me.char)) { this.wantCombo = false; const m = PLANS[me.char].rush; this.command(canFire(s, this.who, moveOf(me.char, m)) ? m : PLANS[me.char].mix, me, 1, 0); }
    else if (me.move === '5LP') this.queue = [{ dir: 5, btn: 'HP' }];
    else if (me.move === '5HP') {
      this.wantCombo = false;
      // 崩城起手慢，趁打擊停頓以每步一個方向輸入才接得上
      if (this.hasSuper(s, me)) this.command(CHARS[me.char].supers[0].move, me, me.char === 'victor' ? 1 : 2);
      else this.command(this.rush(s, me), me);
    }
  }

  /** KENJI 的命中確認與追打：與玩家用同一套取消窗、能量與浮空規則，難度決定接得上的機率 */
  private azure(s: MatchState, me: FighterState, foe: FighterState): void {
    // 集氣途中對手靠近就放開
    if (me.move === 'kenji_ch' && (Math.abs(me.x - foe.x) < 135 || s.shots.some((q) => q.owner !== this.who))) this.queue = [];
    if (this.queue.length) return;
    const full = me.meter >= MAX_METER, cancel = me.cancelTicks > 0 && this.wantCombo, r = this.rng;
    if (cancel) switch (me.move) {
      case '5LP': this.queue = [{ dir: 5, btn: 'MP' }]; return;
      case '5LK': this.queue = [{ dir: 5, btn: 'MK' }]; return;
      case '2LK': this.queue = [{ dir: 2, btn: 'MK' }]; return;
      case '5MP': this.wantCombo = false; this.command(full ? 'kenji_sp2' : r.chance(0.45) ? 'kenji_s4_0' : 'kenji_s1_m', me, 1, 0); return;
      case '5MK': this.wantCombo = false; this.command('kenji_s3_m', me, 1); return;
      case '2MK': case '2MP': this.wantCombo = false; this.command(me.boost || (me.meter >= 50 && me.meter < 100) ? 'kenji_s1_ex' : 'kenji_s1_m', me, 1); return;
      case '5HP': case '2HP': this.wantCombo = false; this.command(full && foe.y === 0 ? 'kenji_sp2' : me.meter >= 100 && r.chance(0.6) ? 'kenji_sp1' : 'kenji_s2_h', me, 1); return;
      default: return;
    }
    const free = me.y === 0 && ['idle', 'walkF', 'walkB', 'crouch'].includes(me.state), d = Math.abs(me.x - foe.x);
    if (!free || this.lastSkill === '') return;
    if (this.lastSkill === 'kenji_s4_0' && foe.state === 'hitstun' && d < 100) { this.lastSkill = ''; if (r.chance(this.t.combo)) this.command('kenji_s2_l', me, 1); }
    else if (foe.state === 'airhit' && foe.juggle > 0 && d < 84) { this.lastSkill = ''; this.wantCombo = true; if (r.chance(this.t.combo)) this.queue = [{ dir: 5, btn: 'HP' }]; }
  }

  /** RIN 的命中確認、月影步後的接招與踩踏追打；與玩家用同一套取消窗、能量與浮空規則 */
  private violet(me: FighterState, foe: FighterState): void {
    if (this.queue.length) return;
    const r = this.rng, d = Math.abs(me.x - foe.x), full = me.meter >= MAX_METER;
    if (me.move === 'rin_ch') { if (me.moveT >= 11 && d < 84) { this.wantCombo = r.chance(this.t.combo); this.queue = [d < 58 ? { dir: 5, btn: 'MP' } : { dir: 2, btn: 'LK' }]; } return; }
    // 踩中反彈後，下降時補一腳
    if (me.state === 'air') { if (me.hops > 0 && !me.airActed && me.vy > 0 && me.y > -64 && d < 70 && this.lastSkill !== 'hop') { this.lastSkill = 'hop'; if (r.chance(this.t.combo)) { this.wantCombo = true; this.queue = [{ dir: 5, btn: 'MK' }]; } } return; }
    if (me.cancelTicks > 0 && me.move?.startsWith('rin_s2') && this.finish && me.segHit > 7) { this.finish = false; if (full) this.command('rin_sp2', me, 1); else if (me.meter >= 100 && me.meter < 200) this.command('rin_sp1', me, 1); return; }
    if (me.cancelTicks > 0 && this.wantCombo) {
      const legs = (): void => { this.wantCombo = false; this.finish = r.chance(this.t.combo); this.command(me.meter >= 50 && me.meter < 100 && r.chance(0.5) ? 'rin_s2_ex' : 'rin_s2_m', me, 1, 0); };
      switch (me.move) {
        case '5LP': this.queue = [{ dir: 5, btn: 'MP' }]; return;
        case '5LK': this.queue = [{ dir: 5, btn: 'MK' }]; return;
        case '2LK': this.queue = [{ dir: 2, btn: 'MK' }]; return;
        case '5MP': if (r.chance(0.35)) { this.queue = [{ dir: 5, btn: r.pick(['HP', 'HK'] as const) }]; return; } legs(); return;
        case '5HP': case '2HP': legs(); return;
        case '5MK': case '5HK': case '2MK': case '2MP': this.wantCombo = false; this.command(d > 76 ? 'rin_s3_l' : 'rin_s3_m', me, 1); return;
        default: return;
      }
    }
    const free = me.y === 0 && ['idle', 'walkF', 'walkB', 'crouch'].includes(me.state);
    if (free && this.lastSkill === 'rin_s2_ex' && foe.state === 'airhit' && foe.juggle > 0 && d < 90) { this.lastSkill = ''; if (r.chance(this.t.combo)) this.command('rin_s4_m', me, 1); }
  }
  /** REX 的派生與命中確認：迅雷連環踢先看第一段有沒有打中再決定；疾走依距離選派生。全部走真實按鍵 */
  private blaze(me: FighterState, foe: FighterState, o: Seen): void {
    if (me.follow <= 0) this.judged = false;
    if (this.queue.length) return;
    const r = this.rng, d = Math.abs(me.x - foe.x), full = me.meter >= MAX_METER, cancel = me.cancelTicks > 0;
    if (me.move === 'rex_ch') {
      if (me.moveT < 6 || d > 78) return;
      this.wantCombo = r.chance(this.t.combo); this.queue = [{ dir: 5, btn: r.pick(this.turtle >= TURTLE ? (['LK', 'LP', 'MK'] as const) : (['LP', 'LP', 'MK', 'MK', 'HK'] as const)) }]; return;
    }
    if (me.follow > 0 && !this.judged) {
      this.judged = true;
      if (cancel && this.wantCombo && me.meter >= 100 && (full || r.chance(0.35))) { this.wantCombo = false; this.command(full ? 'rex_sp2' : 'rex_sp1', me, 1); return; }
      // 打中多半挑空追打；被擋則賭下段或中段，也可能就此收手
      if (foe.state !== 'blockstun') this.queue = [{ dir: 5 }, { dir: 5, btn: r.chance(this.t.combo) ? 'HK' : 'LK' }];
      else if (r.chance(0.5)) this.queue = [{ dir: 5 }, { dir: 5, btn: r.chance(o.state === 'crouch' ? 0.7 : 0.4) ? 'MK' : 'LK' }];
      this.wantCombo = r.chance(this.t.combo * 0.8); return;
    }
    if (cancel && this.wantCombo) {
      const go = (m: string): void => { this.wantCombo = false; this.command(m, me, 1, 0); };
      /** 接迅雷連環踢，保留命中確認 */
      const chain = (): void => { this.command('rex_s5_l', me, 1, 0); };
      switch (me.move) {
        case '5LP': this.queue = [{ dir: 5, btn: 'MP' }]; return;
        case '5LK': this.queue = [{ dir: 5, btn: 'MK' }]; return;
        case '2LK': this.queue = [{ dir: 2, btn: 'MK' }]; return;
        case 'rex_ch_p': this.queue = [{ dir: 5, btn: 'MP' }]; return;
        case 'rex_ch_mk': case 'rex_s5_hk': go(me.meter >= 50 && me.meter < 100 && r.chance(0.4) ? 'rex_s2_ex' : 'rex_s2_h'); return;
        case '5MP': case '5HP': case '2HP': case '2MP': if (r.chance(0.7)) chain(); else go('rex_s2_h'); return;
        case '5MK': case '5HK': case '2MK': go(me.meter >= 50 && me.meter < 100 && d < 90 && r.chance(0.6) ? 'rex_s4_ex' : 'rex_s3_m'); return;
        default: return;
      }
    }
    const free = me.y === 0 && ['idle', 'walkF', 'walkB', 'crouch'].includes(me.state); if (!free) return;
    if (this.lastSkill === 'rex_s4_m' && foe.state === 'hitstun' && d < 72) { this.lastSkill = ''; if (r.chance(this.t.combo)) { this.wantCombo = true; this.queue = [{ dir: 5, btn: 'MP' }]; } }
    else if (this.lastSkill === 'rex_s4_ex' && foe.state === 'airhit' && foe.bounced && foe.juggle > 0 && foe.vy > 1 && foe.y > -66 && d < 84) { this.lastSkill = ''; if (r.chance(this.t.combo)) this.command('rex_s2_h', me, 1, 0); }
  }
  /** VICTOR 的命中確認與空中摔。蓄力只看自己已經按住的步數，和玩家同一套門檻；沒蓄滿就接不需要蓄力的招 */
  private sentry(me: FighterState, foe: FighterState): void {
    if (me.move === 'victor_ch' && Math.abs(me.x - foe.x) < 135) this.queue = [];
    if (this.queue.length) return;
    const r = this.rng, d = Math.abs(me.x - foe.x);
    if (me.state === 'air') { if (!me.airActed && foe.state === 'air' && foe.y < -12 && d < 64 && Math.abs(foe.y - me.y) < 44 && this.lastSkill !== 'airthrow') { this.lastSkill = 'airthrow'; if (r.chance(this.t.antiAir)) this.queue = [{ dir: 5, grab: true }]; } return; }
    if (me.cancelTicks <= 0 || !this.wantCombo) return;
    const go = (m: string): void => { this.wantCombo = false; this.command(m, me, 1); }, can = (m: string): boolean => this.primed(me, m);
    const finish = (): void => {
      if (me.meter >= MAX_METER && can('victor_sp2')) go('victor_sp2'); else if (me.meter >= 100 && can('victor_sp1') && r.chance(0.6)) go('victor_sp1');
      else if (can('victor_s2_h') && d < 78) go(me.meter >= 50 && me.meter < 100 && r.chance(0.4) ? 'victor_s2_ex' : 'victor_s2_h'); else if (can('victor_s1_m')) go(me.meter >= 50 && me.meter < 100 && r.chance(0.5) ? 'victor_s1_ex' : 'victor_s1_h'); else this.wantCombo = false;
    };
    switch (me.move) {
      case '5LP': this.queue = [{ dir: 5, btn: 'MP' }]; return;
      case '5LK': this.queue = [{ dir: 5, btn: 'MK' }]; return;
      case '2LP': this.queue = [{ dir: 1, btn: 'MP' }]; return;
      case '2LK': this.queue = [{ dir: 1, btn: 'MK' }]; return;
      case 'victor_knee': this.queue = [{ dir: 5, btn: 'MP' }]; return;
      case '5MP': case '5MK': case '5HP': case '5HK': case '2MP': case '2MK': case '2HP': finish(); return;
      default: return;
    }
  }
  /** LUNA 的命中確認、空襲分支與俯衝。分支依觀察到的防禦姿勢選：蹲防用下劈或投摔，站防用滑踢；全部走真實按鍵 */
  private raider(me: FighterState, foe: FighterState, o: Seen): void {
    const r = this.rng, d = Math.abs(me.x - foe.x), full = me.meter >= MAX_METER;
    if (me.move === 'luna_ch' && d < 135) this.queue = [];
    // 跳躍下降前挑選俯衝角度：越近越陡；取代原本預定的空中普通技
    if (me.state === 'air' && !me.airActed && !this.judged && me.y < -52 && me.vy > -2.6) {
      this.judged = true;
      if (d > 46 && d < 175 && foe.y > -20 && r.chance(0.6)) { this.command(me.meter >= 50 && me.meter < 100 && r.chance(0.25) ? 'luna_s4_ex' : d < 76 ? 'luna_s4_l' : d < 120 ? 'luna_s4_m' : 'luna_s4_h', me, 1); this.wantCombo = r.chance(this.t.combo); }
    }
    if (this.queue.length) return;
    if (me.state === 'air') return;
    const raid = me.state === 'attack' && me.move ? moveOf(me.char, me.move).branch : undefined;
    if (!raid) this.judged = false;
    else {
      if (this.judged || me.moveT < raid.from + 1 || (d > 78 && me.moveT < raid.from + 14)) return;
      this.judged = true; this.lastSkill = 'raid'; this.wantCombo = r.chance(this.t.combo);
      const low = { dir: 2, btn: 'MK' } as const, kick = { dir: 5, btn: 'MK' } as const, grab = { dir: 5, btn: 'HP' } as const;
      const read = r.chance(this.t.combo), crouch = o.state === 'crouch';
      this.queue = [d > 120 ? low : d < 70 && r.chance(crouch || this.turtle >= TURTLE ? 0.5 : 0.25) ? grab : read ? (crouch ? kick : low) : r.pick([low, kick] as const)]; return;
    }
    if (me.cancelTicks > 0 && this.wantCombo) {
      const end = (): void => {
        this.wantCombo = false;
        if (full && foe.y === 0) this.command('luna_sp2', me, 1); else if (me.meter >= 100 && r.chance(0.5)) this.command('luna_sp1', me, 1);
        else this.command(d < 66 && r.chance(0.35) ? 'luna_s2_h' : me.meter >= 50 && me.meter < 100 && r.chance(0.4) ? 'luna_s1_ex' : r.chance(0.25) ? 'luna_s3_m' : 'luna_s1_m', me, 1, 0);
      };
      switch (me.move) {
        case '5LP': this.queue = [{ dir: 5, btn: 'MP' }]; return;
        case '5LK': this.queue = [{ dir: 5, btn: 'MK' }]; return;
        case '2LP': this.queue = [{ dir: 2, btn: 'MP' }]; return;
        case '2LK': this.queue = [{ dir: 2, btn: 'MK' }]; return;
        case '5MP': case '5MK': case '5HP': case '5HK': case '2MP': case '2MK': case '2HP': case 'luna_elbow': case 'luna_backfist': end(); return;
        default: return;
      }
    }
    // 空襲或俯衝打中後落地接中拳
    const free = me.y === 0 && ['idle', 'walkF', 'walkB', 'crouch'].includes(me.state);
    if (free && (this.lastSkill === 'raid' || this.lastSkill.startsWith('luna_s4'))) { this.lastSkill = ''; if (foe.state === 'hitstun' && d < 74 && r.chance(this.t.combo)) { this.wantCombo = true; this.queue = [{ dir: 5, btn: 'MP' }]; } }
  }
  /** DIEGO 的命中確認：蓄力只看自己已經按住的步數，沒蓄滿就接不需要蓄力的閃拳 */
  private slugger(me: FighterState, foe: FighterState): void {
    if (me.move === 'diego_ch' && Math.abs(me.x - foe.x) < 135) this.queue = [];
    if (this.queue.length || me.cancelTicks <= 0 || !this.wantCombo) return;
    const r = this.rng, d = Math.abs(me.x - foe.x), ex = me.meter >= 50 && me.meter < 100;
    const go = (m: string): void => { this.wantCombo = false; this.command(m, me, 1); }, can = (m: string): boolean => this.primed(me, m);
    const finish = (): void => {
      if (me.meter >= MAX_METER && can('diego_sp2')) go('diego_sp2'); else if (me.meter >= 100 && can('diego_sp1') && r.chance(0.5)) go('diego_sp1');
      else if (can('diego_s3_h') && d < 70 && r.chance(0.5)) go(ex && r.chance(0.4) ? 'diego_s3_ex' : 'diego_s3_h'); else if (can('diego_s1_m')) go(ex && r.chance(0.5) ? 'diego_s1_ex' : 'diego_s1_m'); else go(ex && r.chance(0.3) ? 'diego_s4_ex' : 'diego_s4_l');
    };
    switch (me.move) {
      case '5LP': this.queue = [{ dir: 5, btn: 'MP' }]; return;
      case '5LK': this.queue = [{ dir: 5, btn: 'MK' }]; return;
      case '2LP': this.queue = [{ dir: 1, btn: 'MP' }]; return;
      case '2LK': this.queue = [{ dir: 1, btn: 'MK' }]; return;
      case '5MP': case '5MK': case '5HP': case '5HK': case '2MP': case '2MK': case '2HP': case 'diego_step': case 'diego_counter': finish(); return;
      default: return;
    }
  }
  /** NAGI 的命中確認：輕斬、輕踢接中攻擊，中重攻擊接特殊技或超必殺 */
  private ronin(me: FighterState, foe: FighterState): void {
    // 怒濤還沒完成就被逼近時放開
    if (me.move === 'nagi_ch' && Math.abs(me.x - foe.x) < 135) this.queue = [];
    if (this.queue.length || me.cancelTicks <= 0 || !this.wantCombo || me.state !== 'attack') return;
    const r = this.rng, d = Math.abs(me.x - foe.x), ex = me.meter >= 50 && me.meter < 100;
    switch (me.move) {
      case '5LP': this.queue = [{ dir: 5, btn: 'MP' }]; return;
      case '5LK': this.queue = [{ dir: 5, btn: 'MK' }]; return;
      case '2LP': this.queue = [{ dir: 2, btn: 'MP' }]; return;
      case '2LK': this.queue = [{ dir: 2, btn: 'MK' }]; return;
      case '5MP': case '5MK': case '5HP': case '5HK': case '2MP': case '2MK': case '2HP': case 'nagi_thrust': case 'nagi_ebb': case 'nagi_hilt':
        this.wantCombo = false;
        this.command(me.meter >= MAX_METER && foe.y === 0 ? 'nagi_sp2' : me.meter >= 100 && r.chance(0.3) ? 'nagi_sp1' : d < 72 && r.chance(0.6) ? (ex && r.chance(0.4) ? 'nagi_s2_ex' : 'nagi_s2_h') : ex && r.chance(0.4) ? 'nagi_s1_ex' : r.chance(0.5) ? 'nagi_s1_h' : 'nagi_s1_m', me, 1, 0); return;
      default: return;
    }
  }
  /** AKANE 的命中確認與翔空。飛行中只看觀察到的位置挑分支：角度對得上就俯衝，正上方用落刃，被對空時翻身離開 */
  private falconer(me: FighterState, foe: FighterState, o: Seen): void {
    const r = this.rng, d = Math.abs(me.x - o.x), ex = me.meter >= 50 && me.meter < 100, move = me.state === 'attack' ? me.move : null;
    if (move === 'akane_ch' && Math.abs(me.x - foe.x) < 135) this.queue = [];
    if (move === 'akane_fly') {
      const ahead = (o.x - me.x) * me.facing > 0, high = -me.y, prey = o.state !== 'down' && o.state !== 'wakeup' && o.y > -30;
      // 每次起飛先決定打法：多半俯衝，少數飛到對手正上方用落刃
      if (this.flightId !== me.attackId) { this.flightId = me.attackId; this.plumb = r.chance(0.25); }
      // 俯衝到腰的高度時前進多遠：65／45／30 度
      const fits = (['LP', 'MP', 'HP'] as const).map((btn, i) => [btn, Math.abs(Math.max(0, high - 30) / Math.tan(([65, 45, 30][i] * Math.PI) / 180) + 46 - d)] as const).sort((a, b) => a[1] - b[1])[0];
      if (prey && o.state === 'attack' && o.moveT < 14 && d < 80 && r.chance(this.t.antiAir * 0.12)) { this.queue = [{ dir: 5, btn: 'LK' }]; return; }
      if (prey && high > 36 && d < 26 && r.chance(this.t.attack * 0.5)) { this.queue = [{ dir: 2, btn: r.pick(['LP', 'MP', 'HP'] as const) }]; return; }
      if (prey && ahead && !this.plumb && high > 40 && fits[1] < 14 && r.chance(this.t.attack * 0.2)) { this.queue = [{ dir: 5, btn: fits[0] }]; return; }
      if (--this.glide <= 0) { this.glide = 6 + Math.floor(r.next() * 10); this.glideDir = this.plumb ? (d > 20 ? (ahead ? 6 : 4) : 5) : high < 62 ? (d > 90 ? 9 : 8) : d > 110 ? 6 : d > 30 ? r.pick([6, 6, 8, 5] as const) : r.pick([4, 5, 7] as const); }
      this.queue = [{ dir: this.glideDir }]; return;
    }
    if (this.queue.length || me.cancelTicks <= 0 || !this.wantCombo || !move) return;
    switch (move) {
      case '5LP': this.queue = [{ dir: 5, btn: 'MP' }]; return;
      case '5LK': this.queue = [{ dir: 5, btn: 'MK' }]; return;
      case '2LP': this.queue = [{ dir: 2, btn: 'MP' }]; return;
      case '2LK': this.queue = [{ dir: 2, btn: 'MK' }]; return;
      case '5MP': case '5MK': case '5HP': case '5HK': case '2MP': case '2MK': case '2HP': case 'akane_thrust': case 'akane_recant': case 'akane_butt': {
        this.wantCombo = false; const bird = birdReady(me), v = ex && r.chance(0.35) ? 'ex' : 'h';
        this.command(bird && me.meter >= MAX_METER && foe.y === 0 && d < 96 ? 'akane_sp2' : bird && me.meter >= 100 && r.chance(0.3) ? 'akane_sp1' : d < 70 && r.chance(0.5) ? `akane_s2_${v}` : bird && d > 84 && r.chance(0.4) ? 'akane_s3_m' : v === 'ex' ? 'akane_s1_ex' : 'akane_s1_m', me, 1, 0); return;
      }
      default: return;
    }
  }
  /** GANZO 的命中確認、重壓續踩與跳躍中的震落。續踩只看自己有沒有打中，和玩家同一個窗口 */
  private smith(me: FighterState, foe: FighterState): void {
    const r = this.rng, d = Math.abs(me.x - foe.x), ex = me.meter >= 50 && me.meter < 100, move = me.state === 'attack' ? me.move : null;
    // 爆氣還沒完成就被逼近時放開
    if (move === 'ganzo_ch' && d < 135) this.queue = [];
    // 跳到對手頭上時改用震落；每次跳躍只決定一次
    if (me.y >= 0) this.judged = false;
    else if (me.state === 'air' && !me.airActed && !this.judged && me.vy > -1.5 && me.y < -36 && d < 58 && foe.y > -20 && foe.state !== 'down' && foe.state !== 'wakeup') { this.judged = true; if (r.chance(0.6)) { this.queue = []; this.command(ex && r.chance(0.3) ? 'ganzo_s2_ex' : r.pick(['ganzo_s2_m', 'ganzo_s2_h'] as const), me, 1); } }
    if (this.queue.length) return;
    if (move?.startsWith('ganzo_s2') && me.follow > 0 && moveOf(me.char, move).stomp && me.t % 6 === 5) { if (r.chance(this.t.combo)) this.queue = [{ dir: 5, btn: 'LK' }]; return; }
    if (me.cancelTicks <= 0 || !this.wantCombo || !move) return;
    switch (move) {
      case '5LP': this.queue = [{ dir: 5, btn: 'MP' }]; return;
      case '5LK': this.queue = [{ dir: 5, btn: 'MK' }]; return;
      case '2LP': this.queue = [{ dir: 2, btn: 'MP' }]; return;
      case '2LK': this.queue = [{ dir: 2, btn: 'MK' }]; return;
      case '5MP': case '5MK': case '5HP': case '5HK': case '2MP': case '2MK': case 'ganzo_belly': case 'ganzo_stomp':
        this.wantCombo = false;
        this.command(me.meter >= MAX_METER && foe.y === 0 ? 'ganzo_sp2' : me.meter >= 100 && r.chance(0.3) ? 'ganzo_sp1' : ex && r.chance(0.35) ? 'ganzo_s6_ex' : d < 110 && r.chance(0.4) ? 'ganzo_s1_l' : 'ganzo_s6_m', me, 1, 0); return;
      default: return;
    }
  }
  /** 前衝途中輸入昇龍指令，派生疾風破浪斬 */
  private gale(move: string, me: FighterState): void { this.dash(6); const q = this.queue.slice(0, 5); this.command(move, me, 1); this.queue = [...q, ...this.queue]; this.hold = 5; }
  /** 看到普通刀刃斬擊的起手：推算剩餘步數，趕得上才以精準彈刀迎擊，每次出招只判斷一次 */
  private deflect(me: FighterState, foe: FighterState, o: Seen): boolean {
    if ((me.char !== 'nagi' && me.char !== 'akane' && me.char !== 'ganzo') || !o.move || this.guardedMove === o.move || me.y < 0) return false;
    const m = moveOf(foe.char, o.move); if (!m.blade || m.kind !== 'normal') return false;
    const left = m.startup - o.moveT - this.t.delay; if (left < 4 || left > 9 || !this.rng.chance(this.t.antiAir * 0.5)) return false;
    this.guardedMove = o.move; this.blockFor = 0; this.queue = [{ dir: 6, btn: 'LP', also: 'MP' }]; this.lastSkill = `${me.char}_parry`; return true;
  }
  /** 極限迴旋拳：真的按住兩鍵計時，到了想要的等級、對手走進拳程才放開；對手逼近時提早放。回傳這一步是否按住 */
  private spin(me: FighterState, o: Seen): boolean {
    if (!this.windGoal) return false;
    this.windHeld++;
    const lv = windLevel(me), d = Math.abs(me.x - o.x), free = me.y === 0 && ['idle', 'walkF', 'walkB', 'crouch'].includes(me.state);
    // 沒有配對成立（例如正好被打中）就放棄
    const lost = this.windHeld > 3 && !me.wind!.n, reach = d < 84 + 10 * lv, prey = grounded(o) && o.state !== 'down' && o.state !== 'wakeup';
    const fire = lv > 0 && free && !this.queue.length && prey && reach && (lv >= this.windGoal || open(o) || (d < 70 && this.rng.chance(0.12)));
    if (!lost && !fire && this.windHeld < 300) return true;
    this.windGoal = this.windHeld = 0; if (fire) { this.lastSkill = 'diego_s5_1'; this.hold = 1; }
    return false;
  }

  /** 這一招現在能不能輸入：蓄力技要已經蓄滿，朱羽的招式要牠在身邊 */
  private primed(me: FighterState, move: string): boolean { const need = moveOf(me.char, move).needs; if ((need === 'bird' && !birdReady(me)) || (need === 'hammer' && !hammerReady(me))) return false; const a = CHARS[me.char].arts?.find((x) => Object.values(x.ground).includes(move)); return !a || charged(me, a); }
  /** 角色目前要用的超必殺：RIN 滿氣且夠近時用鳳凰亂舞 */
  private ultimate(me: FighterState, dist: number): string { return me.char === 'rin' && me.meter >= MAX_METER && dist < 130 ? 'rin_sp2' : me.char === 'rex' && me.meter >= MAX_METER && dist < 170 ? 'rex_sp2' : me.char === 'victor' && me.meter >= MAX_METER && dist < 150 ? 'victor_sp2' : me.char === 'luna' && me.meter >= MAX_METER && dist < 150 ? 'luna_sp2' : me.char === 'diego' && me.meter >= MAX_METER && dist < 140 && this.primed(me, 'diego_sp2') ? 'diego_sp2' : me.char === 'nagi' && me.meter >= MAX_METER && dist < 150 ? 'nagi_sp2' : me.char === 'akane' && me.meter >= MAX_METER && dist < 120 ? 'akane_sp2' : me.char === 'ganzo' && me.meter >= MAX_METER && dist < 200 ? 'ganzo_sp2' : CHARS[me.char].supers[0].move; }

  /** 能量已滿，且沒有自己的超必殺飛行物在場上 */
  private hasSuper(s: MatchState, me: FighterState): boolean { return this.primed(me, CHARS[me.char].supers[0].move) && me.meter >= (moveOf(me.char, CHARS[me.char].supers[0].move).cost ?? MAX_METER) && canFire(s, this.who, moveOf(me.char, CHARS[me.char].supers[0].move)); }
  /** 主力必殺；飛行物還在場上時改用另一招 */
  private rush(s: MatchState, me: FighterState): string { const p = PLANS[me.char]; return canFire(s, this.who, moveOf(me.char, p.rush)) && this.primed(me, p.rush) ? p.rush : p.mix; }

  /** 看到飛行物接近：每顆只判斷一次，選擇防禦或跳過；回傳是否已決定行動。 */
  private faceShot(me: FighterState, o: Seen, busy: boolean): boolean {
    if (!o.shot) { this.shotJudged = false; return false; }
    if (this.shotJudged || busy) return false;
    // 畫面是 delay 步之前的，依速度推算還有幾步到達
    const eta = ((me.x - o.shot.x) * o.shot.dir) / shotSkill(o.shot).speed - this.t.delay;
    if (eta < -6 || eta > 24) return false;
    // 鐵扇：算好時間把普通氣功波打回去
    // NAGI 的逆潮返與 AKANE 的旋羽返只接普通飛行物；超必殺留給防禦與跳躍
    const riposte = me.char === 'nagi' ? 'nagi_s6' : me.char === 'akane' ? 'akane_s4' : null;
    const back = riposte ? (moveOf(o.shot.move.split('_')[0] as CharId, o.shot.move).kind === 'super' ? undefined : { move: me.meter >= 50 && me.meter < 100 && this.rng.chance(0.3) ? `${riposte}_ex` : `${riposte}_m`, motion: [2, 1, 4] }) : CHARS[me.char].specials.find((c) => moveOf(me.char, c.move).reflect);
    if (back) {
      const lead = back.motion.length + moveOf(me.char, back.move).startup;
      // 蒼雷彈速度依強度不同：以碰到身體而非中心的時間計算，扇子才來得及張開
      const at = isPulse(o.shot.kind) ? eta - 30 / shotSkill(o.shot).speed + 1 : eta;
      if (at > lead + 5) return false;
      if (at >= lead - 2 && this.rng.chance(this.t.block)) { this.shotJudged = true; this.blockFor = 0; this.command(back.move, me, 1); return true; }
    }
    // 幻影突拳：算好時間讓飛行物在免疫的幾步內穿過身體
    if (me.char === 'luna' && Math.abs(me.x - o.x) < 260) {
      const at = 34 / shotSkill(o.shot).speed + 8;
      if (eta > at + 3) return false;
      if (eta >= at - 5 && this.rng.chance(this.t.block)) { this.shotJudged = true; this.blockFor = 0; this.command(me.meter >= 50 && me.meter < 100 ? 'luna_s3_ex' : 'luna_s3_h', me, 1); return true; }
    }
    // 幻步閃拳：夠近時穿過飛行物反擊
    if (me.char === 'diego' && Math.abs(me.x - o.x) < 280) {
      const at = 30 / shotSkill(o.shot).speed + 7;
      if (eta > at + 3) return false;
      if (eta >= at - 5 && this.rng.chance(this.t.block)) { this.shotJudged = true; this.blockFor = 0; this.command(me.meter >= 50 && me.meter < 100 ? 'diego_s4_ex' : 'diego_s4_h', me, 1); return true; }
    }
    // 鍛影分身：隱身的幾步裡讓飛行物穿過，或以狂輪抵消
    if (me.char === 'ganzo' && moveOf(o.shot.move.split('_')[0] as CharId, o.shot.move).kind !== 'super') {
      const far = Math.abs(me.x - o.x), at = far > 110 ? 18 : 15 + 90 / shotSkill(o.shot).speed;
      if (eta > at + 3 && eta < at + 14) return false;
      if (eta >= at - 5 && eta <= at + 3 && this.rng.chance(this.t.block * 0.8)) { this.shotJudged = true; this.blockFor = 0; this.command(me.meter >= 50 && me.meter < 100 && this.rng.chance(0.4) ? 'ganzo_s4_ex' : this.rng.pick(['ganzo_s4_m', 'ganzo_s4_h'] as const), me, 1); return true; }
    }
    this.shotJudged = true;
    if (eta > 14 && this.rng.chance(this.t.antiAir * 0.6)) { this.blockFor = 0; this.jumpIn(); return true; }
    if (this.rng.chance(this.t.block)) { this.blockFor = Math.max(0, Math.ceil(eta)) + 14; this.hold = this.rng.chance(0.5) ? 1 : 4; }
    return false;
  }

  /** 看到飛鷹朝自己飛來：每次突擊只判斷一次要不要防 */
  private faceBird(me: FighterState, foe: FighterState, busy: boolean): void {
    const j = foe.bird?.job; if (!j) { this.birdJudged = false; return; }
    if (this.birdJudged || busy || j.t < this.t.delay - 4 || !birdThreat(foe, me.x)) return;
    this.birdJudged = true; if (this.rng.chance(this.t.block)) { this.blockFor = 26; this.hold = this.rng.chance(0.5) ? 1 : 4; }
  }

  private think(s: MatchState, me: FighterState, foe: FighterState, o: Seen): void {
    const dist = Math.abs(me.x - o.x);
    const busy = me.state === 'attack' || me.state === 'hitstun' || me.state === 'airhit' || me.state === 'down' || me.state === 'wakeup' || me.state === 'grab' || me.state === 'throw';
    if (this.faceShot(me, o, busy)) return;
    if (foe.bird) this.faceBird(me, foe, busy);
    if (!busy && o.state === 'attack' && dist < 130 && this.deflect(me, foe, o)) return;
    // 看到攻擊：每一招只判斷一次要不要防
    if (o.state === 'attack' && o.move && !moveOf(foe.char, o.move).fly) {
      const m = moveOf(foe.char, o.move);
      const key = `${o.move}:${o.moveT <= this.t.delay ? 'new' : 'old'}`;
      const reach = m.area ? superSkill(m.area).range : (m.box ? m.box[0] + m.box[2] : 0) + (m.motion?.dx ?? 0) + 30;
      if (this.guardedMove !== o.move && key.endsWith('new') && dist < reach + 20) {
        this.guardedMove = o.move;
        if (this.rng.chance(this.t.block)) {
          this.blockFor = m.area ? m.freeze!.ticks + m.startup + m.active : totalTicks(m) + (isSix(foe.char) ? m.freeze?.ticks ?? 0 : 0);
          this.hold = m.guard === 'low' ? 1 : m.guard === 'overhead' ? 4 : me.char === 'diego' || this.rng.chance(0.5) ? 1 : 4;
        }
      }
      // 看到收招破綻：反擊
      if (o.moveT > m.startup + m.active && dist < 95 && !busy && this.wait <= 0 && this.rng.chance(this.t.punish)) {
        this.blockFor = 0; this.wait = this.t.interval;
        // 對手落空且還有足夠的收招時間，才敢用重斬
        if ((me.char === 'nagi' || me.char === 'akane') && foe.state === 'attack' && dist < 92 && totalTicks(m) - o.moveT - this.t.delay > 21) { this.wantCombo = this.rng.chance(this.t.combo); this.queue = [{ dir: 5, btn: 'HP' }]; return; }
        this.punish(s, me, dist); return;
      }
    } else if (o.state === 'grab') {
      // 看到對手抓空：每次只判斷一次要不要反擊
      if (o.t > 6 && this.guardedMove !== 'grab' && dist < 95 && !busy) {
        this.guardedMove = 'grab';
        if (this.rng.chance(this.t.punish)) { this.wait = this.t.interval; this.punish(s, me, dist); return; }
      }
    } else this.guardedMove = '';

    if (this.blockFor > 0) { this.blockFor--; this.exchanged = true; return; }
    if (busy) { this.exchanged = true; this.hold = me.char !== 'diego' && this.rng.chance(0.5) ? 4 : 1; this.wait = 0; return; }
    if (this.stalk > 0) {
      this.stalk--;
      if (!throwable(o) || dist > 150) this.stalk = 0;
      else if (dist <= GRAB_AT - 4) { this.grab(me, foe); return; }
      else { this.hold = 6; return; }
    }
    if (--this.wait > 0) return;
    this.wait = this.t.interval + Math.floor(this.rng.next() * this.t.interval);
    this.wantCombo = this.rng.chance(this.t.combo);

    const plan = PLANS[me.char], room = me.facing > 0 ? me.x - STAGE_MARGIN : STAGE_W - STAGE_MARGIN - me.x;
    if (this.exchanged) { this.exchanged = false; if (this.spacing <= 0 && this.rng.chance(plan.retreat)) this.spacing = 70 + Math.floor(this.rng.next() * 110); }
    // 背後沒有空間就不再退；自己沒有飛行物卻被對手牽制時，留在遠處只會挨打，改為進攻
    if ((room < 40 && dist < plan.space[0]) || (!plan.zone && o.shot)) this.spacing = 0;

    // 被打飛的對手不能追打：不出任何招式，先靠近準備起身壓制，或趁機拉開
    if (o.state === 'airhit') { if (this.spacing > 0) { this.keepAway(dist, plan); return; } this.hold = dist > 60 ? 6 : 5; return; }

    // 鎖鏈剛把對手拉到面前：接輕斬
    if (me.char === 'hayate' && this.lastSkill === 'hayate_special1' && foe.state === 'hitstun' && o.state === 'hitstun' && dist < 80) { this.lastSkill = ''; this.wantCombo = true; this.queue = [{ dir: 5, btn: 'LP' }]; this.wait = 0; return; }
    const use = useSuper(me.char);
    if (use && this.hasSuper(s, me) && (!isSix(me.char) || me.char === 'kenji' || me.meter >= MAX_METER || (foe.y === 0 && this.rng.chance(0.4)))) { const p = use(o, dist); if (p > 0 && this.rng.chance(this.t.punish * p)) { this.command(this.ultimate(me, dist), me); return; } }

    // 對空
    if (o.y < -18 && dist < 110) {
      // 虛嵐之構騙到起跳時早有準備
      if (this.rng.chance(this.t.antiAir * (this.lastSkill.startsWith('nagi_s5') ? 1.6 : 1))) this.command((me.char === 'nagi' || me.char === 'akane') && me.meter >= 50 && me.meter < 100 && this.rng.chance(0.4) ? `${me.char}_s2_ex` : me.char === 'kenji' && (me.boost || (me.meter >= 50 && me.meter < 200 && this.rng.chance(0.5))) ? 'kenji_s2_ex' : me.char === 'rin' && me.meter >= 50 && me.meter < 100 && this.rng.chance(0.4) ? 'rin_s4_ex' : me.char === 'rex' && me.meter >= 50 && me.meter < 100 && this.rng.chance(0.4) ? 'rex_s2_ex' : me.char === 'luna' && me.meter >= 50 && me.meter < 100 && this.rng.chance(0.4) ? 'luna_s2_ex' : me.char === 'diego' && me.meter >= 50 && me.meter < 100 && this.rng.chance(0.4) && this.primed(me, 'diego_s3_ex') ? 'diego_s3_ex' : PLANS[me.char].antiAir, me);
      else this.hold = 4;
      return;
    }
    // 對手倒地且離得夠遠，或隔著整個畫面時集中月影
    if (me.char === 'luna' && !me.boost && !o.shot && ((o.state === 'down' && dist > 135) || (dist > 225 && o.state !== 'attack')) && this.rng.chance(0.4)) { this.command('luna_ch', me, 2, 1); return; }
    // 對手倒地或隔著整個畫面時才解放怒濤
    if (me.char === 'nagi' && !me.surge && !me.surgeCool && !o.shot && ((o.state === 'down' && dist > 120) || (dist > 220 && o.state !== 'attack')) && this.rng.chance(0.4)) { this.command('nagi_ch', me, 2, 1); return; }
    if (me.char === 'akane' && birdReady(me) && !o.shot) {
      // 有空檔時完成共鳴；隔著中遠距離時起飛，從上方切入
      const idle = (o.state === 'down' && dist > 120) || (dist > 220 && o.state !== 'attack');
      if (!me.surge && !me.surgeCool && idle && this.rng.chance(0.4)) { this.command('akane_ch', me, 2, 1); return; }
      if (dist > 130 && dist < 260 && o.state !== 'down' && this.rng.chance(0.1)) { this.glide = 0; this.command(me.meter >= 50 && me.meter < 100 && this.rng.chance(0.25) ? 'akane_s5_ex' : this.rng.pick(['akane_s5_l', 'akane_s5_m', 'akane_s5_h'] as const), me); return; }
    }
    // 對手倒地或隔著整個畫面時才爆氣
    if (me.char === 'ganzo' && !me.surge && !me.surgeCool && !o.shot && ((o.state === 'down' && dist > 120) || (dist > 220 && o.state !== 'attack')) && this.rng.chance(0.4)) { this.command('ganzo_ch', me, 2, 1); return; }
    if (me.char === 'diego') {
      const down = o.state === 'down', safe = !o.shot && o.state !== 'attack';
      if (!me.boost && safe && !this.windGoal && ((down && dist > 120) || dist > 230) && this.rng.chance(0.35)) { this.command('diego_ch', me, 2, 1); return; }
      // 有空檔時開始按住雙鍵；離得越遠、時間越多，目標等級越高
      if (!this.windGoal && safe && (down || dist > 105) && this.rng.chance(0.3)) { this.windGoal = down || dist > 200 ? this.rng.pick([2, 3, 3, 4] as const) : this.rng.pick([1, 1, 2, 3] as const); this.windHeld = 0; }
    }
    // 起身壓制前先靠近，不打無敵中的對手
    if (o.state === 'down' || o.state === 'wakeup') { if (this.spacing > 0) { this.keepAway(dist, plan); return; } this.hold = dist > 60 ? 6 : this.rng.chance(0.3) ? 4 : 5; return; }

    const losing = me.hp < foe.hp - 200;
    if (this.zone(s, me, o, dist)) return;
    if (this.tryGrab(me, foe, o, dist)) return;
    const atk = this.t.attack + (losing ? 0.12 : 0);
    if (this.spacing > 0) this.footsies(s, me, dist, atk); else this.press(s, me, o, dist, atk);
  }

  /** 貼身時混用摔技；對手一直防禦時提高比例，並主動走近去抓。 */
  private tryGrab(me: FighterState, foe: FighterState, o: Seen, dist: number): boolean {
    if (!throwable(o)) return false;
    const guarding = this.turtle >= TURTLE, p = this.t.grab * PLANS[me.char].grab * (guarding ? 2.4 : 1);
    if (dist <= GRAB_AT) { if (!this.rng.chance(p)) return false; this.grab(me, foe); return true; }
    if (!guarding || dist > 130 || this.spacing > 0 || !this.rng.chance(p)) return false;
    this.stalk = 40; this.hold = 6;
    return true;
  }
  /** 自己背後是牆時多用背摔換邊，對手背後是牆時多用前摔壓在牆角 */
  private grab(me: FighterState, foe: FighterState): void {
    const wall = (f: FighterState): number => (f.facing > 0 ? f.x - STAGE_MARGIN : STAGE_W - STAGE_MARGIN - f.x);
    const back = this.rng.chance(wall(me) < 90 ? 0.8 : wall(foe) < 90 ? 0.1 : 0.35);
    this.stalk = 0; this.turtle *= 0.4; this.exchanged = true;
    this.queue = [{ dir: back ? 4 : 5 }, { dir: back ? 4 : 5, grab: true }];
  }

  /** 中遠距離牽制：依對手動作決定要不要出手；限制與玩家相同，仍走一般指令輸入。 */
  private zone(s: MatchState, me: FighterState, o: Seen, dist: number): boolean {
    const { zone: move, zoneRate = 1, rushZone = 0.2, follow, gap = 70 } = PLANS[me.char];
    // 放出慢速水輪後，收招立刻前衝：對手還在應付水輪時就貼上去
    if (follow && this.covered) { this.covered = false; if (dist > 84 && o.y >= 0) { this.dash(6); this.wait = 0; return true; } }
    // 對手在空中時會直接越過，不浪費
    if (!move || dist <= 108 || o.y < 0 || o.state === 'prejump' || o.state === 'airhit' || dist > (moveOf(me.char, move).projectile === 'quake' ? 270 : reachOf(me.char, move))) return false;
    const far = dist > 175, still = o.state === 'idle' || o.state === 'crouch' || o.state === 'walkB' || o.state === 'attack' || o.state === 'land';
    // KENJI 的蒼雷轟滅砲只要一格能量，克制使用次數，把能量留給 EX 與第二招超必殺
    if (me.char !== 'rin' && me.char !== 'rex' && me.char !== 'victor' && me.char !== 'luna' && me.char !== 'diego' && me.char !== 'nagi' && me.char !== 'akane' && me.char !== 'ganzo' && this.hasSuper(s, me) && this.rng.chance((me.char === 'kenji' ? 0.4 : 1) * this.t.punish * (o.state === 'attack' || o.state === 'land' ? 0.5 : far ? 0.25 : 0.15))) { this.command(CHARS[me.char].supers[0].move, me); return true; }
    if (me.char === 'victor') {
      // 遠處先放刃盾，蓄滿後讓氣彈穿過去；更遠且沒有威脅時凝聚超載
      if (dist > 215 && !me.boost && !o.shot && o.state !== 'attack' && this.rng.chance(0.35)) { this.command('victor_ch', me, 2, 1); return true; }
      if (dist > 130 && canFire(s, this.who, moveOf(me.char, 'victor_s3')) && this.rng.chance(0.07)) { this.command('victor_s3', me); this.hold = 1; return true; }
      if (!this.primed(me, move)) { if (!this.rng.chance(0.3)) return false; this.hold = 1; return true; }
    }
    if (this.zoneWait > 0 || !canFire(s, this.who, moveOf(me.char, move)) || !this.primed(me, move)) return false;
    // 遠距離放心發射；中距離要看對手是否停著、後退或出招，正在衝過來就先不放
    if (!this.rng.chance(this.t.attack * zoneRate * (far ? 0.85 : still ? ZONE_MID : rushZone))) return false;
    if (me.char === 'kenji') {
      // 遠處的空檔先凝聚雷氣，其餘以不同速度的蒼雷彈牽制
      if (!me.boost && dist > 200 && o.state !== 'attack' && !o.shot && this.rng.chance(0.3)) { this.command('kenji_ch', me, 2, 1); this.zoneWait = gap; return true; }
      this.command(this.rng.pick(['kenji_s1_l', 'kenji_s1_m', 'kenji_s1_m', 'kenji_s1_h'] as const), me);
    } else if (me.char === 'rin') this.command(this.rng.pick(['rin_s1_l', 'rin_s1_m', 'rin_s1_m', 'rin_s1_h'] as const), me);
    else if (me.char === 'rex') this.command(this.rng.pick(['rex_s1_l', 'rex_s1_m', 'rex_s1_m', 'rex_s1_h'] as const), me);
    else if (me.char === 'victor') { this.command(me.meter >= 50 && me.meter < 100 && this.rng.chance(0.2) ? 'victor_s1_ex' : this.rng.pick(['victor_s1_l', 'victor_s1_m', 'victor_s1_m', 'victor_s1_h'] as const), me); this.hold = 1; }
    // 龍捲逼跳，偶爾改用同樣起手的假動作
    else if (me.char === 'nagi') this.command(this.rng.chance(0.22) ? 'nagi_s5_l' : this.rng.pick(['nagi_s1_l', 'nagi_s1_m', 'nagi_s1_m', 'nagi_s1_h'] as const), me);
    // 依距離派出朱羽：中距斜衝、遠距滑翔，偶爾用迴旋連擊
    else if (me.char === 'akane') this.command(me.meter >= 50 && me.meter < 100 && this.rng.chance(0.2) ? 'akane_s3_ex' : dist < 125 ? 'akane_s3_l' : dist < 220 ? 'akane_s3_m' : 'akane_s3_h', me);
    // 依距離選擲鎚的強度，偶爾用分身切入
    else if (me.char === 'ganzo') this.command(this.rng.chance(0.16) ? this.rng.pick(['ganzo_s4_l', 'ganzo_s4_m', 'ganzo_s4_h'] as const) : me.meter >= 50 && me.meter < 100 && this.rng.chance(0.25) ? 'ganzo_s6_ex' : dist < 130 ? 'ganzo_s6_l' : dist < 205 ? 'ganzo_s6_m' : 'ganzo_s6_h', me);
    else this.command(move, me);
    this.covered = true; this.zoneWait = gap + Math.floor(this.rng.next() * gap);
    return true;
  }

  /** 依比重選一招搆得到的必殺；沒有可用的就回傳 false。 */
  private skill(s: MatchState, me: FighterState, dist: number): boolean {
    // GANZO 面對一直防禦的對手：爆爐重摔，搆不到時用開山重鎚
    if (me.char === 'ganzo' && this.turtle >= TURTLE && dist < 100 && this.rng.chance(0.55)) { this.command(dist <= 62 ? (me.meter >= 50 && me.meter < 100 && this.rng.chance(0.4) ? 'ganzo_s5_ex' : 'ganzo_s5_h') : dist <= 70 ? 'ganzo_s5_h' : 'ganzo_split', me); this.turtle *= 0.4; return true; }
    // KENJI 面對一直防禦的對手：蓄滿的震地雷掌破防
    if (me.char === 'kenji' && this.turtle >= TURTLE && dist < 105 && this.rng.chance(0.5)) { this.command('kenji_s4_2', me, 2, 1); this.turtle *= 0.3; return true; }
    // REX 面對一直防禦的對手：飛龍烈焰踢從上方破蹲防
    if (me.char === 'rex' && this.turtle >= TURTLE && dist < 170 && this.rng.chance(0.4)) { this.command(dist < 110 ? 'rex_s4_l' : 'rex_s4_m', me); this.turtle *= 0.5; return true; }
    // NAGI 面對蹲防：裂地斬或斷浪重斬從上方打
    if (me.char === 'nagi' && this.turtle >= TURTLE && dist < 170 && this.rng.chance(0.5)) { this.command(dist < 84 && this.rng.chance(0.4) ? 'nagi_crash' : me.meter >= 50 && me.meter < 100 && this.rng.chance(0.3) ? 'nagi_s4_ex' : 'nagi_s4_m', me); this.turtle *= 0.4; return true; }
    // AKANE 面對蹲防：落斬從上方打
    if (me.char === 'akane' && this.turtle >= TURTLE && dist < 96 && this.rng.chance(0.4)) { this.command('akane_fell', me); this.turtle *= 0.4; return true; }
    const list = PLANS[me.char].skills.filter(([m]) => dist <= reachOf(me.char, m) && this.primed(me, m) && canFire(s, this.who, moveOf(me.char, m)))
      .map(([m, w]) => [m, m === this.lastSkill ? w * REPEAT : w] as const);
    let x = this.rng.next() * list.reduce((n, [, w]) => n + w, 0);
    for (const [m, w] of list) if ((x -= w) < 0) { this.command(m, me); return true; }
    return false;
  }

  /** 只移動不出招：退到想要的距離，太遠則慢慢靠回來，剛好時前後踏步。 */
  private keepAway(dist: number, { space: [min, max] }: Plan): void {
    const r = this.rng;
    if (dist < min) { if (r.chance(0.35)) this.dash(4); else this.hold = 4; }
    else if (dist > max) this.hold = 6;
    else this.hold = r.pick([4, 6, 5, 1, 4, 6]);
  }

  /** 保持距離：搆得到時以必殺牽制，其餘時間走位。飛行物由 zone 負責。 */
  private footsies(s: MatchState, me: FighterState, dist: number, atk: number): void {
    const plan = PLANS[me.char], arm = plan.arm ?? 0;
    // 長兵器在對手搆不到的距離先出手
    if (arm && dist > 70 && dist <= 88 + arm && this.rng.chance(atk * 0.4)) { this.queue = [{ dir: 5, btn: this.rng.pick(['HP', 'HK', 'LP'] as const) }]; return; }
    if (dist > 82 && this.rng.chance(atk * plan.poke) && this.skill(s, me, dist)) return;
    // 對手黏上來時先用快招逼退
    if (dist < 60 && this.rng.chance(atk * 0.4)) { this.queue = [{ dir: 5, btn: 'LP' }]; return; }
    this.keepAway(dist, plan);
  }

  /** 主動進攻：靠近後混用必殺與普通技。 */
  private press(s: MatchState, me: FighterState, o: Seen, dist: number, atk: number): void {
    const r = this.rng, plan = PLANS[me.char], arm = plan.arm ?? 0;
    if (dist > 170) { if (r.chance(0.3)) this.dash(6); else this.hold = 6; return; }
    if (me.char === 'rin') {
      // 月影步貼近；背後是牆時偶爾後跳，再蹬牆跳回場內
      const room = me.facing > 0 ? me.x - STAGE_MARGIN : STAGE_W - STAGE_MARGIN - me.x;
      if (dist > 100 && dist < 165 && r.chance(0.12)) { this.command('rin_ch', me); return; }
      if (room < 45 && dist < 115 && r.chance(0.16)) { this.wallLeap(); return; }
    }
    // 戰術飛膝與突進拳切入
    if (me.char === 'victor' && dist > 88 && dist < 138 && r.chance(atk * 0.3)) { this.queue = [dist < 112 ? { dir: 6, btn: 'MK' } : { dir: 6, btn: 'HP' }]; return; }
    // 跨步直拳、下砸拳切入
    if (me.char === 'diego' && dist > 80 && dist < 116 && r.chance(atk * 0.35)) { this.queue = [{ dir: 6, btn: 'MP' }]; return; }
    if (me.char === 'luna') {
      // 空襲切入；對手蹲著等對空時少用。近一點改用肘擊與膝擊
      if (dist > 95 && dist < 200 && r.chance(o.state === 'crouch' ? 0.06 : 0.16)) { this.command(me.meter >= 50 && me.meter < 100 && r.chance(0.2) ? 'luna_s5_ex' : dist < 130 ? 'luna_s5_l' : dist < 170 ? 'luna_s5_m' : 'luna_s5_h', me); return; }
      if (dist > 78 && dist < 118 && r.chance(atk * 0.3)) { this.queue = [{ dir: 6, btn: dist < 98 ? 'MK' : 'HP' }]; return; }
    }
    // 前衝派生疾風破浪斬切入；中距離用拔刀斬與突刺牽制
    if (me.char === 'nagi') {
      if (dist > 112 && dist < 178 && o.state !== 'attack' && r.chance(0.13)) { this.gale(me.meter >= 50 && me.meter < 100 && r.chance(0.3) ? 'nagi_s3_ex' : dist < 140 ? 'nagi_s3_m' : 'nagi_s3_h', me); return; }
      if (dist > 80 && dist < 108 && r.chance(atk * 0.45)) { this.queue = [r.chance(0.55) ? { dir: 5, btn: 'MP' } : { dir: 6, btn: 'MP' }]; return; }
    }
    // 長刺與中斬在對手搆不到的距離先出手
    if (me.char === 'akane' && dist > 84 && dist < 124 && r.chance(atk * 0.28)) { this.queue = [dist < 106 && r.chance(0.5) ? { dir: 5, btn: 'MP' } : { dir: 6, btn: 'MP' }]; return; }
    // 巨腹突進與鎖鏈逆掃切入
    if (me.char === 'ganzo' && dist > 84 && dist < 135 && r.chance(atk * 0.3)) { this.queue = [dist < 108 && r.chance(0.6) ? { dir: 6, btn: 'MP' } : { dir: 4, btn: 'MP' }]; return; }
    // 烈焰疾走切入，途中再依距離選派生
    if (me.char === 'rex' && dist > 105 && dist < 185 && r.chance(0.16)) { this.command('rex_ch', me); return; }
    if (dist > 82 + arm) {
      if (!useSuper(me.char) && this.hasSuper(s, me) && dist < 125 && r.chance(this.t.punish * 0.3)) { this.command(CHARS[me.char].supers[0].move, me); return; }
      if (dist < 135 && r.chance(atk * plan.poke) && this.skill(s, me, dist)) return;
      if (r.chance(me.char === 'luna' ? 0.2 : 0.12)) { if (me.char === 'rin' && dist < 135 && r.chance(0.45)) this.stompIn(); else this.jumpIn(); }
      else this.hold = r.chance(0.7) ? 6 : r.pick([5, 4]);
      return;
    }
    if (!r.chance(atk)) { this.hold = r.pick([4, 1, 6, 5]); return; }
    if (r.chance(plan.near) && this.skill(s, me, dist)) return;
    if (me.char === 'rin') {
      const [dir, btn] = dist < 54 ? r.pick([[5, 'LP'], [5, 'LP'], [5, 'MP'], [2, 'MK'], [5, 'HP'], [2, 'LK']] as const) : r.pick([[5, 'MK'], [5, 'MK'], [5, 'HK'], [6, 'HK'], [2, 'HK'], [5, 'HP']] as const);
      this.queue = [{ dir, btn }]; return;
    }
    if (me.char === 'luna') {
      const [dir, btn] = dist < 58 ? r.pick([[5, 'LP'], [5, 'LP'], [2, 'LK'], [5, 'MP'], [2, 'MK'], [5, 'HP']] as const) : r.pick([[5, 'MK'], [5, 'MK'], [2, 'MK'], [5, 'HK'], [2, 'HK'], [4, 'MP']] as const);
      this.queue = [{ dir, btn }]; return;
    }
    if (me.char === 'victor') {
      // 蹲姿普通技以左下輸入，出招時不中斷蓄力
      const [dir, btn] = dist < 58 ? r.pick([[1, 'LP'], [1, 'LK'], [5, 'LP'], [1, 'MP'], [1, 'MK'], [5, 'HP']] as const) : r.pick([[1, 'MK'], [1, 'MK'], [5, 'MK'], [5, 'HK'], [6, 'MK'], [6, 'HP'], [1, 'HK'], [4, 'HK']] as const);
      this.queue = [{ dir, btn }]; this.hold = 1; return;
    }
    if (me.char === 'diego') {
      const low = o.state === 'crouch';
      const [dir, btn] = dist < 54 ? r.pick([[1, 'LP'], [1, 'LK'], [5, 'LP'], [5, 'LK'], [5, 'MP'], [1, 'MK'], [low ? 6 : 5, 'HP']] as const) : r.pick([[5, 'MP'], [5, 'MP'], [1, 'MP'], [5, 'HP'], [5, 'HK'], [4, 'MP'], [1, 'HK']] as const);
      this.queue = [{ dir, btn }]; this.hold = 1; return;
    }
    if (me.char === 'nagi') {
      const [dir, btn] = dist < 58 ? r.pick([[5, 'LP'], [5, 'LP'], [2, 'LK'], [5, 'MP'], [2, 'MK'], [5, 'LK'], [6, 'MK']] as const) : r.pick([[5, 'MP'], [5, 'MP'], [5, 'MK'], [2, 'MK'], [5, 'HK'], [2, 'HK'], [4, 'MP']] as const);
      this.queue = [{ dir, btn }]; return;
    }
    if (me.char === 'akane') {
      const [dir, btn] = dist < 62 ? r.pick([[5, 'LP'], [5, 'LP'], [2, 'LK'], [5, 'LK'], [4, 'MK'], [2, 'MK'], [4, 'MP']] as const) : r.pick([[5, 'MP'], [5, 'MP'], [2, 'MP'], [4, 'MP'], [5, 'HK'], [2, 'HP'], [6, 'MP']] as const);
      this.queue = [{ dir, btn }]; return;
    }
    if (me.char === 'ganzo') {
      const [dir, btn] = dist < 62 ? r.pick([[5, 'LP'], [5, 'LK'], [2, 'LK'], [2, 'LP'], [5, 'MK'], [5, 'MP'], [6, 'MK']] as const) : r.pick([[5, 'MP'], [5, 'MP'], [2, 'MP'], [6, 'MP'], [2, 'MK'], [5, 'HP'], [2, 'HP'], [5, 'HK']] as const);
      this.queue = [{ dir, btn }]; return;
    }
    if (me.char === 'rex') {
      const [dir, btn] = dist < 56 ? r.pick([[5, 'LP'], [5, 'LP'], [5, 'MP'], [2, 'LK'], [2, 'MK'], [5, 'HP']] as const) : r.pick([[5, 'MK'], [2, 'MK'], [5, 'HK'], [5, 'HP'], [2, 'HK']] as const);
      this.queue = [{ dir, btn }]; return;
    }
    if (me.char === 'kenji') {
      // 近身以輕拳、中拳起連段，中距離用中腳
      const [dir, btn] = dist < 56 ? r.pick([[5, 'LP'], [5, 'LP'], [5, 'MP'], [2, 'MK'], [5, 'HP']] as const) : r.pick([[5, 'MK'], [5, 'MK'], [2, 'MK'], [5, 'HP'], [5, 'HK'], [2, 'HK']] as const);
      this.queue = [{ dir, btn }]; return;
    }
    if (dist < 54 + arm * 0.4) { this.queue = [{ dir: 5, btn: r.pick(isTide(me.char) ? (['LP', 'LP', 'LK'] as const) : (['LP', 'LP', 'HP'] as const)) }]; return; }
    const x = r.next();
    // 重斬起手慢的角色，貼身多用輕斬起連段
    if (isTide(me.char) && x < 0.5) { this.queue = [{ dir: 5, btn: x < 0.36 ? 'LP' : dist > 60 && moveOf(me.char, '5HP').startup < 17 ? 'HP' : 'HK' }]; return; }
    if (x < 0.3) this.queue = [{ dir: 5, btn: 'HP' }];
    else if (x < 0.5) this.queue = [{ dir: 5, btn: 'HK' }];
    else if (x < 0.75) this.queue = [{ dir: 2, btn: r.pick(['LK', 'HK'] as const) }];
    else this.queue = [{ dir: 5, btn: 'LK' }];
  }

  private punish(s: MatchState, me: FighterState, dist: number): void {
    if (this.hasSuper(s, me) && this.rng.chance((me.char === 'rin' || me.char === 'rex' || me.char === 'victor' || me.char === 'luna' || me.char === 'diego' || me.char === 'nagi' || me.char === 'akane' || me.char === 'ganzo') && me.meter < MAX_METER ? 0.2 : 0.6)) { this.command(this.ultimate(me, dist), me); return; }
    if (dist < 60) { this.wantCombo = this.rng.chance(this.t.combo); this.queue = [{ dir: 5, btn: dist < 48 || isTide(me.char) ? 'LP' : 'HP' }]; }
    else this.command(this.rush(s, me), me);
  }

  private dash(dir: 4 | 6): void {
    this.queue = [{ dir: 5 }, { dir }, { dir }, { dir: 5 }, { dir }, { dir: 5 }];
    this.hold = dir === 6 ? 5 : 4;
  }

  private jumpIn(): void {
    const btn = this.rng.pick(['HP', 'HK', 'LK'] as const);
    const q: Key[] = [{ dir: 9 }, { dir: 9 }];
    for (let i = 0; i < 24; i++) q.push({ dir: 5 });
    q.push({ dir: 5, btn });
    this.queue = q;
  }

  /** 跳到對手頭上，下落時踩踏 */
  private stompIn(): void { this.queue = [{ dir: 9 }, { dir: 9 }, ...Array<Key>(27).fill({ dir: 5 }), { dir: 2, btn: 'MK' }]; }
  /** 後跳貼牆，再新輸入反方向上蹬回場內 */
  private wallLeap(): void { this.queue = [{ dir: 7 }, { dir: 7 }, ...Array<Key>(18).fill({ dir: 5 }), { dir: 9 }, { dir: 9 }, ...Array<Key>(26).fill({ dir: 5 }), { dir: 5, btn: 'HK' }]; }

  /** 將指令拆成逐步方向輸入，最後一步同時按攻擊。 */
  /** charge：可蓄力的招式要蓄多少（0～1），省略時隨機；放開的時機與玩家一樣由按鍵決定 */
  private command(move: string, me: FighterState, each: 1 | 2 = 2, charge?: number): void {
    const own = CHARS[me.char].commands?.find((x) => x.move === move);
    if (own && (me.char === 'victor' || me.char === 'diego' || me.char === 'nagi' || me.char === 'akane' || me.char === 'ganzo')) { this.queue = [{ dir: own.dirs[0], btn: own.button }]; return; }
    // 蓄力不足：對空改用上挑重拳，其餘繼續蹲防蓄力
    if (!this.primed(me, move)) { this.hold = 1; if (move.startsWith('victor_s2')) this.queue = [{ dir: 1, btn: 'HP' }]; else if (move.startsWith('diego_s3')) this.queue = [{ dir: 5, btn: 'HK' }]; return; }
    const c = inputOf(me.char, move);
    if (!c) return;
    this.lastSkill = move;
    // 連打技：按住方向，隔步按下指定次數
    const tap = CHARS[me.char].arts?.find((x) => x.taps && Object.values(x.ground).includes(move))?.taps;
    if (tap) { const k: Key = { dir: c.motion[0], btn: c.buttons[0], also: c.buttons[1] }; this.queue = Array.from({ length: tap.n * 2 - 1 }, (_, i) => (i % 2 ? { dir: c.motion[0] } : k)); return; }
    const q: Key[] = [], hold = CHARS[me.char].arts?.find((x) => Object.values(x.ground).includes(move))?.charge;
    // 最初的方向已經蓄滿，只輸入其餘方向
    const path = hold ? c.motion.slice(1) : c.motion;
    path.forEach((dir, i) => {
      q.push({ dir });
      if (each === 2 && i < path.length - 1) q.push({ dir });
    });
    q[q.length - 1] = { dir: path[path.length - 1], btn: c.buttons[0], also: c.buttons[1] };
    const m = moveOf(me.char, move), need = m.focus ? m.focus + 6 : move.startsWith('kenji_s4_') && m.crush ? 66 : 0;
    for (let i = 0; i < need * (charge ?? 0); i++) q.push(q[q.length - 1]);
    const h = m.hold;
    if (h) { const k = charge ?? (this.rng.chance(0.6) ? 0 : this.rng.next()); if (k > 0) for (let i = 0; i < h.at + 2 + Math.ceil(k * h.max); i++) q.push(q[q.length - 1]); }
    this.queue = q;
  }
}

export function toMask(k: { dir: number; btn?: AttackButton; also?: AttackButton; grab?: boolean }, facing: 1 | -1): InputMask {
  const h = ((k.dir - 1) % 3 - 1) * facing;
  const v = Math.floor((k.dir - 1) / 3) - 1;
  return (h > 0 ? Btn.R : h < 0 ? Btn.L : 0) | (v > 0 ? Btn.U : v < 0 ? Btn.D : 0) | (k.btn ? Btn[k.btn] : 0) | (k.also ? Btn[k.also] : 0) | (k.grab ? Btn.LP | Btn.LK : 0);
}
