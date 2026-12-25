// GoFighting • KENJI super. Logical units, 60 ticks/s, Y increases downwards.
// r 是畫面上的球半徑，只用於離場判斷；判定另用較小的橢圓 rx×ry，中心比球心低 drop。
// 原本以 r:73 的圓判定，在本作的跳躍高度（約 67）下無法跳過。畫面演出（原 novaFX）改由 src/render/nova.ts 以 WebGL 繪製。
export const skill = Object.freeze({name:'赤雷・天轟波',command:'236236+HP',release:16,duration:44,speed:10,reach:900,r:73,rx:60,ry:40,drop:40,height:94,offset:91,damage:320,chip:32})
export function launch(owner,x,feetY,dir){
 if(dir!==1&&dir!==-1)throw Error('dir must be 1 or -1')
 return {owner,x:x+dir*skill.offset,y:feetY-skill.height,dir,age:0,travel:0,origin:x+dir*18}
}
// boxes are world-space hurtboxes {x,y,w,h}. A null shot means consumed.
export function advance(shot,enemy,minX=0,maxX=768){
 if(!shot)return {shot:null}
 const s=shot,r=skill.r,rx=skill.rx,ry=skill.ry,cy=s.y+skill.drop,dist=Math.min(skill.speed,skill.reach-s.travel)
 const from=s.age===0?s.origin:s.x,to=s.x+s.dir*dist
 let first=Infinity
 if(enemy&&enemy.id!==s.owner&&!enemy.invulnerable){
 for(const b of enemy.boxes){
 const dy=Math.max(0,b.y-cy,cy-b.y-b.h)
 if(dy>ry)continue
 const dx=rx*Math.sqrt(1-dy*dy/(ry*ry))
 const lo=s.dir===1?b.x-dx-from:from-(b.x+b.w+dx)
 const hi=s.dir===1?b.x+b.w+dx-from:from-b.x+dx
 if(hi>=0&&lo<=Math.abs(to-from))first=Math.min(first,Math.max(0,lo))
 }}
 if(isFinite(first)){
 const blocked=!!enemy.blocking
 return {shot:null,event:{type:blocked?'block':'hit',owner:s.owner,target:enemy.id,x:from+s.dir*first,y:s.y,damage:blocked?Math.max(0,Math.min(skill.chip,enemy.hp-1)):skill.damage,stun:blocked?20:38,push:s.dir*(blocked?14:36)}}
 }
 if(to<minX-r||to>maxX+r||s.travel+dist>=skill.reach)return {shot:null}
 return {shot:{...s,x:to,age:s.age+1,travel:s.travel+dist}}
}
