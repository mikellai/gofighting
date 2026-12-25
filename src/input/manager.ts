import { Btn, type InputMask } from '../core/types';
import { settings, type Action, type DeviceChoice } from '../services/settings';

export type NavAction = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'pause' | 'reset' | 'debug';
/** src：0/1 為玩家鍵位，-1 為共用鍵（Enter、Esc、觸控）。pad 為手把編號。 */
export interface NavEvent { a: NavAction; src: 0 | 1 | -1; pad?: number }

export const ACTION_BIT: Record<Action, number> = {
  up: Btn.U, down: Btn.D, left: Btn.L, right: Btn.R, LP: Btn.LP, HP: Btn.HP, LK: Btn.LK, HK: Btn.HK,
};
export const DEADZONE = 0.25;

/** 將標準映射手把轉為按鍵遮罩。 */
export function padMask(p: { axes: readonly number[]; buttons: readonly { pressed: boolean }[] }): InputMask {
  const b = (i: number): boolean => p.buttons[i]?.pressed ?? false;
  const x = p.axes[0] ?? 0, y = p.axes[1] ?? 0;
  let m = 0;
  if (Math.hypot(x, y) > DEADZONE) {
    // 以 8 方向扇形判斷，避免斜向過窄
    const s = Math.round(Math.atan2(y, x) / (Math.PI / 4));
    if (Math.abs(s) <= 1) m |= Btn.R;
    if (Math.abs(s) >= 3) m |= Btn.L;
    if (s >= 1 && s <= 3) m |= Btn.D;
    if (s <= -1 && s >= -3) m |= Btn.U;
  }
  if (b(12)) m |= Btn.U; if (b(13)) m |= Btn.D; if (b(14)) m |= Btn.L; if (b(15)) m |= Btn.R;
  if (b(2)) m |= Btn.LP; if (b(3)) m |= Btn.HP; if (b(0)) m |= Btn.LK; if (b(1)) m |= Btn.HK;
  return m;
}

/**
 * 按住狀態加上鎖存：比一個模擬步更短的點按也不會遺失。
 * 每次變化都附上事件時間；掉幀補跑多步時，read(until) 只套用該步之前的變化，
 * 因此卡頓期間搓的方向仍會依序進入指令歷史。
 */
export class Latch {
  private static readonly LIMIT = 64;
  private held = 0; private seen = 0;
  private edges: { t: number; on: number; off: number }[] = [];
  set(bit: number, down: boolean, t = performance.now()): void { this.replace(down ? this.held | bit : this.held & ~bit, t); }
  replace(mask: number, t = performance.now()): void {
    if (mask === this.held) return;
    this.edges.push({ t, on: mask & ~this.held, off: this.held & ~mask });
    this.held = mask;
    // 沒有人讀取時（選單、CPU 對手的鍵位）不無限累積
    if (this.edges.length > Latch.LIMIT) this.apply(this.edges.shift()!);
  }
  private apply(e: { on: number; off: number }): void { this.seen = (this.seen & ~e.off) | e.on; }
  read(until = Infinity): number {
    let tapped = 0;
    while (this.edges.length && this.edges[0].t <= until) { const e = this.edges.shift()!; this.apply(e); tapped |= e.on; }
    return this.seen | tapped;
  }
  peek(): number { return this.held; }
  clear(): void { this.held = this.seen = 0; this.edges = []; }
}

/** 決定手把歸屬。單人模式所有手把都給 P1；雙人時一支給 P2、兩支依序分配。 */
export function padOwner(pad: number, padCount: number, versus: boolean, dev: readonly [DeviceChoice, DeviceChoice]): 0 | 1 | null {
  const id = `pad${pad + 1}`;
  if (!versus) return dev[0] === 'keyboard' ? null : 0;
  if (dev[0] === id) return 0;
  if (dev[1] === id) return 1;
  const auto = ([0, 1] as const).filter((p) => dev[p] === 'auto');
  if (auto.length === 0) return null;
  if (auto.length === 1) return auto[0];
  return padCount >= 2 ? (pad === 0 ? 0 : 1) : 1;
}

class InputManager {
  private readonly keys: [Latch, Latch] = [new Latch(), new Latch()];
  private readonly pads = new Map<number, Latch>();
  private readonly padNav = new Map<number, number>();
  readonly touch = new Latch();
  private nav: NavEvent[] = [];
  private capture: ((code: string) => void) | null = null;
  versus = false;
  /** 目前模擬步所對應的時間點；只取用這之前的輸入 */
  until = Infinity;
  /** 是否出現過實體鍵盤輸入 */
  keyboardSeen = false;
  onBlur: (() => void) | null = null;
  private installed = false;

