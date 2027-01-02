import Phaser from 'phaser';
import { BaseScene } from './base';
import { StageView } from '../render/stage';
import { FighterView } from '../render/fighter';
import { FxPool } from '../render/fx';
import { ChiView } from '../render/chi';
import { FlameView, FLAME_TONE } from '../render/flame';
import { SonicView, SONIC_TONE } from '../render/sonic';
import { BoxerView, BOXER_TONE } from '../render/boxer';
import { LunarView, LUNAR_TONE } from '../render/lunar';
import { TorrentView } from '../render/torrent';
import { VermilionView } from '../render/vermilion';
import { ForgeView } from '../render/forge';
import { MoonView, MOON_TONE } from '../render/moon';
import { WaveView } from '../render/waves';
import { SuperView, SUPER_TONE } from '../render/supers';
import { TideView, TIDE_TONE } from '../render/tide';
import { isTide } from '../data/tide';
import { ScreenShake } from '../render/shake';
import { Hud } from '../render/hud';
import { drawDebug } from '../render/debug';
import { audio, type DuckMode } from '../services/audio';
import { layout, type Zone } from '../services/layout';
import { ladder, nextArena, session } from '../services/session';
import { settings } from '../services/settings';
import { input, type NavEvent } from '../input/manager';
import { releaseTouch, setPanel } from '../input/touch';
import { isSix } from '../core/arts';
import { toDir } from '../input/command';
import { createMatch, resetRound, step } from '../core/sim';
import { ATTACK_BUTTONS, Btn, type AttackButton, type CharId, type InputMask, type MatchState, type SimEvent } from '../core/types';
import { CHARS, moveOf } from '../data/moves';
import { GROUND_Y, VIEW_W } from '../data/constants';
import { CpuPlayer } from '../ai/cpu';
import { TrainingDummy, type DummyMode } from '../ai/dummy';
import { finalizeFighters, finalizeStage, queueFighters, queueStage, type Pal } from '../services/assets';
import { setBackdrop } from '../render/backdrop';
import { Portrait } from '../render/portrait';
import type { Stage } from '../services/stages.mjs';
import type { UiText } from '../render/ui';
import { keyLabel } from './options';
import { VFX } from '../render/vfxtex';
import { aliasNote, artRows, buttonLog, comboHint, commandRows, EX_HINT, normalRows, shotName, specialRows, superHint, throwHint, throwName } from './movelist';

const VS_TICKS = 110;
/** 出招或出摔的一方畫在上層 */
const ACTING: ReadonlySet<string> = new Set(['attack', 'grab', 'throw']);
const DUMMY_LABEL: Record<DummyMode, string> = { stand: '靜止', guard: '全防', crouchGuard: '蹲防', afterHit: '首次受擊後防禦', jump: '跳躍閃避', tech: '自動拆摔', throw: '使用摔技', strike: '定時重擊', shoot: '定時氣功波', parry: '精準彈刀', clash: '同步對刀' };
const DUMMY: readonly DummyMode[] = ['stand', 'guard', 'crouchGuard', 'afterHit', 'jump', 'tech', 'throw', 'strike', 'shoot', 'parry', 'clash'];
const DIR_ARROW = ['', '↙', '↓', '↘', '←', '', '→', '↖', '↑', '↗'];
/** 揮擊弧光（顏色依角色）：名稱、出現步（相對起手結束）、偏移。打擊特效另由命中事件產生。 */
const SWING: Record<string, { fx: string; at: number; x: number; y: number }[]> = {
  diego_special2: [{ fx: 'rise', at: 0, x: 6, y: 0 }], diego_special3: [{ fx: 'kick', at: 0, x: 8, y: -72 }],
};

export class BattleScene extends BaseScene {
  state!: MatchState;
  /** 這場的場景；同一場的各回合不變 */
  arena!: Stage;
  /** 場景特效的時鐘，暫停時不前進，每場從頭開始 */
  private arenaT = 0;
  private stageV!: StageView; private views!: [FighterView, FighterView]; private fx!: FxPool; private chi!: ChiView; private shake = new ScreenShake(); private waves!: WaveView; private tide!: TideView; private moon!: MoonView; private flame!: FlameView; private sonic!: SonicView; private lunar!: LunarView; private boxer!: BoxerView; private torrent!: TorrentView; private plume!: VermilionView; private forge!: ForgeView; private supers!: SuperView; private superNames!: [UiText, UiText];
  /** 招名旁框目前顯示的招式，超必殺有兩招時才需要更換 */
  private superShown = ['', '']; private hud!: Hud;
  private world!: Phaser.GameObjects.Container; private dim!: Phaser.GameObjects.Rectangle; private flashR!: Phaser.GameObjects.Rectangle;
  private banner!: UiText; private bannerKey = ''; private dbg!: Phaser.GameObjects.Graphics; private dbgLabels!: [UiText, UiText]; private debug = false;
  private vs: { L: Portrait; R: Portrait; all: UiText[] } | null = null; private vsT = 0;
  private cpu: CpuPlayer | null = null; private dummy: TrainingDummy | null = null;
  private cam = 144; private shakeT = 0; private flashT = 0; private bannerT = 0;
  /** 摔技提示：拆摔成功；訓練中另顯示抓空、可拆摔與傷害 */
  private notice!: UiText; private noticeT = 0;
  private hint: UiText | null = null; private chips: UiText[] = []; private histEl: UiText | null = null; private dmgEl: UiText | null = null;
  private hist: string[] = []; private lastHist = ''; private histN = 0; private comboMax = 0; private lastDmg = 0; private lastCombo = [0, 0];
  paused = false; private menu: { items: { t: string; f: () => void }[]; sel: number; els: UiText[]; zones: Zone[]; hl: UiText } | null = null;
  private done = 0;
  constructor() { super('Battle'); }
  private get pals(): [Pal, Pal] { return ['p1', session.setup.p1 === session.setup.p2 ? 'p2' : 'p1']; }
  private get need(): [readonly [CharId, Pal], readonly [CharId, Pal]] { return [[session.setup.p1, this.pals[0]], [session.setup.p2, this.pals[1]]]; }
  /** 只載入這場用到的角色圖集與場景底圖 */
  preload(): void { setBackdrop('menu'); this.arena = nextArena(); this.arenaT = 0; audio.enter(this.arena.id); queueFighters(this, this.need); queueStage(this, this.arena);
    if (!this.load.list.size) return;
    const bar = this.ui.box(144, 131, 192, 2, { cls: 'boot', html: '<i></i>' }), step = (p: number): void => { (bar.el.firstElementChild as HTMLElement).style.width = `${Math.round(p * 100)}%`; };
    this.ui.text(240, 138, '載入角色中…', { size: 9, align: 'center', min: 12 });
    this.load.on('progress', step); this.load.once('complete', () => this.load.off('progress', step));
  }

