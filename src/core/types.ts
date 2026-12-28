import type { Shot } from './chi.mjs';
import type { Grapple, GrapplePose } from './grapple.mjs';
import type { SuperCast, SuperId } from './supers.mjs';

/** 核心共用型別。此目錄不得依賴 Phaser、DOM 或真實時間。 */

/** 裝置無關的按住遮罩（絕對方向）。 */
export const Btn = {
  U: 1, D: 2, L: 4, R: 8,
  LP: 16, HP: 32, LK: 64, HK: 128,
} as const;
export type InputMask = number;
export type AttackButton = 'LP' | 'HP' | 'LK' | 'HK';
export const ATTACK_BUTTONS: readonly AttackButton[] = ['LP', 'HP', 'LK', 'HK'];

/** x、y、寬、高。腳底中心為原點，正 x 朝前、正 y 朝下。 */
export type Rect = readonly [number, number, number, number];
export interface WorldRect { x: number; y: number; w: number; h: number }

/** chi、nova 為 KENJI；thunder 為 REX 的蒼雷穿波，tide 為 RIN 的碧潮輪 */
export type ProjectileKind = 'chi' | 'nova' | 'thunder' | 'tide';
/** 場上的飛行物；move 為發射它的招式 */
export interface Projectile extends Shot { kind: ProjectileKind; move: string }

/** 範圍型超必殺的一次施放。t 與出招步數同步，停頓時不前進 */
export interface Cast extends SuperCast {
  move: string; t: number; attackId: number;
  /** 首次命中前對手已承受的連擊數；同一招各段以此計算連段修正。-1 為尚未命中 */
  base: number;
}

export type CharId = 'rex' | 'kenji' | 'rin' | 'victor' | 'luna' | 'diego';
export type GuardClass = 'mid' | 'overhead' | 'low';
export type MoveKind = 'normal' | 'special' | 'super';
export type Stance = 'stand' | 'crouch' | 'air';

export interface HitSegment {
  /** 有效期內第幾步開始／結束（1 起算，含兩端） */
  from: number; to: number;
  damage: number; push: number; knockdown: boolean;
  /** 這一段專用的攻擊框；省略時用招式的 box */
  box?: Rect;
  /** 拳腳前端的位置；接觸點取對手身上最靠近它的一點。省略時取交疊中心 */
  tip?: readonly [number, number];
}

export interface MoveDef {
  id: string;
  name: string;
  /** 英文招名，用於超必殺演出 */
  en?: string;
  command: string;
  kind: MoveKind;
  stance: Stance;
  startup: number; active: number; recovery: number;
  guard: GuardClass;
  hitstun: number; blockstun: number; hitstop: number;
  box: Rect | null;
  hits: HitSegment[];
  /** 起手結束時發射飛行物；場上已有自己的飛行物時不能使用 */
  projectile?: ProjectileKind;
  /** 範圍型超必殺：攻擊範圍與傷害由 core/supers.mjs 決定，本體沒有攻擊框 */
  area?: SuperId;
  /** 超必殺停頓：出招第 at 步時雙方、計時與飛行物一起定格 ticks 步 */
  freeze?: { at: number; ticks: number };
  /** 出招時伸出的肢體受擊框 */
  limb?: Rect;
  /** 於 from～to 步（含）平均前移 dx */
  motion?: { from: number; to: number; dx: number };
  /** 於 from～to 步以拋物線離地 */
  lift?: { from: number; to: number; height: number };
  /** 出招無敵：第 1～invuln 步沒有受擊框，拳腳、飛行物與範圍招都打不到 */
  invuln?: number;
  note: string;
}

export interface SpecialCommand {
  move: string;
  motion: readonly number[];
  button: AttackButton;
}

export interface CharDef {
  id: CharId;
  name: string;
  style: string;
  walkF: number; walkB: number;
  normals: Record<Stance, Record<AttackButton, string>>;
  specials: SpecialCommand[];
  supers: SpecialCommand[];
  moves: Record<string, MoveDef>;
}

export type FighterStateName =
  | 'idle' | 'walkF' | 'walkB' | 'crouch' | 'prejump' | 'air' | 'land'
  | 'dash' | 'backdash' | 'attack' | 'blockstun' | 'hitstun'
  | 'airhit' | 'down' | 'wakeup' | 'ko' | 'win'
  /** 摔技：伸手或抓空、抓住後的攻方、被抓住的守方 */
  | 'grab' | 'throw' | 'thrown';

export interface HistEntry { dir: number; pressed: number }

export interface Buffered {
  super?: string; special?: string; button: AttackButton; ttl: number; crouch: boolean;
  /** 輕拳＋輕腳同按；可行動時優先於單鍵 */
  grab?: 'front' | 'back';
}

