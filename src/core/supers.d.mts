import type { WorldRect } from './types';

export type SuperId = 'rex' | 'rin' | 'diego' | 'luna' | 'victor';
export interface SuperSkill { name: string; color: string; start: number; range: number; beats: number[]; power: number[]; target: number }
export interface SuperEvent { tick: number; type: 'hit' | 'block'; target: 0 | 1; owner: 0 | 1; index: number; damage: number; push: number; stun: number; stop: number }
export interface SuperCast { id: SuperId; owner: 0 | 1; x: number; y: number; dir: 1 | -1; seen: Set<number>; contact: SuperEvent | null }
export interface SuperTarget { id: 0 | 1; hp: number; blocking: boolean; invulnerable: boolean; boxes: WorldRect[] }
export const moves: Record<SuperId, SuperSkill>;
export function cast(id: SuperId, owner: 0 | 1, x: number, y: number, dir: 1 | -1): SuperCast;
export function boxes(s: SuperCast, t: number): (WorldRect & { i: number })[];
export function step(s: SuperCast, t: number, enemy: SuperTarget): SuperEvent | undefined;
