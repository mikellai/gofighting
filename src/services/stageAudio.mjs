// BREAKWATER | use one instance per game. Pass a dedicated AudioContext or let us create one.
export const ids=['harbor','arena1','arena2','arena3','arena4','arena5']
export function stageAudio({base=new URL('./',import.meta.url),context,output,onError=console.warn}={}){
 const ctx=context||new AudioContext(), dest=output||ctx.destination
 const bus=v=>{const g=ctx.createGain();g.gain.value=v;g.connect(dest);return g}
 const music=bus(.62), ambience=bus(.46), cache=new Map()
 let serial=0,current=null,paused=false,prev=0,fx=true
 const live=new Set(),bursts=new Set()
 function load(path){
  if(!cache.has(path))cache.set(path,fetch(new URL(path,base)).then(r=>{
   if(!r.ok)throw Error(path+' '+r.status)
   return r.arrayBuffer()
  }).then(b=>ctx.decodeAudioData(b)).catch(e=>{cache.delete(path);onError(e);return null}))
  return cache.get(path)
 }
 function volume(m,a){for(const [node,v] of [[music,m],[ambience,a]])if(Number.isFinite(v))node.gain.setTargetAtTime(Math.min(1,Math.max(0,v)),ctx.currentTime,.025)}
 function fade(g,value,duration){
  const p=g.gain,t=ctx.currentTime,v=p.value
  p.cancelScheduledValues(t);p.setValueAtTime(v,t);p.linearRampToValueAtTime(value,t+duration)
 }
 function play(s,delay=.55){
  s.start=ctx.currentTime;s.nodes=[]
  for(const [i,b] of s.buffers.slice(0,2).entries()){
   if(!b)continue
   const n=ctx.createBufferSource(),g=ctx.createGain()
   n.buffer=b;n.loop=true;g.gain.value=0;n.connect(g);g.connect(i?ambience:music)
   n.start(s.start,s.offset%b.duration);fade(g,1,delay);s.nodes.push([n,g]);live.add(n)
   n.onended=()=>{live.delete(n);n.disconnect();g.disconnect()}
  }
 }
 function halt(d){
  for(const n of bursts)n.stop()
  bursts.clear()
  if(!current?.nodes?.length)return
  current.offset+=ctx.currentTime-current.start
  for(const [n,g] of current.nodes){fade(g,0,d);n.stop(ctx.currentTime+d)}
  current.nodes=[]
 }
 async function change(id){
  if(!ids.includes(id))throw Error('Unknown stage '+id)
  const k=++serial
  if(current?.id===id)return
  const paths=['music/'+id+'.mp3','ambience/'+id+'.mp3']
  if(id==='arena4')paths.push('events/burst.mp3')
  const buffers=await Promise.all(paths.map(load))
  if(k!==serial)return
  halt(.55);current={id,buffers,offset:0};prev=0
  if(!paused)play(current)
  for(const p of cache.keys())if(!paths.includes(p))cache.delete(p)
 }
 function tick(t,showFireworks=true){
  const old=prev;prev=t;fx=showFireworks
  if(!fx||paused||current?.id!=='arena4'||!current.buffers[2]||t<=old||t-old>.3)return
  const cycle=x=>Math.floor((x-.96)/1.68)
  if(cycle(t)===cycle(old))return
  const n=ctx.createBufferSource();n.buffer=current.buffers[2]
  n.playbackRate.value=[.96,1.04,1,.92,1.08][cycle(t)%5];n.connect(ambience)
  bursts.add(n);n.onended=()=>{bursts.delete(n);n.disconnect()};n.start()
 }
 function pause(){if(!paused){paused=true;halt(.035)}}
 function resume(){if(paused){paused=false;if(current)play(current,.1)}return ctx.resume()}
 function stop(){serial++;halt(.25);current=null;cache.clear();prev=0}
 function dispose(){stop();for(const n of live)n.stop();music.disconnect();ambience.disconnect();if(!context)return ctx.close()}
 return {unlock:()=>ctx.resume(),change,volume,tick,pause,resume,stop,dispose}
}
