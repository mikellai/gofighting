import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Rng } from '../../src/ai/rng';
import { createRotation, stages } from '../../src/services/stages.mjs';
import { nextArena } from '../../src/services/session';
import { defaults, parseSettings } from '../../src/services/settings';
import { drawWeather } from '../../src/render/weather.mjs';

/** 記錄繪圖呼叫的假畫布 */
function fake(): { c: CanvasRenderingContext2D; n: () => number; alpha: () => number; log: string[] } {
  const log: string[] = []; let max = 0; const own: Record<string, unknown> = { globalAlpha: 1 };
  const c = new Proxy(own, {
    get: (t, k: string) => k in t ? t[k] : (...a: unknown[]) => { log.push(`${k}:${a.map((v) => (typeof v === 'number' ? v.toFixed(2) : '')).join()}`); return { addColorStop: () => undefined }; },
    set: (t, k: string, v) => { t[k] = v; if (k === 'globalAlpha') max = Math.max(max, v as number); return true; },
  });
  return { c: c as unknown as CanvasRenderingContext2D, n: () => log.length, alpha: () => max, log };
}

describe('場景輪替', () => {
  it('六張底圖都在，且為原始解析度的 WebP', () => {
    expect(stages.map((s) => s.id)).toEqual(['harbor', 'arena1', 'arena2', 'arena3', 'arena4', 'arena5']);
    for (const s of stages) { const f = `public/assets/${s.file}`; expect(existsSync(f)).toBe(true); expect(readFileSync(f).equals(readFileSync(`provide_data/1230/Breakwater_Live/${s.file}`))).toBe(true); }
  });
  it('每六場各出現一次、不連續重複，同一場固定同一場景', () => {
    const r = new Rng(3), rot = createRotation(() => r.next()); let last: unknown = null;
    for (let b = 0; b < 200; b++) { const seen = new Set<string>(); for (let i = 0; i < 6; i++) { const s = rot.start(b * 6 + i); expect(rot.start(b * 6 + i)).toBe(s); expect(s).not.toBe(last); seen.add(s.id); last = s; } expect(seen.size).toBe(6); }
  });
  it('遊戲每次進入對戰都換場景', () => { let last = nextArena(); for (let i = 0; i < 30; i++) { const s = nextArena(); expect(s).not.toBe(last); last = s; } });
});

describe('場景特效', () => {
  it('相同時間畫面相同，時間前進就會改變；六個場景都有動態', () => {
    for (const { id } of stages) {
      const at = (t: number): string => { const f = fake(); drawWeather(f.c, id, t, 0, 0, 640, 360, {}); return f.log.join(); };
      expect(at(3)).toBe(at(3)); expect(at(3.1)).not.toBe(at(3)); expect(at(600.1)).not.toBe(at(600));
    }
  });
  it('省效能減量且無前景，關閉或強度 0 完全不畫，強度會降低透明度', () => {
    for (const { id } of stages) {
      const run = (o: Parameters<typeof drawWeather>[7]): ReturnType<typeof fake> => { const f = fake(); drawWeather(f.c, id, 4, 0, 0, 640, 360, o); return f; };
      expect(run({ quality: 'low' }).n()).toBeLessThan(run({ quality: 'high' }).n());
      expect(run({ quality: 'low', layer: 'front' }).n()).toBe(0); expect(run({ quality: 'off' }).n()).toBe(0); expect(run({ intensity: 0 }).n()).toBe(0);
      expect(run({ layer: 'front' }).n() > 0).toBe(['arena1', 'arena2', 'arena5'].includes(id));
      expect(run({ intensity: 0.4 }).alpha()).toBeLessThanOrEqual(0.4);
    }
  });
  it('設定：預設精細與最強；舊存檔沿用預設；壞值回退；減少動態時預設關閉', () => {
    expect([defaults().fxQuality, defaults().fxPower]).toEqual(['high', 10]);
    const old = { ...defaults(), shake: 2 } as Record<string, unknown>; delete old.fxQuality; delete old.fxPower;
    expect(parseSettings(JSON.stringify(old))).toMatchObject({ shake: 2, fxQuality: 'high', fxPower: 10 });
    expect(parseSettings(JSON.stringify({ ...defaults(), fxQuality: 'low', fxPower: 3 }))).toMatchObject({ fxQuality: 'low', fxPower: 3 });
    expect(parseSettings(JSON.stringify({ ...defaults(), fxQuality: 'ultra', fxPower: 11 }))).toMatchObject({ fxQuality: 'high', fxPower: 10 });
    vi.stubGlobal('matchMedia', () => ({ matches: true })); expect(defaults().fxQuality).toBe('off');
    expect(parseSettings(JSON.stringify({ ...defaults(), fxQuality: 'high' })).fxQuality).toBe('high'); vi.unstubAllGlobals();
  });
});
