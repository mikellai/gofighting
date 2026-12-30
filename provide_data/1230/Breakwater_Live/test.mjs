import {stages,createRotation} from './stages.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
for(const s of stages)assert.ok(fs.existsSync(new URL(s.file,import.meta.url)))
for(const rand of [Math.random,()=>0,()=>0.999999]){
 const r=createRotation(rand)
 let last,seen=new Set()
 for(let i=0;i<6000;i++){
  const s=r.start(i)
  assert.equal(s,r.start(i));assert.equal(s,r.current())
  assert.notEqual(last,s);seen.add(s.id);last=s
  if(i%6===5){assert.equal(seen.size,6);seen.clear()}
 }
}
console.log('18000 matches OK')
