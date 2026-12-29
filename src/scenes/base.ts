import Phaser from 'phaser';
import { input, type NavEvent } from '../input/manager';
import { layout, type Zone } from '../services/layout';
import { UiLayer } from '../render/ui';
import { FixedStepper } from '../core/stepper';
import { VIEW_W } from '../data/constants';

/** 共用場景：固定步進、導覽事件、點擊區與 DOM 文字，關閉時全部清除。 */
export abstract class BaseScene extends Phaser.Scene {
  protected ui = new UiLayer();
  protected clock = 0;
  protected readonly stepper = new FixedStepper();
  private last = 0;
  private leaving = false;

  create(data?: unknown): void {
    this.leaving = false; this.clock = 0; this.last = performance.now(); this.stepper.reset();
    this.ui.clear(); layout.zones = []; layout.setBattle(false);
    input.onBlur = null; input.captureKey(null); input.versus = false; input.flush();
    // 邏輯座標固定 480×270，由鏡頭倍率對應到實際畫布解析度
    const fit = (): void => { this.cameras.main.setSize(this.scale.width, this.scale.height).setOrigin(0).setZoom(this.scale.width / VIEW_W); };
    fit(); this.scale.on(Phaser.Scale.Events.RESIZE, fit);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.scale.off(Phaser.Scale.Events.RESIZE, fit); this.ui.clear(); layout.zones = []; input.onBlur = null; input.captureKey(null); this.onShutdown(); });
    this.build(data);
  }
  protected abstract build(data?: unknown): void;
  protected abstract nav(e: NavEvent): void;
  protected tick(): void { /* 子類別可覆寫 */ }
  protected render(): void { /* 子類別可覆寫 */ }
  protected onShutdown(): void { /* 子類別可覆寫 */ }

  update(): void {
    const now = performance.now();
    const from = this.last;
    const n = this.stepper.advance(now - from);
    this.last = now;
    input.poll();
    for (const e of input.takeNav()) { if (this.leaving) break; this.nav(e); }
    for (let i = 0; i < n && !this.leaving; i++) {
      // 將這段經過時間平均分給各步，最後一步取用全部輸入
      input.until = i === n - 1 ? Infinity : from + ((now - from) * (i + 1)) / n;
      this.clock++; this.tick();
    }
    input.until = Infinity;
    if (!this.leaving) this.render();
  }
  protected zone(z: Zone): Zone { layout.zones.push(z); return z; }
  protected dropZones(list: Zone[]): void { layout.zones = layout.zones.filter((z) => !list.includes(z)); }
  /** 切換場景：先消耗確認事件，且同一次更新只會切換一次。 */
  protected go(key: string, data?: object): void {
    if (this.leaving) return;
    this.leaving = true; input.flush();
    // 不給資料時 Phaser 會沿用該場景上次的資料，因此固定傳入
    this.scene.start(key, data ?? {});
  }
}
