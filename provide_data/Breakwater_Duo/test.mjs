import {skills,launch,advance} from './waves.mjs'
import assert from 'node:assert/strict'
let count=0
for(let [id,m] of Object.entries(skills))for(let d of [-1,1])for(let mode of ['close','hit','block','jump','far','invincible','owner','chip','edge']){
 let x=600+d*(mode==='close'?38:mode==='far'?620:mode==='edge'?m.offset+m.reach+m.r-1:410)
 let b={x:x-(d<0?6:0),y:mode==='jump'?-50:90,w:6,h:140}
 let foe={id:mode==='owner'?1:2,hp:mode==='chip'?1:1000,blocking:['block','chip'].includes(mode),invulnerable:mode==='invincible',boxes:[b,b]}
 let shot=launch(id,1,600,230,d),events=[]
 for(let i=0;i<150;i++){let r=advance(shot,foe,-100,1300);shot=r.shot;if(r.event){events.push(r.event.damage);assert.equal(Math.sign(r.event.push),d)}}
 assert.equal(shot,null)
 assert.deepEqual(events,['hit','close','edge'].includes(mode)?[m.damage]:mode==='block'?[m.chip]:mode==='chip'?[0]:[])
 count++
}
console.log(count,'passed')
