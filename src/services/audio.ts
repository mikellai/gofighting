import type Phaser from 'phaser';
import { settings } from './settings';
import type { SfxName } from './assets';

class Audio {
  private snd: Phaser.Sound.BaseSoundManager | null = null;
  private has: (k: string) => boolean = () => false;
  private bgm: Phaser.Sound.BaseSound | null = null;
  init(game: Phaser.Game): void {
    if (this.snd) return;
    this.snd = game.sound;
    this.snd.pauseOnBlur = true;
    this.has = (k) => game.cache.audio.exists(k);
    settings.onChange(() => this.apply());
    this.apply();
  }
  /** 有任何可用音效才顯示音量設定。 */
  get available(): boolean { return this.has('ok') || this.has('bgm'); }
  private apply(): void {
    if (!this.snd) return;
    this.snd.mute = settings.value.mute;
    (this.bgm as Phaser.Sound.WebAudioSound | null)?.setVolume?.(settings.value.music * 0.045);
  }
  play(k: SfxName, vol = 1): void {
    if (!this.snd || !this.has(k) || settings.value.mute || settings.value.sfx === 0 || this.snd.locked) return;
    this.snd.play(k, { volume: vol * settings.value.sfx * 0.075 });
  }
  music(on: boolean): void {
    if (!this.snd || !this.has('bgm')) return;
    if (!this.bgm) this.bgm = this.snd.add('bgm', { loop: true, volume: settings.value.music * 0.045 });
    if (on && !this.bgm.isPlaying) this.bgm.play(); else if (!on) this.bgm.stop();
  }
}
export const audio = new Audio();
