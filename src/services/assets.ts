import Phaser from 'phaser';
import type { CharId } from '../core/types';
import { CHAR_IDS, CHARS } from '../data/moves';
import { isTide } from '../data/tide';
import type { Stage, StageId } from './stages.mjs';
import { mergeSpecials, pages } from './specials';
import { tideFx, tideFxNames, tideManifest, type TideMotion } from './tide';

export type Pal = 'p1' | 'p2';
export interface AnimFrame { f: number; phase: 's' | 'a' | 'r' | '-'; ticks: number }
/** exact：影格步數與出招時間逐步對應，不再按階段平均分配 */
export interface AnimDef { loop: boolean; exact?: boolean; /** 開場停頓也算進起手 */ wind?: boolean; frames: AnimFrame[]; events: { frame: number; type: string }[] }
export interface FighterManifest {
  name: string; status: string; cell: number; pivot: [number, number];
  /** 圖集每個邏輯單位的像素數；省略為 1 */
  scale?: number;
  /** 個別頁碼的倍率（必殺圖與基本圖解析度不同時使用） */
  pageScale?: Record<number, number>;
  /** 每張影格的顯示倍率（邏輯單位／像素）；有值時優先於 scale */
  scales?: number[];
  /** 取樣方式：高解析素材用 linear；真正的 Pixel Art 才用 nearest */
  filter?: 'linear' | 'nearest';
  /** 每個配色的圖集檔名，可分多頁 */
  textures: Record<Pal, string | string[]>;
  /** x, y, 寬, 高, 頁碼（省略為 0） */
  rects: ([number, number, number, number] | [number, number, number, number, number])[];
  pivots: [number, number][];
  anims: Record<string, AnimDef>;
}
export type FxFrames = Record<string, { rect: [number, number, number, number]; pivot: [number, number] }[]>;
export interface SpecialSheet { scale: number; textures: Record<Pal, string>; rects: [number, number, number, number][]; pivots: [number, number][]; /** 每格各自的倍率（邏輯單位／像素）；省略時整頁用 scale */ scales?: number[]; /** 每格對應的素材識別碼 */ ids?: string[] }
/** 必殺、超必殺、勝利動畫與專屬特效；格式見 tools/art/painted/specials.py */
export interface SpecialsManifest {
  scales?: number[];
  /** 專屬摔技 throw-0～5：影格編號接在 rects 之後 */
  throws?: SpecialSheet;
  /** 六鍵角色的指令技姿勢（tools/art/painted/kenji6.py），再接在 throws 之後 */
  arts?: SpecialSheet;
  /** 連打演出中守方輪流播放的受擊圖（tools/art/painted/hits.py），接在最後；動作名為 combo-hit */
  hits?: SpecialSheet;
  scale: number; textures: Record<Pal, string>;
  rects: [number, number, number, number][]; pivots: [number, number][];
  /** base：改用基本圖集同名動作的第一格 */
  anims: Record<string, Omit<AnimDef, 'frames'> & { frames: (AnimFrame & { base?: string })[] }>;
  /** 空字串表示沒有專屬的命中特效圖集 */
  fxTexture: string; fx: Record<string, FxCell[]>;
}
export interface FxCell { rect: [number, number, number, number]; pivot: [number, number]; scale: number; ticks: number }
export interface FxManifest { scale: number; filter?: 'linear' | 'nearest'; frames: FxFrames }

export const SFX = ['whiffL', 'whiffH', 'hitL', 'hitH', 'hitS', 'block', 'parry', 'jump', 'land', 'down', 'super', 'move', 'ok', 'back', 'deny', 'bell', 'ko'] as const;
export type SfxName = (typeof SFX)[number];
export const SHADOW_RES = 3;

