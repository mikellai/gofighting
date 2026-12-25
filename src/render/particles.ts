import Phaser from 'phaser';

export interface Emit {
  tex: string; frame?: string | number; x: number; y: number; vx?: number; vy?: number; ax?: number; ay?: number; drag?: number;
  life: number; /** 起訖寬度（邏輯單位） */ size: number; to?: number; /** 高／寬比例 */ ratio?: number;
  rot?: number; spin?: number; /** 朝移動方向旋轉 */ along?: boolean; tint?: number; alpha?: number; /** 前幾步淡入 */ fadeIn?: number; flip?: boolean; smoke?: boolean;
}
interface P extends Required<Omit<Emit, 'frame'>> { im: Phaser.GameObjects.Image; t: number }

/** 粒子物件池：影像重複使用，數量有上限；以模擬步推進，暫停時一起停住。 */
export class ParticlePool {
  static readonly MAX = 400;
  private readonly live: P[] = [];
  private readonly free: Phaser.GameObjects.Image[] = [];
  private made = 0;
  constructor(private readonly scene: Phaser.Scene, private readonly normal: Phaser.GameObjects.Container, private readonly add: Phaser.GameObjects.Container) {}
  get count(): number { return this.live.length; }
  /** 建立過的影像總數；測試用來確認有重複使用 */
  get created(): number { return this.made; }
  emit(e: Emit): void {
    if (this.live.length >= ParticlePool.MAX || !this.scene.textures.exists(e.tex)) return;
    let im = this.free.pop();
    if (!im) { im = this.scene.add.image(0, 0, e.tex); this.made++; }
    im.setTexture(e.tex, e.frame).setVisible(false).setFlipX(e.flip ?? false).setTint(e.tint ?? 0xffffff).setBlendMode(e.smoke ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD);
    (e.smoke ? this.normal : this.add).add(im);
    this.live.push({ vx: 0, vy: 0, ax: 0, ay: 0, drag: 1, ratio: im.frame.height / im.frame.width, rot: 0, spin: 0, along: false, tint: 0xffffff, alpha: 1, fadeIn: 0, flip: false, smoke: false, ...e, to: e.to ?? e.size, im, t: 0 });
  }
  tick(): void {
    let n = 0;
    for (const p of this.live) {
      if (++p.t >= p.life) { p.im.setVisible(false); this.free.push(p.im); continue; }
      p.vx = (p.vx + p.ax) * p.drag; p.vy = (p.vy + p.ay) * p.drag; p.x += p.vx; p.y += p.vy; p.rot += p.spin;
      this.live[n++] = p;
    }
    this.live.length = n;
  }
  draw(cam: number): void {
    for (const p of this.live) {
      const k = p.t / p.life, w = p.size + (p.to - p.size) * (1 - (1 - k) * (1 - k)), f = p.im.frame;
      const a = p.alpha * (1 - k * k) * (p.fadeIn ? Math.min(1, p.t / p.fadeIn) : 1);
      p.im.setVisible(true).setPosition(p.x - cam, p.y).setAlpha(a).setRotation(p.along ? Math.atan2(p.vy, p.vx) : p.rot).setScale(w / f.width, (w * p.ratio) / f.height);
    }
  }
  clear(): void { for (const p of this.live) { p.im.setVisible(false); this.free.push(p.im); } this.live.length = 0; }
}
