import { Btn } from '../core/types';
import { layout } from '../services/layout';
import { input } from './manager';

export type PadKind = 'dir' | 'atk' | 'throw';
/** 摔技鍵等同輕拳＋輕腳同按；拉著後方向再按即為背摔 */
export const THROW_BITS = Btn.LP | Btn.LK;

/** 依觸點相對中心的位置換算按鍵。dir：八方向；atk：2×2 四鍵。 */
export function touchBits(kind: PadKind, x: number, y: number, w: number, h: number): number {
  const dx = x / w - 0.5, dy = y / h - 0.5;
  if (kind === 'throw') return THROW_BITS;
  if (kind === 'atk') return dy < 0 ? (dx < 0 ? Btn.LP : Btn.HP) : dx < 0 ? Btn.LK : Btn.HK;
  if (Math.hypot(dx, dy) < 0.11) return 0;
  const s = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return (Math.abs(s) <= 1 ? Btn.R : 0) | (Math.abs(s) >= 3 ? Btn.L : 0) | (s >= 1 && s <= 3 ? Btn.D : 0) | (s <= -1 && s >= -3 ? Btn.U : 0);
}

/** 以 pointerId 分開追蹤每根手指，合併後寫入觸控鎖存。 */
export class TouchTracker {
  private readonly fingers = new Map<number, number>();
  constructor(private readonly out: (mask: number, t?: number) => void) {}
  set(id: number, bits: number, t?: number): void { this.fingers.set(id, bits); this.emit(t); }
  end(id: number, t?: number): void { if (this.fingers.delete(id)) this.emit(t); }
  has(id: number): boolean { return this.fingers.has(id); }
  clear(): void { this.fingers.clear(); this.emit(); }
  private emit(t?: number): void { let m = 0; for (const b of this.fingers.values()) m |= b; this.out(m, t); }
}

let root: HTMLElement | null = null;
let tracker: TouchTracker | null = null;

export function installTouch(): void {
  if (root) return;
  root = document.getElementById('touch');
  if (!root) return;
  const t = (tracker = new TouchTracker((m, at) => { input.touch.replace(m, at); navFrom(m); paint(m); }));
  // 觸控盤也能操作選單：方向移動、LP 確認、HP 返回
  let prev = 0;
  const navFrom = (m: number): void => {
    const d = m & ~prev; prev = m;
    if ((d & THROW_BITS) === THROW_BITS) return;
    for (const [b, a] of [[Btn.U, 'up'], [Btn.D, 'down'], [Btn.L, 'left'], [Btn.R, 'right'], [Btn.LP, 'ok'], [Btn.HP, 'back']] as const) if (d & b) input.pushNav({ a, src: -1 });
  };
  const cells = [...root.querySelectorAll<HTMLElement>('[data-bit]')];
  const paint = (m: number): void => cells.forEach((c) => {
    const b = Number(c.dataset.bit);
    const dirs = b & 15;
    c.classList.toggle('on', dirs ? (m & 15) === dirs : (m & b) === b);
  });
  for (const kind of ['dir', 'atk', 'throw'] as const) {
    const el = root.querySelector<HTMLElement>(`.pad-${kind}`)!;
    const upd = (e: PointerEvent): void => {
      const q = layout.local(el, e.clientX, e.clientY);
      t.set(e.pointerId, touchBits(kind, q.x, q.y, q.w, q.h), e.timeStamp);
    };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* 合成事件沒有可捕捉的指標 */ } upd(e); });
    el.addEventListener('pointermove', (e) => { if (t.has(e.pointerId)) upd(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, (e) => t.end(e.pointerId, e.timeStamp));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  const p = root.querySelector<HTMLElement>('.pad-pause')!;
  p.addEventListener('pointerdown', (e) => { e.preventDefault(); input.pushNav({ a: 'pause', src: -1 }); });
}
export const releaseTouch = (): void => tracker?.clear();
