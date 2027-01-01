import { CHARS } from '../data/moves';
import { BUFFER_TICKS, EX_TICKS } from '../data/constants';
import { Btn, type FighterState, type InputMask, type WindState } from './types';

/**
 * 雙鍵蓄力（極限迴旋拳）：同時按住兩顆重攻擊計時，任一鍵放開就依步數決定等級，送出一次。
 * 計時只看邏輯步；期間仍可移動、防禦、使用其他四鍵與方向蓄力。放開後只在可行動時出招，不能取消受擊或硬直。
 */
export const newWind = (): WindState => ({ n: 0, age: [99, 99], release: null, fresh: 0 });
export const resetWind = (f: FighterState): void => { if (f.wind) f.wind = { ...newWind() }; };
const bits = (f: FighterState): readonly [number, number] => { const [a, b] = CHARS[f.char].wind!.keys; return [Btn[a], Btn[b]]; };

/** 目前按住的步數已達到第幾級（0 為不足） */
export const windLevel = (f: FighterState, n = f.wind?.n ?? 0): number => CHARS[f.char].wind?.levels.filter((t) => n >= t).length ?? 0;
/** 還在等第二顆鍵：這顆重攻擊先不用來取消別的招式 */
export const windWaits = (f: FighterState): boolean => !!f.wind && f.wind.n === 0 && !!f.buffer && !f.buffer.art && CHARS[f.char].wind!.keys.includes(f.buffer.button) && Math.min(...f.wind.age) < EX_TICKS;

/** 每個輸入步呼叫一次。回傳 true 表示這一步兩鍵配對成立，兩鍵都不再當成普通技或 EX */
export function trackWind(f: FighterState, mask: InputMask, pressed: number): boolean {
  const w = f.wind!, k = bits(f);
  k.forEach((b, i) => { w.age[i] = pressed & b ? 0 : Math.min(99, w.age[i] + 1); });
  const both = k.every((b) => mask & b);
  if (w.n > 0) {
    if (both) { w.n = Math.min(999, w.n + 1); return false; }
    const lv = windLevel(f); w.n = 0;
    if (lv) w.release = { move: CHARS[f.char].wind!.moves[lv - 1], ttl: BUFFER_TICKS };
    return false;
  }
  if (!both || !(pressed & (k[0] | k[1])) || Math.max(...w.age) > EX_TICKS) return false;
  // 先按的那顆已經用在指令技上，不能再配對
  const used = (b: number | undefined): boolean => b !== undefined && k.includes(b);
  if (used(f.pend ? Btn[f.pend.button] : undefined) || (f.buffer?.art && used(Btn[f.buffer.button]))) return false;
  w.n = 1; w.release = null; w.age = [99, 99];
  return true;
}
