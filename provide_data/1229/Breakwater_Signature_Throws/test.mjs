import assert from 'node:assert/strict'
import {step,begin} from './grapple.mjs'
let count=0
for(let character of ['rex','rin','luna','victor','diego','kenji'])for(let d of [-1,1])for(let back of [true,false])for(let mode of ['normal','corner','far','jump','down','stunned','throwImmune','invulnerable','locked','interrupt','abort','first','last','late','buffer']){
 const start=mode==='corner'?358:205
 let a={character,x:d===1?start:480-start,hp:1000,id:1,grounded:true},b={...a,id:2,x:a.x+d*(mode==='far'?77:67),blocking:true}
 b[mode]=true;if(mode==='jump')b.grounded=false
 let s=begin(a,b,back),damage=0,techs=0,done=false
 for(let i=0;i<100;i++){
 let r=step(s,a,b,{tech:i===({first:5,last:12,late:13,buffer:3})[mode],interrupt:mode==='interrupt'&&i===4,abort:mode==='abort'&&i===9})
 if(r.done){done=true;break}
 if(r.a)Object.assign(a,r.a);if(r.b)Object.assign(b,r.b)
 for(let p of [a,b])assert.ok(p.x>=55&&p.x<=425)
 if(r.event==='tech')techs++
 damage+=r.damage||0
 }
 assert.ok(done);assert.equal(techs,+['first','last','buffer'].includes(mode))
 assert.equal(damage,['normal','corner','late'].includes(mode)?120:0)
 if(damage)assert.equal(Math.sign(b.x-a.x),back?-d:d)
 count++
}
console.log(count,'assertion scenarios passed')
