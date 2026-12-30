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
  if (Math.hypot(dx, dy) < 0.08) return 0;
  const s = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
  return (Math.abs(s) <= 1 ? Btn.R : 0) | (Math.abs(s) >= 3 ? Btn.L : 0) | (s >= 1 && s <= 3 ? Btn.D : 0) | (s <= -1 && s >= -3 ? Btn.U : 0);
}

/** 搖桿頭離中心的最遠距離（相對於觸控範圍的寬度；看得到的底盤是觸控範圍的 2/3） */
export const STICK_REACH = 0.2;
/** 搖桿頭跟著手指，超出範圍時停在邊緣；回傳相對中心的比例 */
export function stickAt(x: number, y: number, w: number, h: number): [number, number] {
  const dx = x / w - 0.5, dy = y / h - 0.5, k = Math.min(1, STICK_REACH / (Math.hypot(dx, dy) || 1));
  return [dx * k, dy * k];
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
/** 搖桿歸位並放掉目前的手指 */
let home: () => void = () => {};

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
  const stick = root.querySelector<HTMLElement>('.pad-dir')!, knob = stick.querySelector<HTMLElement>('b')!;
  const lean = (x: number, y: number): void => { knob.style.left = `${50 + x * 100}%`; knob.style.top = `${50 + y * 100}%`; };
  const paint = (m: number): void => {
    cells.forEach((c) => { const b = Number(c.dataset.bit); c.classList.toggle('on', (m & b) === b); });
    stick.classList.toggle('on', (m & 15) !== 0); if (!(m & 15)) lean(0, 0);
  };
  // 浮動搖桿：對戰中按在左側哪裡，底盤中心就移到哪裡，放開回到原位；同時只認一根手指
  const zone = root.querySelector<HTMLElement>('.pad-zone')!; let holder: number | null = null;
  home = (): void => { holder = null; stick.style.transform = ''; stick.classList.remove('held'); lean(0, 0); };
  const steer = (e: PointerEvent): void => { const q = layout.local(stick, e.clientX, e.clientY); t.set(e.pointerId, touchBits('dir', q.x, q.y, q.w, q.h), e.timeStamp); lean(...stickAt(q.x, q.y, q.w, q.h)); };
  for (const el of [zone, stick]) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); if (holder !== null) return;
      try { el.setPointerCapture(e.pointerId); } catch { /* 合成事件沒有可捕捉的指標 */ }
      holder = e.pointerId; stick.classList.add('held');
      if (root!.classList.contains('free')) { const q = layout.local(stick, e.clientX, e.clientY); stick.style.transform = `translate(${q.x - q.w / 2}px, ${q.y - q.h / 2}px)`; }
      steer(e);
    });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === holder) steer(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, (e) => { if (e.pointerId === holder) { t.end(e.pointerId, e.timeStamp); home(); } });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  for (const kind of ['atk', 'throw'] as const) {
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
export const releaseTouch = (): void => { tracker?.clear(); home(); };
/** 是否開放左側整片區域叫出搖桿；選單與過場時關閉，讓點擊落到畫面上 */
export function setFreeStick(on: boolean): void { root?.classList.toggle('free', on); }
