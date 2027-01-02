import { CHARS } from '../data/moves';
import { matchMotion } from '../input/command';
import * as C from '../data/constants';
import { chargeMatches, spend } from './charge';
import { ATTACK_BUTTONS, Btn, type ArtDef, type ArtVersion, type AttackButton, type CharId, type FighterState, type HistEntry, type InputMask } from './types';

/** 攻擊鍵配置與資料驅動的指令技。角色只要在資料中宣告 layout 與 arts 就能使用六鍵。 */
const DIRS = Btn.U | Btn.D | Btn.L | Btn.R;
export const PUNCH = Btn.LP | Btn.MP | Btn.HP, KICK = Btn.LK | Btn.MK | Btn.HK;
export const isSix = (c: CharId): boolean => CHARS[c].layout === 'sixKey';

/**
 * 實體按住狀態 → 該角色的有效按住狀態。四鍵角色的中拳併入輕拳、中腳併入輕腳，取聯集後才判斷按下與放開，
 * 因此兩鍵先後按放只會有一次按下與一次放開。必須在指令辨識與歷史記錄之前套用。
 */
export function effectiveMask(c: CharId, m: InputMask): InputMask {
  if (isSix(c)) return m;
  return (m & (DIRS | Btn.LP | Btn.HP | Btn.LK | Btn.HK)) | (m & Btn.MP ? Btn.LP : 0) | (m & Btn.MK ? Btn.LK : 0);
}
/** 這個按鍵在該角色身上實際會送出的動作 */
export const effectiveButton = (c: CharId, b: AttackButton): AttackButton => (isSix(c) ? b : b === 'MP' ? 'LP' : b === 'MK' ? 'LK' : b);

/** 下下：最近一次按下、放開回中立、再之前的按下，各段都要夠短 */
function matchTwice(hist: readonly HistEntry[]): boolean {
  let i = hist.length - 1;
  const span = (ok: (d: number) => boolean, max: number): number => { let n = 0; while (i >= 0 && n <= max && ok(hist[i].dir)) { n++; i--; } return n; };
  span((d) => d === 5, C.LAST_DIR_WINDOW);
  const b = span((d) => d === 2, 12); if (!b || b > 12) return false;
  const gap = span((d) => d === 5, 10); if (!gap || gap > 10) return false;
  return i >= 0 && hist[i].dir === 2;
}
/** 最後放入的方向；用來分辨 6 2 3 6 該算前進後的蒼雷彈還是昇擊 */
const lastDir = (hist: readonly HistEntry[]): number => { for (let i = hist.length - 1; i >= 0; i--) if (hist[i].dir !== 5) return hist[i].dir; return 5; };
/** 昇龍指令的第一個「前」離開到現在的步數；用來判斷指令是否由前衝中開始輸入 */
function firstAge(hist: readonly HistEntry[], motion: readonly number[]): number { let need = motion.length - 1; for (let i = hist.length - 1; i >= 0; i--) if (hist[i].dir === motion[need] && --need < 0) return hist.length - 1 - i; return -1; }
/** 雙鍵同按：最近幾步內兩鍵都按下過，且現在仍按著前 */
function matchDuo(hist: readonly HistEntry[], a: ArtDef): boolean {
  const near = hist.slice(-C.EX_TICKS), now = near[near.length - 1];
  return !!now && now.dir === a.motion[0] && a.duo!.some((b) => now.pressed & Btn[b]) && a.duo!.every((b) => near.some((h) => h.pressed & Btn[b]));
}
/** 連打：時限內按住同一方向按下夠多次，最後一次就是這一步 */
function matchTaps(hist: readonly HistEntry[], a: ArtDef): boolean {
  const q = a.taps!, keys = a.key === 'P' ? PUNCH : KICK, hit = (h: HistEntry | undefined): boolean => !!h && h.dir === a.motion[0] && (h.pressed & keys) !== 0;
  return hit(hist[hist.length - 1]) && hist.slice(-q.ticks).filter(hit).length >= q.n;
}
function matches(hist: readonly HistEntry[], a: ArtDef, run = 0): boolean {
  if (a.taps) return matchTaps(hist, a);
  if (a.duo) return matchDuo(hist, a);
  if (a.motion.includes(5)) return matchTwice(hist);
  if (a.dash && (!matchMotion(hist, a.motion, C.SPECIAL_WINDOW) || firstAge(hist, a.motion) < run)) return false;
  if (!matchMotion(hist, a.motion, a.super ? C.SUPER_WINDOW : C.SPECIAL_WINDOW)) return false;
  return a.super || a.motion[0] !== 6 || lastDir(hist) !== 6;
}

