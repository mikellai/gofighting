import {moves,cast,step} from './supers.mjs'
import assert from 'node:assert/strict'
let n=0
for(const [id,m] of Object.entries(moves))for(let dir of [-1,1])for(let mode of ['hit','block','invulnerable','self','far','chip']){
 let s=cast(id,1,500,300,dir),enemy={id:mode==='self'?1:2,hp:mode==='chip'?1:1000,blocking:['block','chip'].includes(mode),invulnerable:mode==='invulnerable',boxes:[{x:500+dir*(mode==='far'?700:m.target)-18,y:158,w:36,h:142}]},events=[]
 for(let t=0;t<=75;t++)for(let j=0;j<2;j++){let e=step(s,t,enemy);if(e){events.push(e.damage);enemy.hp-=e.damage;assert.ok(e.push*dir>=0)}}
 assert.deepEqual(events,mode==='hit'?m.power:mode==='block'?m.power.map(p=>Math.round(p/10)):mode==='chip'?m.power.map(()=>0):[])
 n++
}
console.log(n,'passed')
