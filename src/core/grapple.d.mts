import type { CharId } from './types';

/** 十二人專屬摔技的規則與逐步位置。座標為世界邏輯單位，lift 為離地高度。 */
export type GrapplePhase = 'start' | 'miss' | 'hold' | 'escape' | 'flight' | 'down' | 'end';
export type GrapplePose = `throw-${0 | 1 | 2 | 3 | 4 | 5}` | 'punch-load' | 'punch-return' | 'crouch' | 'block' | 'recoil' | 'fall' | 'down' | 'mid-04' | 'mid-05' | 'mid-07' | 'mid-08' | 'mid-09' | 'mid-11';
/** [步數, 攻方圖號, 攻方離地, 守方姿勢, 守方相對攻方的距離（end 為落點）, 守方離地] */
export type ThrowKey = [at: number, cel: number, lift: number, foe: GrapplePose, gap: number | 'end', foeLift: number];
export interface ThrowDef { name: string; reach: number; grip: number; release: number; turn: [from: number, to: number, flip: number]; track: ThrowKey[] }
export interface Grapple { fighter: CharId; owner: 0 | 1; target: 0 | 1; back: boolean; dir: 1 | -1; left: number; right: number; phase: GrapplePhase; t: number; buffer: boolean }
export interface GrappleActor {
  /** 決定使用哪一套摔技；只看攻方 */
  character?: CharId;
  id: 0 | 1; x: number; hp: number; facing: 1 | -1; grounded: boolean; busy?: boolean;
  invulnerable?: boolean; throwImmune?: boolean; stunned?: boolean; down?: boolean; locked?: boolean;
}
export interface GrappleOverride { x: number; face: 1 | -1; frame: GrapplePose; lift: number }
export interface GrappleResult { phase?: GrapplePhase; a?: GrappleOverride; b?: GrappleOverride; event?: 'grab' | 'tech' | 'slam'; damage?: number; at?: number; protection?: number; done?: boolean }
export const rules: Readonly<{ reach: number; startup: number; tech: number; damage: number; recovery: number; down: number; wake: number; protection: number }>;
export const throws: Readonly<Record<CharId, ThrowDef>>;
export function begin(a: GrappleActor, b: GrappleActor, back?: boolean, left?: number, right?: number): Grapple | null;
export function step(s: Grapple | null, a: GrappleActor, b: GrappleActor, input?: { tech?: boolean; interrupt?: boolean; abort?: boolean }): GrappleResult;
