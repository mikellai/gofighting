import type Phaser from 'phaser';
import { settings } from './settings';
import { stageAudio, type StageAudio } from './stageAudio.mjs';
import { assetUrl } from './url';
import type { SfxName } from './assets';
import type { StageId } from './stages.mjs';

/** 音效原始音量偏大，整體保留餘裕，避免多個打擊音重疊時破音 */
const SFX_GAIN = 0.75, MENU_GAIN = 0.45, FADE = 0.55;
/** 背景音樂壓低後的比例：超必殺為玩家設定的 40%，KO 再低一點 */
export const DUCK = { none: 1, super: 0.4, ko: 0.3 } as const;
export type DuckMode = keyof typeof DUCK;
/** 每步（1/60 秒）的變化量：約 0.1 秒壓低、0.8 秒平滑恢復 */
export const duckStep = (now: number, to: number): number => (now > to ? Math.max(to, now - 0.1) : Math.min(to, now + 0.0125));

/** 唯一的音訊管理器。選單音樂與音效走 Phaser，場景音樂與環境音走 stageAudio，共用同一個 AudioContext 與主音量。 */
class Audio {
  private snd: Phaser.Sound.BaseSoundManager | null = null;
  private has: (k: string) => boolean = () => false;
  private bgm: Phaser.Sound.BaseSound | null = null; private bgmOff = 0;
  private stage: StageAudio | null = null;
  /** 目前播放的場景；null 為沒有場景音訊 */
  playing: StageId | null = null;
  private held = false; private duckNow = 1;
  init(game: Phaser.Game): void {
    if (this.snd) return;
    this.snd = game.sound;
    this.snd.pauseOnBlur = true;
    this.has = (k) => game.cache.audio.exists(k);
    const w = game.sound as Phaser.Sound.WebAudioSoundManager, ctx = w.context as AudioContext | undefined;
    if (ctx) {
      // 接在 Phaser 的總輸出之前，主音量與靜音對所有聲音一致
      this.stage = stageAudio({ context: ctx, output: w.destination as AudioNode, base: new URL(assetUrl('audio/stage/'), location.href), onError: (e) => console.warn('[audio]', e) });
      // 切換分頁時整個音訊停住；回來後恢復，瀏覽器要求再次操作時由下一次點擊或按鍵恢復
      const wake = (): void => { if (!document.hidden && !w.locked && ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => undefined); };
      document.addEventListener('visibilitychange', () => { if (document.hidden) void ctx.suspend().catch(() => undefined); else wake(); });
      for (const n of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(n, wake, { capture: true, passive: true });
    }
    settings.onChange(() => this.apply());
    this.apply();
  }
  /** 有任何可用音效才顯示音量設定。 */
  get available(): boolean { return this.has('ok') || this.has('bgm'); }
  private get menuGain(): number { return (settings.value.bgm / 100) * MENU_GAIN; }
  private apply(): void {
    if (!this.snd) return;
    this.snd.mute = settings.value.mute; this.snd.volume = settings.value.master / 100;
    if (this.bgm?.isPlaying && !this.bgmOff) (this.bgm as Phaser.Sound.WebAudioSound).setVolume?.(this.menuGain);
    this.mix();
  }
  private mix(): void { this.stage?.volume((settings.value.bgm / 100) * this.duckNow, settings.value.env / 100); }
  /** bus：打擊音與介面音走 combat；角色語音走 voice */
  play(k: SfxName, vol = 1, bus: 'combat' | 'voice' = 'combat'): void {
    const v = settings.value[bus];
    if (!this.snd || !this.has(k) || settings.value.mute || v === 0 || this.snd.locked) return;
    this.snd.play(k, { volume: vol * (v / 100) * SFX_GAIN });
  }
  /** 選單與結算音樂；開始時停止場景音訊 */
  music(on: boolean): void {
    if (on) { this.playing = null; this.stage?.stop(); }
    if (!this.snd || !this.has('bgm')) return;
    if (!this.bgm) this.bgm = this.snd.add('bgm', { loop: true, volume: 0 });
    const b = this.bgm as Phaser.Sound.WebAudioSound;
    if (on) {
      if (this.bgmOff) { clearTimeout(this.bgmOff); this.bgmOff = 0; } else if (b.isPlaying) return;
      if (!b.isPlaying) b.play({ volume: 0 });
      this.fade(b, this.menuGain);
    } else if (b.isPlaying && !this.bgmOff) { this.fade(b, 0); this.bgmOff = window.setTimeout(() => { this.bgmOff = 0; b.stop(); }, FADE * 1000 + 50); }
  }
  private fade(b: Phaser.Sound.WebAudioSound, to: number): void {
    const ctx = (this.snd as Phaser.Sound.WebAudioSoundManager).context as AudioContext | undefined, g = b.volumeNode?.gain;
    if (!ctx || !g) { b.setVolume?.(to); return; }
    const v = g.value; g.cancelScheduledValues(ctx.currentTime); g.setValueAtTime(v, ctx.currentTime); g.linearRampToValueAtTime(to, ctx.currentTime + FADE);
  }

  // ── 對戰場景 ──
  /** 進入對戰：與前一首交叉淡化；同一場景延續播放。檔案載入失敗仍可對戰。 */
  enter(id: StageId): void {
    this.music(false); this.playing = id; this.duckNow = 1; this.mix(); this.hold(false);
    void this.stage?.change(id).catch((e) => console.warn('[audio]', e));
  }
  /** 遊戲暫停時停住場景音樂、環境音與煙火聲，恢復後從原處接續 */
  hold(on: boolean): void {
    if (!this.stage || on === this.held) return;
    this.held = on; if (on) this.stage.pause(); else void this.stage.resume().catch(() => undefined);
  }
  /** 每個模擬步呼叫一次，平滑壓低或恢復背景音樂 */
  duck(m: DuckMode): void {
    const v = duckStep(this.duckNow, DUCK[m]); if (v === this.duckNow) return;
    this.duckNow = v; this.mix();
  }
  /** 每個畫面呼叫一次；t 為場景特效的同一個秒數 */
  weather(t: number, fireworks: boolean): void { this.stage?.tick(t, fireworks); }
  get ducked(): number { return this.duckNow; }
}
export const audio = new Audio();
