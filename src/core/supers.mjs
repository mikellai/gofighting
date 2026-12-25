// 取自 Breakwater_Supers 素材包；renderFX／impact 的繪圖改在 src/render/supers.ts 以 WebGL 重做。
// 調整：REX 拳壓上緣 133→92、VICTOR 岩柱判定高 68+16k→68+8k，否則本作的跳躍高度無法跳過；畫面大小不變。
// 60 Hz. t excludes dramatic pause and hitstop. Local +X faces opponent.
export const moves={
 rex:{name:'蒼雷・破音拳',color:'#38caff',start:11,range:455,beats:[0],power:[340],target:394},
 rin:{name:'滄龍・迴天舞',color:'#24f5db',start:9,range:232,beats:[0,6,12,18],power:[45,50,65,150],target:196},
 diego:{name:'焚天・鳳凰膝',color:'#ff8533',start:11,range:207,beats:[0,7],power:[100,230],target:186},
 luna:{name:'星蝕・三日月',color:'#f38aff',start:10,range:370,beats:[0,8,16],power:[70,85,155],target:314},
 victor:{name:'斷層・翡翠崩城',color:'#b6ff42',start:19,range:490,beats:[0,6,12,18],power:[350],target:422}
}
export function cast(id,owner,x,y,dir=1){
 if(!moves[id]||Math.abs(dir)!==1)throw Error('invalid cast')
 return {id,owner,x,y,dir,seen:new Set(),contact:null}
}
export function boxes(s,t){
 const m=moves[s.id],a=t-m.start,out=[]
 if(a<0)return out
 function add(i,l,r,top,bottom){out.push({i,x:s.x+(s.dir===1?l:-r),y:s.y-top,w:r-l,h:top-bottom})}
 if(s.id==='rex'&&a<=17)add(0,a?25+a*22:0,Math.min(455,86+a*22),92,53)
 else if(s.id==='victor'){let k=Math.floor(a/6);if(k<4&&a%6<4)add(0,k*120,130+k*120,68+k*8,0)}
 else if(s.id==='luna')m.beats.forEach((b,i)=>{let u=a-b;if(u>=0&&u<=10)add(i,u*30,Math.min(370,94+u*30),[158,200,127][i],[61,88,14][i])})
 else if(s.id==='rin'&&a<21&&a%6<3)add(Math.floor(a/6),0,232,186,30)
 else if(s.id==='diego'&&a<11&&a%7<4)add(Math.floor(a/7),0,207,a<7?145:234,a<7?25:93)
 return out
}
export function step(s,t,enemy){
 if(!enemy||enemy.id===s.owner||enemy.invulnerable||enemy.hp<=0)return
 for(let b of boxes(s,t)){
 if(s.seen.has(b.i)||!enemy.boxes.some(h=>h.x<b.x+b.w&&h.x+h.w>b.x&&h.y<b.y+b.h&&h.y+h.h>b.y))continue
 s.seen.add(b.i)
 const p=moves[s.id].power,block=enemy.blocking,last=b.i===p.length-1
 const event={tick:t,type:block?'block':'hit',target:enemy.id,owner:s.owner,index:b.i,damage:block?Math.min(enemy.hp-1,Math.round(p[b.i]/10)):p[b.i],push:s.dir*(last?(block?9:32):0),stun:last?(block?15:32):12,stop:last?7:2}
 s.contact=event;return event
 }
}
