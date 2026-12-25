/** 高解析 DOM 介面層：文字、面板與圖片都由瀏覽器以螢幕原生解析度繪製，只在內容變更時更新。
 *  座標沿用 480×270 邏輯單位；換算 1920×1080 設計稿為 1 單位 = 4 設計像素。 */
export interface TextOpt { size?: number; color?: string; align?: 'left' | 'center' | 'right'; w?: number; wrap?: boolean; min?: number; bg?: string; plain?: boolean; display?: boolean; z?: number }
export interface BoxOpt { cls?: string; html?: string; z?: number; layer?: 'ui' | 'art' }

const len = (v: number): string => `calc(var(--u) * ${v})`;

export class UiText {
  private text = ''; private col = ''; private shown = true;
  constructor(readonly el: HTMLElement) {}
  set(t: string): this { if (t !== this.text) { this.text = t; this.el.textContent = t; } return this; }
  color(c: string): this { if (c !== this.col) { this.col = c; this.el.style.color = c; } return this; }
  show(v: boolean): this { if (v !== this.shown) { this.shown = v; this.el.style.display = v ? '' : 'none'; } return this; }
  pos(x: number, y: number): this { this.el.style.left = len(x); this.el.style.top = len(y); return this; }
  size(w: number, h: number): this { this.el.style.width = len(w); this.el.style.height = len(h); return this; }
  css(k: string, v: string): this { this.el.style.setProperty(k, v); return this; }
  cls(k: string, on: boolean): this { this.el.classList.toggle(k, on); return this; }
  remove(): void { this.el.remove(); }
}

export class UiLayer {
  private items: UiText[] = [];
  text(x: number, y: number, t: string, o: TextOpt = {}): UiText {
    const el = document.createElement('div');
    el.className = `t${o.wrap ? ' wrap' : ''}${o.plain ? ' plain' : ''}${o.display ? ' d' : ''}`;
    const s = o.size ?? 9;
    el.style.fontSize = o.display ? len(s) : `max(${len(s)}, ${o.min ?? 10}px)`;
    if (o.w) el.style.width = len(o.w);
    if (o.z) el.style.zIndex = String(o.z);
    el.style.textAlign = o.align ?? 'left';
    if (o.align === 'center') el.style.transform = 'translateX(-50%)';
    if (o.align === 'right' && !o.w) el.style.transform = 'translateX(-100%)';
    if (o.bg) { el.style.background = o.bg; el.style.padding = `${len(3)} ${len(7)}`; el.style.borderRadius = len(1.5); }
    return this.add(el, 'ui').set(t).color(o.color ?? '#fff0ca').pos(x, y);
  }
  /** 面板、圖片等一般區塊 */
  box(x: number, y: number, w: number, h: number, o: BoxOpt = {}): UiText {
    const el = document.createElement('div');
    el.className = `b ${o.cls ?? ''}`; if (o.html) el.innerHTML = o.html; if (o.z) el.style.zIndex = String(o.z);
    return this.add(el, o.layer ?? 'ui').pos(x, y).size(w, h);
  }
  private add(el: HTMLElement, layer: 'ui' | 'art'): UiText {
    document.getElementById(layer)!.appendChild(el); const u = new UiText(el); this.items.push(u); return u;
  }
  drop(list: UiText[]): void { list.forEach((t) => t.remove()); this.items = this.items.filter((i) => !list.includes(i)); }
  clear(): void { this.items.forEach((i) => i.remove()); this.items = []; }
}
