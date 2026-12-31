import type { Difficulty } from '../ai/cpu';
import type { FxQuality } from '../render/weather.mjs';

export type AttackAction = 'LP' | 'MP' | 'HP' | 'LK' | 'MK' | 'HK';
export type Action = 'up' | 'left' | 'down' | 'right' | AttackAction;
export const ATTACK_ACTIONS: readonly AttackAction[] = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];
export const ACTIONS: readonly Action[] = ['up', 'left', 'down', 'right', ...ATTACK_ACTIONS];
/** 空字串為未設定 */
export type KeyMap = Record<Action, string>;
/** 標準映射手把的按鈕編號；-1 為未設定。方向固定用左類比與十字鍵 */
export type PadMap = Record<AttackAction, number>;
/** 手機六鍵面板：經典為雙排六鍵，簡易為拳腳滑動加招式捷徑 */
export type TouchMode = 'classic' | 'simple';
export type DeviceChoice = 'auto' | 'keyboard' | 'pad1' | 'pad2';

export interface Settings {
  version: 3;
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
  pads: [PadMap, PadMap];
  touchMode: TouchMode;
}

const KEY = 'gofighting.settings';
/** 改名前的儲存位置；新位置沒有資料時沿用，之後存檔一律寫入新位置 */
const OLD_KEY = 'breakwater.settings';
/** 升級六鍵前的原始設定，只寫一次、不覆蓋 */
export const BACKUP_KEY = 'gofighting.settings.v2.bak';
export const RESERVED_KEYS: readonly string[] = ['Escape', 'Enter', 'F2', 'Tab', 'KeyR'];

/** 系統要求減少動態效果時，場景特效預設關閉 */
const calm = (): boolean => { try { return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false; } catch { return false; } };
export const defaults = (): Settings => ({
  version: 3, difficulty: 'normal', shake: 1, reduceFlash: false, fxQuality: calm() ? 'off' : 'high', fxPower: 10, master: 100, bgm: 62, env: 46, combat: 90, voice: 100, mute: false,
  devices: ['auto', 'auto'],
  keys: [
    { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', LP: 'KeyJ', MP: 'KeyK', HP: 'KeyL', LK: 'KeyU', MK: 'KeyI', HK: 'KeyO' },
    { up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight', LP: 'Numpad4', MP: 'Numpad5', HP: 'Numpad6', LK: 'Numpad1', MK: 'Numpad2', HK: 'Numpad3' },
  ],
  pads: [defaultPad(), defaultPad()], touchMode: 'classic',
});
/** X／Y／RB、A／B／RT；PlayStation 為 □／△／R1、×／○／R2 */
export const defaultPad = (): PadMap => ({ LP: 2, MP: 3, HP: 5, LK: 0, MK: 1, HK: 7 });
/** 可指定的手把按鈕；8、9 為 Select、Start，12～15 為十字鍵 */
export const PAD_BUTTONS: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 10, 11];
export const PAD_LABEL: Readonly<Record<number, string>> = { 0: 'A／×', 1: 'B／○', 2: 'X／□', 3: 'Y／△', 4: 'LB／L1', 5: 'RB／R1', 6: 'LT／L2', 7: 'RT／R2', 10: 'L3', 11: 'R3' };
/** 新增 MP、MK 時依序嘗試的按鍵：先用預設，被占用就找同一側的空鍵 */
const SPARE: readonly [Record<'MP' | 'MK', readonly string[]>, Record<'MP' | 'MK', readonly string[]>] = [
  { MP: ['KeyK', 'KeyT', 'KeyV', 'KeyE', 'KeyC', 'KeyQ'], MK: ['KeyI', 'KeyY', 'KeyB', 'KeyN', 'KeyX', 'KeyZ'] },
  { MP: ['Numpad5', 'Semicolon', 'BracketLeft', 'Numpad8', 'Quote'], MK: ['Numpad2', 'KeyP', 'BracketRight', 'Numpad0', 'Slash'] },
];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);
const level = (v: unknown, d: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 10 ? v : d);

const percent = (v: unknown, d: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100 ? v : d);
/** 音量增減一格：對齊到 5 的倍數 */
export const stepVolume = (v: number, d: number): number => Math.max(0, Math.min(100, d > 0 ? Math.floor(v / 5) * 5 + 5 : Math.ceil(v / 5) * 5 - 5));

/** 舊版手把固定為 X 輕拳、Y 重拳、A 輕腳、B 重腳；原位保留，只補上肩鍵 */
const oldPad = (): PadMap => ({ LP: 2, MP: 5, HP: 3, LK: 0, MK: 7, HK: 1 });
function readPad(v: unknown): PadMap {
  if (!isObj(v)) return defaultPad();
  const l = ATTACK_ACTIONS.map((a) => v[a]), used = l.filter((n) => n !== -1);
  if (!l.every((n) => n === -1 || PAD_BUTTONS.includes(n as number)) || new Set(used).size !== used.length) return defaultPad();
  return Object.fromEntries(ATTACK_ACTIONS.map((a, i) => [a, l[i]])) as PadMap;
}
/**
 * 讀回兩人鍵位；空字串為刻意未設定。有保留鍵、重複或缺漏時回傳 null，整組改用預設。
 * 舊版只有八個動作：原鍵全部照舊，只為 MP、MK 找沒人用的鍵，都被占用就留空待設定。
 */
