import { cancelsOf, CHARS, moveOf, totalTicks } from '../data/moves';
import { rules as THROW, throws } from '../core/grapple.mjs';
import { effectiveButton, isSix } from '../core/arts';
import { ATTACK_BUTTONS, type AttackButton, type CharId, type MoveDef } from '../core/types';

const ARROW: Record<number, string> = { 1: '↙', 2: '↓', 3: '↘', 4: '←', 6: '→', 7: '↖', 8: '↑', 9: '↗' };
export interface MoveRow { name: string; input: string; cmd: string; ticks: string; damage: string; note: string }
const damage = (m: MoveDef): string => {
  if (m.hold) return `${Math.round(m.hits[0].damage * m.hold.min)}～${Math.round(m.hits[0].damage * m.hold.full)}`;
  if (m.parry || m.reflect) return '—';
  if (m.hits.length < 2) return String(m.hits[0]?.damage ?? 0);
  return m.hits.every((h) => h.damage === m.hits[0].damage) ? `${m.hits[0].damage}×${m.hits.length}` : m.hits.map((h) => h.damage).join('+').replace(/\b(\d+)\+\1\b/g, '$1×2');
};

/** 必殺與超必殺；由招式資料直接產生，與戰鬥判定保持一致。 */
export function specialRows(id: CharId): MoveRow[] {
  const c = CHARS[id];
  return [...c.specials, ...c.supers].map((s) => {
    const m = moveOf(id, s.move);
    return { name: m.name, input: `${s.motion.map((d) => ARROW[d]).join('')} + ${s.button}`, cmd: m.command, ticks: `${m.startup}／${m.active}／${m.recovery}`, damage: damage(m), note: m.note };
  });
}
/** 角色專屬摔技說明；招名與數值取自 core/grapple.mjs */
export const throwName = (id: CharId): string => throws[id].name;
export const throwHint = (id: CharId): string => `摔技 ${throwName(id)}：LP＋LK 前摔，後方＋LP＋LK 背摔換邊，傷害 ${THROW.damage}，可跳躍閃避。被抓後 ${THROW.tech} 步內 LP＋LK 拆摔`;
/** 普通技：每列一個攻擊鍵，依序為站姿、蹲姿、空中的傷害與特性 */
export function normalRows(id: CharId): { button: AttackButton; cells: string[] }[] {
  const n = CHARS[id].normals;
  // 四鍵角色只列四鍵；六鍵角色六鍵全列
  return ATTACK_BUTTONS.filter((b) => n.stand[b]).map((button) => ({
    button, cells: ([n.stand, n.crouch, n.air]).map((x) => { const m = moveOf(id, x[button]!); return `${damage(m)}　${totalTicks(m)} 步${m.note ? `　${m.note}` : ''}`; }),
  }));
}
export const aliasNote = (id: CharId): string => (isSix(id) ? '' : '四鍵角色：MP 等同 LP、MK 等同 LK');
/** 訓練輸入紀錄：四鍵角色按中拳、中腳時標出實際送出的鍵 */
export const buttonLog = (id: CharId, b: AttackButton): string => { const e = effectiveButton(id, b); return e === b ? b : `${b}→${e}`; };