/** 載入失敗的素材鍵；由 fallback 補上，遊戲仍可進入。 */
export const missing: string[] = [];
let fighters: Partial<Record<CharId, FighterManifest>> = {};
let fx: FxManifest = { scale: 1, frames: {} };
const specials: Partial<Record<CharId, SpecialsManifest>> = {};
/** KENJI 蒼雷彈本體，取自招式圖 */
export const PULSE_TEX = 'pulse';
/** RIN 紫月氣功彈本體，取自招式圖 */
export const MOON_TEX = 'moon';
/** REX 烈焰氣功彈本體，取自招式圖 */
export const FLAME_TEX = 'flame';
/** VICTOR 的七組特效：每列一組、每組九格 */
export const SONIC_TEX = 'sonic', SONIC_CELL = 300;
/** LUNA 的月影特效圖集：格子大小與 SONIC 相同 */
export const LUNAR_TEX = 'lunar';
/** DIEGO 的拳風特效圖集：格子大小與 SONIC 相同 */
export const IMPACT_TEX = 'impact';
/** NAGI 的怒濤特效圖集：列序為素材包 FX01～FX11，格子大小與 SONIC 相同 */
export const TORRENT_TEX = 'torrent';
/** AKANE 的朱羽特效圖集：列序為素材包 FX01～FX14 */
export const FEATHER_TEX = 'feather';
/** 飛鷹朱羽：依配色分檔，列序見 render/vermilion.ts */
export const hawkTex = (p: Pal): string => `hawk_${p}`;
const HAWK_CELL = 336;
/** GANZO 的爐火特效圖集（FX01～FX16）與兵器圖集（W01～W08）：列序與素材包相同，格子大小見 tools/art/painted/ganzo6.py */
export const FORGE_TEX = 'forge', HAMMER_TEX = 'hammer';
/** 以正方格狀圖集載入的特效與每格像素 */
const GRID: Readonly<Record<string, number>> = { [SONIC_TEX]: SONIC_CELL, [LUNAR_TEX]: SONIC_CELL, [IMPACT_TEX]: SONIC_CELL, [TORRENT_TEX]: SONIC_CELL, [FEATHER_TEX]: 290, [FORGE_TEX]: 290, [HAMMER_TEX]: 250 };
/** 六鍵角色的飛行物：只在該角色出場時載入 */
const ORBS = [['kenji', PULSE_TEX, 'specials/kenji_pulse.webp'], ['rin', MOON_TEX, 'specials/rin_moon.webp'], ['rex', FLAME_TEX, 'specials/rex_flame.webp'], ['victor', SONIC_TEX, 'specials/victor_sonic.webp'], ['luna', LUNAR_TEX, 'specials/luna_moonlight.webp'], ['diego', IMPACT_TEX, 'specials/diego_impact.webp'], ['nagi', TORRENT_TEX, 'specials/nagi_tide.webp'], ['akane', FEATHER_TEX, 'specials/akane_feather.webp'], ['ganzo', FORGE_TEX, 'specials/ganzo_forge.webp'], ['ganzo', HAMMER_TEX, 'specials/ganzo_hammer.webp']] as const;
/** 範圍型超必殺的主體特效（素材包原圖） */
export const superTex = (c: CharId): string => `super_${c}`;
/** 舊版氣功波的主體；目前沒有角色使用，不再載入 */
export const waveTex = (c: CharId): string => `wave_${c}`;
const hasSuperFx = (c: CharId): boolean => CHARS[c].layout !== 'sixKey' && !isTide(c);
/** 對戰場景底圖（1672×941 原圖） */
export const mapTex = (id: StageId): string => `map_${id}`;
export const charFxTex = (c: CharId): string => `charfx_${c}`;
export const charFx = (c: CharId, n: string): FxCell[] | undefined => specials[c]?.fx[n];
export const manifestOf = (c: CharId): FighterManifest => fighters[c]!;
export const fxManifest = (): FxFrames => fx.frames;
export const fxScale = (): number => fx.scale;
export const fighterTex = (c: CharId, p: Pal, page = 0): string => `fighter_${c}_${p}_${page}`;

/** 檔名集中於此，替換素材只需覆寫同名檔案或修改這份清單。路徑一律相對，遵循 Vite base。 */
export function queueAssets(load: Phaser.Loader.LoaderPlugin): void {
  load.setBaseURL(import.meta.env.BASE_URL);
  load.setPath('assets/');
  load.on('loaderror', (f: Phaser.Loader.File) => { missing.push(f.key); });
  for (const c of CHAR_IDS) if (isTide(c)) { load.json(`tide_man_${c}`, `tide/${c}/motion.json`); if (CHARS[c].layout === 'sixKey') load.json(`sp_${c}`, `specials/${c}.json`); } else { load.json(`man_${c}`, `fighters/${c}.json`); load.json(`sp_${c}`, `specials/${c}.json`); }
  load.image('fx', 'fx/fx.webp'); load.json('fx_man', 'fx/fx.json');
  for (const s of SFX) load.audio(s, `audio/${s}.wav`);
  load.audio('bgm', 'audio/bgm.wav');
}

type Draw = (g: CanvasRenderingContext2D) => void;
function canvasTex(tex: Phaser.Textures.TextureManager, key: string, w: number, h: number, draw?: Draw): void {
  if (tex.exists(key)) return;
  const t = tex.createCanvas(key, w, h)!; draw?.(t.getContext()); t.refresh();
}
const sample = (t: Phaser.Textures.Texture, f?: string): void => { t.setFilter(f === 'nearest' ? Phaser.Textures.FilterMode.NEAREST : Phaser.Textures.FilterMode.LINEAR); };

