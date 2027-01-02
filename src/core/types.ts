import type { Shot } from './shot';
import type { Grapple, GrapplePose } from './grapple.mjs';
import type { SuperCast, SuperId } from './supers.mjs';

/** 核心共用型別。此目錄不得依賴 Phaser、DOM 或真實時間。 */

/**
 * 裝置無關的按住遮罩（絕對方向）。數值不可更動，新增按鍵一律接在後面。
 * S1～S6、CH、SP 為觸控簡易模式的捷徑：按住時視同已完成該招的方向指令，仍須搭配拳腳鍵；四鍵角色一律忽略。
 */
export const Btn = {
  U: 1, D: 2, L: 4, R: 8,
  LP: 16, HP: 32, LK: 64, HK: 128,
  MP: 256, MK: 512,
  S1: 1024, S2: 2048, S3: 4096, S4: 8192, CH: 16384, SP: 32768, S5: 65536, S6: 131072,
} as const;
export type InputMask = number;
export type LegacyButton = 'LP' | 'HP' | 'LK' | 'HK';
export type AttackButton = LegacyButton | 'MP' | 'MK';
export const ATTACK_BUTTONS: readonly AttackButton[] = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];
/** 角色支援的攻擊鍵。legacy4 只認四鍵，中拳視同輕拳、中腳視同輕腳 */
export type Layout = 'legacy4' | 'sixKey';

/** x、y、寬、高。腳底中心為原點，正 x 朝前、正 y 朝下。 */
export type Rect = readonly [number, number, number, number];
export interface WorldRect { x: number; y: number; w: number; h: number }

/** pulse 為 KENJI 的蒼雷彈，moon 為 RIN 的紫月氣功彈，flame 為 REX 的烈焰氣功彈；sonic、cross、shield 為 VICTOR 的音速裂空波、十字音爆波與固定不動的真空刃盾；thunder 為舊版 REX 的蒼雷穿波，tide 為舊版 RIN 的碧潮輪；fan 為 SUMIRE 的飛扇，quake 為 GANZO 的地面震波；torrent 為 NAGI 的地面龍捲 */
export type ProjectileKind = 'pulse' | 'moon' | 'flame' | 'sonic' | 'cross' | 'shield' | 'thunder' | 'tide' | 'fan' | 'quake' | 'torrent';
/** 場上的飛行物；move 為發射它的招式。被反射後 owner 換成反射者，且不能再被反射 */
export interface Projectile extends Shot {
  kind: ProjectileKind; move: string; reflected?: boolean;
  /** 多段飛行物：已打出的段數、停在原地等下一段的剩餘步數、首次命中前的連擊數 */
  seg?: number; wait?: number; base?: number;
  /** 已打出各段的原始傷害、發射它的那次出招編號 */
  raw?: number; atk?: number;
  /** 傷害倍率：發射時鎖定，被架式彈回時再乘上該招的倍率 */
  rate?: number;
  /** 生成者；被彈回後仍佔用他的發射名額。省略為 owner */
  by?: 0 | 1;
}
/** 由招式資料決定的多段飛行物。r 為飛行中的半徑，burst 為後續各段的爆炸半徑 */
export interface PulseSpec { speed: number; r: number; burst: number; height: number; offset: number; gap: number }

/** 範圍型超必殺的一次施放。t 與出招步數同步，停頓時不前進 */
export interface Cast extends SuperCast {
  move: string; t: number; attackId: number;
  /** 首次命中前對手已承受的連擊數；同一招各段以此計算連段修正。-1 為尚未命中 */
  base: number;
}

/** 刀根與刀尖 [根x, 根y, 尖x, 尖y]：腳底為原點、正 x 朝前、正 y 朝下 */
export type Blade = readonly [number, number, number, number];
/** 一個動作起手、有效、收招各格的刀刃；null 為看不到刀身，不產生判定 */
export interface BladeTrack { s: readonly (Blade | null)[]; a: readonly (Blade | null)[]; r: readonly (Blade | null)[] }
/** 兵器幾何與互動；沒有這份資料的角色沿用一般攻擊框，也不會發生武器碰撞。使用方式見 core/weapon.ts */
/** 與 BladeTrack 相同的分段，每格一個點；null 為沒有綁定 */
export type PointTrack = { readonly [K in 's' | 'a' | 'r']: readonly (readonly [number, number] | null)[] };