  protected build(): void {
    const st = session.setup, training = st.mode === 'training';
    input.versus = st.mode === 'versus';
    this.state = createMatch({ p1: st.p1, p2: st.p2, training, infiniteMeter: training && session.infinite });
    const seed = session.seed ?? (Date.now() & 0xffffff);
    this.cpu = st.mode === 'cpu' ? new CpuPlayer(1, st.difficulty, seed) : null;
    this.dummy = training ? new TrainingDummy(session.dummy) : null;
    this.paused = false; this.menu = null; this.done = 0; this.cam = 144; this.shakeT = this.flashT = this.bannerT = 0;
    this.hist = []; this.lastHist = ''; this.histN = 0; this.comboMax = 0; this.lastDmg = 0; this.lastCombo = [0, 0]; this.chips = []; this.histEl = this.dmgEl = this.hint = null;

    const pals = this.pals; finalizeFighters(this, this.need); finalizeStage(this, this.arena); setBackdrop('off'); this.bannerKey = '';
    this.stageV = new StageView(this, this.arena);
    this.dim = this.add.rectangle(0, 0, VIEW_W, 270, 0x0c0a24, 0.8).setOrigin(0).setVisible(false);
    this.views = [new FighterView(this, st.p1, pals[0]), new FighterView(this, st.p2, pals[1])];
    const fxLayer = this.add.container(0, 0);
    this.fx = new FxPool(this, fxLayer);
    this.shake.clear(); this.chi = new ChiView(this, this.shake); this.supers = new SuperView(this, this.chi, this.shake, [st.p1, st.p2]); this.waves = new WaveView(this, this.chi, this.shake); this.tide = new TideView(this, this.chi, this.shake); this.moon = new MoonView(this, this.chi, this.shake); this.flame = new FlameView(this, this.chi, this.shake); this.sonic = new SonicView(this, this.chi, this.shake); this.lunar = new LunarView(this, this.chi, this.shake); this.boxer = new BoxerView(this, this.chi, this.shake); this.torrent = new TorrentView(this, this.chi, this.shake); this.plume = new VermilionView(this, this.chi, this.shake, pals); this.forge = new ForgeView(this, this.chi, this.shake);
    this.world = this.add.container(0, 0, [this.stageV.back, this.dim, this.views[0].shadow, this.views[1].shadow, this.chi.back, this.moon.back, this.flame.back, this.sonic.back, this.lunar.back, this.boxer.back, this.torrent.back, this.plume.back, this.forge.back, this.supers.back, this.views[1].sprite, this.supers.mid, this.views[0].sprite, this.supers.front, this.waves.layer, this.tide.layer, this.moon.front, this.flame.front, this.sonic.front, this.lunar.front, this.boxer.front, this.torrent.front, this.plume.front, this.forge.front, this.chi.front, fxLayer, this.stageV.front]);
    this.dbg = this.add.graphics();
    this.hud = new Hud(this.ui, this.state, st.mode === 'cpu');
    this.flashR = this.add.rectangle(0, 0, VIEW_W, 270, 0xfff0ca, 0.26).setOrigin(0).setVisible(false);
    this.banner = this.ui.box(0, 62, VIEW_W, 60, { cls: 'banner', z: 3, html: '<b></b>' }).show(false);
    this.notice = this.ui.text(240, 76, '', { size: 13, min: 13, align: 'center', z: 2 }).show(false); this.noticeT = 0;
    // 先填好文字並保持透明，發動當下不需重新排版；顏色依角色
    this.superNames = ([st.p1, st.p2] as const).map((c) => {
      const m = moveOf(c, CHARS[c].supers[0].move), b = this.ui.box(0, 58, VIEW_W, 62, { cls: 'supername', z: 3, html: '<i></i><b></b><small></small>' });
      b.el.children[1].textContent = m.name; b.el.children[2].textContent = m.en ?? '';
      if (c === 'kenji') for (const [k, v] of [['--b1', '#0a2a9c'], ['--b2', '#1f7bff'], ['--ink', '#04123f'], ['--glow', '#58c8ff'], ['--sub', '#b8ecff']]) b.el.style.setProperty(k, v);
      else { const T = c === 'rin' ? MOON_TONE : c === 'rex' ? FLAME_TONE : c === 'victor' ? SONIC_TONE : c === 'luna' ? LUNAR_TONE : c === 'diego' ? BOXER_TONE : isTide(c) ? TIDE_TONE[c] : SUPER_TONE[c]; for (const [k, v] of [['--b1', T.brush[0]], ['--b2', T.brush[1]], ['--ink', T.ink], ['--glow', T.glow], ['--sub', T.glow]]) b.el.style.setProperty(k, v); }
      return b;
    }) as [UiText, UiText]; this.superShown = [CHARS[st.p1].supers[0].move, CHARS[st.p2].supers[0].move];
    this.dbgLabels = [this.ui.text(6, 42, '', { size: 7.5, min: 9 }).show(false), this.ui.text(474, 42, '', { size: 7.5, min: 9, align: 'right' }).show(false)];
    if (training) this.buildTraining(); else this.buildVs(st.p1, st.p2);
    layout.setBattle(true); setPanel(isSix(st.p1) ? settings.value.touchMode : 'four', st.p1);
    input.onBlur = () => { if (!this.paused && !this.done) this.pause(); };
  }