const VER: Record<string, ArtVersion> = { L: 'L', M: 'M', H: 'H' };
const strongest = (bits: number): AttackButton => ATTACK_BUTTONS.filter((b) => bits & Btn[b]).pop()!;
const count = (n: number): number => { let c = 0; for (; n; n &= n - 1) c++; return c; };

function commit(f: FighterState, a: ArtDef, button: AttackButton, ver: ArtVersion, age: number, released: boolean, held: number, keep?: number): void {
  const old = f.buffer;
  if (old?.super && !a.super && old.ttl > 0) return;
  f.buffer = { ...(a.super ? { super: a.id } : { special: a.id }), art: a.id, ver, button, ttl: C.BUFFER_TICKS, crouch: false, age, released, held, keep };
  // 每組指令只能用一次；保留最後方向供雙擊判定
  const last = f.hist[f.hist.length - 1]; f.hist.length = 0; if (last) f.hist.push(last);
}

/**
 * 六鍵角色的指令辨識。回傳 true 表示這一步的按鍵已由指令技使用，不再當成普通技。
 * 只有指令成立時才暫存第一顆鍵等待同按，普通技沒有額外延遲。superOnly 只認超必殺，不推進任何計時。
 */
export function readArts(f: FighterState, mask: InputMask, pressed: number, superOnly = false): boolean {
  const arts = CHARS[f.char].arts!, b = f.buffer, p = f.pend;
  if (b?.art && !b.released && !superOnly) { b.age!++; if (!(mask & b.held!)) b.released = true; }
  if (p && !superOnly) {
    const a = arts.find((x) => x.id === p.art)!, keys = a.key === 'P' ? PUNCH : KICK, other = pressed & keys & ~Btn[p.button];
    p.t++; if (!(mask & Btn[p.button])) p.released = true;
    if (other || p.t >= C.EX_TICKS) { f.pend = null; commit(f, a, p.button, other ? 'EX' : VER[p.button[0]], p.t, p.released, Btn[p.button]); }
    return true;
  }
  if (!pressed) return false;
  const air = f.y < 0, now = f.state === 'attack' && f.move ? CHARS[f.char].moves[f.move] : undefined;
  // 空襲與攜行飛行途中的按鍵全部留給分支
  if (now?.branch || now?.fly) return false;
  let short = false;
  for (const a of arts) {
    // 只辨識當下允許的招式：派生窗口內只認超必殺，疾走中只認疾走能接的指令技，其餘按鍵留給派生
    if (((f.follow > 0 || superOnly) && !a.super) || (now?.run && !now.run.arts[a.id])) continue;
    const quick = (mask & a.shortcut) !== 0, keys = pressed & ((quick && a.quick ? a.quick : a.key) === 'P' ? PUNCH : KICK);
    if (!keys || (air ? !a.air : !a.ground.L) || !(a.charge ? chargeMatches(f, a, quick) : quick || matches(f.hist, a, f.run))) { short ||= !!a.charge && quick && !!keys && !air; continue; }
    spend(f, a);
    const button = strongest(keys), n = count(keys);
    if (a.duo) { commit(f, a, button, 'M', 0, false, keys); return true; }
    if (!a.ground.EX && !a.air?.EX) commit(f, a, button, VER[button[0]], 0, false, keys, quick && a.super ? C.HOLD_BUFFER : undefined);
    else if (n > 1) commit(f, a, button, 'EX', 0, false, keys);
    else f.pend = { art: a.id, button, t: 0, released: false };
    return true;
  }
  // 捷徑不能跳過蓄力：不出招，只留下提示
  if (short) f.sonic!.short = true;
  return short;
}

/** 要發出某一招需要的方向與按鍵；指令技依版本換算成對應強度，EX 為兩個同類鍵。強化版與一般版輸入相同 */
export function inputOf(c: CharId, move: string): { motion: readonly number[]; buttons: readonly AttackButton[] } | null {
  const def = CHARS[c], plain = [...def.supers, ...def.specials].find((x) => x.move === move);
  if (!def.arts) return plain ? { motion: plain.motion, buttons: [plain.button] } : null;
  const id = move.replace(/\+$/, '');
  for (const a of def.arts) for (const t of [a.ground, a.air ?? {}]) for (const v of ['M', 'L', 'H', 'EX'] as const) {
    if (a.duo && t[v] === id) return { motion: a.motion, buttons: a.duo };
    if (t[v] !== id && !(t[v] && def.moves[t[v]].charge?.strikes.includes(id))) continue;
    return { motion: a.motion, buttons: v === 'EX' ? (a.key === 'P' ? (a.taps ? ['MP', 'HP'] : ['LP', 'MP']) : ['LK', 'MK']) : [`${v}${a.key}` as AttackButton] };
  }
  return null;
}
