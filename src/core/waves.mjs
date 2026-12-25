// BREAKWATER • REX special1、RIN special2（素材包 Breakwater_Duo 的 waves.mjs）。60 Hz，y 向下。
// 與素材包不同之處：
//  height／offset 依本作人物的實際大小換算（素材包以 0.375 倍作畫，本作為 1/2.86），對準拳面與掌心。
//  RIN 的 drop：水輪全程維持掌心高度水平飛行，只有判定中心低 drop（與天轟波相同做法）。判定若也在掌心高度，本作的跳躍（約 65）無法越過。
//  畫面演出（原 drawWave、burst）改由 src/render/waves.ts 以 WebGL 繪製。
export const skills=Object.freeze({
 rex:Object.freeze({name:'破浪拳・蒼雷穿波',command:'236+LP',release:9,duration:31,speed:8,reach:480,r:13,height:73,offset:75,drop:0,damage:85,chip:8}),
 rin:Object.freeze({name:'回風架・碧潮輪',command:'214+LP',release:3,duration:35,speed:4.5,reach:510,r:24,height:97,offset:62,drop:37,damage:75,chip:7})
})
export function launch(id,owner,x,feetY,dir){
 const skill=skills[id]
 if(dir!==1&&dir!==-1)throw Error('dir must be 1 or -1')
 return {id,owner,x:x+dir*skill.offset,y:feetY-skill.height,dir,age:0,travel:0,origin:x+dir*18}
}
// boxes are world-space hurtboxes {x,y,w,h}. A null shot means consumed.
export function advance(shot,enemy,minX=0,maxX=768){
 if(!shot)return {shot:null}
 const s=shot,skill=skills[s.id],r=skill.r,cy=s.y+skill.drop,dist=Math.min(skill.speed,skill.reach-s.travel)
 const from=s.age===0?s.origin:s.x,to=s.x+s.dir*dist
 let first=Infinity
 if(enemy&&enemy.id!==s.owner&&!enemy.invulnerable&&enemy.hp>0){
 for(const b of enemy.boxes){
 const dy=Math.max(0,b.y-cy,cy-b.y-b.h)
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
