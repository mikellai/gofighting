import Phaser from 'phaser';
import { STAGE_W, VIEW_W } from '../data/constants';

/** 港景取自高解析原圖（1672 px = 480 邏輯單位），平滑取樣並以次像素位移，捲動不抖動。 */
const PX = VIEW_W / 1672, HORIZON = 484, DOCK_TOP = 480, GULL_RES = 4;
export class StageView {
  readonly back: Phaser.GameObjects.Container;
  private readonly layers: { im: Phaser.GameObjects.Image; k: number }[] = [];
  private readonly glints: Phaser.GameObjects.Image[];
  private readonly gulls: { s: Phaser.GameObjects.Image; x: number; y: number; v: number; p: number }[] = [];
  constructor(scene: Phaser.Scene) {
    // z：遠景略微放大，讓捲動時兩側仍填滿；以地平線為基準
    const im = (key: string, k: number, top: number, z = 1): Phaser.GameObjects.Image => { const o = scene.add.image(0, (HORIZON + (top - HORIZON) * z) * PX, key).setOrigin(0).setScale(PX * z); this.layers.push({ im: o, k }); return o; };
    const sea = im('sea', 0.22, 480, 1.135);
    this.glints = [0, 1, 2].map((i) => im(`glint${i}`, 0.22, 480, 1.135));
    const sky = im('sky', 0.15, 0, 1.09), dock = im('dock', 1, DOCK_TOP);
    for (const [x, y, v] of [[60, 58, 0.22], [82, 66, 0.22], [330, 44, -0.16]] as const) {
      const s = scene.add.image(x, y, 'gull', 0).setScale(0.8 / GULL_RES).setFlipX(v < 0); this.gulls.push({ s, x, y, v, p: x });
    }
    this.back = scene.add.container(0, 0, [sea, ...this.glints, sky, ...this.gulls.map((g) => g.s), dock]);
  }
  static clampCam(x: number): number { return Math.max(0, Math.min(STAGE_W - VIEW_W, x)); }
  update(cam: number, tick: number): void {
    for (const l of this.layers) l.im.x = -cam * l.k;
    this.glints.forEach((g, i) => g.setAlpha(Math.max(0, Math.sin(tick / 26 + (i * Math.PI * 2) / 3)) ** 0.8));
    for (const g of this.gulls) {
      g.x += g.v; if (g.x > VIEW_W + 20) g.x = -20; if (g.x < -20) g.x = VIEW_W + 20;
      g.s.setPosition(g.x - cam * 0.15, g.y + Math.sin((tick + g.p) / 40) * 4);
      if (g.s.texture.frameTotal > 2) g.s.setFrame(Math.floor((tick + g.p) / 9) % 4);
    }
  }
}
