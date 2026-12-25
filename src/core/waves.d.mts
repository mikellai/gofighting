import type { Shot, ShotEvent, ShotSkill, ShotTarget } from './chi.mjs';
export type WaveId = 'rex' | 'rin';
export interface Wave extends Shot { id: WaveId }
/** drop：判定中心比畫面低多少 */
export const skills: Readonly<Record<WaveId, Readonly<ShotSkill & { drop: number }>>>;
export function launch(id: WaveId, owner: 0 | 1, x: number, feetY: number, dir: 1 | -1): Wave;
export function advance<T extends Wave>(shot: T | null, enemy: ShotTarget | null, minX?: number, maxX?: number): { shot: T | null; event?: ShotEvent };
