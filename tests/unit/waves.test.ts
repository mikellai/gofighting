import { describe, expect, it } from 'vitest';
import { advance, launch, skills, type Wave, type WaveId } from '../../src/core/waves.mjs';
import type { ShotTarget } from '../../src/core/shot';

// RIN、REX 的飛行物已改為紫月氣功彈與烈焰氣功彈，見 rin.test.ts、rex.test.ts；waves.mjs 仍保留兩種波的規則，供素材包對照

describe('waves.mjs（素材包 test.mjs 的檢查）', () => {
  for (const id of ['rex', 'rin'] as WaveId[]) for (const d of [1, -1] as const) for (const mode of ['close', 'hit', 'block', 'jump', 'far', 'invincible', 'owner', 'chip', 'edge']) it(`${id} ${d > 0 ? '向右' : '向左'} ${mode}`, () => {
    const m = skills[id], x = 600 + d * (mode === 'close' ? 38 : mode === 'far' ? 620 : mode === 'edge' ? m.offset + m.reach + m.r - 1 : 410), b = { x: x - (d < 0 ? 6 : 0), y: mode === 'jump' ? -50 : 90, w: 6, h: 140 };
    const foe: ShotTarget = { id: mode === 'owner' ? 1 : 0, hp: mode === 'chip' ? 1 : 1000, blocking: ['block', 'chip'].includes(mode), invulnerable: mode === 'invincible', boxes: [b, b] };
    let shot: Wave | null = launch(id, 1, 600, 230, d); const got: number[] = [];
    for (let i = 0; i < 150; i++) { const r: ReturnType<typeof advance<Wave>> = advance(shot, foe, -100, 1300); shot = r.shot; if (r.event) { got.push(r.event.damage); expect(Math.sign(r.event.push)).toBe(d); } }
    expect(shot).toBeNull(); expect(got).toEqual(['hit', 'close', 'edge'].includes(mode) ? [m.damage] : mode === 'block' ? [m.chip] : mode === 'chip' ? [0] : []);
  });
});
