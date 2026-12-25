import type { Rect } from '../core/types';

export const PUSH_STAND: Rect = [-14, -100, 28, 100];
export const PUSH_CROUCH: Rect = [-14, -72, 28, 72];
/** 空中縮腿，推擠框只留上半身，跳過頭頂才能換邊 */
export const PUSH_AIR: Rect = [-14, -100, 28, 45];

/** 頭、軀幹、腿。聯集為站姿 [-18,-140,36,140]、蹲姿 [-19,-87,38,87]。 */
export const HURT_STAND: readonly Rect[] = [[-8, -140, 24, 26], [-18, -116, 36, 56], [-18, -60, 36, 60]];
export const HURT_CROUCH: readonly Rect[] = [[-8, -87, 24, 24], [-19, -66, 38, 66]];
export const HURT_AIR: readonly Rect[] = [[-8, -140, 24, 26], [-17, -116, 34, 78]];
/** 前傾出拳時頭部前移 */
export const HURT_LEAN: readonly Rect[] = [[0, -134, 26, 26], [-16, -114, 38, 56], [-20, -60, 42, 60]];