const texPath = (f: string): string => (f.includes('/') ? f : `fighters/${f}`);
const baseManifest = (scene: Phaser.Scene, c: CharId): FighterManifest | undefined => isTide(c) ? tideOf(scene, c) : scene.cache.json.get(`man_${c}`) as FighterManifest | undefined;
function tideOf(scene: Phaser.Scene, c: CharId): FighterManifest | undefined { const d = scene.cache.json.get(`tide_man_${c}`) as TideMotion | undefined; return d && tideManifest(d); }

/** 建立場景、特效影格與缺檔替代。角色圖集在進入對戰前才載入。 */
export function finalizeAssets(scene: Phaser.Scene): void {
  const tex = scene.textures;
  for (const c of CHAR_IDS) {
    const m = baseManifest(scene, c), s = scene.cache.json.get(`sp_${c}`) as SpecialsManifest | undefined;
    if (s) specials[c] = s;
    fighters[c] = m ? (s ? mergeSpecials(m, s) : m) : fallbackManifest(c);
  }
  const m = scene.cache.json.get('fx_man') as FxManifest | undefined;
  fx = m?.frames && tex.exists('fx') ? m : { scale: 1, frames: {} };
  if (tex.exists('fx')) { const t = tex.get('fx'); sample(t, fx.filter); for (const [n, fr] of Object.entries(fx.frames)) fr.forEach((q, i) => t.add(`${n}${i}`, 0, ...q.rect)); }

  // 接觸陰影：柔邊橢圓，依離地高度切換大小
  for (const [i, w] of [66, 50, 36].entries()) canvasTex(tex, `shadow${i}`, w * SHADOW_RES, 12 * SHADOW_RES, (g) => {
    const W = w * SHADOW_RES, H = 12 * SHADOW_RES; g.setTransform(1, 0, 0, H / W, 0, 0);
    const q = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); q.addColorStop(0, `rgba(10,8,28,${0.85 - i * 0.15})`); q.addColorStop(0.55, `rgba(10,8,28,${0.62 - i * 0.14})`); q.addColorStop(1, 'rgba(10,8,28,0)');
    g.fillStyle = q; g.fillRect(0, 0, W, W);
  });
}

/** 只載入這場的底圖，並釋放上一場的；載入完成後才進入對戰，不會閃白或新舊混用。 */
export function queueStage(scene: Phaser.Scene, s: Stage): void {
  scene.load.setBaseURL(import.meta.env.BASE_URL); scene.load.setPath('assets/');
  const key = mapTex(s.id);
  for (const k of scene.textures.getTextureKeys()) if (k.startsWith('map_') && k !== key) scene.textures.remove(k);
  if (!scene.textures.exists(key)) scene.load.image(key, s.file);
}
/** 缺圖時以天空與地面兩色替代，仍可對戰 */
export function finalizeStage(scene: Phaser.Scene, s: Stage): void {
  canvasTex(scene.textures, mapTex(s.id), s.width, s.height, (g) => { g.fillStyle = '#6c3f7a'; g.fillRect(0, 0, s.width, s.height); g.fillStyle = '#4b4567'; g.fillRect(0, s.height * 0.7, s.width, s.height); });
  sample(scene.textures.get(mapTex(s.id)));
}

