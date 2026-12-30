import type { Difficulty } from '../ai/cpu';
import type { DummyMode } from '../ai/dummy';
import type { CharId } from '../core/types';
import { createRotation, type Stage } from './stages.mjs';
import { foeOf, newLadder, type Ladder } from './ladder';

export type Mode = 'cpu' | 'versus' | 'training';
export interface MatchSetup { mode: Mode; p1: CharId; p2: CharId; difficulty: Difficulty }
export interface MatchSummary { winner: 0 | 1; wins: [number, number]; maxCombo: [number, number] }

/** 跨場景的對戰設定與結果。 */
export const session: { setup: MatchSetup; summary: MatchSummary | null; ladder: Ladder | null; hintShown: boolean; dummy: DummyMode; infinite: boolean; seed: number | null } = {
  setup: { mode: 'cpu', p1: 'rex', p2: 'rin', difficulty: 'normal' }, summary: null, ladder: null, hintShown: false, dummy: 'stand', infinite: true, seed: null,
};
/** 場景輪替：整個遊戲只建立一次。每次進入對戰（含重賽、下一關）換一個，同一場的各回合共用 */
const rotation = createRotation(); let matchNo = 0;
export const nextArena = (): Stage => rotation.start(++matchNo);
export const DIFF_LABEL: Record<Difficulty, string> = { easy: '簡單', normal: '普通', hard: '困難' };
export const DIFFS: readonly Difficulty[] = ['easy', 'normal', 'hard'];
export const cycle = <T>(a: readonly T[], v: T, d: number): T => a[(a.indexOf(v) + d + a.length) % a.length];

/** 目前這場所屬的闖關；非 VS CPU 或對戰組合不是闖關排定的，一律視為單場 */
export const ladder = (): Ladder | null => { const l = session.ladder, s = session.setup; return l && s.mode === 'cpu' && l.me === s.p1 && foeOf(l) === s.p2 ? l : null; };
export function startLadder(me: CharId): void { session.ladder = newLadder(me); session.setup.p1 = me; session.setup.p2 = foeOf(session.ladder); }
export function nextStage(l: Ladder): void { l.stage++; session.setup.p2 = foeOf(l); }
