import {sample,throwPose,eventsAt} from './motion.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const read=f=>JSON.parse(fs.readFileSync(f,'utf8')),roster=read('roster.json')
let ticks=0,total=0,count=0
for(const r of roster){
 const d=read(r.motion),path=r.id+'/',used=new Set()
 assert.ok(fs.existsSync(r.file));assert.ok(fs.existsSync('fx/'+r.id+'.png'))
 const pages=d.pages.map(p=>{assert.ok(fs.existsSync(path+p.file));return read(path+p.hash)})
 for(const [key,f] of Object.entries(d.frames)){
 assert.ok(fs.existsSync(path+f.file));let p=pages[f.page];assert.ok(p.meta.size.w<=2048&&p.meta.size.h<=2048)
 assert.deepEqual(p.frames[key].frame,{x:f.x,y:f.y,w:f.w,h:f.h})
 assert.ok(f.x>=0&&f.y>=0&&f.x+f.w<=p.meta.size.w&&f.y+f.h<=p.meta.size.h)
 assert.ok(f.pivotX>=0&&f.pivotX<f.w&&f.pivotY<f.h&&f.scale>0);total++
 }
 for(let [k,m] of Object.entries(d.clips)){
 count++
 assert.equal(m.frames.reduce((a,f)=>a+f.ticks,0),m.duration)
 let events=[]
 for(let t=0;t<m.duration;t++){
 let v=sample(d,k,t);assert.ok(v.frame&&Number.isFinite(v.lift));used.add(v.cell.key);ticks++
 events.push(...eventsAt(d,k,t))
 if(m.pair){let z=throwPose(m,t);assert.ok(d.frames[z.key]&&Number.isFinite(z.x)&&z.lift>=0);if(t===m.events[1].at)assert.ok(z.landed&&z.lift===0)}
 }
 assert.equal(events.length,m.events.length)
 assert.equal(sample(d,k,m.duration).done,!m.loop)
 }
 assert.equal(used.size,Object.keys(d.frames).length)
 assert.equal(d.clips.heavy.events[0].at,r.heavy.startup)
 assert.equal(d.clips.heavy.duration,r.heavy.startup+r.heavy.recovery+5)
}
console.log({characters:roster.length,frames:total,clips:count,ticks})
