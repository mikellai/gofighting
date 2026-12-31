/** 飛行物共用的型別。座標為世界邏輯單位，y 向下。 */
export interface Shot { owner: 0 | 1; x: number; y: number; dir: 1 | -1; age: number; travel: number; origin: number }
export interface ShotTarget { id: 0 | 1; hp: number; boxes: { x: number; y: number; w: number; h: number }[]; blocking: boolean; invulnerable: boolean }
/** seg 為多段飛行物的第幾段；省略為 0 */
export interface ShotEvent { type: 'hit' | 'block'; owner: 0 | 1; target: 0 | 1; x: number; y: number; damage: number; stun: number; push: number; seg?: number }
export interface ShotSkill { name: string; command: string; release: number; duration: number; speed: number; reach: number; r: number; height: number; offset: number; damage: number; chip: number }
