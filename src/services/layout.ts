import { VIEW_H, VIEW_W } from '../data/constants';

/** 計算畫面的 CSS 尺寸：維持 16:9 並填滿可用空間。 */
export function fitCanvas(w: number, h: number): { w: number; h: number; scale: number } {
  const s = Math.max(0.1, Math.min(w / VIEW_W, h / VIEW_H));
  return { w: VIEW_W * s, h: VIEW_H * s, scale: s };
}
/** Render Scale：每個邏輯單位在戰鬥畫布上佔幾個實際像素。邏輯座標固定 480×270，只有解析度改變。 */
export function renderScale(cssScale: number, dpr: number, max: number): number {
  return Math.max(2, Math.min(max, Math.ceil(cssScale * dpr - 0.15)));
}

export interface Zone { x: number; y: number; w: number; h: number; tap: () => void; hover?: () => void }

class Layout {
  private stage!: HTMLElement; private frame!: HTMLElement; private touchEl!: HTMLElement;
  private battle = false;
  private installed = false;
  /** 目前場景註冊的可點擊區域（邏輯座標） */
  zones: Zone[] = [];
  /** 目前的 Render Scale；改變時通知戰鬥畫布 */
  rs = 4;
  onScale: ((rs: number) => void) | null = null;
  touchSeen = false;

  install(): void {
    if (this.installed) return;
    this.installed = true;
    this.stage = document.getElementById('stage')!;
    this.frame = document.getElementById('frame')!;
    this.touchEl = document.getElementById('touch')!;
    const up = (): void => this.update();
    window.addEventListener('resize', up);
    window.addEventListener('orientationchange', up);
    document.addEventListener('fullscreenchange', up);
    window.visualViewport?.addEventListener('resize', up);
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !this.touchSeen) { this.touchSeen = true; this.update(); } }, true);
    this.frame.addEventListener('pointerdown', (e) => { const z = this.hit(e); if (z) { e.preventDefault(); z.tap(); } });
    this.frame.addEventListener('pointermove', (e) => { const z = this.hit(e); this.frame.style.cursor = z ? 'pointer' : ''; if (e.pointerType === 'mouse') z?.hover?.(); });
    this.update();
  }

  get isTouch(): boolean { return this.touchSeen || window.matchMedia('(pointer: coarse)').matches; }

  /** 每次都以目前的實際矩形換算，縮放與全螢幕後座標仍正確。 */
  toLogical(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.frame.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * VIEW_W, y: ((clientY - r.top) / r.height) * VIEW_H };
  }
  private hit(e: PointerEvent): Zone | undefined {
    const p = this.toLogical(e.clientX, e.clientY);
    // 觸控時將熱區放寬到至少 44 CSS px，取中心最近者
    if (e.pointerType === 'touch') {
      const s = this.scale, need = 44 / s;
      let best: Zone | undefined, bd = Infinity;
      for (const z of this.zones) {
        if (z.w >= VIEW_W) continue;
        const px = Math.max(0, (need - z.w) / 2), py = Math.max(0, (need - z.h) / 2);
        if (p.x < z.x - px || p.x >= z.x + z.w + px || p.y < z.y - py || p.y >= z.y + z.h + py) continue;
        const inside = p.x >= z.x && p.x < z.x + z.w && p.y >= z.y && p.y < z.y + z.h;
        const d = inside ? -1 : Math.hypot(p.x - z.x - z.w / 2, p.y - z.y - z.h / 2);
        if (d < bd) { bd = d; best = z; }
      }
      if (best) return best;
    }
    // 後註冊的在上層
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      if (p.x >= z.x && p.x < z.x + z.w && p.y >= z.y && p.y < z.y + z.h) return z;
    }
    return undefined;
  }

  /** 目前每個邏輯像素對應的 CSS px */
  get scale(): number { return this.frame.getBoundingClientRect().width / VIEW_W; }

  setBattle(on: boolean): void { this.battle = on; this.update(); }

  update(): void {
    if (!this.installed) return;
    const cs = getComputedStyle(this.stage);
    const W = this.stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const H = this.stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const touch = this.isTouch;
    const portrait = H > W;
    // 直向時選單也顯示控制器，熱區維持 44px 以上
    const controls = touch && (this.battle || portrait);
    const side = controls && !portrait ? 152 : 0;
    const fit = fitCanvas(W - side * 2, portrait && controls ? H - 210 : H);
    this.frame.style.width = `${fit.w}px`;
    this.frame.style.height = `${fit.h}px`;
    this.frame.style.setProperty('--u', `${fit.scale}px`);
    const rs = renderScale(fit.scale, window.devicePixelRatio || 1, touch ? 3 : 4);
    if (rs !== this.rs) { this.rs = rs; this.onScale?.(rs); }
    document.body.classList.toggle('portrait', portrait);
    document.body.classList.toggle('touch', touch);
    this.touchEl.hidden = !controls;
    document.getElementById('rotate')!.hidden = !(touch && portrait);
  }
}
export const layout = new Layout();

const doc = (): Document & { webkitFullscreenEnabled?: boolean } => document;
export const fullscreenSupported = (): boolean => !!(doc().fullscreenEnabled && document.documentElement.requestFullscreen);
export async function toggleFullscreen(): Promise<void> {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.getElementById('stage')!.requestFullscreen(); } catch { /* 使用者或瀏覽器拒絕 */ }
  layout.update();
}
