import type { Shot, ShotEvent, ShotSkill, ShotTarget } from './chi.mjs';
/** rx、ry、drop：實際判定橢圓的半寬、半高，以及中心比球心低多少 */
export const skill: Readonly<ShotSkill & { rx: number; ry: number; drop: number }>;
export function launch(owner: 0 | 1, x: number, feetY: number, dir: 1 | -1): Shot;
export function advance<T extends Shot>(shot: T | null, enemy: ShotTarget | null, minX?: number, maxX?: number): { shot: T | null; event?: ShotEvent };
