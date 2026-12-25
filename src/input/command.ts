import { Btn, type AttackButton, type HistEntry, type InputMask } from '../core/types';
import { HISTORY, LAST_DIR_WINDOW, NEUTRAL_GAP } from '../data/constants';

/** 絕對按鍵轉為相對面向的九宮格方向；互斥方向同按視為中立。 */
export function toDir(mask: InputMask, facing: 1 | -1): number {
  let h = (mask & Btn.R ? 1 : 0) - (mask & Btn.L ? 1 : 0);
  const v = (mask & Btn.U ? 1 : 0) - (mask & Btn.D ? 1 : 0);
  h *= facing;
  return 5 + h + v * 3;
}

export function pushHistory(hist: HistEntry[], e: HistEntry): void {
  hist.push(e);
  if (hist.length > HISTORY) hist.splice(0, hist.length - HISTORY);
}

/**
 * 從最新一步往回找指令。
 * 最後方向必須在最近 LAST_DIR_WINDOW 步內出現；第一個方向離開到按鍵不超過 window 步。
 * 途中允許夾雜其他方向（例如 6 3 2 3），但中立超過 NEUTRAL_GAP 步視為中斷。
 */
export function matchMotion(hist: readonly HistEntry[], motion: readonly number[], window: number): boolean {
  const last = hist.length - 1;
  let need = motion.length - 1;
  let neutral = 0;
  for (let i = last; i >= 0; i--) {
    const age = last - i;
    if (age > window) return false;
    const d = hist[i].dir;
    if (d === 5) { if (++neutral > NEUTRAL_GAP) return false; continue; }
    neutral = 0;
    if (d === motion[need]) {
      if (need === motion.length - 1 && age > LAST_DIR_WINDOW) return false;
      if (--need < 0) return true;
    }
  }
  return false;
}

export function buttonBit(b: AttackButton): number { return Btn[b]; }