/** 排入這場需要的角色圖集，並釋放用不到的，避免大型貼圖長期佔用記憶體。 */
export function queueFighters(scene: Phaser.Scene, need: readonly (readonly [CharId, Pal])[]): void {
  scene.load.setBaseURL(import.meta.env.BASE_URL); scene.load.setPath('assets/');
  const keep = new Set(need.flatMap(([c, p]) => pages(manifestOf(c), p).map((_, i) => fighterTex(c, p, i))));
  for (const [c] of need) keep.add(charFxTex(c)).add(superTex(c)).add(`vfx_bit_${c}`).add(waveTex(c)).add(`vfx_wave_${c}`);
  const own = new Set(need.flatMap(([c]) => (isTide(c) ? tideFxNames(c) : [])));
  for (const n of own) { keep.add(tideFx(n)); if (!scene.textures.exists(tideFx(n))) scene.load.image(tideFx(n), `tide/fx/${n}.png`); }
  for (const k of scene.textures.getTextureKeys()) if (/^(fighter|charfx|super|wave|vfx_bit|vfx_wave|tide)_/.test(k) && !keep.has(k)) scene.textures.remove(k);
  for (const c of new Set(need.map(([x]) => x))) if (specials[c]?.fxTexture && !scene.textures.exists(charFxTex(c))) scene.load.image(charFxTex(c), `specials/${specials[c]!.fxTexture}`);
  for (const [c] of need) if (hasSuperFx(c) && !scene.textures.exists(superTex(c))) scene.load.image(superTex(c), `fx/supers/${c}.png`);
  for (const [who, key, file] of ORBS) {
    if (!need.some(([c]) => c === who)) { if (scene.textures.exists(key)) scene.textures.remove(key); }
    else if (!scene.textures.exists(key)) { if (GRID[key]) scene.load.spritesheet(key, file, { frameWidth: GRID[key], frameHeight: GRID[key] }); else scene.load.image(key, file); }
  }
  for (const p of ['p1', 'p2'] as const) {
    const k = hawkTex(p), on = need.some(([c, q]) => CHARS[c].bird && q === p);
    if (!on && scene.textures.exists(k)) scene.textures.remove(k); else if (on && !scene.textures.exists(k)) scene.load.spritesheet(k, `specials/akane_hawk_${p}.webp`, { frameWidth: HAWK_CELL, frameHeight: HAWK_CELL });
  }
  for (const [c, p] of need) pages(manifestOf(c), p).forEach((f, i) => { const k = fighterTex(c, p, i); if (f && !scene.textures.exists(k)) scene.load.image(k, texPath(f)); });
}
/** 圖集載入後切出影格；缺檔時改用替代圖。 */
export function finalizeFighters(scene: Phaser.Scene, need: readonly (readonly [CharId, Pal])[]): void {
  const tex = scene.textures;
  for (const k of [PULSE_TEX, MOON_TEX, FLAME_TEX, ...need.flatMap(([c]) => [superTex(c), waveTex(c), ...(isTide(c) ? tideFxNames(c).map(tideFx) : [])])]) if (tex.exists(k)) sample(tex.get(k));
  for (const [c, p] of need) {
    let m = manifestOf(c), n = Math.max(1, pages(m, p).length); const base = baseManifest(scene, c);
    // 只缺必殺圖集時退回基本圖集，仍可對戰
    if (m.pageScale && base && Array.from({ length: n }, (_, i) => i).slice(pages(base, p).length).some((i) => !tex.exists(fighterTex(c, p, i)))) { m = fighters[c] = base; n = pages(m, p).length; }
    if (Array.from({ length: n }, (_, i) => i).some((i) => !tex.exists(fighterTex(c, p, i)))) { m = fighters[c] = fallbackManifest(c); if (tex.exists(fighterTex(c, p))) tex.remove(fighterTex(c, p)); }
    canvasTex(tex, fighterTex(c, p), 60, 142, (g) => drawMissing(g, p));
    m.rects.forEach(([x, y, w, h, pg], i) => { const t = tex.get(fighterTex(c, p, pg ?? 0)); if (!t.has(`f${i}`)) t.add(`f${i}`, 0, x, y, w, h); });
    for (let i = 0; i < n; i++) if (tex.exists(fighterTex(c, p, i))) sample(tex.get(fighterTex(c, p, i)), m.filter);
    const fxKey = charFxTex(c);
    if (tex.exists(fxKey)) { const t = tex.get(fxKey); sample(t); for (const [k, cells] of Object.entries(specials[c]?.fx ?? {})) cells.forEach((q, i) => { if (!t.has(`${k}${i}`)) t.add(`${k}${i}`, 0, ...q.rect); }); }
  }
}

function fallbackManifest(c: CharId): FighterManifest {
  const names = ['idle', 'walkF', 'walkB', 'crouchIn', 'crouch', 'guard', 'crouchGuard', 'prejump', 'jump', 'land', 'dash', 'backdash', 'hitHigh', 'hitLow', 'hitCrouch', 'airhit', 'down', 'wakeup', 'win'];
  const one: AnimDef = { loop: true, frames: [{ f: 0, phase: '-', ticks: 6 }], events: [] };
  return { name: c, status: 'missing', cell: 256, pivot: [128, 220], scale: 1, textures: { p1: '', p2: '' }, rects: [[0, 0, 60, 142]], pivots: [[30, 141]], anims: Object.fromEntries(names.map((n) => [n, one])) };
}
function drawMissing(g: CanvasRenderingContext2D, p: Pal): void {
  g.fillStyle = p === 'p1' ? '#ff8748' : '#42dfcf'; g.font = 'bold 9px monospace';
  g.globalAlpha = 0.35; g.fillRect(12, 0, 36, 142); g.globalAlpha = 1; g.strokeStyle = g.fillStyle; g.strokeRect(12.5, 0.5, 35, 141); g.fillText('MISSING', 10, 70);
}
/** 測試用：重設模組狀態 */
export const resetAssets = (): void => { fighters = {}; fx = { scale: 1, frames: {} }; missing.length = 0; };