export interface FighterState {
  char: CharId;
  x: number;
  /** 0 為地面，負值為離地 */
  y: number;
  vx: number; vy: number;
  facing: 1 | -1;
  hp: number; meter: number;
  state: FighterStateName;
  /** 進入狀態後經過的非停頓步數 */
  t: number;
  stun: number;
  landLag: number;
  crouching: boolean;
  /** 受擊部位，用於選擇動畫 */
  hitLow: boolean;
  knock: number; knockTicks: number;
  jumpDir: number;
  airActed: boolean;
  move: string | null;
  moveT: number;
  attackId: number;
  /** 本次出招是否已發射飛行物 */
  emitted: boolean;
  /** 已命中（或被擋）的段，位元遮罩 */
  segHit: number;
  cancelTicks: number;
  /** 正在被哪一個 attackId 打飛（多段技可持續命中） */
  juggleBy: number;
  prevMask: InputMask;
  hist: HistEntry[];
  buffer: Buffered | null;
  tapDir: number; tapAge: number;
  /** 距離上次按下輕拳、輕腳的步數，用來判斷同按 */
  chord: [lp: number, lk: number];
  /** 本步剛完成輕拳＋輕腳，供拆摔判定 */
  techPress: boolean;
  /** 起身後不能被抓的剩餘步數 */
  throwGuard: number;
  /** 由摔技配對指定的姿勢；有值時位置與動作都由配對管理 */
  throwPose: GrapplePose | null;
  guarding: boolean;
  /** 自己正在承受的連段 */
  comboHits: number; comboDamage: number;
  lastDamage: number;
  maxCombo: number;
}

export type Phase = 'intro' | 'fight' | 'roundEnd' | 'matchEnd';
export type RoundResult = 'p1' | 'p2' | 'draw';

export interface MatchConfig {
  p1: CharId; p2: CharId;
  training: boolean;
  infiniteMeter: boolean;
}

export interface MatchState {
  cfg: MatchConfig;
  tick: number;
  phase: Phase;
  phaseT: number;
  round: number;
  wins: [number, number];
  timer: number;
  hitstop: number;
  nextAttackId: number;
  result: RoundResult | null;
  resultBy: 'ko' | 'time' | null;
  winner: 0 | 1 | null;
  f: [FighterState, FighterState];
  shots: Projectile[];
  casts: Cast[];
  /** 雙方各自發動中的摔技 */
  grips: [Grapple | null, Grapple | null];
  /** 超必殺停頓剩餘步數 */
  freeze: number;
}

export interface ShotTag { kind: ProjectileKind; dir: 1 | -1 }
export interface AreaTag { char: SuperId; index: number; dir: 1 | -1 }
export type SimEvent =
  | { type: 'hit'; attacker: 0 | 1; x: number; y: number; damage: number; heavy: boolean; move: string; /** 是否為該招的最後一段 */ last: boolean; combo: number; ko: boolean; /** 由飛行物造成時的種類與方向 */ shot?: ShotTag; /** 由範圍型超必殺造成時的角色與段數 */ area?: AreaTag }
  | { type: 'block'; attacker: 0 | 1; x: number; y: number; heavy: boolean; chip: number; move: string; shot?: ShotTag; area?: AreaTag }
  /** 範圍型超必殺的每一段打出 */
  | { type: 'beat'; who: 0 | 1; char: SuperId; index: number; x: number; dir: 1 | -1 }
  | { type: 'launch'; who: 0 | 1; kind: ProjectileKind; x: number; y: number; dir: 1 | -1 }
  | { type: 'moveStart'; who: 0 | 1; move: string; kind: MoveKind }
  | { type: 'throwStart'; who: 0 | 1; back: boolean }
  | { type: 'throwMiss'; who: 0 | 1 }
  | { type: 'grab'; who: 0 | 1; x: number }
  /** who 為拆摔的一方 */
  | { type: 'tech'; who: 0 | 1; x: number }
  /** 摔落地面，傷害已結算 */
  | { type: 'slam'; attacker: 0 | 1; x: number; damage: number; back: boolean; ko: boolean }
  | { type: 'jump'; who: 0 | 1 }
  | { type: 'land'; who: 0 | 1 }
  | { type: 'dash'; who: 0 | 1 }
  | { type: 'down'; who: 0 | 1 }
  | { type: 'comboEnd'; defender: 0 | 1; hits: number; damage: number }
  | { type: 'fight' }
  | { type: 'roundStart'; round: number }
  | { type: 'roundEnd'; result: RoundResult; by: 'ko' | 'time' }
  | { type: 'matchEnd'; winner: 0 | 1 };