export interface ArtRow { name: string; input: string; cost: string; damage: string; note: string }
const sum = (id: CharId, m: string): number => moveOf(id, m).hits.reduce((n, h) => n + h.damage, 0);
/** 六鍵角色的指令技：輕中重與 EX 的傷害、能量與特性 */
export function artRows(id: CharId): ArtRow[] {
  const w = CHARS[id].wind, rows = (CHARS[id].arts ?? []).map((a): ArtRow => {
    const g = a.ground.M ? a.ground : a.air!, m = moveOf(id, g.M!), pk = a.key === 'P' ? '拳' : '腳', motion = !a.ground.M ? `空中 ${a.motion.map((d) => ARROW[d]).join('')}` : a.charge ? `${ARROW[a.motion[0]]}蓄${(a.charge.ticks / 60).toFixed(2).replace(/0$/, '').replace('.0', '')}秒 ${a.motion.slice(1).map((d) => ARROW[d]).join('')}` : a.motion.includes(5) ? '↓↓' : a.motion.map((d) => ARROW[d]).join('');
    const dmg = (v: 'L' | 'M' | 'H' | 'EX'): number => sum(id, g[v]!);
    if (a.taps) return { name: m.name.replace(/^[輕中重]/, ''), input: `${ARROW[a.motion[0]]} + ${pk} 連按 ${a.taps.n} 下`, cost: 'EX 50', damage: `${dmg('L')}／${dmg('M')}／${dmg('H')}／EX ${dmg('EX')}`, note: `${(a.taps.ticks / 60).toFixed(1)} 秒內連按，EX 用中重拳` };
    if (a.duo) return { name: m.name, input: `→ + ${a.duo.join('＋')}`, cost: '—', damage: '—', note: `${m.active} 步有效，${m.note}` };
    if (m.surge) return { name: m.name, input: `${motion} + ${pk}（按住 ${(m.focus! / 60).toFixed(1)} 秒）`, cost: '—', damage: '—', note: CHARS[id].bird ? '8 秒人鷹加速，斬 1.1、鳥 1.2 倍' : CHARS[id].fall ? '8 秒 1.15 倍，重攻擊起手扛一擊' : '8 秒斬擊 1.2 倍，結束後冷卻 12 秒' };
    if (m.focus) return { name: m.name, input: `${motion} + ${pk}（按住 ${(m.focus / 60).toFixed(1)} 秒）`, cost: '—', damage: '—', note: id === 'luna' || id === 'diego' ? '強化下一次一般版 S1～S5' : CHARS[id].overload ? '強化下一次一般版 S1、S2 或 S3' : '下一招 1.2 倍或免費 EX' };
    if (m.kind === 'super') { const lock = m.lockTo ? moveOf(id, m.lockTo).rush!.damage.reduce((x, y) => x + y, 0) : 0; return { name: m.name, input: `${motion} + ${pk}`, cost: `${m.cost}`, damage: String(sum(id, m.id) + lock), note: m.note || (m.lockTo ? '近距離突進，第一擊命中才進入連打' : '貫穿全場，六段') }; }
    if (m.follow) return { name: m.name.replace(/^[輕中重]/, ''), input: `${motion} + ${pk}`, cost: 'EX 50', damage: `${dmg('L')}／${dmg('M')}／${dmg('H')}／EX ${dmg('EX')}`, note: '命中或被擋後，按腳鍵派生' };
    if (m.branch) return { name: m.name.replace(/^[輕中重]/, ''), input: `${motion} + ${pk}`, cost: 'EX 50', damage: '依分支', note: m.note };
    if (m.run) return { name: m.name, input: `${motion} + ${pk}`, cost: '—', damage: '—', note: '途中可接拳、腳、昇擊、旋風踢' };
    if (m.dash) return { name: m.name, input: `${motion} + ${pk}`, cost: '—', damage: '—', note: m.note };
    if (a.dash) return { name: m.name.replace(/^[輕中重]/, ''), input: `前衝中 ${motion} + ${pk}`, cost: 'EX 50', damage: `${dmg('L')}／${dmg('M')}／${dmg('H')}／EX ${dmg('EX')}`, note: m.note };
    if (m.takeoff) return { name: m.name.replace(/^[輕中重]/, ''), input: `${motion} + ${pk}`, cost: 'EX 50', damage: '依分支', note: `飛行 ${(['L', 'M', 'H', 'EX'] as const).map((v) => (moveOf(id, g[v]!).takeoff!.ticks / 60).toFixed(1)).join('／')} 秒` };
    const all = (x: (q: MoveDef) => number): string => (['L', 'M', 'H', 'EX'] as const).map((v) => `${v === 'EX' ? 'EX ' : ''}${x(moveOf(id, g[v]!))}`).join('／'), plain = m.name.replace(/^[輕中重]/, '');
    if (m.airGrab?.stand) return { name: plain, input: `貼近 ${motion} + ${pk}`, cost: 'EX 50', damage: all((q) => moveOf(id, q.airGrab!.hold).rush!.damage.reduce((x, y) => x + y, 0)), note: m.note };
    if (m.warp) return { name: plain, input: `${motion} + ${pk}`, cost: 'EX 50', damage: all((q) => sum(id, q.warp!.move)), note: '輕假動作、中正面、重背後、EX 夾擊' };
    if (m.stomp) return { name: plain, input: `${motion} + ${pk}`, cost: 'EX 50', damage: all((q) => { let n = 0; for (let x: MoveDef | undefined = q; x; x = x.stomp && moveOf(id, moveOf(id, x.stomp.up).fallTo!)) n += x.hits[0].damage; return n; }), note: '中段，命中再按腳可續踩' };
    if (m.reflect && g.EX && !dmg('M')) return { name: m.name.replace(/^[輕中重]/, ''), input: `${motion} + ${pk}`, cost: 'EX 50', damage: '反射倍率', note: `彈回傷害 ${(['L', 'M', 'H', 'EX'] as const).map((v) => moveOf(id, g[v]!).rate ?? 1).join('／')} 倍` };
    if (!g.EX) return { name: g.H ? m.name.replace(/^[輕中重]/, '') : m.name, input: `${motion} + ${pk}`, cost: '—', damage: dmg('M') ? `${dmg('M')}` : '—', note: m.note };
    if (m.charge) return { name: m.name.replace(/（.*/, ''), input: `${motion} + ${pk}（可按住）`, cost: 'EX 50', damage: `${m.charge.strikes.map((x) => sum(id, x)).join('／')}／EX ${dmg('EX')}`, note: '蓄滿破防，後退可取消；EX 彈牆' };
    return { name: m.name.replace(/^[輕中重]/, ''), input: `${motion} + ${pk}`, cost: 'EX 50', damage: `${dmg('L')}／${dmg('M')}／${dmg('H')}／EX ${dmg('EX')}`, note: m.note || (moveOf(id, g.EX!).armor ? 'EX 起手可硬吃一次普通攻擊' : a.air ? '空中也能使用，每次跳躍一次' : m.projectile ? '強度越高越快；EX 兩段' : moveOf(id, g.EX!).invuln ? '對空；EX 起手無敵' : '') };
  });
  // 雙鍵蓄力沒有方向指令，排在鬥氣之前
  if (w) rows.splice(-1, 0, { name: moveOf(id, w.moves[0]).name.replace(/ Lv.*/, ''), input: `按住 ${w.keys.join('＋')} 後放開`, cost: '—', damage: w.moves.map((m) => sum(id, m)).join('／'), note: `${w.levels.map((n) => (n / 60).toFixed(1).replace('.0', '')).join('／')} 秒為 Lv.1～${w.levels.length}，${w.levels.length} 級擊倒` });
  return rows;
}
export const EX_HINT = 'EX：指令加任兩拳（或任兩腳）同時按，消耗 50 能量；能量不足時不會出招';
/** 方向普通技與蹬牆；沒有這些動作的角色為空 */
export function commandRows(id: CharId): string[] {
  const c = CHARS[id], rows = (c.commands ?? []).map((q) => { const m = moveOf(id, q.move); return `${m.name}：${q.stance === 'air' ? '空中 ' : '站姿 '}${ARROW[q.dirs.includes(2) ? 2 : q.dirs[0]]}＋${q.button}，傷害 ${damage(m)}，${m.note}`; });
  for (const a of c.arts ?? []) {
    const m = a.ground.M ? moveOf(id, a.ground.M) : undefined, k = (x: string): string => `${sum(id, x)}`;
    if (m?.follow) rows.push(`${m.name.slice(1)}派生（第一段命中或被擋後 ${m.follow.ticks} 步內）：LK 下段 ${k(m.follow.moves.LK!)}、MK 中段 ${k(m.follow.moves.MK!)}、HK 挑空 ${k(m.follow.moves.HK!)}`);
    if (m?.branch) rows.push(`${m.name.slice(1)}分支（翻轉後輸入）：腳 ${moveOf(id, m.branch.kick).name} ${k(m.branch.kick)}（上段）、↓＋腳 ${moveOf(id, m.branch.low).name} ${k(`${m.branch.low}_slide`)}（下段）、HP ${moveOf(id, m.branch.grab).name} ${moveOf(id, moveOf(id, m.branch.grab).airGrab!.hold).rush!.damage[0]}（投技）`);
    if (m?.takeoff) { const fly = moveOf(id, m.takeoff.move).fly!, all = (t: Readonly<Record<string, string>>): string => (['L', 'M', 'H'] as const).map((v) => k(t[v])).join('／'); rows.push(`${m.name.slice(1)}中按拳：俯衝斬 ${all(fly.punch)}，中段，越重越平`, `${m.name.slice(1)}中按 ↓＋拳：落刃 ${all(fly.drop)}，擊倒；腳：翻身`); }
    if (m?.run) rows.push(`${m.name}派生：拳 ${k(m.run.strikes.LP)}、LK 煞停、MK 飛膝 ${k(m.run.strikes.MK)}、HK 重踢 ${k(m.run.strikes.HK)}；昇擊拳與旋風踢傷害 1.1 倍`);
  }
  const fuse = Object.values(c.moves).filter((m) => m.projectile === 'cross' && !m.id.endsWith('+'));
  if (fuse.length) rows.push(`${fuse[0].name.slice(1)}：讓音速裂空波穿過自己的真空刃盾，傷害 ${fuse.map((m) => m.hits.reduce((n, h) => n + h.damage, 0)).join('／')}（輕／中／重／EX）`);
  if (c.airThrow) { const m = moveOf(id, c.airThrow); rows.push(`${m.name}：${m.command}，傷害 ${moveOf(id, m.airGrab!.hold).rush!.damage[0]}，${m.note}`); }
  return c.wallJump ? [...rows, c.fall ? '岩壁反跳：貼牆時按 ↖ 或 ↗，朝場內蹬出' : '三角跳躍：跳到場邊時按 ↖ 或 ↗（遠離牆的那側），每次離地一次'] : rows;
}
/** 自己的飛行物還在場上時，提示用的名稱 */
export const shotName = (id: CharId): string => { const a = CHARS[id].arts?.find((x) => x.ground.M && moveOf(id, x.ground.M).projectile); return a ? moveOf(id, a.ground.M!).name.slice(1) : '飛行物'; };
export const superHint = (id: CharId): string => `超必殺：${CHARS[id].supers.map((s, i) => { const m = moveOf(id, s.move); return `${i ? '' : '能量 '}${m.cost} 可用${m.name}`; }).join('，')}${CHARS[id].arts?.some((a) => a.ground.M && moveOf(id, a.ground.M).focus) ? CHARS[id].arts?.some((a) => a.charge) ? '；指令完成前須先按住方向蓄力，左下同時蓄後與下' : CHARS[id].bird ? '；朱羽共鳴不強化 EX 與超必殺，啟動起 12 秒後可再用' : CHARS[id].fall ? '；熔爐爆氣不強化 EX 與超必殺，啟動起 15 秒後可再用' : CHARS[id].surge ? '；怒濤解放只強化斬擊與一般版 S1～S4' : CHARS[id].overload ? '；月影集中只強化一般版，EX 不會消耗' : '；身上有雷氣標記時 EX 免費' : ''}`;
export const comboHint = (id: CharId): string => {
  const c = cancelsOf(id), next = c['5LP'].normals.map((x) => x.slice(1)).join('、');
  if (isSix(id)) return `連段：LP → MP 或 HP、LK → MK；${c['5MP'].normals.length ? `MP → ${c['5MP'].normals.map((x) => x.slice(1)).join(' 或 ')}；命中後都能接特殊技或超必殺` : 'LP、MP、HP、LK、MK 命中後都能接特殊技或超必殺'}`;
  return c['5LP'].specials ? `連段：站姿 LP → ${next}；站姿 LP、LK、HP → 必殺或超必殺（命中後才能接）` : `連段：站姿 LP → ${next} → 必殺或超必殺（命中後才能接）`;
};