/** 離手的鎚頭每格的 [鎚頭x, 鎚頭y, 鏈首x, 鏈首y, 控制點x, 控制點y]；null 為鎚頭還在手中 */
export type Link = readonly [number, number, number, number, number, number];
export interface ChainTrack { s: readonly (Link | null)[]; a: readonly (Link | null)[]; r: readonly (Link | null)[] }
/** 鎚頭離手的招式：軌跡、最遠飛到身前多遠，以及伸到最遠時鎚頭離地的高度（負值；省略時照軌跡） */
export interface ChainSpec { track: string; reach: number; level?: number; /** 鎚頭用哪一種圖，只供畫面使用 */ art: 'spin' | 'fly' | 'blaze' }
/** 鎖鏈戰鎚：held 為握在手中、out 為離手、back 為被打斷後收回中。x、y 為鎚頭中心的世界座標，px、py 為上一步的位置。使用方式見 core/hammer.ts */
export interface HammerState { mode: 'held' | 'out' | 'back'; x: number; y: number; px: number; py: number; /** 手邊的鏈首 */ sx: number; sy: number; /** 進入這個狀態後的步數 */ t: number }

/** 飛鷹的動作。idle 為就緒，其餘期間都不能再接令；grab、carry、perch 的位置由主人的手腕決定 */
export type BirdMode = 'idle' | 'fly' | 'glide' | 'dive' | 'attack' | 'return' | 'grab' | 'carry' | 'stun' | 'land' | 'perch' | 'super';
/** 獨立突擊：發令時鎖定的路線，先飛到 x1、y1，再直線掃到 x2、y2，途中不再追蹤 */
export interface BirdJob {
  move: string; ver: ArtVersion; /** 出招編號，同一次突擊共用 */ atk: number;
  x0: number; y0: number; x1: number; y1: number; x2: number; y2: number; /** 兩段路各花的步數 */ n1: number; n2: number;
  t: number; /** 下一段的序號，與停在接觸點等下一段的剩餘步數 */ seg: number; wait: number;
  /** 發令時鎖定的飛行速度與傷害倍率；首次命中前的連擊數與已打出的原始傷害 */
  speed: number; rate: number; base: number; raw: number;
}
/** 一位 AKANE 專屬的飛鷹；位置為定位點的世界座標，y 以地面為 0、負值為離地。使用方式見 core/bird.ts */
export interface BirdState {
  mode: BirdMode; x: number; y: number; dir: 1 | -1; /** 進入這個動作後的步數 */ t: number;
  /** 發令瞬間對手的位置 */ aim: { x: number; y: number } | null;
  job: BirdJob | null; /** 返航起點與總步數 */ from: { x: number; y: number; span: number } | null;
}
export interface BirdDef {
  /** 每格的 [爪, 攻擊中心]，以定位點為原點 */
  points: Readonly<Record<BirdMode, readonly (readonly [readonly [number, number], readonly [number, number]])[]>>;
  /** 各動作可供抓握的手腕 */
  wrists: Readonly<Record<string, PointTrack>>;
  /** 勝利動作第 at 步停上的手腕 */
  perch: { at: number; wrist: readonly [number, number] };
  /** 突擊的攻擊半徑、多段的爆發半徑與間隔；自身可被打斷的半寬；暈眩步數 */
  r: number; burst: number; gap: number; body: number; stun: number;
  /** 各版本最遠能飛到離主人多遠 */
  reach: Readonly<Record<ArtVersion, number>>;
}

export interface WeaponDef {
  tracks: Readonly<Record<string, BladeTrack>>;
  /** 離手鎚頭的軌跡 */
  chains?: Readonly<Record<string, ChainTrack>>;
  /** 刀刃膠囊的半徑 */
  radius: number;
  /** 刀刃互擊：雙方停頓、後退與接續的反應動作 */
  clash: { move: string; ticks: number; stop: number; push: number };
  /** 重斬被防禦：接續的反應動作與增加的收招步數 */
  recoil: { move: string; extra: number };
}

