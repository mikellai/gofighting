import type { Difficulty } from '../ai/cpu';
import type { DummyMode } from '../ai/dummy';
import type { CharId } from '../core/types';

export type Mode = 'cpu' | 'versus' | 'training';
export interface MatchSetup { mode: Mode; p1: CharId; p2: CharId; difficulty: Difficulty }
export interface MatchSummary { winner: 0 | 1; wins: [number, number]; maxCombo: [number, number] }

/** 跨場景的對戰設定與結果。 */
export const session: { setup: MatchSetup; summary: MatchSummary | null; hintShown: boolean; dummy: DummyMode; infinite: boolean; seed: number | null } = {
  setup: { mode: 'cpu', p1: 'rex', p2: 'rin', difficulty: 'normal' }, summary: null, hintShown: false, dummy: 'stand', infinite: true, seed: null,
};
export const DIFF_LABEL: Record<Difficulty, string> = { easy: '簡單', normal: '普通', hard: '困難' };
export const DIFFS: readonly Difficulty[] = ['easy', 'normal', 'hard'];
export const cycle = <T>(a: readonly T[], v: T, d: number): T => a[(a.indexOf(v) + d + a.length) % a.length];
