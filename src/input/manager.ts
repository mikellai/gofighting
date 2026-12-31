import { Btn, type InputMask } from '../core/types';
import { ATTACK_ACTIONS, defaultPad, PAD_BUTTONS, settings, type Action, type DeviceChoice, type PadMap } from '../services/settings';
import type { SimplePad } from './simple';

export type NavAction = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'pause' | 'reset' | 'debug';
/** src：0/1 為玩家鍵位，-1 為共用鍵（Enter、Esc、觸控）。pad 為手把編號。 */
export interface NavEvent { a: NavAction; src: 0 | 1 | -1; pad?: number }

export const ACTION_BIT: Record<Action, number> = {
  up: Btn.U, down: Btn.D, left: Btn.L, right: Btn.R, LP: Btn.LP, MP: Btn.MP, HP: Btn.HP, LK: Btn.LK, MK: Btn.MK, HK: Btn.HK,
};
export const DEADZONE = 0.25;

/** 類比扳機的按下與放開門檻；兩者分開才不會在臨界點反覆觸發 */
export const TRIGGER = { on: 0.55, off: 0.35 } as const;
interface PadLike { axes: readonly number[]; buttons: readonly { pressed: boolean; value?: number }[] }
/** 某顆按鈕是否按住；LT、RT 依類比值與先前狀態判斷 */
const buttonDown = (p: PadLike, i: number, was: boolean): boolean => {
  const b = p.buttons[i]; if (!b) return false;
  return (i === 6 || i === 7) && b.value !== undefined ? b.value >= (was ? TRIGGER.off : TRIGGER.on) : b.pressed;
};
/** 將標準映射手把轉為按鍵遮罩。prev 為上一次的結果 */
export function padMask(p: PadLike, map: PadMap = defaultPad(), prev: InputMask = 0): InputMask {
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
  for (const a of ATTACK_ACTIONS) if (map[a] >= 0 && buttonDown(p, map[a], (prev & Btn[a]) !== 0)) m |= Btn[a];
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

/** 手把實體按鈕在選單位元中的起點；低 4 位元為方向 */
const PADBIT = 16;

class InputManager {
  private readonly keys: [Latch, Latch] = [new Latch(), new Latch()];
  private readonly pads = new Map<number, Latch>();
  private readonly padNav = new Map<number, number>();
  /** 暫停、換裝置或失焦時還按著的手把按鈕：放開之前不算輸入 */
  private readonly padHeld = new Map<number, number>();
  private readonly padRaw = new Map<number, number>();
  /** 簡易模式的手勢辨識；經典模式為 null */
  simple: SimplePad | null = null;
  readonly touch = new Latch();
  private nav: NavEvent[] = [];
  private capture: ((code: string) => void) | null = null;
  private padCapture: ((button: number) => void) | null = null;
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
    // 換裝置或改鍵後，原本按住的鍵不再有效
    let at = settings.value;
    settings.onChange((v) => { if (v.devices !== at.devices || v.keys !== at.keys || v.pads !== at.pads) this.releaseAll(); at = v; });
    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keyUp(e));
    window.addEventListener('blur', () => { this.releaseAll(); this.onBlur?.(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.releaseAll(); this.onBlur?.(); } });
    window.addEventListener('gamepaddisconnected', (e) => { this.dropPad(e.gamepad.index); this.onBlur?.(); });
  }

  private keyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    this.keyboardSeen = true;
    if (this.capture) { e.preventDefault(); if (!e.repeat && e.code && e.code !== 'Unidentified') { const c = this.capture; this.capture = null; c(e.code); } return; }
    let used = false;
    for (const p of [0, 1] as const) {
      const map = settings.value.keys[p];
      for (const a of Object.keys(map) as Action[]) {
        if (!e.code || map[a] !== e.code) continue;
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
      for (const a of Object.keys(map) as Action[]) if (e.code && map[a] === e.code) this.keys[p].set(ACTION_BIT[a], false, e.timeStamp);
    }
  }

  /** 每個畫面更新呼叫一次，讀取手把狀態。 */
  poll(): void {
    const list = this.gamepads();
    const alive = new Set<number>();
    for (const g of list) {
      alive.add(g.index);
      let l = this.pads.get(g.index);
      if (!l) { l = new Latch(); this.pads.set(g.index, l); }
      const who = this.owner(g.index), raw = padMask(g, settings.value.pads[who ?? 0], this.padRaw.get(g.index)), held = (this.padHeld.get(g.index) ?? 0) & raw;
      this.padRaw.set(g.index, raw); this.padHeld.set(g.index, held);
      const m = raw & ~held; l.replace(m);
      // 選單固定用 A／×確認、B／○返回，不受攻擊鍵改綁影響
      const down = PAD_BUTTONS.reduce((n, i) => n | (buttonDown(g, i, ((this.padNav.get(g.index) ?? 0) & (PADBIT << i)) !== 0) ? PADBIT << i : 0), 0) | (g.buttons[9]?.pressed ? PADBIT << 9 : 0) | (raw & 15);
      const fresh = down & ~(this.padNav.get(g.index) ?? 0);
      this.padNav.set(g.index, down);
      if (this.padCapture) { const b = PAD_BUTTONS.find((i) => fresh & (PADBIT << i)); if (b !== undefined) { const f = this.padCapture; this.padCapture = null; f(b); continue; } }
      const src = who ?? -1;
      const push = (bit: number, a: NavAction): void => { if (fresh & bit) this.nav.push({ a, src, pad: g.index }); };
      push(Btn.U, 'up'); push(Btn.D, 'down'); push(Btn.L, 'left'); push(Btn.R, 'right');
      push(PADBIT, 'ok'); push(PADBIT << 1, 'back'); push(PADBIT << 9, 'pause');
    }
    for (const i of [...this.pads.keys()]) if (!alive.has(i)) this.dropPad(i);
  }
  private dropPad(i: number): void { for (const m of [this.pads, this.padNav, this.padRaw, this.padHeld]) m.delete(i); }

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
    if (player === 0) m |= this.touch.read(this.until) | (this.simple?.step() ?? 0);
    for (const [i, l] of this.pads) if (this.owner(i) === player) m |= l.read(this.until);
    return m;
  }

  takeNav(): NavEvent[] { const n = this.nav; this.nav = []; return n; }
  pushNav(e: NavEvent): void { this.nav.push(e); }
  /** 切換場景前呼叫：消耗尚未處理的確認事件與按鍵。 */
  flush(): void { this.nav = []; this.keys.forEach((k) => k.read()); this.touch.read(); }
  releaseAll(): void { this.keys.forEach((k) => k.clear()); this.pads.forEach((p) => p.clear()); this.padRaw.forEach((m, i) => this.padHeld.set(i, m)); this.touch.clear(); this.simple?.clear(); this.nav = []; }
  captureKey(fn: ((code: string) => void) | null): void { this.capture = fn; }
  capturePad(fn: ((button: number) => void) | null): void { this.padCapture = fn; }
  get capturing(): boolean { return this.capture !== null || this.padCapture !== null; }
}
export const input = new InputManager();
