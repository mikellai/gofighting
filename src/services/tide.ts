import type { TideId } from '../core/types';
import type { AnimDef, FighterManifest } from './assets';

/** 素材包 Tide_Battle 的 motion.json（每人一份）。影格是圖集座標，clips 是 60 Hz 的動畫時間軸。 */
interface Cell { w: number; h: number; x: number; y: number; page: number; pivotX: number; pivotY: number; scale: number }
export interface TideMotion {
  id: TideId; color: string; pages: { file: string }[]; frames: Record<string, Cell>;
  clips: Record<string, { loop: boolean; duration: number; frames: { key: string; ticks: number }[] }>;
}
/** 素材包以身高約 132 作畫，放大到與其他角色並肩 */
export const TIDE_SIZE = 1.05;
/** NAGI 原圖各姿勢的頭身大小不一，校正到與待機相同（1 為不變） */
const BODY: Partial<Record<TideId, Record<string, number>>> = { nagi: { idle: 1.04, stride: 1.02, pass: 0.99, guard: 1, crouch: 0.92, apex: 1.06, ascend: 1.02, land: 0.96, retract: 0.94, smash: 0.94, follow: 0.94, kneel: 0.92 } };
/** NAGI 待機改用同一張圖起伏（見 specials/nagi.json），走路與起身也從那張圖接起 */
const SWAP: Partial<Record<TideId, Record<string, string>>> = { nagi: { idle: 'breathe' } };
export const tideFx = (n: string): string => `tide_${n}`;
/** 共用的命中、防禦、塵土；NAGI、AKANE、GANZO 改用自己的特效圖集；HAYATE 另有鎖鏈與鐮頭 */
export const tideFxNames = (c: TideId): string[] => c === 'nagi' || c === 'akane' || c === 'ganzo' ? [] : [c, 'hit', 'guard', 'dust', ...(c === 'hayate' ? ['chain', 'sickle'] : [])];

type Phase = readonly (readonly [key: string, ticks: number])[];
/** 沒有專用時間軸的普通技：起手、有效、收招各用哪些姿勢；步數為該階段內的比例 */
const N = (s: string, a: string, r: string): readonly [string, string, string] => [s, a, r];
const LOW: Record<TideId, string> = { nagi: 'act2', akane: 'act2', ganzo: 'follow', sumire: 'cast', hayate: 'act2', nera: 'follow' };
const normals = (c: TideId): Record<string, readonly [string, string, string]> => ({
  '5LK': N('windup', c === 'nera' ? 'act2' : c === 'sumire' ? 'act2' : 'act1', 'retract'),
  '5HK': N('prep3', c === 'sumire' || c === 'nera' ? 'act3' : 'act1', 'retract'),
  '2LP': N('crouch', LOW[c], 'crouch'), '2LK': N('crouch', 'follow', 'crouch'), '2HP': N('crouch prep3', 'act3', 'follow crouch'), '2HK': N('crouch prep2', c === 'nagi' || c === 'nera' ? 'follow' : 'act2', 'follow crouch'),
  jLP: N('ascend', 'quick', 'descend'), jHP: N('raise', 'smash', 'follow descend'), jLK: N('apex', c === 'sumire' || c === 'nera' ? 'act3' : 'act2', 'descend'), jHK: N('prep3', c === 'sumire' || c === 'nera' ? 'act3' : 'follow', 'descend'),
});

export function tideManifest(d: TideMotion): FighterManifest {
  const c = d.id, keys = Object.keys(d.frames), at = (k: string): number => { const i = keys.indexOf(k); if (i < 0) throw new Error(`${c} 缺少影格 ${k}`); return i; };
  const make = (f: Phase, loop = false): AnimDef => ({ loop, exact: true, events: [], frames: f.map(([k, ticks]) => ({ f: at(SWAP[c]?.[k] ?? k), phase: '-', ticks })) });
  const clip = (n: string, loop = d.clips[n].loop): AnimDef => make(d.clips[n].frames.map((f) => [f.key, f.ticks] as const), loop);
  const one = (k: string, ticks = 6): AnimDef => make([[k, ticks]], true);
  const anims: Record<string, AnimDef> = {
    idle: clip('idle'), walkF: clip('walk'), walkB: clip('back'), dash: clip('dash'), backdash: make([['step', 5], ['descend', 5], ['land', 4]]),
    crouchIn: one('crouch'), crouch: one('crouch'), guard: one('guard'), crouchGuard: one('crouch'), prejump: one('crouch'), land: one('land'),
    jump: make([['ascend', 1], ['ascend', 1], ['apex', 1], ['apex', 1], ['descend', 1], ['descend', 1]]),
    hitHigh: make([['hurt', 1], ['hurt', 1], ['land', 1]]), hitLow: make([['hurt', 1], ['land', 1]]), hitCrouch: make([['kneel', 1], ['crouch', 1]]), airhit: make([['hurt', 1], ['tumble', 1], ['tumble', 1], ['tumble', 1]]),
    down: make([['tumble', 3], ['down', 28]]), wakeup: make([['down', 3], ['kneel', 7], ['crouch', 5], ['idle', 3]]), win: clip('victory'),
    '5LP': clip('light'), '5HP': clip('heavy'),
  };
  // NAGI、AKANE、GANZO 的指令技改由 specials 的圖集提供
  if (c !== 'nagi' && c !== 'akane' && c !== 'ganzo') for (const n of ['special1', 'special2', 'special3', 'super']) anims[`${c}_${n}`] = clip(n);
  if (c === 'nera') anims.nera_riposte = make([['raise', 4], ['smash', 5], ['follow', 8], ['retract', 9]]);
  for (const [n, p] of Object.entries(normals(c))) anims[n] = { loop: false, events: [], frames: p.flatMap((q, i) => q.split(' ').map((k) => ({ f: at(k), phase: 'sar'[i] as 's' | 'a' | 'r', ticks: 4 }))) };
  // 摔技：攻方的六格是各自的專屬動作；守方被摔時也用自己的姿勢
  const pair: Record<string, string> = { 'throw-0': 'reach', 'throw-1': 'lift', 'throw-2': 'twist', 'throw-3': 'twist', 'throw-4': 'cast', 'throw-5': 'cast', 'punch-load': 'windup', 'mid-09': 'reach', 'punch-return': 'retract', 'mid-11': 'retract', block: 'guard', recoil: 'hurt', fall: 'tumble', 'mid-07': 'hurt', 'mid-08': 'tumble', down: 'down', 'mid-05': 'kneel', crouch: 'crouch', 'mid-04': 'crouch' };
  for (const [n, k] of Object.entries(pair)) anims[n.startsWith('throw-') ? n : `throw-${n}`] = one(k);
  const F = keys.map((k) => d.frames[k]), path = (s: string): string[] => d.pages.map((p) => `tide/${c}/${p.file.replace('.webp', `${s}.webp`)}`);
  return {
    name: c, status: 'tide', cell: 0, pivot: [0, 0], filter: 'linear', textures: { p1: path(''), p2: path('_p2') },
    rects: F.map((f) => [f.x, f.y, f.w, f.h, f.page]), pivots: F.map((f) => [f.pivotX, f.pivotY]), scales: keys.map((k) => d.frames[k].scale * TIDE_SIZE * (BODY[c]?.[k] ?? 1)), anims,
  };
}
