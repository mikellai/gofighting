import Phaser from 'phaser';
import type { CharId } from '../core/types';
import { charFx, charFxTex, fxManifest, fxScale, type FxCell } from '../services/assets';

interface Fx { im: Phaser.GameObjects.Image; tex: string; name: string; cells: FxCell[]; i: number; t: number; x: number; y: number; flip: boolean; follow: (() => { x: number; y: number }) | null }

/** 特效物件池：以模擬步數推進，結束後回收，不會累積。 */
export class FxPool {
  private readonly live: Fx[] = [];
  private readonly free: Phaser.GameObjects.Image[] = [];
  constructor(private readonly scene: Phaser.Scene, private readonly layer: Phaser.GameObjects.Container) {}
  get count(): number { return this.live.length; }
  /** 共用特效（fx.webp），每格停留 per 步 */
  spawn(name: string, x: number, y: number, flip = false, per = 3, follow: Fx['follow'] = null): void {
    const cells = fxManifest()[name]; if (!cells) return;
    this.add('fx', name, cells.map((q) => ({ ...q, scale: fxScale(), ticks: per })), x, y, flip, follow);
  }
  /** 角色專屬特效；素材缺少時回傳 false，由呼叫端改用共用特效 */
  spawnChar(c: CharId, name: string, x: number, y: number, flip = false, follow: Fx['follow'] = null): boolean {
    const cells = charFx(c, name); if (!cells || !this.scene.textures.exists(charFxTex(c))) return false;
    this.add(charFxTex(c), name, cells, x, y, flip, follow); return true;
  }
  private add(tex: string, name: string, cells: FxCell[], x: number, y: number, flip: boolean, follow: Fx['follow']): void {
    const im = this.free.pop() ?? this.scene.add.image(0, 0, tex);
    this.layer.add(im); im.setVisible(true);
    this.live.push({ im, tex, name, cells, i: 0, t: 0, x, y, flip, follow });
  }
  tick(): void {
    for (let k = this.live.length - 1; k >= 0; k--) {
      const f = this.live[k];
      if (++f.t < f.cells[f.i].ticks) continue;
      f.t = 0;
      if (++f.i >= f.cells.length) { f.im.setVisible(false); this.free.push(f.im); this.live.splice(k, 1); }
    }
  }
  draw(cam: number): void {
    for (const f of this.live) {
      const q = f.cells[f.i], o = f.follow?.() ?? { x: 0, y: 0 }, ox = q.pivot[0] / q.rect[2];
      f.im.setTexture(f.tex, `${f.name}${f.i}`).setFlipX(f.flip).setOrigin(f.flip ? 1 - ox : ox, q.pivot[1] / q.rect[3])
        .setScale(1 / q.scale).setPosition(f.x + o.x - cam, f.y + o.y);
    }
  }
  clear(): void { for (const f of this.live) { f.im.setVisible(false); this.free.push(f.im); } this.live.length = 0; }
}