/** 以兵器作戰的六位角色；動畫與特效格式見 services/tide.ts */
export type TideId = 'nagi' | 'akane' | 'ganzo' | 'sumire' | 'hayate' | 'nera';
export type CharId = 'rex' | 'kenji' | 'rin' | 'victor' | 'luna' | 'diego' | TideId;
export type GuardClass = 'mid' | 'overhead' | 'low';
export type MoveKind = 'normal' | 'special' | 'super';
export type Stance = 'stand' | 'crouch' | 'air';


/** 攻方身前的浪或裂地衝擊：第 i 道在招式第 at[i] 步出現，打的是第 i 段 */
export interface Surf {
  art: 'wave' | 'crack'; at: readonly number[]; size: readonly number[];
  /** 圖的中心離地多高，以格寬為 1 */
  sit: number;
  /** 一格的邏輯寬度、浪尾離攻方的距離、每步再往前推多少 */
  cell: number; gap: number; push: number;
  /** 畫面持續步數；有效步數 [從, 到]（以出現那一步為 0） */
  life: number; live: readonly [number, number];
  /** 每格水體的範圍 [左, 右, 上, 下]，以格寬為 1、格心為原點、正 x 朝前 */
  cels: readonly (readonly [number, number, number, number])[];
}
export interface HitSegment {
  /** 有效期內第幾步開始／結束（1 起算，含兩端） */
  from: number; to: number;
  damage: number; push: number; knockdown: boolean;
  /** 這一段專用的攻擊框；省略時用招式的 box */
  box?: Rect;
  /** 拳腳前端的位置；接觸點取對手身上最靠近它的一點。省略時取交疊中心 */
  tip?: readonly [number, number];
  /** 這一段的打擊停頓；省略時用招式的 hitstop */
  stop?: number;
  /** 打飛的初速 [遠離攻方, 向上為負]；省略時依一般擊倒規則 */
  launch?: readonly [number, number];
  /** 打中蹲著的對手後強制站起，後續各段才不會從頭上掠過 */
  stand?: boolean;
  /** 打飛後還能被追打的招數，每套連段一次 */
  juggle?: number;
  /** 把打中的對手往攻方身前這個距離吸過去，ticks 步內到達 */
  draw?: { at: number; ticks: number };
  /** 兵器招式中完全以攻擊框判定的一段（旋身終結）。沒有這個標記而有 box 的段，先看刀刃，碰不到才看 box（柄身） */
  wide?: boolean;
  /** 由飛鷹打出的一段：判定在鳥的攻擊中心，不看刀刃 */
  bird?: boolean;
}

