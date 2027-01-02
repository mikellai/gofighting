import { Btn } from '../core/types';
import { EX_TICKS } from '../data/constants';

/**
 * 觸控簡易模式的手勢辨識，每個模擬步呼叫一次 step()，輸出與實體六鍵相同格式的按鍵。
 * P／K 點按為輕、上滑為中、右滑為重（NAGI、AKANE、GANZO 的 P 左滑為輕拳＋中拳）；S1～S3、S5 點按為中、下滑為輕、上滑為重；S4、CH 按住；
 * SP 短按放開為超必殺一，按住 18 步為超必殺二；任一招式鍵與 P 相差 3 步內按下為 EX。每次手勢只送出一個動作。
 */
export type SimpleKey = 'P' | 'K' | 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6' | 'CH' | 'SP';
export const SWIPE = 20, SP_HOLD = 18;
interface Finger { key: SimpleKey; dx: number; dy: number; t: number; up: boolean; done: boolean }
type Swipe = 'tap' | 'up' | 'down' | 'right' | 'left';
/** 角色差異：以腳鍵發動的招式，以及需要按住的招式 */
export interface PadStyle { kicks: readonly SimpleKey[]; holds: readonly SimpleKey[]; /** 按住期間送出的雙鍵：極限迴旋拳 */ pair?: { key: SimpleKey; mask: number }; /** 拳鍵左滑送出的雙鍵：精準彈刀 */ left?: number }
export const PAD_DEFAULT: PadStyle = { kicks: ['S3'], holds: ['S4'] };
const ART: Partial<Record<SimpleKey, number>> = { S1: Btn.S1, S2: Btn.S2, S3: Btn.S3, S4: Btn.S4, S5: Btn.S5, S6: Btn.S6 };

export class SimplePad {
  private readonly fingers = new Map<number, Finger>();
  style: PadStyle = PAD_DEFAULT;
  /** 等待送出的單步按鍵；0 為兩次按鍵之間的放開 */
  private out: number[] = [];
  down(id: number, key: SimpleKey): void { this.fingers.set(id, { key, dx: 0, dy: 0, t: 0, up: false, done: false }); }
  /** dx、dy 為相對按下位置、以畫面方向為準的位移；與角色朝向無關 */
  move(id: number, dx: number, dy: number): void { const f = this.fingers.get(id); if (f && !f.up) { f.dx = dx; f.dy = dy; } }
  end(id: number): void { const f = this.fingers.get(id); if (f) f.up = true; }
  /** 系統中斷的觸控：不送出任何動作 */
  cancel(id: number): void { this.fingers.delete(id); }
  clear(): void { this.fingers.clear(); this.out = []; }
  has(id: number): boolean { return this.fingers.has(id); }
  get active(): SimpleKey[] { return [...this.fingers.values()].map((f) => f.key); }

  step(): number {
    const fs = [...this.fingers.values()], p = fs.find((f) => f.key === 'P' && !f.done), art = fs.find((f) => ART[f.key] !== undefined && f.key !== this.style.pair?.key && f.t <= EX_TICKS && (!f.done || this.style.holds.includes(f.key)));
    let held = 0;
    if (p && art && Math.abs(p.t - art.t) <= EX_TICKS && p.t <= EX_TICKS && swipe(p) === 'tap') {
      // S4 在按下當步就已送出中拳，這裡補上第二顆拳；其餘一次送出兩鍵
      this.press(ART[art.key]! | (this.style.kicks.includes(art.key) ? Btn.LK | Btn.MK : art.done ? Btn.LP : Btn.LP | Btn.MP));
      p.done = art.done = true;
    }
    for (const [id, f] of this.fingers) {
      held |= this.advance(f); f.t++;
      if (f.up && (f.done || f.key === 'CH' || f.key === this.style.pair?.key)) this.fingers.delete(id);
    }
    return held | (this.out.shift() ?? 0);
  }
  private press(m: number): void { this.out.push(m, 0); }
  private advance(f: Finger): number {
    if (f.key === this.style.pair?.key) return f.up && f.t > 0 ? 0 : this.style.pair.mask;
    if (this.style.holds.includes(f.key) || f.key === 'CH') {
      // 蓄力與集氣從最初按下起算，立刻送出並保持到放開
      const m = (ART[f.key] ?? Btn.CH) | Btn.MP, first = f.t === 0 && !f.done;
      if (f.key !== 'CH') f.done = true;
      return f.up && !first ? 0 : m;
    }
    if (f.key === 'SP') {
      if (f.up) { if (!f.done && f.t < SP_HOLD) this.press(Btn.SP | Btn.LP); f.done = true; return 0; }
      if (f.t >= SP_HOLD) { f.done = true; return Btn.SP | Btn.LK; }
      return 0;
    }
    if (f.done) return 0;
    const d = swipe(f, this.style.left !== undefined);
    // 滑動方向一確定就出招；點按要等放開，且超過同按窗口才送出
    if (d === 'tap' && !(f.up && f.t >= EX_TICKS)) return 0;
    if (d !== 'tap' && f.t < EX_TICKS && !f.up) return 0;
    f.done = true;
    if (f.key === 'P' && d === 'left') this.press(this.style.left!);
    else if (f.key === 'P') this.press(d === 'up' ? Btn.MP : d === 'right' ? Btn.HP : Btn.LP);
    else if (f.key === 'K') this.press(d === 'up' ? Btn.MK : d === 'right' ? Btn.HK : Btn.LK);
    else { const k = this.style.kicks.includes(f.key), v = d === 'down' ? (k ? Btn.LK : Btn.LP) : d === 'up' ? (k ? Btn.HK : Btn.HP) : k ? Btn.MK : Btn.MP; this.press(ART[f.key]! | v); }
    return 0;
  }
}
/** 只認該按鍵有用到的方向，其餘視為點按 */
function swipe(f: Finger, left = false): Swipe {
  if (Math.hypot(f.dx, f.dy) < SWIPE) return 'tap';
  const vertical = Math.abs(f.dy) >= Math.abs(f.dx);
  if (f.key === 'P' || f.key === 'K') return vertical ? (f.dy < 0 ? 'up' : 'tap') : f.dx > 0 ? 'right' : left && f.key === 'P' ? 'left' : 'tap';
  return vertical ? (f.dy < 0 ? 'up' : 'down') : 'tap';
}
