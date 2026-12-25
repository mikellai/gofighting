import assert from 'node:assert/strict'
import {launch,advance} from './chi.mjs'
function run(x,dir=1,extra={},y=85){
 let s=launch('P1',dir===1?92:388,230,dir),hits=[]
 for(let i=0;i<100;i++){let r=advance(s,{id:'P2',hp:1000,boxes:[{x,y,w:30,h:145}],...extra},0,480);s=r.shot;if(r.event)hits.push(r.event)}
 assert(!s);assert(hits.length<=1);return hits[0]
}
assert.equal(run(370).damage,90)
assert.equal(run(370,1,{blocking:true}).damage,9)
assert.equal(run(370,1,{blocking:true,hp:4}).damage,3)
assert.equal(run(370,1,{},-28),undefined)
assert.equal(run(370,1,{invulnerable:true}),undefined)
assert.equal(run(370,1,{id:'P1'}),undefined)
assert.equal(run(120).type,'hit')
assert.equal(run(55,-1).push,-12)
console.log('8 checks passed')