/** 按住蓄力的架式：放開時依按住步數改出 strikes[i]，達到最後一個門檻自動施放。boosted 為雷氣強化後的門檻 */
export interface ChargeSpec { levels: readonly number[]; boosted: readonly number[]; strikes: readonly string[] }
/** 命中第一段後鎖定雙方的演出。[步數, 攻方動作格, 攻方離地, 守方姿勢, 守方距離, 守方離地] */
export type RushKey = readonly [at: number, cel: number, lift: number, foe: GrapplePose, gap: number, foeLift: number];
export interface RushSpec { track: readonly RushKey[]; /** 各段傷害的步數 */ beats: readonly number[]; damage: readonly number[]; free: number;
  /** 在空中鎖定時，原本的高度由第 from 步到第 to 步逐漸歸零 */
  sink?: { from: number; to: number; /** 只有攻方在空中，守方維持 track 指定的高度 */ own?: boolean };
  /** 鎖定時對手還在遠處：以這麼多步拉到 track 指定的位置 */
  reel?: number;
  /** 守方沒有專屬連打受擊圖時，輪流使用既有的各種受擊姿勢 */
  vary?: boolean;
  /** 第 from～to 步攻方由守方身旁穿過，停在對面 past 處；場邊沒有空間時留在原側 */
  cross?: { from: number; to: number; past: number };
  /** 最後一擊把守方打飛的初速 [遠離攻方, 向上為負]；省略時直接倒地 */
  blast?: readonly [number, number];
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
  /** 蓄力：起手第 at 步時若仍按住按鍵就停住，最多 max 步。傷害由 min 倍線性增加到 full 倍；crush 為蓄滿時破防 */
  hold?: { at: number; max: number; min: number; full: number; crush?: boolean };
  /** 刀尖判定：雙方距離小於 from 時傷害乘上 weak */
  sweet?: { from: number; weak: number };
  /** 反擊加成：打中出招中的對手時的傷害倍率，並造成擊倒 */
  counter?: number;
  /** 命中站在地面的對手時，拉到面前這個距離；被防禦時無效 */
  pull?: number;
  /** 有效期內擋下一次正面的中段或上段攻擊，成功後改出 riposte */
  parry?: { riposte: string };
  /** 有效期內把前方這個距離內的一顆普通飛行物打回去 */
  reflect?: number;
  /** 有效期以刀刃幾何判定，值為 WeaponDef.tracks 的動作名；box 只作為距離估計 */
  blade?: string;
  /** 隨各段斬擊推出的浪；畫面與攻擊框都由 weapon.ts 的 surfOf 算出，與刀刃共用同一段傷害 */
  surf?: Surf;
  /** 重斬：被防禦時刀身彈開，增加收招 */
  heavy?: boolean;
  /** 有效期內彈開一次普通的刀刃攻擊：對手硬直 stun 步，自己接 win */
  deflect?: { stun: number; win: string };
  /** 反射時的傷害倍率；有值時保留飛行物的生命期與已用段數，發射名額仍算原生成者的 */
  rate?: number;
  /** 強化狀態期間傷害加成的招式 */
  fury?: boolean;
  /** 集氣完成後進入限時強化狀態，不儲存單次強化 */
  surge?: boolean;
  /** 由武器互動接續的反應動作，長度由當下決定 */
  react?: boolean;
  /** 借用另一招的動畫；省略時用自己的 id */
  anim?: string;
  /** 消耗的能量；省略時超必殺為全滿，其餘為 0 */
  cost?: number;
  /** 所屬指令技與強度版本 */
  art?: { id: string; ver: ArtVersion };
  /** 打穿一般防禦 */
  crush?: boolean;
  charge?: ChargeSpec;
  /** 按住集氣的步數；完成後儲存一次雷氣 */
  focus?: number;
  /** 集氣完成後播放結束動作的步數 */
  focusEnd?: number;
  /** 身上有強化時，出招第 at 步改用強化版並消耗；在此之前被打斷則保留 */
  over?: { at: number; move: string };
  /** 固定在場上的刃盾：存在步數、半寬與高度，放在身前 offset 處 */
  shield?: { life: number; half: number; height: number; offset: number };
  /** 飛行物穿過自己的刃盾後改成這一招；pose 為發射者仍在收招時接上的動作 */
  fuse?: string; pose?: string;
  /** 融合動作：由融合那一步起，以剩下的收招時間播完整組圖 */
  resume?: boolean;
  /** 空中摔：水平距離、高低差上限與抓住後的鎖定演出。ground 為由空中抓站在地面的對手 */
  airGrab?: { reach: number; height: number; hold: string; ground?: boolean; /** 攻方站在地面的指令投；reach 由雙方中心計算，不可防，離地的對手抓不到 */ stand?: boolean };
  /** 第 1～armor 步能吸收一次普通攻擊：照樣扣血，但不會被打斷；擋不了摔技、特殊技與超必殺 */
  armor?: number;
  /** 第 from～to 步（含）飛行物打不到；拳腳、摔技與範圍招仍然有效，飛行物也不會被銷毀 */
  shotproof?: { from: number; to: number };
  /** 空中招：第 at 步起以這個速度移動，在此之前停住。straight 為不受重力的直線俯衝；near 為最近前進到離對手這麼近 */
  leap?: { at: number; vx: number; vy: number; straight?: boolean; near?: number };
  /** 空中招落地後接續的地面動作；沿用同一次出招 */
  landTo?: string;
  /** 空中招離地至少這麼高才能發動 */
  minHeight?: number;
  /** 空襲：第 from 步起可輸入一次分支。low 為按住下再按腳，優先於 kick */
  branch?: { from: number; low: string; kick: string; grab: string };
  /** 命中後把對手撞上場邊再反彈，每套連段一次 */
  bounce?: boolean;
  pulse?: PulseSpec;
  /** 空中招在 from～to 步以固定速度滑行並減輕重力 */
  glide?: { from: number; to: number; vx: number; gravity: number };
  /** 空中招落地後的硬直 */
  landLag?: number;
  rush?: RushSpec;
  /** 第一段命中後接續的鎖定演出 */
  lockTo?: string;
  /** 前進時不會從被打飛的對手腳下穿過 */
  front?: boolean;
  /** 搭配 front：不論對手姿勢，最多前進到離對手這麼近 */
  near?: number;
  /** 第一段命中或被防禦後，ticks 個有效步內新按下的鍵接對應的派生招 */
  follow?: { ticks: number; moves: Partial<Record<AttackButton, string>> };
  /** 疾走：期間新輸入的指令技優先，其次為單鍵派生 */
  run?: { strikes: Record<AttackButton, string>; arts: Readonly<Record<string, Partial<Record<ArtVersion, string>>>> };
  /** 第二次離地；與 lift 相同，接在它之後 */
  relift?: { from: number; to: number; height: number };
  /** 命中後把對手砸向地面再彈起，每套連段一次 */
  slam?: boolean;
  /** 火柱的強度，只供畫面使用：1 為強化，2 為疾走版 */
  fire?: 1 | 2;
  /** 位移技：停在對手面前、不能由取消發動；第 free 步後可接普通技 */
  dash?: { free: number };
  /** 下落時踩中對手就以這個速度反彈，每次離地最多 max 次 */
  hop?: { max: number; vx: number; vy: number };
  /** 飛鷹就緒、戰鎚已收回才能出招；戰鎚還沒收回時按鍵留在緩衝裡等待 */
  needs?: 'bird' | 'hammer';
  /** 鎚頭離手：判定為鎖鏈末端的鎚頭掃過的圓，鎖鏈本身沒有判定 */
  chain?: ChainSpec;
  /** 有效期內抵消前方這個距離內的普通飛行物；once 為每次出招只抵消一顆 */
  quench?: { reach: number; once?: boolean };
  /** 重壓命中後 ticks 步內再按一次腳，改出 up 彈起；被防禦或落空不成立 */
  stomp?: { ticks: number; up: string };
  /** 空中可以左右微調的速度；開始下墜時接 fallTo */
  steer?: number; fallTo?: string;
  /** 起手結束時移到對手前方或背後 gap 處，接 move。背後沒有空間時改到前方並接 instead */
  warp?: { side: 'front' | 'back'; gap: number; move: string; instead?: string };
  /** 第 from～to 步隱身，沒有受擊框 */
  ghost?: { from: number; to: number };
  /** 飛鷹在這一招的任務：離手突擊、隨主人迴旋、鎖定演出中夾擊 */
  escort?: 'send' | 'vortex' | 'rush';
  /** 由地面起飛：第 from 步起升到 height，結束時接 move 並取得 ticks 步飛行時間 */
  takeoff?: { from: number; height: number; move: string; ticks: number };
  /** 攜行飛行：四向等速移動，不受重力；拳、下＋拳、腳依強度改出分支 */
  fly?: { speed: number; low: number; high: number; punch: Readonly<Record<string, string>>; drop: Readonly<Record<string, string>>; kick: Readonly<Record<string, string>> };
  note: string;
}

