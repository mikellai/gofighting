import Phaser from 'phaser';
import { audio } from '../services/audio';
import { finalizeAssets, missing, queueAssets } from '../services/assets';
import { loadUiArt } from '../render/backdrop';

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  preload(): void {
    const bar = document.createElement('div'); bar.className = 'boot'; bar.innerHTML = '<i></i>'; document.getElementById('ui')!.appendChild(bar);
    this.load.on('progress', (p: number) => { (bar.firstElementChild as HTMLElement).style.width = `${Math.round(p * 100)}%`; });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bar.remove());
    queueAssets(this.load);
    this.ready = loadUiArt();
  }
  private ready: Promise<void> = Promise.resolve();
  create(): void {
    finalizeAssets(this);
    audio.init(this.game);
    if (missing.length) console.warn('[assets] 缺少素材，已使用替代圖：', missing.join(', '));
    const q = new URLSearchParams(location.search);
    if (import.meta.env.DEV && q.has('viewer')) { void import('./viewer').then(({ ViewerScene }) => { this.scene.add('Viewer', ViewerScene, true); this.scene.stop(); }); return; }
    void this.ready.then(() => this.scene.start('Title'));
  }
}
