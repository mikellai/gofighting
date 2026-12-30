import type { Difficulty } from '../ai/cpu';
import type { FxQuality } from '../render/weather.mjs';

export type Action = 'up' | 'left' | 'down' | 'right' | 'LP' | 'HP' | 'LK' | 'HK';
export const ACTIONS: readonly Action[] = ['up', 'left', 'down', 'right', 'LP', 'HP', 'LK', 'HK'];
export type KeyMap = Record<Action, string>;
export type DeviceChoice = 'auto' | 'keyboard' | 'pad1' | 'pad2';

export interface Settings {
  version: 2;
  difficulty: Difficulty;
  /** 0 關閉、1 標準、2 強 */
  shake: 0 | 1 | 2;
  reduceFlash: boolean;
  /** 場景動態特效：精細、省效能、關閉 */
  fxQuality: FxQuality;
  /** 場景特效強度 0～10 */
  fxPower: number;
  /** 音量百分比 0～100：主音量、背景音樂、環境音效、戰鬥音效、角色語音 */
  master: number; bgm: number; env: number; combat: number; voice: number; mute: boolean;
  devices: [DeviceChoice, DeviceChoice];
  keys: [KeyMap, KeyMap];
}

const KEY = 'gofighting.settings';
/** 改名前的儲存位置；新位置沒有資料時沿用，之後存檔一律寫入新位置 */
const OLD_KEY = 'breakwater.settings';
export const RESERVED_KEYS: readonly string[] = ['Escape', 'Enter', 'F2', 'Tab', 'KeyR'];

/** 系統要求減少動態效果時，場景特效預設關閉 */
const calm = (): boolean => { try { return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false; } catch { return false; } };
export const defaults = (): Settings => ({
  version: 2, difficulty: 'normal', shake: 1, reduceFlash: false, fxQuality: calm() ? 'off' : 'high', fxPower: 10, master: 100, bgm: 62, env: 46, combat: 90, voice: 100, mute: false,
  devices: ['auto', 'auto'],
  keys: [
    { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', LP: 'KeyF', HP: 'KeyG', LK: 'KeyH', HK: 'KeyJ' },
    { up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight', LP: 'KeyK', HP: 'KeyL', LK: 'KeyI', HK: 'KeyO' },
  ],
});

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);
const level = (v: unknown, d: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10 ? v : d);

const percent = (v: unknown, d: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100 ? v : d);
/** 音量增減一格：對齊到 5 的倍數 */
export const stepVolume = (v: number, d: number): number => Math.max(0, Math.min(100, d > 0 ? Math.floor(v / 5) * 5 + 5 : Math.ceil(v / 5) * 5 - 5));

/** 逐欄驗證；任何壞資料都回退到該欄預設值。鍵位有缺漏、保留鍵或衝突時整組還原。 */
export function parseSettings(raw: string | null): Settings {
  const d = defaults();
  if (!raw) return d;
  let o: unknown;
  try { o = JSON.parse(raw); } catch { return d; }
  if (!isObj(o) || o.version !== d.version) return d;
  d.difficulty = oneOf(o.difficulty, ['easy', 'normal', 'hard'] as const, d.difficulty);
  d.shake = oneOf(o.shake, [0, 1, 2] as const, d.shake);
  d.reduceFlash = typeof o.reduceFlash === 'boolean' ? o.reduceFlash : d.reduceFlash;
  d.fxQuality = oneOf(o.fxQuality, ['high', 'low', 'off'] as const, d.fxQuality); d.fxPower = level(o.fxPower, d.fxPower);
  d.mute = typeof o.mute === 'boolean' ? o.mute : d.mute;
  // 舊版只有 0～10 的音樂與音效；玩家調整過（不是舊預設 5、8）才換算沿用
  const old = (v: unknown, was: number, now: number): number => { const n = level(v, was); return n === was ? now : n * 10; };
  d.bgm = percent(o.bgm, old(o.music, 5, d.bgm)); d.combat = percent(o.combat, old(o.sfx, 8, d.combat));
  d.master = percent(o.master, d.master); d.env = percent(o.env, d.env); d.voice = percent(o.voice, d.voice);
  if (Array.isArray(o.devices) && o.devices.length === 2) {
    d.devices = o.devices.map((v) => oneOf(v, ['auto', 'keyboard', 'pad1', 'pad2'] as const, 'auto')) as Settings['devices'];
  }
  if (Array.isArray(o.keys) && o.keys.length === 2 && o.keys.every(isObj)) {
    const ks = o.keys as Record<string, unknown>[];
    const all = ks.flatMap((k) => ACTIONS.map((a) => k[a]));
    if (all.every((c) => typeof c === 'string' && c && !RESERVED_KEYS.includes(c)) && new Set(all).size === all.length) {
      d.keys = ks.map((k) => Object.fromEntries(ACTIONS.map((a) => [a, k[a]]))) as unknown as Settings['keys'];
    }
  }
  return d;
}

/** 檢查鍵位衝突；回傳已使用該鍵的玩家與動作，或 'reserved'。 */
export function keyConflict(s: Settings, player: 0 | 1, action: Action, code: string): { player: 0 | 1; action: Action } | 'reserved' | null {
  if (RESERVED_KEYS.includes(code)) return 'reserved';
  for (const p of [0, 1] as const) for (const a of ACTIONS) {
    if (s.keys[p][a] === code && !(p === player && a === action)) return { player: p, action: a };
  }
  return null;
}

/** 設定單一按鍵；若該鍵已被使用，原本的動作改用被換下的鍵，確保 16 個按鍵不重複也不缺漏。 */
export function assignKey(keys: Settings['keys'], player: 0 | 1, action: Action, code: string): Settings['keys'] {
  const out: Settings['keys'] = [{ ...keys[0] }, { ...keys[1] }], old = out[player][action];
  for (const p of [0, 1] as const) for (const a of ACTIONS) if (out[p][a] === code) out[p][a] = old;
  out[player][action] = code;
  return out;
}

class SettingsStore {
  value: Settings;
  private readonly subs = new Set<(s: Settings) => void>();
  constructor() {
    let raw: string | null = null;
    try { raw = globalThis.localStorage?.getItem(KEY) ?? globalThis.localStorage?.getItem(OLD_KEY) ?? null; } catch { /* 無權限時使用預設值 */ }
    this.value = parseSettings(raw);
  }
  update(p: Partial<Settings>): void { this.value = { ...this.value, ...p }; this.save(); }
  reset(): void { this.value = defaults(); this.save(); }
  onChange(fn: (s: Settings) => void): void { this.subs.add(fn); }
  private save(): void {
    try { globalThis.localStorage?.setItem(KEY, JSON.stringify(this.value)); } catch { /* 忽略寫入失敗，僅本次有效 */ }
    this.subs.forEach((f) => f(this.value));
  }
}
export const settings = new SettingsStore();