export type ArtVersion = 'L' | 'M' | 'H' | 'EX';
/** 資料驅動的指令技：拳或腳的任一強度都能發動，兩個不同的同類鍵同按為 EX */
export type ChargeKind = 'back' | 'down' | 'diag';
/** 一位玩家的方向蓄力與衍生狀態；使用方式見 core/charge.ts */
export interface ChargeState {
  /** 已累積、離開方向後、已鎖進快照 */
  n: Record<ChargeKind, number>; away: Record<ChargeKind, number>; used: Record<ChargeKind, boolean>;
  /** 超必殺已鎖定的蓄力快照：下一個方向的序號與經過步數 */
  seq: Record<string, { i: number; t: number }>;
  /** 觸控捷徑蓄力不足，等待提示 */
  short: boolean;
  /** 融合發生時的出招步數、空中摔抓住時的高度 */
  fuseT: number; base: number;
}
export interface ArtDef {
  id: string;
  /** 方向蓄力：motion 第一個方向須先按住 ticks 步；end 為可接受的收尾方向，via 為超必殺途中容許經過的方向 */
  charge?: { kind: ChargeKind; ticks: number; end?: readonly number[]; via?: readonly number[] };
  /** 指令方向；[2, 5, 2] 為下下 */
  motion: readonly number[];
  key: 'P' | 'K';
  /** 對應的觸控捷徑位元 */
  shortcut: number;
  /** 走捷徑時改認的鍵；兩招超必殺都用腳時，以此分辨短按與長按 */
  quick?: 'P' | 'K';
  super?: boolean;
  /** 前衝中，或方向指令由前衝中開始輸入才成立 */
  dash?: boolean;
  /** 按住 motion 的方向時同按這兩鍵 */
  duo?: readonly [AttackButton, AttackButton];
  /** 連打：按住 motion 的方向，ticks 步內按下 n 次。剛起手的普通技可直接取消成這一招 */
  taps?: { n: number; ticks: number };
  ground: Partial<Record<ArtVersion, string>>;
  air?: Partial<Record<ArtVersion, string>>;
}

