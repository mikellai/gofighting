import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { drawWeather } from '../../src/render/weather.mjs';
import { DUCK, duckStep } from '../../src/services/audio';
import { defaults, parseSettings, stepVolume } from '../../src/services/settings';
import { ids, stageAudio } from '../../src/services/stageAudio.mjs';
import { stages } from '../../src/services/stages.mjs';

/** 假的音訊環境：記錄播放與停止 */
function rig(): { ctx: AudioContext; on: { loop: boolean; len: number; stopped: boolean }[]; at: (t: number) => void } {
  const on: { loop: boolean; len: number; stopped: boolean }[] = [];
  const param = (): object => ({ value: 1, setTargetAtTime() {}, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const c = { currentTime: 0, destination: {}, resume: () => Promise.resolve(),
    createGain: () => ({ gain: param(), connect() {}, disconnect() {} }),
    decodeAudioData: (b: ArrayBuffer) => Promise.resolve({ duration: b.byteLength }),
    createBufferSource: () => { const n = { buffer: null as { duration: number } | null, loop: false, playbackRate: param(), connect() {}, disconnect() {}, rec: { loop: false, len: 0, stopped: false }, start() { n.rec = { loop: n.loop, len: n.buffer!.duration, stopped: false }; on.push(n.rec); }, stop() { n.rec.stopped = true; } }; return n; } };
  return { ctx: c as unknown as AudioContext, on, at: (t) => { c.currentTime = t; } };
}
const LEN = { music: 40, ambience: 19, events: 3 } as Record<string, number>;
function withFetch(log: string[], fail: (p: string) => boolean = () => false): void {
  globalThis.fetch = ((u: URL) => { const p = String(u); log.push(p.split('/').slice(-2).join('/')); const kind = p.split('/').at(-2)!; return Promise.resolve({ ok: !fail(p), status: 404, arrayBuffer: () => Promise.resolve({ byteLength: LEN[kind] }) }); }) as unknown as typeof fetch;
}

describe('場景音訊', () => {
  it('六個場景的檔案齊全，且與素材包逐位元相同', () => {
    expect([...ids]).toEqual(stages.map((s) => s.id)); const P = 'provide_data/1230_2/Breakwater_Sound', Q = 'public/assets/audio/stage';
    for (const d of ['music', 'ambience', 'events']) { expect(readdirSync(`${Q}/${d}`)).toEqual(readdirSync(`${P}/${d}`)); for (const f of readdirSync(`${P}/${d}`)) expect(readFileSync(`${Q}/${d}/${f}`).equals(readFileSync(`${P}/${d}/${f}`))).toBe(true); }
    expect(readFileSync('src/services/stageAudio.mjs').equals(readFileSync(`${P}/stageAudio.mjs`))).toBe(true);
  });
  it('音樂與環境音各自循環；同場景不重播；換場先停舊的；重複使用不重複下載', async () => {
    const real = globalThis.fetch, log: string[] = [], r = rig(); withFetch(log);
    const a = stageAudio({ base: 'http://x/', context: r.ctx }); await a.change('harbor'); await a.change('harbor');
    expect(r.on).toEqual([{ loop: true, len: 40, stopped: false }, { loop: true, len: 19, stopped: false }]); expect(log).toEqual(['music/harbor.mp3', 'ambience/harbor.mp3']);
    // 快速連續切場只播最後一個
    void a.change('arena1'); void a.change('arena2'); await a.change('arena3');
    expect(r.on.filter((n) => !n.stopped)).toHaveLength(2); expect(r.on).toHaveLength(4);
    a.pause(); expect(r.on.every((n) => n.stopped)).toBe(true); await a.resume(); expect(r.on.filter((n) => !n.stopped)).toHaveLength(2);
    a.stop(); expect(r.on.every((n) => n.stopped)).toBe(true); globalThis.fetch = real;
  });
  it('音樂檔失敗時環境音照常播放', async () => {
    const real = globalThis.fetch, r = rig(), err: unknown[] = []; withFetch([], (p) => p.includes('music')); const a = stageAudio({ base: 'http://x/', context: r.ctx, onError: (e) => err.push(e) });
    await a.change('arena5'); expect(r.on.map((n) => n.len)).toEqual([19]); expect(err).toHaveLength(1); globalThis.fetch = real;
  });
  it('爆炸聲與畫面中每一朵煙火的綻放落在同一格，關閉特效或其他場景不出聲', async () => {
    const real = globalThis.fetch; withFetch([]); const bloom = (t: number): number => {
      // 綻放中的煙火會畫半徑 70 的光暈
      let n = 0; const c = new Proxy({ globalAlpha: 1 } as Record<string, unknown>, { get: (o, k: string) => k in o ? o[k] : (...q: number[]) => { if (k === 'createRadialGradient' && q[5] === 70) n++; return { addColorStop() {} }; }, set: (o, k: string, v) => { o[k] = v; return true; } });
      drawWeather(c as unknown as CanvasRenderingContext2D, 'arena4', t, 0, 0, 640, 360, {}); return n; };
    const run = async (id: 'arena4' | 'harbor', show: boolean): Promise<number[]> => { const r = rig(), a = stageAudio({ base: 'http://x/', context: r.ctx }); await a.change(id); const hit: number[] = []; for (let i = 1; i < 1800; i++) { const b = r.on.length; a.tick(i / 60, show); if (r.on.length > b) hit.push(i); } return hit; };
    const sound = await run('arena4', true), seen: number[] = []; let last = bloom(0), at = 0;
    // 同一格可能一朵消失、另一朵出現，以每朵的綻放時刻（週期 5.04 秒、相隔 1.68 秒）逐格比對光暈數量
    for (let i = 1; i < 1800; i++) { const n = bloom(i / 60); if (n > last) { seen.push(i); at++; } last = n; }
    expect(at).toBeGreaterThan(15); expect(sound.length).toBe(seen.length); sound.forEach((f, i) => expect(Math.abs(f - seen[i])).toBeLessThanOrEqual(1));
    expect(await run('arena4', false)).toEqual([]); expect(await run('harbor', true)).toEqual([]); globalThis.fetch = real;
  });
});

describe('音量', () => {
  it('預設值、舊存檔換算與壞值回退', () => {
    const d = defaults(); expect([d.master, d.bgm, d.env, d.combat, d.voice, d.mute]).toEqual([100, 62, 46, 90, 100, false]);
    const old = (o: object): string => { const v = { ...defaults(), ...o } as Record<string, unknown>; for (const k of ['master', 'bgm', 'env', 'combat', 'voice']) delete v[k]; return JSON.stringify(v); };
    expect(parseSettings(old({ music: 5, sfx: 8 }))).toMatchObject({ bgm: 62, combat: 90 }); expect(parseSettings(old({ music: 0, sfx: 3, mute: true }))).toMatchObject({ bgm: 0, combat: 30, mute: true, master: 100 });
    const s = { ...d, master: 80, bgm: 0, env: 100, combat: 35, voice: 5, mute: true }; expect(parseSettings(JSON.stringify(s))).toEqual(s);
    expect(parseSettings(JSON.stringify({ ...d, master: 101, bgm: -1, env: '9', combat: 1.5, voice: null }))).toEqual(d);
  });
  it('增減對齊到 5，不超出 0～100', () => { expect([stepVolume(62, 1), stepVolume(62, -1), stepVolume(65, 1), stepVolume(65, -1), stepVolume(100, 1), stepVolume(0, -1)]).toEqual([65, 60, 70, 60, 100, 0]); });
  it('壓低約 0.1 秒到位，恢復為平滑漸進', () => {
    let v = 1, n = 0; while (v !== DUCK.super) { v = duckStep(v, DUCK.super); n++; } expect(n).toBeLessThanOrEqual(7); expect(v).toBe(0.4);
    n = 0; while (v !== 1) { const w = duckStep(v, 1); expect(w - v).toBeLessThanOrEqual(0.0126); v = w; n++; } expect(n).toBeGreaterThan(40); expect(n).toBeLessThan(60);
  });
});