function readKeys(v: unknown, old: boolean): Settings['keys'] | null {
  if (!Array.isArray(v) || v.length !== 2 || !v.every(isObj)) return null;
  const has: readonly Action[] = old ? ACTIONS.filter((a) => a !== 'MP' && a !== 'MK') : ACTIONS, ks = v as Record<string, unknown>[];
  const all = ks.flatMap((k) => has.map((a) => k[a])), used = all.filter((c) => c !== '') as string[];
  if (!all.every((c) => typeof c === 'string' && !RESERVED_KEYS.includes(c)) || new Set(used).size !== used.length) return null;
  const out = ks.map((k) => Object.fromEntries(ACTIONS.map((a) => [a, has.includes(a) ? k[a] : '']))) as unknown as Settings['keys'];
  if (old) for (const p of [0, 1] as const) for (const a of ['MP', 'MK'] as const) {
    const free = SPARE[p][a].find((c) => !used.includes(c));
    if (free) { out[p][a] = free; used.push(free); }
  }
  return out;
}

/** 逐欄驗證；任何壞資料都回退到該欄預設值。鍵位有缺漏、保留鍵或衝突時整組還原。 */
export function parseSettings(raw: string | null): Settings {
  const d = defaults();
  if (!raw) return d;
  let o: unknown;
  try { o = JSON.parse(raw); } catch { return d; }
  if (!isObj(o) || (o.version !== d.version && o.version !== 2)) return d;
  // 不認得的欄位原樣保留，之後存檔不會弄丟
  for (const k of Object.keys(o)) if (!(k in d)) (d as unknown as Record<string, unknown>)[k] = o[k];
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
  const old2 = o.version === 2;
  const keys = readKeys(o.keys, old2); if (keys) d.keys = keys;
  if (old2) d.pads = [oldPad(), oldPad()];
  else if (Array.isArray(o.pads) && o.pads.length === 2) d.pads = o.pads.map(readPad) as Settings['pads'];
  d.touchMode = oneOf(o.touchMode, ['classic', 'simple'] as const, d.touchMode);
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

/** 設定單一按鍵；若該鍵已被使用，原本的動作改用被換下的鍵，確保按鍵不重複。空字串為解除綁定。 */
export function assignKey(keys: Settings['keys'], player: 0 | 1, action: Action, code: string): Settings['keys'] {
  const out: Settings['keys'] = [{ ...keys[0] }, { ...keys[1] }], old = out[player][action];
  if (code) for (const p of [0, 1] as const) for (const a of ACTIONS) if (out[p][a] === code) out[p][a] = old;
  out[player][action] = code;
  return out;
}

/** 設定手把按鈕；已被使用時兩個動作互換。各玩家的手把分開，不會互相衝突 */
export function assignPad(pads: Settings['pads'], player: 0 | 1, action: AttackAction, button: number): Settings['pads'] {
  const out: Settings['pads'] = [{ ...pads[0] }, { ...pads[1] }], old = out[player][action];
  if (button >= 0) for (const a of ATTACK_ACTIONS) if (out[player][a] === button) out[player][a] = old;
  out[player][action] = button;
  return out;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
export interface Loaded { value: Settings; /** 舊設定尚未成功轉存；本次使用轉換後的暫時配置，原資料不動 */ pending: boolean }
/** 舊版原始內容；不是舊版時為 null */
const oldRaw = (raw: string | null): string | null => { try { const o: unknown = JSON.parse(raw ?? 'null'); return isObj(o) && o.version === 2 ? raw : null; } catch { return null; } };
/**
 * 讀取設定並視需要升級。順序：備份舊內容並讀回確認 → 轉換並驗證 → 寫回並讀回確認。
 * 任一步失敗都不動原資料；已升級過的內容不會再轉換一次，因此重複載入不會再改鍵。
 */
export function loadSettings(store: Store | null | undefined): Loaded {
  let raw: string | null = null;
  try { raw = store?.getItem(KEY) ?? store?.getItem(OLD_KEY) ?? null; } catch { /* 無權限時使用預設值 */ }
  const value = parseSettings(raw), old = oldRaw(raw);
  return { value, pending: !!old && !migrate(store, old, value) };
}
function migrate(store: Store | null | undefined, old: string, value: Settings): boolean {
  if (!store) return false;
  const next = JSON.stringify(value); let from: string | null = null;
  try {
    if (JSON.stringify(parseSettings(next)) !== next) return false;
    if (store.getItem(BACKUP_KEY) === null) store.setItem(BACKUP_KEY, old);
    if (store.getItem(BACKUP_KEY) === null) return false;
    from = store.getItem(KEY); store.setItem(KEY, next);
    if (store.getItem(KEY) === next) return true;
    if (from !== null) store.setItem(KEY, from);
  } catch { /* 空間不足或無權限：保留舊資料 */ }
  return false;
}

class SettingsStore {
  value: Settings;
  /** 舊設定還沒轉存成功，或這次存檔失敗：目前的設定只在本次有效 */
  temporary: boolean;
  private readonly subs = new Set<(s: Settings) => void>();
  private store: Store | undefined;
  constructor() {
    try { this.store = globalThis.localStorage; } catch { /* 無權限 */ }
    const q = loadSettings(this.store); this.value = q.value; this.temporary = q.pending;
  }
  update(p: Partial<Settings>): void { this.value = { ...this.value, ...p }; this.save(); }
  reset(): void { this.value = defaults(); this.save(); }
  onChange(fn: (s: Settings) => void): void { this.subs.add(fn); }
  private save(): void {
    try {
      const old = oldRaw(this.store?.getItem(KEY) ?? null);
      // 舊內容還在時，備份成功才能覆寫
      if (old && this.store!.getItem(BACKUP_KEY) === null) this.store!.setItem(BACKUP_KEY, old);
      this.store?.setItem(KEY, JSON.stringify(this.value)); this.temporary = false;
    } catch { this.temporary = true; /* 寫入失敗，僅本次有效 */ }
    this.subs.forEach((f) => f(this.value));
  }
}
export const settings = new SettingsStore();
