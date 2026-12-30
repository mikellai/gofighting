import Phaser from 'phaser';
import { VIEW_H, VIEW_W } from './data/constants';
import { input } from './input/manager';
import { installTouch } from './input/touch';
import { layout } from './services/layout';
import { audio } from './services/audio';
import { session } from './services/session';
import { settings } from './services/settings';
import { BootScene } from './scenes/boot';
import { TitleScene } from './scenes/title';
import { SelectScene } from './scenes/select';
import { BattleScene } from './scenes/battle';
import { ResultsScene } from './scenes/results';
import { OptionsScene } from './scenes/options';

const seed = Number(new URLSearchParams(location.search).get('seed'));
if (Number.isInteger(seed) && seed > 0) session.seed = seed;

input.install();
layout.install();
installTouch();

const game = new Phaser.Game({
  type: Phaser.AUTO, parent: 'game', width: VIEW_W * layout.rs, height: VIEW_H * layout.rs,
  // 預設平滑取樣；清單標示 filter:"nearest" 的 Pixel Art 素材才改用鄰近取樣（見 services/assets.ts）
  antialias: true, roundPixels: false, transparent: true, banner: false,
  scale: { mode: Phaser.Scale.NONE },
  // 輸入由 InputManager 統一處理
  input: { keyboard: false, mouse: false, touch: false, gamepad: false },
  scene: [BootScene, TitleScene, SelectScene, BattleScene, ResultsScene, OptionsScene],
});

layout.onCover = () => { input.releaseAll(); input.onBlur?.(); };
layout.onScale = (rs) => game.scale.resize(VIEW_W * rs, VIEW_H * rs);

// 開發環境才暴露的測試介面，正式建置不包含
if (import.meta.env.DEV) Object.assign(window, { __bw: { game, session, settings, input, layout, audio } });
if (import.meta.hot) import.meta.hot.accept(() => location.reload());
