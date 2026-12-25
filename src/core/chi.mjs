// GoFighting • KENJI special1. Logical units, 60 ticks/s, Y increases downwards.
// 原始值 r:13、height:92 在本作的跳躍高度（約 67）下無法跳過，故調低球心並縮小核心。
export const skill = Object.freeze({name:'赤雷氣功波',command:'236+LP',release:8,duration:29,speed:5.5,reach:460,r:10,height:88,offset:66,damage:90,chip:9})
export const anchor=[.65,.62,.60,.52,.50,.48]
export function launch(owner,x,feetY,dir){
 if(dir!==1&&dir!==-1)throw Error('dir must be 1 or -1')
 return {owner,x:x+dir*skill.offset,y:feetY-skill.height,dir,age:0,travel:0,origin:x+dir*18}
}
// boxes are world-space hurtboxes {x,y,w,h}. A null shot means consumed.
export function advance(shot,enemy,minX=0,maxX=768){
 if(!shot)return {shot:null}
 const s=shot,r=skill.r,dist=Math.min(skill.speed,skill.reach-s.travel)
 const from=s.age===0?s.origin:s.x,to=s.x+s.dir*dist
 let first=Infinity
 if(enemy&&enemy.id!==s.owner&&!enemy.invulnerable){
 for(const b of enemy.boxes){
 const dy=Math.max(0,b.y-s.y,s.y-b.y-b.h)
 if(dy>r)continue
 const dx=Math.sqrt(r*r-dy*dy)
 const lo=s.dir===1?b.x-dx-from:from-(b.x+b.w+dx)
 const hi=s.dir===1?b.x+b.w+dx-from:from-b.x+dx
 if(hi>=0&&lo<=Math.abs(to-from))first=Math.min(first,Math.max(0,lo))
 }}
 if(isFinite(first)){
 const blocked=!!enemy.blocking
 return {shot:null,event:{type:blocked?'block':'hit',owner:s.owner,target:enemy.id,x:from+s.dir*first,y:s.y,damage:blocked?Math.max(0,Math.min(skill.chip,enemy.hp-1)):skill.damage,stun:blocked?12:20,push:s.dir*(blocked?6:12)}}
 }
 if(to<minX-r||to>maxX+r||s.travel+dist>=skill.reach)return {shot:null}
 return {shot:{...s,x:to,age:s.age+1,travel:s.travel+dist}}
}