export interface SpecialCommand {
  move: string;
  motion: readonly number[];
  button: AttackButton;
}

/** supers 為特殊技全部不能接時，仍可接超必殺 */
export interface CancelRule { normals: readonly string[]; specials: boolean; supers?: boolean; /** specials 為 false 時仍可接的指令技 */ arts?: readonly string[] }
/** 方向加單鍵的專屬普通技；dirs 為按下瞬間的方向 */
export interface CommandNormal { stance: 'stand' | 'air'; dirs: readonly number[]; button: AttackButton; move: string }

export interface CharDef {
  id: CharId;
  name: string;
  style: string;
  walkF: number; walkB: number;
  /** 前跳的水平速度倍率；省略為 1 */
  jump?: number;
  /** 前衝距離倍率；省略為 1 */
  dashRate?: number;
  /** 攻擊鍵配置；省略為 legacy4 */
  layout?: Layout;
  normals: Record<Stance, Record<LegacyButton, string> & Partial<Record<AttackButton, string>>>;
  specials: SpecialCommand[];
  supers: SpecialCommand[];
  moves: Record<string, MoveDef>;
  /** 生命上限；省略為 1000 */
  hp?: number;
  /** 取消規則；省略時用共用的 CANCELS */
  cancels?: Record<string, CancelRule>;
  /** 指令技，依優先順序排列；有此欄位時 specials、supers 只作為電腦與說明的代表指令 */
  arts?: readonly ArtDef[];
  commands?: readonly CommandNormal[];
  /** 空中靠牆時朝場內再跳一次：貼牆步數與蹬出的初速 */
  wallJump?: { stick: number; vx: number; vy: number };
  /** 強化改在招式生效的那一步才消耗，且不作用於 EX 與超必殺 */
  overload?: boolean;
  /** 空中輕拳＋輕腳 */
  airThrow?: string;
  /** 同時按住兩鍵蓄力：各等級的步數與放開後的招式；見 core/wind.ts */
  wind?: { keys: readonly [AttackButton, AttackButton]; levels: readonly number[]; moves: readonly string[] };
  weapon?: WeaponDef;
  /** 限時強化：持續與冷卻步數、傷害倍率 */
  surge?: { ticks: number; cool: number; rate: number;
    /** 冷卻由啟動時起算；人物移動倍率；飛行時間倍率；飛鷹的速度、傷害與返航時間倍率 */
    early?: boolean; haste?: number; flight?: number; bird?: { speed: number; damage: number; home: number };
    /** 防禦傷害與鎖鏈距離的倍率；重攻擊起手可扛一次輕、中攻擊 */
    chip?: number; chain?: number; armor?: boolean;
  };
  /** 下墜的重力倍率、被擊退距離的倍率；省略為 1 */
  fall?: number; sturdy?: number;
  /** 起跳初速倍率（水平與垂直）；省略為 1 */
  spring?: number;
  /** 指令技因資源不足被拒絕時，同一顆鍵照常出普通技 */
  lenient?: boolean;
  /** 隨身飛鷹 */
  bird?: BirdDef;
  /** 舊招式編號對應的新招式 */
  alias?: Readonly<Record<string, string>>;
  /** 命中後可取消的步數；省略為 CANCEL_WINDOW */
  cancelWindow?: number;
  /** 每招只折減一次、尾段補足取整差額的連段規則，值為最低百分比 */
  comboMin?: number;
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
  /** 按下瞬間的方向 */
  dir?: number;
  /** 指令技、版本、從最初按下起算的步數、要按住的鍵 */
  art?: string; ver?: ArtVersion; age?: number; held?: number; released?: boolean;
  /** 由捷徑長按發動；按住期間最多保留這麼多步 */
  keep?: number;
  /** 同一步按下兩顆以上的拳或腳（EX 組合鍵），不能當成派生 */
  multi?: boolean;
  /** 輕拳＋輕腳同按；可行動時優先於單鍵 */
  grab?: 'front' | 'back';
}