  // ── VS 立繪 ──
  private buildVs(a: CharId, b: CharId): void {
    const c = this.state.cfg, bg = this.ui.box(0, 0, VIEW_W, 270, { cls: 'vs-bg', z: 5 });
    const L = new Portrait(this.ui, 0, 28, 262, 196, true, { layer: 'ui', cls: 'vs-l', z: 6 }).set(a), R = new Portrait(this.ui, 218, 28, 262, 196, false, { layer: 'ui', cls: 'vs-r', z: 6 }).set(b);
    const name = (x: number, id: CharId, right: boolean): UiText => this.ui.text(x, 235, CHARS[id].name, { size: 30, display: true, z: 7, align: right ? 'right' : 'left', color: right ? '#a5fae8' : '#ffc890' });
    this.vs = { L, R, all: [bg, L.box, R.box, name(26, c.p1, false), name(454, c.p2, true), this.ui.text(240, 100, 'VS', { size: 84, display: true, align: 'center', z: 7 }).cls('hero', true)] };
    const run = ladder(); if (run) this.vs.all.push(this.ui.text(240, 5, `STAGE ${run.stage + 1} / ${run.order.length}`, { size: 17, display: true, align: 'center', z: 7 }));
    this.vsT = VS_TICKS;
    this.zoneVs = this.zone({ x: 0, y: 0, w: 480, h: 270, tap: () => { this.vsT = Math.min(this.vsT, 1); } });
  }
  private zoneVs: Zone | null = null;
  private endVs(): void {
    if (this.vs) this.ui.drop(this.vs.all); this.vs = null; if (this.zoneVs) this.dropZones([this.zoneVs]); this.zoneVs = null;
    if (!session.hintShown) {
      session.hintShown = true;
      this.hint = this.ui.text(240, layout.isTouch ? 214 : 233, layout.isTouch ? '按 Ⅱ 暫停，暫停選單可查看招式表' : 'Esc 暫停，暫停選單可查看招式表', { size: 9.5, align: 'center', min: 12, bg: '#101628' });
    }
  }