  install(): void {
    if (this.installed) return;
    this.installed = true;
    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keyUp(e));
    window.addEventListener('blur', () => { this.releaseAll(); this.onBlur?.(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.releaseAll(); this.onBlur?.(); } });
    window.addEventListener('gamepaddisconnected', (e) => { this.pads.delete(e.gamepad.index); this.padNav.delete(e.gamepad.index); this.onBlur?.(); });
  }

  private keyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    this.keyboardSeen = true;
    if (this.capture) { e.preventDefault(); if (!e.repeat && e.code && e.code !== 'Unidentified') { const c = this.capture; this.capture = null; c(e.code); } return; }
    let used = false;
    for (const p of [0, 1] as const) {
      const map = settings.value.keys[p];
      for (const a of Object.keys(map) as Action[]) {
        if (map[a] !== e.code) continue;
        used = true;
        if (e.repeat) continue;
        this.keys[p].set(ACTION_BIT[a], true, e.timeStamp);
        if (a === 'up' || a === 'down' || a === 'left' || a === 'right') this.nav.push({ a, src: p });
        else if (a === 'LP') this.nav.push({ a: 'ok', src: p });
        else if (a === 'HP') this.nav.push({ a: 'back', src: p });
      }
    }
    if (!e.repeat) {
      const g: Record<string, NavAction> = { Enter: 'ok', NumpadEnter: 'ok', Escape: 'pause', KeyR: 'reset', F2: 'debug' };
      const a = g[e.code];
      if (a) { this.nav.push({ a, src: -1 }); used = true; }
      // 重新設定鍵位後，方向鍵仍可操作選單
      const arrows: Record<string, NavAction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
      if (!used && arrows[e.code]) { this.nav.push({ a: arrows[e.code], src: -1 }); used = true; }
    }
    if (used || e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  }

  private keyUp(e: KeyboardEvent): void {
    for (const p of [0, 1] as const) {
      const map = settings.value.keys[p];
      for (const a of Object.keys(map) as Action[]) if (map[a] === e.code) this.keys[p].set(ACTION_BIT[a], false, e.timeStamp);
    }
  }

  /** 每個畫面更新呼叫一次，讀取手把狀態。 */
  poll(): void {
    const list = this.gamepads();
    const alive = new Set<number>();
    for (const g of list) {
      alive.add(g.index);
      const m = padMask(g);
      let l = this.pads.get(g.index);
      if (!l) { l = new Latch(); this.pads.set(g.index, l); }
      l.replace(m);
      const start = g.buttons[9]?.pressed ? 256 : 0;
      const prev = this.padNav.get(g.index) ?? 0;
      const fresh = (m | start) & ~prev;
      this.padNav.set(g.index, m | start);
      const src = this.owner(g.index) ?? -1;
      const push = (bit: number, a: NavAction): void => { if (fresh & bit) this.nav.push({ a, src, pad: g.index }); };
      push(Btn.U, 'up'); push(Btn.D, 'down'); push(Btn.L, 'left'); push(Btn.R, 'right');
      push(Btn.LK, 'ok'); push(Btn.HK, 'back'); push(256, 'pause');
    }
    for (const i of [...this.pads.keys()]) if (!alive.has(i)) { this.pads.delete(i); this.padNav.delete(i); }
  }

  gamepads(): Gamepad[] {
    try { return (navigator.getGamepads?.() ?? []).filter((g): g is Gamepad => !!g && g.connected); } catch { return []; }
  }
  private owner(index: number): 0 | 1 | null {
    const ids = this.gamepads().map((g) => g.index);
    return padOwner(Math.max(0, ids.indexOf(index)), ids.length, this.versus, settings.value.devices);
  }

  /** 取得某玩家本步的按鍵遮罩。非雙人模式時 P1 可用全部裝置。 */
  sample(player: 0 | 1): InputMask {
    let m = 0;
    const dev = settings.value.devices[player];
    if (dev === 'auto' || dev === 'keyboard') m |= this.keys[player].read(this.until);
    if (player === 0) m |= this.touch.read(this.until);
    for (const [i, l] of this.pads) if (this.owner(i) === player) m |= l.read(this.until);
    return m;
  }

  takeNav(): NavEvent[] { const n = this.nav; this.nav = []; return n; }
  pushNav(e: NavEvent): void { this.nav.push(e); }
  /** 切換場景前呼叫：消耗尚未處理的確認事件與按鍵。 */
  flush(): void { this.nav = []; this.keys.forEach((k) => k.read()); this.touch.read(); }
  releaseAll(): void { this.keys.forEach((k) => k.clear()); this.pads.forEach((p) => p.clear()); this.touch.clear(); this.nav = []; }
  captureKey(fn: ((code: string) => void) | null): void { this.capture = fn; }
  get capturing(): boolean { return this.capture !== null; }
}
export const input = new InputManager();
