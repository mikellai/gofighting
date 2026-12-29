// Public sampler for both raw PNG and WebP atlas clients. 1 tick = 1/60 second.
export function sample(d,action,elapsed){
 const m=d.clips[action]
 if(!m)throw new RangeError(action)
 let n=Math.max(0,Math.floor(elapsed)),t=m.loop?n%m.duration:Math.min(m.duration-1,n)
 const cell=m.frames.filter(f=>f.at<=t).at(-1)
 let lift=0
 if(m.air){let [start,end,h]=m.air,p=Math.min(1,Math.max(0,(t-start)/(end-start)));lift=4*p*(1-p)*h}
 let done=!m.loop&&n>=m.duration
 return {t,done,cell,frame:d.frames[cell.key],lift,active:done?[]:m.events.filter(e=>e.at<=t&&t<e.at+e.ticks)}
}
// Fetch once per fixed simulation step. Never apply damage directly from the visual sampler.
export function eventsAt(d,action,t){return d.clips[action].events.filter(e=>e.at===t)}
export function paint(c,image,frame,x,feetY,dir=1,lift=0,atlas=true){
 const f=frame
 c.save();c.translate(x,feetY-lift);c.scale(dir*f.scale,f.scale)
 if(atlas)c.drawImage(image,f.x,f.y,f.w,f.h,-f.pivotX,-f.pivotY,f.w,f.h)
 else c.drawImage(image,-f.pivotX,-f.pivotY,f.w,f.h)
 c.restore()
}
// Local positions relative to attacker. Input t is the successful paired animation tick.
// Locks, tech, whiff, stage clamps and HP remain in the game state machine.
export function throwPose(m,t){
 let {peak,dist,grip,flight,swap}=m.pair,dir=swap?-1:1,p=Math.max(0,Math.min(1,(t-13)/flight))
 let slide=p*p*(3-2*p),height=4*p*(1-p)*peak
 if(peak>130){height=peak*Math.min(1,p/.39,(1-p)/.32);slide=p<.4?-grip/(dist-grip)*p/.4:p<.67?-grip/(dist-grip):1-(1-p)/.33*dist/(dist-grip)}
 let front=grip+slide*(dist-grip)
 let x=swap?(p<.5?grip*(1-2*p):-(p-.5)*2*dist):front
 let key=t<5?'guard':p===0?'hurt':p<.27?'hurt':peak>130&&p>.35?'down':p<.84?'tumble':'down'
 return {x,lift:height,key,face:swap&&p>.46?1:-1,attackerFacing:swap&&p>.46?-1:1,landed:p>=1}
}
// FX artwork uses image map keyed by fighter id, hit, guard, dust. x,y are world pivot, feet.
export function paintEffects(c,fx,d,action,t,x,y,dir=1){
 const m=d.clips[action],id=d.id
 c.save();c.translate(x,y);c.scale(dir,1)
 function sprite(key,dx,dy,size,rot=0,alpha=1){
 let im=fx[key];if(!im)return
 let h=size*im.height/im.width
 c.save();c.globalAlpha=Math.max(0,Math.min(1,alpha));c.translate(dx,dy);c.rotate(rot);c.drawImage(im,-size/2,-h/2,size,h);c.restore()}
 if(action==='super'&&t<15){
 c.save();c.globalAlpha=.6;c.strokeStyle=d.color;c.lineWidth=1.4
 for(let i=0;i<3;i++){c.beginPath();c.ellipse(0,-72,90-t*2,33,t*.11+i*2,0,6.284);c.stroke()}
 c.restore()}
 for(let e of m.events){
 let u=t-e.at;if(u<0||e.kind==='grab')continue
 let k=e.kind,z=k==='ultimate',len=z?17:['fan','shockwave'].includes(k)?28:11
 if(u>=len)continue
 let q=u/len,opacity=Math.min(1,2-2*q),r=e.reach||65
 if(k==='guard'||k==='reflect'||k==='parry'){sprite('guard',43,-84,63+q*48,0,opacity);continue}
 if(k==='dust'||k==='slam'){sprite('dust',m.pair?throwPose(m,t).x:0,-12,64+98*q,0,opacity);continue}
 if(k==='hit'){sprite('hit',20,-83,65+q*42,0,opacity);continue}
 if(k==='fan'){sprite(id,44+u*6,-87,56,u*.29,opacity);continue}
 if(k==='shockwave'){sprite(id,45+u*5,-23,77,0,opacity);continue}
 let s=(z?177:action==='light'?73:105)*(.8+.31*Math.sin(q*Math.PI))
 let dx=r*(z?.57:.66),dy=e.level==='high'?-127:e.level==='low'?-28:-84
 if(id==='ganzo')dy=-s*.41
 if(id==='nagi'){s*=1.38;dy=-80}
 let rot=id==='nagi'?-.09:id==='ganzo'?0:id==='nera'?.1:(q-.4)*2
 if(k==='antiAir'){dy=-115-q*35;if(id==='nagi')rot=-.95}
 sprite(id,dx,dy,s,rot,opacity)
 if(z){c.save();c.fillStyle=d.color;c.globalAlpha=opacity
 for(let j=0;j<28;j++){let a=j*2.4,h=q*(56+j%7*14);c.fillRect(dx+Math.cos(a)*h,dy+Math.sin(a)*h,1+j%6,1.7)}
 c.restore()}
 }
 c.restore()
}