  // ── 訓練 ──
  private buildTraining(): void {
    this.histEl = this.ui.text(8, 98, '', { size: 9, min: 10 });
    this.dmgEl = this.ui.text(472, 98, '', { size: 8.5, align: 'right', min: 10 });
    const mk = (x: number, w: number, f: () => void): UiText => { const t = this.ui.text(x + w / 2, 42, '', { size: 8, align: 'center', min: 9, bg: '#101628' }); this.zone({ x, y: 40, w, h: 22, tap: f }); return t; };
    this.chips = [mk(96, 60, () => this.resetTraining()), mk(160, 120, () => this.cycleDummy()), mk(284, 60, () => this.toggleMeter()), mk(348, 50, () => { this.pause(); this.showMoves(); })];
    this.paintTraining();
  }
  private paintTraining(): void {
    if (!this.dummy) return;
    ['R 重置', `假人：${DUMMY_LABEL[this.dummy.mode]}`, `能量：${session.infinite ? '無限' : '一般'}`, '招式表'].forEach((t, i) => this.chips[i].set(t));
    this.dmgEl!.set(`當次傷害 ${this.lastDmg}\n連段 ${this.lastCombo[0]} 擊　總傷害 ${this.lastCombo[1]}\n最高連擊 ${this.comboMax}`);
  }
  private cycleDummy(): void { if (!this.dummy) return; this.dummy.mode = DUMMY[(DUMMY.indexOf(this.dummy.mode) + 1) % DUMMY.length]; this.dummy.reset(); session.dummy = this.dummy.mode; audio.play('move'); this.paintTraining(); }
  private toggleMeter(): void { session.infinite = !session.infinite; this.state.cfg.infiniteMeter = session.infinite; audio.play('move'); this.paintTraining(); }
  private resetTraining(): void {
    resetRound(this.state); this.state.f[0].maxCombo = 0; this.dummy?.reset(); this.fx.clear(); this.chi.clear(); this.supers.clear(); this.tide.clear(); this.moon.clear(); this.flame.clear(); this.sonic.clear(); this.lunar.clear(); this.boxer.clear(); this.torrent.clear(); this.plume.clear(); this.forge.clear(); this.shake.clear(); this.shakeT = this.flashT = this.noticeT = 0; this.notice.show(false);
    this.hist = []; this.lastHist = ''; this.histN = 0; this.histEl?.set(''); this.lastDmg = 0; this.lastCombo = [0, 0]; this.comboMax = 0;
    input.releaseAll(); releaseTouch(); audio.play('ok'); this.paintTraining();
  }
  private recordHistory(m: InputMask): void {
    const f = this.state.f[0], d = toDir(m, 1);
    // 簡易觸控的招式捷徑沒有方向，直接標出招式代號
    const cut = (['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'CH', 'SP'] as const).find((k) => m & Btn[k]), b = `${cut ? `${cut}:` : ''}${ATTACK_BUTTONS.filter((k) => m & Btn[k]).map((k) => buttonLog(f.char, k)).join('+')}`;
    const cur = `${DIR_ARROW[d]}${b ? ` ${b}` : ''}`;
    if (cur === this.lastHist) { this.histN = Math.min(99, this.histN + 1); return; }
    this.lastHist = cur; this.histN = 1;
    if (!cur) return;
    this.hist.unshift(cur); this.hist.length = Math.min(this.hist.length, 11);
    this.histEl!.set(this.hist.join('\n'));
  }

  // ── 暫停 ──
  pause(): void {
    if (this.paused || this.done) return;
    this.paused = true; audio.hold(true); input.releaseAll(); releaseTouch(); audio.play('ok');
    this.showMenu();
  }
  private inMoves = false;
  private showMenu(): void {
    this.inMoves = false;
    const tr = this.dummy !== null;
    const items = [
      { t: '繼續', f: () => this.resume() }, { t: '查看招式', f: () => this.showMoves() },
      tr ? { t: '重置訓練', f: () => { this.resume(); this.resetTraining(); } } : { t: '重新開始比賽', f: () => this.go('Battle') },
      { t: '回到選角', f: () => this.go('Select') }, { t: '回主選單', f: () => this.go('Title') },
    ];
    this.openPanel('PAUSE', items, 150, 30, 180, 208, 70, 32);
  }
  /** 招式指令表：一次顯示一位角色，雙方不同時可切換 */
  private showMoves(who: 0 | 1 = 0, page = 0): void {
    const c = [this.state.cfg.p1, this.state.cfg.p2] as const, id = c[who], other = (1 - who) as 0 | 1;
    const items = [{ t: '返回', f: () => this.showMenu() }];
    if (isSix(id)) items.unshift({ t: page ? '特殊技與超必殺' : '普通技與說明', f: () => this.showMoves(who, 1 - page) });
    if (c[0] !== c[1]) items.unshift({ t: `查看 ${CHARS[c[other]].name}`, f: () => this.showMoves(other) });
    this.openPanel('MOVES', items, 10, 4, 460, 262, items.length > 2 ? 212 : items.length > 1 ? 229 : 240, 17);
    this.inMoves = true; if (isSix(id)) { this.paintSixMoves(id, who, page); return; }
    const m = this.menu!, put = (x: number, y: number, t: string, color = '#ffffff', align: 'left' | 'right' = 'left'): void => { m.els.push(this.ui.text(x, y, t, { size: 8, min: 7, z: 9, color, align })); };
    const HEAD = '#8f9cc4', NOTE = '#b8c2e0', tone = who ? '#42dfcf' : '#ff8748';
    m.els.push(this.ui.text(24, 26, `${CHARS[id].name}　${CHARS[id].style}　　${aliasNote(id)}`, { size: 10, min: 10, z: 9, color: tone }));
    const col = (x: number, y: number, head: string, rows: string[], color?: string): void => { put(x, y, head, HEAD); put(x, y + 11, rows.join('\n'), color); };
    const S = specialRows(id);
    col(24, 42, '必殺技', S.map((r) => r.name), '#ffd9a0'); col(94, 42, '指令', S.map((r) => r.input)); col(166, 42, '數字標示', S.map((r) => r.cmd), NOTE);
    col(220, 42, '起手／有效／收招', S.map((r) => r.ticks), NOTE); col(285, 42, '傷害', S.map((r) => r.damage)); col(340, 42, '說明', S.map((r) => r.note), NOTE);
    const N = normalRows(id), key = (b: AttackButton): string => keyLabel(settings.value.keys[who][b]);
    col(24, 106, '普通技', N.map((r) => `${r.button}　${key(r.button)} 鍵`), '#ffd9a0');
    ['站姿', '蹲姿（按住下）', '空中'].forEach((h, i) => col([92, 204, 338][i], 106, h, N.map((r) => r.cells[i])));
    put(24, 166, [throwHint(id), comboHint(id), '前衝／後撤：同方向連按兩下　　防禦：按住後方；低段須蹲防，中段須站防', '超必殺需要 POWER 三格全滿；指令相近時，滿能量會優先使出超必殺', '方向以面向右側標示，面向左側時左右相反'].join('\n'), NOTE);
  }
  /** 六鍵角色的招式表：第一頁指令技，第二頁普通技 */
  private paintSixMoves(id: CharId, who: 0 | 1, page: number): void {
    const m = this.menu!, put = (x: number, y: number, t: string, color = '#ffffff'): void => { m.els.push(this.ui.text(x, y, t, { size: 8, min: 7, z: 9, color })); };
    const HEAD = '#8f9cc4', NOTE = '#b8c2e0', col = (x: number, y: number, head: string, rows: string[], color?: string): void => { put(x, y, head, HEAD); put(x, y + 11, rows.join('\n'), color); };
    m.els.push(this.ui.text(24, 26, `${CHARS[id].name}　${id === 'kenji' ? '蒼雷武者・' : id === 'rex' ? '炎龍鬥士・' : id === 'victor' ? '音速特戰・' : ''}${CHARS[id].style}`, { size: 10, min: 10, z: 9, color: who ? '#42dfcf' : '#ff8748' }));
    // 招式太多時，摔技與連段說明移到第二頁，避免壓到下方按鈕
    const A = artRows(id), many = A.length > 8;
    if (page === 0) {
      const tail = 42 + 11 + Math.max(7, A.length) * 12.6;
      col(24, 42, '招式', A.map((r) => r.name), '#ffd9a0'); col(92, 42, '指令', A.map((r) => r.input)); col(192, 42, '能量', A.map((r) => r.cost), NOTE); col(224, 42, '傷害　輕／中／重', A.map((r) => r.damage)); col(326, 42, '說明', A.map((r) => r.note), NOTE);
      put(24, Math.max(146, tail), [EX_HINT, superHint(id), ...(many ? [] : [throwHint(id), comboHint(id), '方向以面向右側標示，面向左側時左右相反'])].join('\n'), NOTE);
      return;
    }
    const N = normalRows(id), keys = settings.value.keys[who];
    col(24, 42, '普通技', N.map((r) => `${r.button}　${keyLabel(keys[r.button])}`), '#ffd9a0');
    ['站姿', '蹲姿（按住下）', '空中'].forEach((h, i) => col([112, 218, 346][i], 42, h, N.map((r) => r.cells[i])));
    // 說明較多時方向技改排兩欄；觸控有獨立摔技鍵，省去摔技說明
    const own = commandRows(id), half = many ? Math.ceil(own.length / 2) : own.length, top = many ? 131 : 134;
    if (own.length) put(24, top, own.slice(0, half).join('\n'), '#ffd9a0'); if (half < own.length) put(258, top, own.slice(half).join('\n'), '#ffd9a0');
    put(24, top + half * 13, [...(many ? [...(layout.isTouch ? [] : [throwHint(id)]), comboHint(id)] : []), `前衝／後撤：同方向連按兩下　　防禦：按住後方；低段須蹲防，中段須站防${many ? '　　指令以面向右側標示' : ''}`, ...(who === 0 && layout.isTouch ? [`簡易觸控：拳、腳點按為輕，上滑為中，右滑為重；${id === 'kenji' ? 'S1～S3' : id === 'rex' || id === 'luna' || id === 'akane' ? 'S1～S5' : id === 'victor' ? 'S1～S3' : id === 'nagi' || id === 'ganzo' ? 'S1～S6' : 'S1～S4'} 點按為中，下滑為輕，上滑為重${CHARS[id].wind ? '；S5 按住蓄力、放開出拳' : ''}${CHARS[id].weapon ? '；按住前方時拳鍵左滑為精準彈刀' : ''}`, `招式鍵與拳同時按為 EX；超必殺短按為${moveOf(id, CHARS[id].supers[0].move).name}，按住為${moveOf(id, CHARS[id].supers[1].move).name}`] : [])].join('\n'), NOTE);
  }
  private openPanel(title: string, items: { t: string; f: () => void }[], x: number, y: number, w: number, h: number, top: number, gap: number): void {
    this.closePanel();
    const shade = this.ui.box(0, 0, VIEW_W, 270, { cls: 'shade', z: 8 }), panel = this.ui.box(x, y, w, h, { cls: 'panel', z: 8 });
    const hl = this.ui.box(162, top, 156, 19, { cls: 'pick', z: 8 }), head = this.ui.text(240, y + 7, title, { size: 21, display: true, align: 'center', z: 9, color: '#ffffff' });
    const els = [...items.map((it, i) => this.ui.text(240, top + i * gap, it.t, { size: 10.5, align: 'center', min: 11, z: 9 })), shade, panel, hl, head];
    const zones = [this.zone({ x: 0, y: 0, w: 480, h: 270, tap: () => { /* 遮住下層按鈕 */ } }), ...items.map((it, i) => this.zone({ x: 160, y: top + i * gap - 3, w: 160, h: gap, hover: () => { if (this.menu && this.menu.sel !== i) { this.menu.sel = i; this.paintMenu(); } }, tap: () => it.f() }))];
    this.menu = { items, sel: 0, els, zones, hl };
    // 對戰文字暫時隱藏，避免與面板重疊
    [this.histEl, this.dmgEl, this.hint, this.notice, ...this.chips, ...this.dbgLabels].forEach((e) => e?.show(false));
    this.menuGeom = { top, gap }; this.paintMenu();
  }
  private menuGeom = { top: 0, gap: 0 };
  private paintMenu(): void {
    const m = this.menu; if (!m) return;
    m.hl.pos(162, this.menuGeom.top + m.sel * this.menuGeom.gap - 2);
    m.items.forEach((_, i) => m.els[i].color(i === m.sel ? '#ffffff' : '#a9b4d6'));
  }
  private closePanel(): void { const m = this.menu; if (!m) return; this.ui.drop(m.els); this.dropZones(m.zones); this.menu = null; }
  private resume(): void {
    this.closePanel(); this.paused = false; audio.hold(false); input.releaseAll(); releaseTouch(); this.stepper.reset();
    [this.histEl, this.dmgEl, this.hint, ...this.chips].forEach((e) => e?.show(true)); this.notice.show(this.noticeT > 0);
  }

  protected nav(e: NavEvent): void {
    if (e.a === 'debug') { this.debug = !this.debug; return; }
    if (this.menu) {
      const m = this.menu, n = m.items.length;
      if (e.a === 'up' || e.a === 'down') { m.sel = (m.sel + (e.a === 'up' ? n - 1 : 1)) % n; audio.play('move'); this.paintMenu(); }
      else if (e.a === 'ok') { audio.play('ok'); m.items[m.sel].f(); }
      else if (e.a === 'pause' || e.a === 'back') { audio.play('back'); if (this.inMoves) this.showMenu(); else this.resume(); }
      return;
    }
    if (e.a === 'pause') { if (!this.vs) this.pause(); return; }
    if (this.vs && e.a === 'ok') { this.vsT = Math.min(this.vsT, 1); return; }
    if (e.a === 'reset' && this.dummy) this.resetTraining();
  }

  // ── 模擬 ──
  protected tick(): void {
    if (this.paused) return;
    this.arenaT++;
    if (this.vs) {
      this.vsT--;
      const k = Math.min(1, (VS_TICKS - this.vsT) / 12), off = (1 - k) * (1 - k) * 120;
      this.vs.L.box.pos(-off, 28); this.vs.R.box.pos(218 + off, 28);
      if (this.vsT <= 0) { this.endVs(); input.flush(); }
      return;
    }
    const s = this.state;
    const m1 = input.sample(0);
    const m2 = this.cpu ? this.cpu.next(s) : this.dummy ? this.dummy.next(s, 1) : input.sample(1);
    const { events } = step(s, m1, m2);
    if (this.dummy) this.recordHistory(m1);
    this.moveFx();
    for (const e of events) { this.react(e); this.chi.react(e, s); this.waves.react(e); this.supers.react(e); this.tide.react(e, s); this.moon.react(e, s); this.flame.react(e, s); this.sonic.react(e, s); this.lunar.react(e, s); this.boxer.react(e, s); this.torrent.react(e, s); this.plume.react(e, s); this.forge.react(e, s); }
    this.fx.tick(); this.supers.tick(s); this.waves.tick(s); this.tide.tick(s); this.moon.tick(s); this.flame.tick(s); this.sonic.tick(s); this.lunar.tick(s); this.boxer.tick(s); this.torrent.tick(s); this.plume.tick(s); this.forge.tick(s); this.chi.tick(s); this.shake.tick(); this.hud.tick(s);
    if (this.shakeT > 0) this.shakeT--; if (this.flashT > 0) this.flashT--;
    if (this.bannerT > 0) this.bannerT--;
    if (this.noticeT > 0 && --this.noticeT === 0) this.notice.show(false);
    this.updateBanner(); audio.duck(this.duckMode);
    if (this.hint && s.phase === 'fight' && s.phaseT > 150) { this.ui.drop([this.hint]); this.hint = null; }
    if (s.phase === 'matchEnd' && ++this.done > 40) {
      session.summary = { winner: s.winner!, wins: [...s.wins], maxCombo: [s.f[0].maxCombo, s.f[1].maxCombo] };
      this.go('Results');
    }
    const target = StageView.clampCam((s.f[0].x + s.f[1].x) / 2 - VIEW_W / 2);
    this.cam = s.phase === 'intro' && s.phaseT <= 1 ? target : Math.abs(target - this.cam) < 0.5 ? target : this.cam + (target - this.cam) * 0.3;
  }
  /** KO 後到下一回合開始前，以及超必殺進行中（含飛行中的主體）壓低背景音樂 */
  private get duckMode(): DuckMode {
    const s = this.state;
    if ((s.phase === 'roundEnd' || s.phase === 'matchEnd') && s.resultBy === 'ko') return 'ko';
    return s.casts.length || s.f.some((f) => f.state === 'attack' && !!f.move && moveOf(f.char, f.move).kind === 'super') ? 'super' : 'none';
  }
  private moveFx(): void {
    if (this.state.hitstop > 0) return;
    for (const f of this.state.f) {
      if (f.state !== 'attack' || !f.move) continue;
      for (const q of SWING[f.move] ?? []) if (f.moveT === moveOf(f.char, f.move).startup + q.at) {
        const x0 = f.x, y0 = f.y;
        this.fx.spawnChar(f.char, q.fx, f.x + q.x * f.facing, GROUND_Y + f.y + q.y, f.facing === -1, () => ({ x: f.x - x0, y: f.y - y0 }));
      }
    }
  }
  private react(e: SimEvent): void {
    const s = this.state;
    switch (e.type) {
      case 'hit': {
        const a = s.f[e.attacker], k = moveOf(a.char, e.move).kind;
        const big = e.ko || k === 'super';
        // 必殺用角色專屬特效；多段超必殺只有最後一段用大型特效
        const own = e.shot?.kind === 'tide' ? this.fx.spawnChar('rin', 'hit', e.x, e.y, e.shot.dir === -1) : e.shot || e.area || e.bird || (isTide(a.char) && a.char !== 'nagi' && a.char !== 'akane' && a.char !== 'ganzo') || ((a.char === 'luna' || a.char === 'diego') && k !== 'normal') || ((a.char === 'nagi' || a.char === 'akane') && k === 'super') || (a.char === 'ganzo' && k !== 'normal') ? true : k !== 'normal' && this.fx.spawnChar(a.char, k === 'super' && e.last ? 'superHit' : 'hit', e.x, e.y, a.facing === -1);
        if (!own) this.fx.spawn(big ? 'hitS' : e.heavy ? 'hitH' : 'hitL', e.x, e.y, e.attacker === 1, 3);
        audio.play(big ? 'hitS' : e.heavy ? 'hitH' : 'hitL');
        if (!settings.value.reduceFlash) this.views[1 - e.attacker].flash = 2;
        if (e.counter) this.say('反擊！', '#8ff6ff', 36); if (e.armor) this.say('硬吃一擊！', '#ffd98a', 30);
        // 超必殺有自己的震動，不疊加一般震動
        if (e.heavy && k !== 'super') this.shakeT = 5;
        if (big && (e.last || e.ko) && !settings.value.reduceFlash) this.flashT = 2;
        this.hud.comboHit(e.attacker, e.combo, s.f[1 - e.attacker].comboDamage);
        if (this.dummy && e.attacker === 0) { this.lastDmg = e.damage; this.lastCombo = [e.combo, s.f[1].comboDamage]; this.comboMax = Math.max(this.comboMax, e.combo); this.paintTraining(); }
        break;
      }
      case 'block': if (!e.shot && !e.area && (!isTide(s.f[e.attacker].char) || isSix(s.f[e.attacker].char))) this.fx.spawn('block', e.x, e.y, (e.bird ?? s.f[e.attacker].facing) === 1, 3); audio.play('block', e.heavy ? 1 : 0.7); break;
      case 'moveStart': {
        if (e.kind === 'super') audio.play('super');
        else audio.play(e.move.includes('H') || e.kind !== 'normal' ? 'whiffH' : 'whiffL');
        break;
      }
      case 'launch': if (e.kind === 'thunder') audio.play('hitL', 0.9); else if (e.kind === 'tide' || e.kind === 'fan') audio.play('jump', 0.9); else if (e.kind === 'quake') audio.play('down'); else if (e.kind === 'torrent') audio.play('super', 0.5); else if (e.kind === 'pulse' || e.kind === 'moon' || e.kind === 'flame' || e.kind === 'sonic' || e.kind === 'shield') audio.play('whiffH', 0.9); break;
      case 'beat':
        if (e.char === 'victor') { audio.play('hitH'); audio.play('down', 0.9); } else if (e.char === 'rex') { audio.play('hitS', 0.8); audio.play('whiffH'); } else audio.play('whiffH', 0.9);
        if (e.index === 0 && !settings.value.reduceFlash) this.flashT = 2;
        break;
      case 'crush': audio.play('hitS'); audio.play('down', 0.9); this.say('破防！', '#ffb35c', 50); if (!settings.value.reduceFlash) { this.views[1 - e.attacker].flash = 3; this.flashT = 2; } break;
      case 'parry': audio.play('parry'); this.say(e.blade ? '精準彈刀！' : '招架！', e.blade ? '#ffe08a' : '#80b8ff', 40); break;
      case 'steel': audio.play('parry', e.kind === 'clash' ? 1 : 0.8); audio.play('block'); this.say(e.kind === 'clash' ? '刀刃相交！' : '重斬彈開！', '#ffe08a', 32); break;
      case 'surge': if (e.on) { audio.play('super', 0.7); audio.play('hitH', 0.6); this.say(s.f[e.who].bird ? '朱羽共鳴！' : s.f[e.who].hammer ? '熔爐爆氣！' : '怒濤解放！', '#ff9a5a', 48); } else { audio.play('deny', 0.5); if (this.dummy) this.say(s.f[e.who].bird ? '共鳴結束' : s.f[e.who].hammer ? '爆氣結束' : '怒濤結束', '#a9b4d6', 32); } break;
      case 'bird':
        // 沿用既有音效：離手與抓握用跳躍聲，被打斷用拒絕聲
        if (e.on === 'launch') { audio.play('jump', 0.9); audio.play('whiffL'); } else if (e.on === 'grab') audio.play('land', 0.8); else if (e.on === 'drop') audio.play('jump', 0.6);
        else if (e.on === 'stun') { audio.play('deny', 0.7); this.say('朱羽被打斷！', '#a9b4d6', 32); } break;
      // 沿用既有音效：抵消飛行物用格擋聲，分身用前衝聲
      case 'chain': if (e.on === 'quench') audio.play('block', 0.9); else if (e.on === 'recall') audio.play('whiffL', 0.8); break;
      case 'warp': audio.play(e.on === 'out' ? 'jump' : 'whiffH', 0.8); break;
      case 'reflect': audio.play('parry'); this.say('反射！', '#d49cff', 40); break;
      case 'deny': if (e.who === 0 || !this.cpu) { audio.play('deny', 0.8); this.say(e.reason === 'meter' ? `能量不足（需要 ${e.need}）` : e.reason === 'charge' ? '方向蓄力不足' : e.reason === 'surge' ? (s.f[e.who].surge ? (s.f[e.who].bird ? '朱羽共鳴中' : s.f[e.who].hammer ? '熔爐爆氣中' : '怒濤解放中') : `${s.f[e.who].bird ? '共鳴' : s.f[e.who].hammer ? '爆氣' : '怒濤'}冷卻中（${(e.need / 60).toFixed(1)} 秒）`) : e.reason === 'bird' ? '朱羽還沒回到身邊' : e.reason === 'boost' ? (s.f[e.who].char === 'victor' ? '音速超載已就緒' : s.f[e.who].char === 'luna' ? '月影已集中' : s.f[e.who].char === 'diego' ? '鬥氣已凝聚' : '雷氣已凝聚') : s.f[e.who].char === 'victor' && s.shots.some((q) => q.owner === e.who && q.kind === 'shield') ? '氣彈或刃盾還在場上' : `${shotName(s.f[e.who].char)}還在場上`, '#a9b4d6', 32); } break;
      case 'boost': audio.play(e.used ? 'parry' : 'ok', e.used ? 0.6 : 1); if (!e.used) { audio.play('hitH', 0.6); if (s.f[e.who].char === 'victor') this.say('音速超載！', '#c8ff6a', 40); else if (s.f[e.who].char === 'luna') this.say('月影集中！', '#dcc2ff', 40); else if (s.f[e.who].char === 'diego') this.say('拳王鬥氣！', '#ffd98a', 40); else this.say('雷氣凝聚！', '#8fd8ff', 40); } break;
      case 'bounce': audio.play('hitH'); audio.play('down', 0.8); this.say(e.floor ? '砸地反彈！' : '牆壁反彈！', '#8ff6ff', 30); break;
      case 'fuse': audio.play('parry', 0.8); audio.play('whiffH'); this.say('十字音爆波！', '#c8ff6a', 30); break;
      case 'clash': audio.play('block'); audio.play('hitL', 0.7); break;
      case 'lock': audio.play('hitS', 0.8); if (!settings.value.reduceFlash) this.flashT = 2; break;
      case 'charged': audio.play('ok', 0.8); if (this.dummy) this.say('蓄滿', '#ffd24a', 24); break;
      case 'throwStart': audio.play('whiffL'); break;
      case 'throwMiss': if (this.dummy) this.say('抓空', '#a9b4d6', 24); break;
      case 'grab': audio.play('land'); this.fx.spawn('hitL', s.f[1 - e.who].x - 8 * s.f[e.who].facing, GROUND_Y - 98); if (this.dummy && s.grips[e.who]) this.say('可拆摔　LP＋LK', '#ffd24a', 9); break;
      case 'tech':
        audio.play('parry'); this.say('拆摔！', '#8ff6ff', 40); this.shake.hit(1.6, 6);
        this.fx.spawn('parry', e.x, GROUND_Y - 86); this.fx.spawn('dust', s.f[0].x, GROUND_Y + 1); this.fx.spawn('dust', s.f[1].x, GROUND_Y + 1);
        break;
      case 'slam': {
        const d = (1 - e.attacker) as 0 | 1;
        this.slamFx(e.x, ({ victor: 1.35, ganzo: 1.35 } as Partial<Record<CharId, number>>)[s.f[e.attacker].char] ?? 1); audio.play('down'); audio.play(e.ko ? 'hitS' : 'hitH');
        if (!settings.value.reduceFlash) { this.views[d].flash = 2; if (e.ko) this.flashT = 2; }
        if (this.dummy && e.attacker === 0) { this.lastDmg = e.damage; this.lastCombo = [s.f[d].comboHits, s.f[d].comboDamage]; this.comboMax = Math.max(this.comboMax, s.f[d].comboHits); this.paintTraining(); }
        if (this.dummy) this.say(`${throwName(s.f[e.attacker].char)}（${e.back ? '背摔' : '前摔'}）　−${e.damage}`, '#ffb070', 40);
        break;
      }
      case 'hop': audio.play('hitL', 0.7); audio.play('jump', 0.8); break;
      case 'jump': audio.play('jump'); if (!e.wall) this.fx.spawn('dust', s.f[e.who].x, GROUND_Y + 1); break;
      case 'dash': audio.play('jump', 0.7); this.fx.spawn('dust', s.f[e.who].x, GROUND_Y + 1); break;
      case 'land': audio.play('land', 0.8); break;
      case 'down': audio.play('down'); this.fx.spawn('dust', s.f[e.who].x - 18, GROUND_Y + 1); this.fx.spawn('dust', s.f[e.who].x + 18, GROUND_Y + 1); break;
      case 'comboEnd': this.hud.comboEnd((1 - e.defender) as 0 | 1); break;
      case 'fight': this.setBanner('FIGHT!'); this.bannerT = 45; audio.play('bell'); break;
      case 'roundEnd': if (e.by === 'ko') audio.play('ko'); else audio.play('bell'); this.hud.comboEnd(0); this.hud.comboEnd(1); break;
      default: break;
    }
  }
  private say(t: string, color: string, ticks: number): void { this.notice.set(t).color(color).show(true); this.noticeT = ticks; }
  /** 摔落地面：貼地衝擊波、兩側塵土、彈起的碎屑與震動。與其他招式共用物件池，並依「閃光減弱」「畫面震動」減量 */
  private slamFx(x: number, power = 1): void {
    const P = this.chi.parts, y = GROUND_Y + 2;
    this.fx.spawn('hitH', x, GROUND_Y - 12, false, 3);
    for (const k of [-34, 0, 34]) this.fx.spawn('dust', x + k, GROUND_Y + 1, k < 0, 4);
    P.emit({ tex: VFX.wave, x, y, life: 18, size: 40, to: 210 * power, ratio: 0.14, tint: 0xffdc97, alpha: 0.85 });
    this.chi.gust(x, 14, 4.2);
    for (let i = 0; i < this.chi.n(12); i++) {
      const v = (i % 2 ? 1 : -1) * (0.8 + (i * 7 % 5) * 0.55);
      P.emit({ tex: VFX.puff, x: x + v * 9, y: GROUND_Y - 2, vx: v, vy: -2.4 - (i * 3 % 4) * 0.6, ay: 0.26, life: 20 + (i * 5 % 8), size: 6, to: 3, ratio: 1, tint: i % 3 ? 0x8a7280 : 0xe0b890, alpha: 0.95, smoke: true });
    }
    this.shake.hit(5 * power, Math.round(13 * power));
  }
  private setBanner(k: string | null): void {
    if (k === this.bannerKey) return;
    this.bannerKey = k ?? ''; this.banner.show(!!k); if (!k) return;
    const el = this.banner.el.firstElementChild as HTMLElement; el.textContent = k; this.banner.cls('hot', /FIGHT|K\.O/.test(k)); this.banner.cls('win', k.endsWith('WINS'));
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  }
  private updateBanner(): void {
    const s = this.state;
    if (s.phase === 'intro') { this.setBanner(s.phaseT > 12 && s.phaseT < 80 ? `ROUND ${Math.min(3, s.round)}` : null); return; }
    if (s.phase === 'roundEnd') {
      const k = s.phaseT < 80 ? (s.resultBy === 'time' ? 'TIME UP' : 'K.O.') : s.result === 'draw' ? 'DRAW' : `${CHARS[s.result === 'p1' ? s.cfg.p1 : s.cfg.p2].name} WINS`;
      this.setBanner(s.phaseT > 14 ? k : null); return;
    }
    if (this.bannerT <= 0) this.setBanner(null);
  }

  /** 超必殺發動時顯示招名；雙方同時發動時只顯示一個 */
  private paintSuperName(): void {
    const s = this.state, who = this.menu ? null : this.supers.naming ?? (s.freeze > 0 ? s.f.findIndex((f) => isSix(f.char) && f.state === 'attack' && !!f.move && !!moveOf(f.char, f.move).freeze) : null) ?? null, on = who !== null && who >= 0 ? who : this.menu ? -1 : this.tide.naming(s);
    if (on === 0 || on === 1) { const f = s.f[on]; if (f.move && f.move !== this.superShown[on] && isSix(f.char)) { const m = moveOf(f.char, f.move), el = this.superNames[on].el; this.superShown[on] = f.move; el.children[1].textContent = m.name; el.children[2].textContent = m.en ?? ''; } }
    this.superNames.forEach((n, i) => n.cls('on', i === on));
  }
  protected render(): void {
    const cam = this.cam, s = this.state;
    this.stageV.update(cam, this.arenaT);
    if (!this.paused) audio.weather(this.arenaT / 60, this.stageV.lively && !this.vs);
    // 出招者畫在上層
    const top = this.supers.caster ?? (ACTING.has(s.f[1].state) && !ACTING.has(s.f[0].state) ? 1 : 0);
    this.world.moveBelow(this.views[1 - top].sprite, this.views[top].sprite); this.world.moveBelow<Phaser.GameObjects.GameObject>(this.supers.mid, this.views[top].sprite);
    s.f.forEach((f, i) => this.views[i].update(f, cam, this.clock, s.hitstop > 0, s.freeze, s.f[1 - i]));
    const sprites = this.views.map((v) => v.sprite), dark = Math.max(this.chi.dark, this.supers.dark, this.tide.dark, this.moon.dark, this.flame.dark, this.sonic.dark, this.lunar.dark, this.boxer.dark, this.torrent.dark, this.plume.dark, this.forge.dark);
    this.fx.draw(cam); this.supers.draw(cam, sprites); this.waves.draw(s, cam); this.tide.draw(s, cam); this.moon.draw(s, cam, sprites); this.flame.draw(s, cam, sprites); this.sonic.draw(s, cam, sprites); this.lunar.draw(s, cam, sprites); this.boxer.draw(s, cam, sprites); this.torrent.draw(s, cam, sprites); this.plume.draw(s, cam); this.forge.draw(s, cam, sprites); this.chi.draw(s, cam, sprites); this.paintSuperName();
    this.shake.apply(this.world);
    const amp = settings.value.shake * 2;
    if (this.shakeT > 0 && amp) { this.world.x += this.shakeT % 2 ? amp : -amp; this.world.y += (this.shakeT % 3 === 0 ? 1 : 0) * settings.value.shake; }
    this.dim.setVisible(dark > 0).setAlpha(dark / 0.8);
    this.flashR.setVisible(this.flashT > 0);
    this.hud.draw(s);
    drawDebug(this.dbg, s, cam, this.dbgLabels, this.debug && !this.menu);
  }
  protected onShutdown(): void { layout.setBattle(false); releaseTouch(); this.stageV?.destroy(); this.menu = null; this.vs = null; this.cpu = null; }
  /** 測試用：目前特效數量 */
  get fxCount(): number { return this.fx.count + this.chi.count + this.supers.count + this.tide.count + this.torrent.count + this.plume.count + this.forge.count; }
}
