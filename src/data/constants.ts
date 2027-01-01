/** 可調平衡參數。修改後請同步 README 並重跑測試。 */
export const TICK_RATE = 60;
export const VIEW_W = 480;
export const VIEW_H = 270;
export const STAGE_W = 768;
export const GROUND_Y = 228;
export const START_X: readonly [number, number] = [314, 454];
export const STAGE_MARGIN = 22;
export const MAX_SEPARATION = 396;
export const MAX_HP = 1000;
export const MAX_METER = 300;
export const ROUND_TICKS = 5940;
export const INTRO_TICKS = 90;
export const ROUND_END_TICKS = 170;
export const KO_FREEZE = 22;
export const WINS_NEEDED = 2;

export const JUMP_VY = -5.8;
export const GRAVITY = 0.26;
export const JUMP_VX = 2.6;
export const PREJUMP_TICKS = 4;
export const LAND_TICKS = 3;
export const LAND_ATTACK_TICKS = 4;
export const DASH_TICKS = 12;
export const DASH_DIST = 44;
export const BACKDASH_DIST = 34;
export const DOWN_TICKS = 36;
export const WAKEUP_TICKS = 18;
export const KNOCK_TICKS = 6;

export const HISTORY = 30;
export const SPECIAL_WINDOW = 15;
export const SUPER_WINDOW = 30;
export const LAST_DIR_WINDOW = 4;
export const NEUTRAL_GAP = 6;
export const BUFFER_TICKS = 5;
export const DOUBLE_TAP = 12;
export const CANCEL_WINDOW = 6;
/** 輕拳與輕腳相差幾步內算同按；摔技其餘數值在 core/grapple.mjs */
export const CHORD_TICKS = 2;
/** 被擊倒後起身的防抓步數，與摔技起身相同 */
export const WAKE_GUARD = 6;
export const THROW_HITSTOP = 6;
/** 破防後守方不能行動的步數 */
export const CRUSH_TICKS = 44;
/** 招架成功時攻方的硬直與打擊停頓 */
export const PARRY_STUN = 18;
export const PARRY_STOP = 10;
/** 鎖鏈拉人花費的步數，與受擊硬直結束後的防抓步數 */
export const PULL_TICKS = 11;
export const PULL_GUARD = 10;

export const COMBO_STEP = 0.1;
export const COMBO_MIN = 0.5;
export const CHIP_RATE = 0.1;
export const METER = { hitNormal: 25, hitSpecial: 35, blocked: 10, hurt: 15, guard: 8 } as const;

/** 兩個同類攻擊鍵相差幾步內算 EX；只在方向指令成立時才等待 */
export const EX_TICKS = 3;
/** 方向蓄力：離開方向後保留的步數，以及超必殺鎖定快照後輸入其餘指令的時限 */
export const CHARGE_KEEP = 6;
export const CHARGE_CHAIN = 15;
/** 觸控長按超必殺時，按住期間最多保留幾步等待取消窗 */
export const HOLD_BUFFER = 45;
/** 被牆壁反彈後的速度與可再追打的招數 */
export const BOUNCE = { vx: 0.7, vy: -4.8, juggle: 2 } as const;
/** 雷氣強化的傷害倍率 */
export const BOOST_RATE = 1.2;
/** 砸地反彈：彈起的初速與可再追打的招數 */
export const FLOOR = { vx: 0.35, vy: -5.4, juggle: 1 } as const;
