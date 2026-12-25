import Phaser from 'phaser';
import type { SuperId } from '../core/supers.mjs';
import type { WaveId } from '../core/waves.mjs';
import { NOVA_TEX, superTex, waveTex } from '../services/assets';

/** 氣功波的附屬特效貼圖，進入對戰時烘焙一次。火焰與能量核心直接取自 nova.png，加上柔邊遮罩。 */
export const VFX = { glow: 'vfx_glow', streak: 'vfx_streak', ring: 'vfx_ring', wave: 'vfx_wave', bolt: 'vfx_bolt', core: 'vfx_core', flame: 'vfx_flame', puff: 'vfx_puff' } as const;
export const BOLTS = 6, RINGS = 12, FLAMES = 3;

type G = CanvasRenderingContext2D;
export function bakeVfx(scene: Phaser.Scene): void {
  const tex = scene.textures;
  const make = (key: string, w: number, h: number, draw: (g: G) => void, cell = 0): void => {
    if (tex.exists(key)) return;
    const t = tex.createCanvas(key, w, h)!; draw(t.getContext());
    if (cell) for (let i = 0; i * cell < w; i++) t.add(i, 0, i * cell, 0, cell, h);
    t.refresh();
  };
  const radial = (g: G, x: number, y: number, r: number, stops: [number, string][]): void => { const q = g.createRadialGradient(x, y, 0, x, y, r); stops.forEach(([p, c]) => q.addColorStop(p, c)); g.fillStyle = q; };
  make(VFX.glow, 256, 256, (g) => { radial(g, 128, 128, 128, [[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,255,255,.72)'], [0.45, 'rgba(255,255,255,.24)'], [0.75, 'rgba(255,255,255,.06)'], [1, 'rgba(255,255,255,0)']]); g.fillRect(0, 0, 256, 256); });
  // 頭亮尾細的火花
  make(VFX.streak, 128, 16, (g) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    for (const [w, a] of [[7, 0.25], [4, 0.5], [1.8, 1]] as const) { const q = g.createLinearGradient(4, 0, 124, 0); q.addColorStop(0, 'rgba(255,255,255,0)'); q.addColorStop(0.85, `rgba(255,255,255,${a})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(4, 8); g.quadraticCurveTo(90, 8 - w, 124, 8); g.quadraticCurveTo(90, 8 + w, 4, 8); g.fill(); }
  });
  // 旋轉光環：亮帶沿環移動，逐格播放即可在壓扁後仍像繞著球轉
  make(VFX.ring, 256 * RINGS, 256, (g) => {
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < 96; j++) {
      const a = (j / 96) * Math.PI * 2, k = ((j / 96 - i / RINGS) % 1 + 1) % 1, v = k ** 2.2 * 0.92 + 0.05;
      for (const [w, o] of [[13, 0.16], [6, 0.35], [2.2, 1]] as const) { g.beginPath(); g.arc(256 * i + 128, 128, 112, a, a + Math.PI / 46); g.strokeStyle = `rgba(255,255,255,${v * o})`; g.lineWidth = w; g.stroke(); }
    }
  }, 256);
  // 衝擊波：外緣銳利、內側漸淡
  make(VFX.wave, 512, 512, (g) => {
    radial(g, 256, 256, 252, [[0, 'rgba(255,255,255,0)'], [0.74, 'rgba(255,255,255,0)'], [0.88, 'rgba(255,255,255,.13)'], [0.945, 'rgba(255,255,255,.5)'], [0.965, 'rgba(255,255,255,1)'], [0.98, 'rgba(255,255,255,.4)'], [1, 'rgba(255,255,255,0)']]); g.fillRect(0, 0, 512, 512);
    // 沿環的濃淡變化，避免像完整的泡泡
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 9; i++) { const a = i * 2.399, x = 256 + Math.cos(a) * 236, y = 256 + Math.sin(a) * 236; radial(g, x, y, 60 + (i % 3) * 22, [[0, 'rgba(0,0,0,.7)'], [1, 'rgba(0,0,0,0)']]); g.fillRect(0, 0, 512, 512); }
  });
  // 閃電：固定亂數的折線加分岔
  make(VFX.bolt, 256 * BOLTS, 96, (g) => {
    let s = 7; const rnd = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (let i = 0; i < BOLTS; i++) {
      const pts: [number, number][] = [], n = 11; for (let j = 0; j <= n; j++) pts.push([256 * i + 14 + (228 * j) / n, 48 + (j && j < n ? (rnd() - 0.5) * 44 : 0)]);
      const paths = [pts]; for (let b = 0; b < 3; b++) { const o = pts[2 + Math.floor(rnd() * 7)], d = rnd() < 0.5 ? -1 : 1, q: [number, number][] = [o]; for (let j = 1; j < 4; j++) q.push([Math.min(256 * i + 244, o[0] + j * 13), Math.max(8, Math.min(88, o[1] + d * j * (4 + rnd() * 9)))]); paths.push(q); }
      for (const [w, c] of [[15, 'rgba(255,60,220,.10)'], [8, 'rgba(255,80,235,.28)'], [3.6, 'rgba(255,170,250,.9)'], [1.5, '#fff']] as const) paths.forEach((p, k) => { g.beginPath(); p.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.strokeStyle = c; g.lineWidth = k ? w * 0.6 : w; g.stroke(); });
    }
  }, 256);
  make(VFX.puff, 128, 128, (g) => { for (let i = 0; i < 9; i++) { const a = i * 2.4, r = i ? 26 : 0, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r; radial(g, x, y, 34, [[0, 'rgba(255,255,255,.34)'], [1, 'rgba(255,255,255,0)']]); g.fillRect(0, 0, 128, 128); } });
  if (!tex.exists(NOVA_TEX)) return;
  const src = tex.get(NOVA_TEX).getSourceImage() as CanvasImageSource;
  const masked = (g: G, x: number, w: number, h: number, sx: number, sy: number, sw: number, sh: number, inner: number): void => {
    g.save(); g.beginPath(); g.rect(x, 0, w, h); g.clip(); g.drawImage(src, sx, sy, sw, sh, x, 0, w, h);
    g.globalCompositeOperation = 'destination-in'; g.translate(x + w / 2, h / 2); g.scale(w / 2, h / 2); radial(g, 0, 0, 1, [[0, '#000'], [inner, '#000'], [1, 'rgba(0,0,0,0)']]); g.fillRect(-1, -1, 2, 2); g.restore();
  };
  make(VFX.core, 512, 512, (g) => masked(g, 0, 512, 512, 920, 220, 600, 600, 0.72));
  make(VFX.flame, 320 * FLAMES, 160, (g) => { ([[250, 420], [430, 660], [560, 130]] as const).forEach(([x, y], i) => masked(g, 320 * i, 320, 160, x, y, 560, 280, 0.3)); }, 320);
}

const FLOW = 'NovaFlow';
/** 讓 nova.png 自己流動：核心周圍以旋轉流場、尾焰以向後流場取樣，兩個相位交錯淡入淡出，因此不會累積扭曲。 */
const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uMainSampler;
uniform float uTime;
varying vec2 outTexCoord;
varying vec4 outTint;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
vec4 flow(vec2 uv, float ph){
  vec2 d = (uv - vec2(0.80, 0.515)) * vec2(1.5, 1.0);
  float r = length(d), disc = 1.0 - smoothstep(0.16, 0.33, r), a = (ph - 0.5) * 1.5 * disc, c = cos(a), s = sin(a);
  vec2 q = vec2(c*d.x - s*d.y, s*d.x + c*d.y) / vec2(1.5, 1.0) + vec2(0.80, 0.515);
  float tail = smoothstep(0.20, 0.75, r);
  q.x += (ph - 0.5) * 0.12 * tail;
  float n = noise(vec2(uv.x*7.0 + uTime*3.4, uv.y*9.0)), m = noise(vec2(uv.x*15.0 + uTime*5.2, uv.y*17.0 + 9.0));
  q += (vec2(n, m) - 0.5) * vec2(0.020, 0.055) * (0.25 + tail);
  return texture2D(uMainSampler, q) * step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
}
void main(){
  vec2 uv = outTexCoord;
  float p0 = fract(uTime * 1.35), p1 = fract(uTime * 1.35 + 0.5);
  vec4 c = mix(flow(uv, p1), flow(uv, p0), 1.0 - abs(2.0*p0 - 1.0));
  c *= smoothstep(0.0, 0.10, uv.x) * smoothstep(1.0, 0.985, uv.x) * smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y);
  c.rgb *= 1.06 + 0.10 * sin(uTime * 21.0);
  gl_FragColor = c * outTint.a;
}`;
class FlowPipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline {
  time = 0;
  constructor(game: Phaser.Game) { super({ game, name: FLOW, fragShader: FRAG }); }
  onPreRender(): void { this.set1f('uTime', this.time); }
}
/** 套用流動著色器；不支援 WebGL 時維持一般貼圖，由其他圖層提供動態 */
export function useFlow(scene: Phaser.Scene, im: Phaser.GameObjects.Image): (t: number) => void {
  const r = scene.renderer;
  if (!(r instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return () => { /* Canvas 模式 */ };
  const p = (r.pipelines.has(FLOW) ? r.pipelines.get(FLOW) : r.pipelines.add(FLOW, new FlowPipeline(scene.game))) as FlowPipeline;
  im.setPipeline(p);
  return (t) => { p.time = t; };
}

/** 從各角色特效原圖裁出的碎片（原圖座標：左、上、邊長），柔邊處理後作為粒子 */
const BITS: Record<SuperId, readonly (readonly [number, number, number])[]> = {
  rex: [[60, 560, 240], [250, 260, 220], [440, 800, 220]],
  rin: [[150, 260, 230], [420, 820, 230], [1010, 620, 230]],
  diego: [[90, 640, 230], [330, 920, 230], [560, 150, 190]],
  luna: [[780, 20, 240], [980, 330, 240], [1080, 560, 160]],
  victor: [[860, 130, 250], [120, 355, 190], [0, 610, 120]],
};
export const bitTex = (id: SuperId): string => `vfx_bit_${id}`;
export const bitCount = (id: SuperId): number => BITS[id].length;
export function bakeBits(scene: Phaser.Scene, id: SuperId): void {
  const tex = scene.textures, key = bitTex(id), L = BITS[id], S = 160;
  if (tex.exists(key) || !tex.exists(superTex(id))) return;
  const src = tex.get(superTex(id)).getSourceImage() as CanvasImageSource, t = tex.createCanvas(key, S * L.length, S)!, g = t.getContext();
  // 岩塊與水晶邊緣清楚，只淡出最外圈；火焰、水花、電光整片柔化
  const hard = id === 'victor' || id === 'luna' ? 0.72 : 0.25;
  L.forEach(([x, y, w], i) => {
    g.save(); g.beginPath(); g.rect(i * S, 0, S, S); g.clip(); g.drawImage(src, x, y, w, w, i * S, 0, S, S);
    g.globalCompositeOperation = 'destination-in'; const q = g.createRadialGradient(i * S + S / 2, S / 2, 0, i * S + S / 2, S / 2, S / 2);
    q.addColorStop(0, '#000'); q.addColorStop(hard, '#000'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(i * S, 0, S, S); g.restore();
    t.add(i, 0, i * S, 0, S, S);
  });
  t.refresh();
}

/** 普通氣功波主體：原圖先高品質縮到接近實際顯示的大小，旋轉與高速移動時邊緣才不會閃爍 */
export const waveBody = (id: WaveId): string => `vfx_wave_${id}`;
export function bakeWave(scene: Phaser.Scene, id: WaveId): void {
  const tex = scene.textures, key = waveBody(id);
  if (tex.exists(key) || !tex.exists(waveTex(id))) return;
  const src = tex.get(waveTex(id)).getSourceImage() as HTMLImageElement, w = id === 'rex' ? 768 : 512, h = Math.round((w * src.height) / src.width);
  const t = tex.createCanvas(key, w, h)!, g = t.getContext(); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h); t.refresh();
}

const LIVE = 'LiveFlow';
/** 讓特效原圖的筆觸持續流動：以灰階 tint 傳入幅度，越靠左（尾端）擺動越大，亮部帶有掃過的光。 */
const LIVE_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D uMainSampler;
uniform float uTime;
varying vec2 outTexCoord;
varying vec4 outTint;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main(){
  vec2 uv = outTexCoord;
  float amp = outTint.g * 0.07 * (1.25 - uv.x);
  vec2 q = uv + (vec2(noise(uv*vec2(6.0, 9.0) + vec2(uTime*4.5, 0.0)), noise(uv*vec2(8.0, 7.0) + vec2(uTime*5.5, 7.0))) - 0.5) * amp;
  vec4 c = texture2D(uMainSampler, clamp(q, 0.0, 1.0));
  c *= smoothstep(0.0, 0.03, uv.x) * smoothstep(1.0, 0.985, uv.x) * smoothstep(0.0, 0.02, uv.y) * smoothstep(1.0, 0.98, uv.y);
  float sweep = smoothstep(0.80, 1.0, sin((uv.x + uv.y*0.35)*9.0 - uTime*16.0));
  c.rgb += c.rgb * sweep * 0.38 * c.a;
  gl_FragColor = c * outTint.a;
}`;
class LivePipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline {
  time = 0;
  constructor(game: Phaser.Game) { super({ game, name: LIVE, fragShader: LIVE_FRAG }); }
  onPreRender(): void { this.set1f('uTime', this.time); }
}
export function livePipeline(scene: Phaser.Scene): LivePipeline | null {
  const r = scene.renderer;
  if (!(r instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return null;
  return (r.pipelines.has(LIVE) ? r.pipelines.get(LIVE) : r.pipelines.add(LIVE, new LivePipeline(scene.game))) as LivePipeline;
}
