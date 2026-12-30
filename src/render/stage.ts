import Phaser from 'phaser';
import { STAGE_W, VIEW_H, VIEW_W } from '../data/constants';
import { mapTex } from '../services/assets';
import { layout } from '../services/layout';
import { settings } from '../services/settings';
import type { Stage, StageId } from '../services/stages.mjs';
import { drawWeather } from './weather.mjs';

/** 底圖比畫面大 15%，多出的寬度供鏡頭左右平移 */
export const MAP_ZOOM = 1.15;
const W = VIEW_W * MAP_ZOOM, PAN = (W - VIEW_W) / (STAGE_W - VIEW_W);
/** 各底圖的地面上緣（占圖高比例）與它在畫面上的高度；角色腳底在 228，都站在地面上 */
const FLOOR: Record<StageId, number> = { harbor: 0.713, arena1: 0.715, arena2: 0.732, arena3: 0.686, arena4: 0.697, arena5: 0.736 };
const FLOOR_Y = 204;
/** 有前景粒子的場景；其餘不建立前景貼圖 */
const FRONT: readonly StageId[] = ['arena1', 'arena2', 'arena5'];

/** 底圖矩形（邏輯座標），底圖與前後兩層特效共用 */
export function mapRect(id: StageId, cam: number): { x: number; y: number; w: number; h: number } {
  const h = (W * 941) / 1672;
  return { x: -cam * PAN, y: FLOOR_Y - FLOOR[id] * h, w: W, h };
}

interface Layer { key: string; side: 'back' | 'front'; tex: Phaser.Textures.CanvasTexture; im: Phaser.GameObjects.Image; k: number }
/** 對戰場景：高清底圖、角色後方特效 back、角色前方特效 front。純視覺，不接觸戰鬥狀態與亂數。 */
export class StageView {
  readonly back: Phaser.GameObjects.Container;
  readonly front: Phaser.GameObjects.Container;
  private readonly map: Phaser.GameObjects.Image;
  private readonly fx: Layer[] = [];
  private drawn = ''; private drawnCam = 0;
  /** 測試用：特效重畫次數 */
  draws = 0;
  constructor(private readonly scene: Phaser.Scene, readonly stage: Stage) {
    const r = mapRect(stage.id, 0);
    this.map = scene.add.image(r.x, r.y, mapTex(stage.id)).setOrigin(0).setDisplaySize(r.w, r.h);
    const { fxQuality: q, fxPower } = settings.value;
    if (q !== 'off' && fxPower > 0) {
      // 只降低特效層解析度（手機再低一級），底圖一律用原圖
      const k = Math.min(layout.rs, q === 'low' ? 1.5 : layout.isTouch ? 2 : 3);
      for (const side of ['back', 'front'] as const) {
        if (side === 'front' && (q === 'low' || !FRONT.includes(stage.id))) continue;
        const key = `stagefx_${side}`; if (scene.textures.exists(key)) scene.textures.remove(key);
        const tex = scene.textures.createCanvas(key, Math.round(VIEW_W * k), Math.round(VIEW_H * k))!;
        this.fx.push({ key, side, tex, k, im: scene.add.image(0, 0, key).setOrigin(0).setDisplaySize(VIEW_W, VIEW_H) });
      }
    }
    const of = (s: string): Phaser.GameObjects.Image[] => this.fx.filter((l) => l.side === s).map((l) => l.im);
    this.back = scene.add.container(0, 0, [this.map, ...of('back')]);
    this.front = scene.add.container(0, 0, of('front'));
  }
  /** 場景特效是否有在播放 */
  get lively(): boolean { return this.fx.length > 0; }
  static clampCam(x: number): number { return Math.max(0, Math.min(STAGE_W - VIEW_W, x)); }
  /** ticks：場景自己的時鐘（60 分之一秒），暫停時不前進，畫面因此完全靜止 */
  update(cam: number, ticks: number): void {
    const r = mapRect(this.stage.id, cam); this.map.setPosition(r.x, r.y);
    if (!this.fx.length) return;
    // 省效能時特效每兩步重畫一次，戰鬥仍為 60 FPS；期間的鏡頭位移以貼圖位置補上
    const low = settings.value.fxQuality === 'low', step = low ? ticks >> 1 : ticks, sig = low ? `${step}` : `${step}|${cam}`;
    if (sig !== this.drawn) {
      this.drawn = sig; this.drawnCam = cam; this.draws++;
      for (const l of this.fx) {
        const c = l.tex.getContext(); c.clearRect(0, 0, l.tex.width, l.tex.height);
        drawWeather(c, this.stage.id, ticks / 60, r.x * l.k, r.y * l.k, r.w * l.k, r.h * l.k, { layer: l.side, quality: settings.value.fxQuality, intensity: settings.value.fxPower / 10 });
        l.tex.refresh();
      }
    }
    for (const l of this.fx) l.im.x = (this.drawnCam - cam) * PAN;
  }
  /** 離開對戰時釋放特效貼圖 */
  destroy(): void { for (const l of this.fx) { l.im.destroy(); this.scene.textures.remove(l.key); } this.fx.length = 0; }
}
