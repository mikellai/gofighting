/** chi.mjs、nova.mjs（素材包提供）共用的型別。座標為世界邏輯單位，y 向下。 */
export interface Shot { owner: 0 | 1; x: number; y: number; dir: 1 | -1; age: number; travel: number; origin: number }
export interface ShotTarget { id: 0 | 1; hp: number; boxes: { x: number; y: number; w: number; h: number }[]; blocking: boolean; invulnerable: boolean }
export interface ShotEvent { type: 'hit' | 'block'; owner: 0 | 1; target: 0 | 1; x: number; y: number; damage: number; stun: number; push: number }
export interface ShotSkill { name: string; command: string; release: number; duration: number; speed: number; reach: number; r: number; height: number; offset: number; damage: number; chip: number }
export const skill: Readonly<ShotSkill>;
export const anchor: readonly number[];
export function launch(owner: 0 | 1, x: number, feetY: number, dir: 1 | -1): Shot;
/** 輸入的額外欄位會原樣保留 */
export function advance<T extends Shot>(shot: T | null, enemy: ShotTarget | null, minX?: number, maxX?: number): { shot: T | null; event?: ShotEvent };
