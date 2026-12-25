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
  /** 手機直拿時，整個舞台順時針轉 90 度成為橫向 */
  turned = false;
  /** 使用者在 OPTIONS 選擇的全螢幕；未選擇時手機自動進入 */
  wantFull: boolean | null = null;

  /** 滑動提示蓋住畫面時通知（對戰要暫停） */
  onCover: (() => void) | null = null;
  private swipe!: HTMLElement; private swipeSkip = false; private swipeWait = 0;

  /** iPhone 橫拿時 Safari 的網址列會佔掉約兩成高度，網頁無法自行隱藏，只能請使用者往上滑 */
  private updateSwipe(): void {
    const ua = navigator.userAgent, w = window.innerWidth, h = window.innerHeight;
    const safari = /iPhone/.test(ua) && /Safari\//.test(ua) && !(navigator as Navigator & { standalone?: boolean }).standalone && !fullscreenSupported();
    const wide = safari && w > h;
    if (!wide) this.swipeSkip = false;
    const root = document.documentElement;
    if (root.classList.contains('tall') !== wide) { root.classList.toggle('tall', wide); window.scrollTo(0, 0); }
    const need = wide && !this.swipeSkip && h < Math.min(screen.width, screen.height) - 20;
    window.clearTimeout(this.swipeWait);
    if (!need) this.swipe.hidden = true;
    // 轉向途中的尺寸還會變，穩定後才顯示
    else if (this.swipe.hidden) this.swipeWait = window.setTimeout(() => { this.swipe.hidden = false; window.scrollTo(0, 0); this.onCover?.(); }, 350);
  }

  install(): void {
    if (this.installed) return;
    this.installed = true;
    this.stage = document.getElementById('stage')!;
    this.frame = document.getElementById('frame')!;
    this.touchEl = document.getElementById('touch')!;
    this.swipe = document.getElementById('swipe')!;
    this.swipe.addEventListener('click', () => { this.swipeSkip = true; this.update(); });
    const up = (): void => this.update();
    window.addEventListener('resize', up);
    window.addEventListener('orientationchange', up);
    document.addEventListener('fullscreenchange', up);
    window.visualViewport?.addEventListener('resize', up);
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !this.touchSeen) { this.touchSeen = true; this.update(); } }, true);
    this.frame.addEventListener('pointerdown', (e) => { const z = this.hit(e); if (z) { e.preventDefault(); z.tap(); } });
    this.frame.addEventListener('pointermove', (e) => { const z = this.hit(e); this.frame.style.cursor = z ? 'pointer' : ''; if (e.pointerType === 'mouse') z?.hover?.(); });
    // iPhone 的 Safari 不理會 viewport 的禁止縮放，連按兩下、雙指或長按都會放大畫面，必須攔下預設行為（指標事件不受影響）
    const stop = (e: Event): void => { if (e.cancelable) e.preventDefault(); };
    for (const n of ['touchstart', 'touchmove', 'touchend', 'dblclick']) this.stage.addEventListener(n, stop, { passive: false });
    for (const n of ['gesturestart', 'gesturechange']) document.addEventListener(n, stop, { passive: false });
    // 觸控的使用者手勢在放開時才成立。系統的返回手勢、切換 App 都會關掉全螢幕，下一次觸控就恢復；只有在 OPTIONS 關閉才不再進入
    window.addEventListener('touchend', () => { if ((this.wantFull ?? this.isPhone) && !document.fullscreenElement) void enterFullscreen(); }, true);
    // 手機轉向時，尺寸可能在事件之後才更新，因此再補算；舞台大小一有變化也重算
    new ResizeObserver(up).observe(this.stage);
    for (const n of ['orientationchange', 'pageshow', 'fullscreenchange']) window.addEventListener(n, () => { for (const ms of [120, 400, 1000]) window.setTimeout(up, ms); });
    this.update();
  }

  get isTouch(): boolean { return this.touchSeen || window.matchMedia('(pointer: coarse)').matches; }

  get isPhone(): boolean { return this.isTouch && Math.min(window.innerWidth, window.innerHeight) < 600; }

  /** 螢幕座標換成元素內的座標；舞台轉向時一併換回橫向 */
  local(el: Element, cx: number, cy: number): { x: number; y: number; w: number; h: number } {
    const r = el.getBoundingClientRect();
    return this.turned ? { x: cy - r.top, y: r.right - cx, w: r.height, h: r.width } : { x: cx - r.left, y: cy - r.top, w: r.width, h: r.height };
  }
  /** 每次都以目前的實際矩形換算，縮放與全螢幕後座標仍正確。 */
  toLogical(clientX: number, clientY: number): { x: number; y: number } {
    const q = this.local(this.frame, clientX, clientY);
    return { x: (q.x / q.w) * VIEW_W, y: (q.y / q.h) * VIEW_H };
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
  get scale(): number { return this.local(this.frame, 0, 0).w / VIEW_W; }

  setBattle(on: boolean): void { this.battle = on; this.update(); }

  update(): void {
    if (!this.installed) return;
    this.turned = this.isPhone && window.innerHeight > window.innerWidth;
    document.body.classList.toggle('turned', this.turned);
    const cs = getComputedStyle(this.stage);
    const W = this.stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const H = this.stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const touch = this.isTouch;
    const portrait = H > W;
    // 平板直向時選單也顯示控制器；橫向時控制器半透明疊在滿版畫面上
    const controls = touch && (this.battle || portrait);
    const fit = fitCanvas(W, portrait && controls ? H - 210 : H);
    this.frame.style.width = `${fit.w}px`;
    this.frame.style.height = `${fit.h}px`;
    this.stage.style.setProperty('--u', `${fit.scale}px`);
    const rs = renderScale(fit.scale, window.devicePixelRatio || 1, touch ? 3 : 4);
    if (rs !== this.rs) { this.rs = rs; this.onScale?.(rs); }
    document.body.classList.toggle('portrait', portrait);
    document.body.classList.toggle('touch', touch);
    this.touchEl.hidden = !controls;
    document.getElementById('rotate')!.hidden = !(touch && portrait);
    this.updateSwipe();
  }
}
export const layout = new Layout();

const doc = (): Document & { webkitFullscreenEnabled?: boolean } => document;
export const fullscreenSupported = (): boolean => !!(doc().fullscreenEnabled && document.documentElement.requestFullscreen);
/** 進入全螢幕，觸控裝置並鎖定橫向。iPhone 的 Safari 兩者都不支援，改由 Layout.turned 轉向。 */
async function enterFullscreen(): Promise<void> {
  if (!fullscreenSupported()) return;
  try {
    // 對整份文件要求全螢幕；若只對 #stage，瀏覽器會取消它的轉向
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    if (layout.isTouch) await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch { /* 使用者或瀏覽器拒絕 */ }
  layout.update();
}
export async function toggleFullscreen(): Promise<void> {
  layout.wantFull = !document.fullscreenElement;
  if (layout.wantFull) return enterFullscreen();
  try { await document.exitFullscreen(); } catch { /* 已離開 */ }
  layout.update();
}
