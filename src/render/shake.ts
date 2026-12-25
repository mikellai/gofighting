import { settings } from '../services/settings';

/** 鏡頭震動與推近。強度依「畫面震動」設定縮放，設為關閉時完全不動。只影響世界圖層，HUD 不受影響。 */
export class ScreenShake {
  private t = 0; private len = 1; private amp = 0; private clock = 0;
  private zoom = 1; private zoomTo = 1; private fx = 240;
  private get k(): number { return [0, 1, 1.6][settings.value.shake]; }
  /** 較強的震動會覆蓋較弱的 */
  hit(amp: number, ticks: number): void { if (amp >= this.amp * (this.t / this.len)) { this.amp = amp; this.t = this.len = ticks; } }
  focus(x: number, zoom: number): void { this.fx = x; this.zoomTo = zoom; }
  clear(): void { this.t = 0; this.amp = 0; this.zoom = this.zoomTo = 1; }
  tick(): void { this.clock++; if (this.t > 0) this.t--; this.zoom += (this.zoomTo - this.zoom) * 0.14; if (Math.abs(this.zoom - 1) < 0.001 && this.zoomTo === 1) this.zoom = 1; this.zoomTo = 1; }
  apply(world: Phaser.GameObjects.Container): void {
    const a = this.t > 0 ? this.amp * (this.t / this.len) * this.k : 0;
    const dx = Math.sin(this.clock * 2.4) * a, dy = Math.cos(this.clock * 3.1) * a * 0.7;
    // 位移時略微放大，畫面邊緣不會露出空白
    const z = (this.k ? this.zoom : 1) * (1 + (a * 2) / 270), fy = 150;
    const x = this.fx * (1 - z) + dx, y = fy * (1 - z) + dy;
    world.setScale(z).setPosition(Math.max(480 * (1 - z), Math.min(0, x)), Math.max(270 * (1 - z), Math.min(0, y)));
  }
}