/** 雙鍵蓄力：已按住的步數（0 為沒有配對）、兩鍵各自按下後的步數、等待出招的放開事件、剛由可行動狀態出手的編號 */
export interface WindState { n: number; age: [number, number]; release: { move: string; ttl: number } | null; fresh: number }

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
  /** 本次出招已蓄力的步數 */
  charge: number;
  /** 本次出招要按住的攻擊鍵 */
  holdKey: number;
  /** 蓄力架式中已放開後方向，可再按後取消 */
  guardReady: boolean;
  /** 已儲存一次雷氣強化 */
  boost: boolean;
  /** 本次出招使用了雷氣 */
  boosted: boolean;
  /** 指令完成後等待第二顆同類鍵，判定是否為 EX */
  pend: { art: string; button: AttackButton; t: number; released: boolean } | null;
  /** 被牆壁反彈後還能被追打的招數；wall 為正飛向場邊；bounced 為本套連段已反彈過 */
  juggle: number; wall: boolean; bounced: boolean;
  /** 正被砸向地面，落地時彈起 */
  floor: boolean;
  /** 派生窗口剩餘的有效步數；0 為沒有開放 */
  follow: number;
  /** 本次離地已踩踏反彈的次數、是否已蹬牆；蹬牆後經過的步數（0 為沒有）與朝場內的方向 */
  hops: number; walled: boolean; wallT: number; wallDir: 1 | -1;
  /** 本次出招已打出各段的原始傷害、是否已獲得能量 */
  raw: number; gained: boolean;
  /** 本次超必殺首次命中前，對手已承受的連擊數；-1 為尚未命中 */
  chainBase: number;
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
  /** 由空中抓住地面對手時的離地高度；只在那段鎖定演出使用 */
  lockY?: number;
  /** 方向蓄力；沒有蓄力技的角色為 null */
  sonic: ChargeState | null;
  /** 雙鍵蓄力；沒有這種招式的角色為 null */
  wind: WindState | null;
  /** 限時強化的剩餘步數與結束後的冷卻步數 */
  surge?: number; surgeCool?: number;
  /** 隨身飛鷹與剩餘的飛行步數 */
  bird?: BirdState; flight?: number;
  /** 鎖鏈戰鎚 */
  hammer?: HammerState;
  /** 鎖定演出開始時對手的距離與高度，供鎖鏈拉近 */
  haul?: { gap: number; lift: number };
  /** 本次出招鎖定的傷害倍率；省略為 1 */
  power?: number;
  /** 反應動作的總步數 */
  span?: number;
  /** 空中重斬被防：落地硬直增加的步數 */
  jolt?: number;
  /** 離開前衝後經過的步數；0 為正在前衝。只有帶前衝指令技的角色才記錄 */
  run?: number;
  /** 演出中穿越對手時的起點 */
  crossX?: number;
  /** 已用過抗擊的那次出招編號 */
  armored?: number;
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
  /** 關閉所有能量獲得，供測試核對消耗 */
  noGain?: boolean;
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
  | { type: 'hit'; attacker: 0 | 1; x: number; y: number; damage: number; heavy: boolean; move: string; /** 是否為該招的最後一段 */ last: boolean; /** 由飛鷹獨立突擊造成時的方向 */ bird?: 1 | -1; combo: number; ko: boolean; /** 打中出招中的對手，傷害加成 */ counter?: boolean; /** 被抗擊吸收，對手沒有硬直 */ armor?: boolean; /** 由飛行物造成時的種類與方向 */ shot?: ShotTag; /** 由範圍型超必殺造成時的角色與段數 */ area?: AreaTag }
  | { type: 'block'; attacker: 0 | 1; x: number; y: number; heavy: boolean; chip: number; move: string; shot?: ShotTag; area?: AreaTag; bird?: 1 | -1 }
  /** 蓄滿的重擊打穿防禦：不扣血，守方長時間硬直 */
  | { type: 'crush'; attacker: 0 | 1; x: number; y: number }
  /** who 為招架成功的一方 */
  | { type: 'parry'; who: 0 | 1; x: number; y: number; /** 以刀刃彈開 */ blade?: boolean }
  /** 刀刃互擊，或重斬被防彈開（who 為出刀的一方） */
  | { type: 'steel'; kind: 'clash' | 'recoil'; who: 0 | 1; x: number; y: number }
  /** 限時強化開始或結束 */
  | { type: 'surge'; who: 0 | 1; on: boolean }
  /** 飛鷹離手突擊、抓住手腕、被打斷、脫離與回到身邊 */
  | { type: 'bird'; who: 0 | 1; on: 'launch' | 'grab' | 'stun' | 'drop' | 'ready'; x: number; y: number }
  /** 戰鎚離手、被打斷而收回、抵消飛行物 */
  | { type: 'chain'; who: 0 | 1; on: 'throw' | 'recall' | 'quench'; x: number; y: number }
  /** 分身：在煙霧中消失與現身 */
  | { type: 'warp'; who: 0 | 1; on: 'out' | 'in'; x: number; y: number }
  /** who 為反射飛行物的一方 */
  | { type: 'reflect'; who: 0 | 1; x: number; y: number; kind: ProjectileKind }
  /** 蓄力達到上限 */
  | { type: 'charged'; who: 0 | 1 }
  /** 範圍型超必殺的每一段打出 */
  | { type: 'beat'; who: 0 | 1; char: SuperId; index: number; x: number; dir: 1 | -1 }
  /** 資源不足或條件不符，指令被拒絕 */
  | { type: 'deny'; who: 0 | 1; reason: 'meter' | 'boost' | 'shot' | 'charge' | 'surge' | 'bird'; need: number }
  /** 雷氣凝聚完成；used 為強化被消耗 */
  | { type: 'boost'; who: 0 | 1; used: boolean }
  /** 撞上場邊反彈 */
  | { type: 'bounce'; who: 0 | 1; x: number; y: number; /** 由地面彈起 */ floor?: boolean }
  /** 雙方飛行物互相抵消 */
  | { type: 'clash'; x: number; y: number }
  /** 飛行物穿過自己的刃盾而融合 */
  | { type: 'fuse'; who: 0 | 1; x: number; y: number; dir: 1 | -1 }
  /** 鎖定演出開始 */
  | { type: 'lock'; who: 0 | 1 }
  | { type: 'launch'; who: 0 | 1; kind: ProjectileKind; x: number; y: number; dir: 1 | -1 }
  | { type: 'moveStart'; who: 0 | 1; move: string; kind: MoveKind }
  | { type: 'throwStart'; who: 0 | 1; back: boolean }
  | { type: 'throwMiss'; who: 0 | 1 }
  | { type: 'grab'; who: 0 | 1; x: number }
  /** who 為拆摔的一方 */
  | { type: 'tech'; who: 0 | 1; x: number }
  /** 摔落地面，傷害已結算 */
  | { type: 'slam'; attacker: 0 | 1; x: number; damage: number; back: boolean; ko: boolean }
  | { type: 'jump'; who: 0 | 1; /** 蹬牆：牆所在的位置 */ wall?: { x: number; y: number; dir: 1 | -1 } }
  /** 踩中對手反彈 */
  | { type: 'hop'; who: 0 | 1; x: number; y: number; count: number }
  | { type: 'land'; who: 0 | 1 }
  | { type: 'dash'; who: 0 | 1 }
  | { type: 'down'; who: 0 | 1 }
  | { type: 'comboEnd'; defender: 0 | 1; hits: number; damage: number }
  | { type: 'fight' }
  | { type: 'roundStart'; round: number }
  | { type: 'roundEnd'; result: RoundResult; by: 'ko' | 'time' }
  | { type: 'matchEnd'; winner: 0 | 1 };
