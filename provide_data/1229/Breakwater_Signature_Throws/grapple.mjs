// [clip tick, attack cel, attack lift, victim pose, victim forward distance, victim lift]
// Forward distance 'end' is resolved against arena boundaries.
export const throws={
 rex:{name:'雷霆過肩摔',reach:157,grip:57,track:[
 [0,1,0,'recoil',53,0],[5,2,0,'mid-07',29,9],[10,3,0,'fall',-10,57],[14,3,0,'mid-08',-15,107],[17,4,0,'mid-08',28,122],[22,4,0,'mid-08',105,76],[26,5,0,'down','end',23],[28,5,0,'down','end',0]]},
 rin:{name:'流水合氣摔',reach:165,grip:54,track:[
 [0,1,0,'recoil',54,0],[5,2,0,'mid-07',32,6],[10,2,0,'fall',5,37],[15,3,0,'fall',33,70],[19,3,0,'mid-08',70,89],[23,4,0,'mid-08',112,56],[28,5,0,'down','end',15],[30,5,0,'down','end',0]]},
 diego:{name:'炎獄鎖頸摔',reach:125,grip:57,track:[
 [0,1,0,'recoil',54,0],[5,2,0,'recoil',47,0],[10,3,0,'mid-07',48,9],[14,3,0,'mid-07',54,16],[17,4,0,'fall',69,32],[21,4,0,'mid-08',97,35],[24,5,0,'down','end',10],[26,5,0,'down','end',0]]},
 luna:{name:'星月剪刀摔',reach:149,grip:54,track:[
 [0,1,15,'recoil',61,0],[5,2,48,'recoil',58,0],[11,3,62,'mid-07',54,6],[16,3,47,'fall',56,35],[20,4,5,'mid-08',74,66],[25,4,0,'mid-08',109,50],[29,5,0,'down','end',17],[31,5,0,'down','end',0]]},
 victor:{name:'大地爆裂摔',reach:118,grip:62,track:[
 [0,1,0,'mid-07',56,0],[6,2,0,'mid-08',39,60],[12,3,0,'down',2,154],[19,3,0,'down',2,154],[22,4,0,'down',39,143],[26,4,0,'down',84,97],[30,5,0,'down','end',28],[32,5,0,'down','end',0]]},
 kenji:{name:'震岳一本背負投',reach:132,grip:58,track:[
 [0,1,0,'recoil',52,0],[4,2,0,'mid-07',25,2],[9,3,0,'fall',0,40],[13,3,0,'mid-08',-3,89],[16,4,0,'mid-08',33,102],[20,4,0,'mid-08',86,72],[24,5,0,'down','end',15],[26,5,0,'down','end',0]]}
}
// 60 Hz. x is the foot pivot. Bounds already include character margins.
export const rules=Object.freeze({reach:76,startup:5,tech:8,damage:120,recovery:19,down:27,wake:12,protection:6})
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x))

export function begin(a,b,back=false,left=55,right=425){
 if(!a.grounded||a.busy||a.hp<=0||b.hp<=0||a.id===b.id||right-left<rules.reach)return null
 return {fighter:a.character??'rex',owner:a.id,target:b.id,back,dir:Math.sign(b.x-a.x)||a.facing||1,left,right,phase:'start',t:0,buffer:false}
}
function pair(x,dir,gap,l,r){
 let a=clamp(x,dir>0?l:l+gap,dir>0?r-gap:r)
 return [a,a+gap*dir]
}
// Call once per unpaused tick. Apply returned overrides only to listed actors.
// Events are one-shot. Input flags are edges, not held levels.
export function step(s,a,b,{tech=false,interrupt=false,abort=false}={}){
 if(!s||s.phase==='end')return {done:true}
 const m=throws[s.fighter],R=rules,d=s.dir,f=s.back?-d:d,L=s.left,H=s.right
 const out={}
 const actor=(x,face,frame,lift=0)=>({x,face,frame,lift})
 const enter=p=>{s.phase=p;s.t=0}
 const end=()=>{enter('end');return {done:true}}
 if(abort||a.id!==s.owner||b.id!==s.target)return end()
 if(s.phase==='start'){
 if(interrupt||!a.grounded||a.hp<=0||b.hp<=0)return end()
 if(tech&&s.t>=R.startup-2)s.buffer=true
 if(s.t<R.startup)return {a:actor(a.x,d,s.t++<3?'punch-load':'mid-09'),phase:'start'}
 let dx=(b.x-a.x)*d
 if(dx<0||dx>R.reach||!b.grounded||b.invulnerable||b.throwImmune||b.stunned||b.down||b.locked)enter('miss')
 else{
 s.x=a.x;s.y=b.x;enter('hold');out.event='grab'
 }
 }
 if(s.phase==='miss'){
 if(s.t>=R.recovery)return end()
 return {phase:'miss',a:actor(a.x,d,s.t++<5?'throw-0':s.t<13?'punch-return':'mid-11')}
 }
 if(s.phase==='hold'){
 if(s.t>=R.tech)enter('flight')
 else if(tech||s.buffer){enter('escape');out.event='tech';[s.u,s.v]=pair(s.x-d*30,d,Math.min(134,H-L),L,H);s.x=a.x;s.y=b.x}
 else{
 let [x,y]=pair(s.x,d,m.grip,L,H)
 out.a=actor(x,d,'throw-0')
 out.b=actor(y,-d,'recoil')
 s.x=x;s.y=y
 }
 }
 if(s.phase==='escape'){
 if(s.t>=14)return end()
 let p=1-(1-(s.t+1)/14)**3
 out.a=actor(s.x+(s.u-s.x)*p,d,'block');out.b=actor(s.y+(s.v-s.y)*p,-d,'block')
 }
 if(s.phase==='flight'){
 const keys=m.track
 if(!s.t)[s.u,s.v]=pair(s.x,f,Math.max(67,Math.min(m.reach,f>0?H-s.x:s.x-L)),L,H)
 if(s.t>=keys.at(-1)[0]){enter('down');out.event='slam';out.damage=R.damage;out.at=s.v}
 else{
 let i=keys.findIndex(k=>k[0]>s.t),k=keys[i-1],next=keys[i]
 let p=(s.t-k[0])/(next[0]-k[0]),mix=(a,b)=>a+(b-a)*p
 const point=j=>{let v=keys[j][4];if(v==='end')return s.v
 let blend=s.back?clamp((keys[j][0]-4)/12,0,1):0
 return clamp(s.x+d*v*(1-2*blend),L,H)}
 out.a=actor(mix(s.x,s.u,s.t/keys.at(-1)[0]),s.t<11?d:f,'throw-'+k[1],mix(k[2],next[2]))
 out.b=actor(mix(point(i-1),point(i)),s.t<11?-d:-f,k[3],mix(k[5],next[5]))
 }
 }
 if(s.phase==='down'){
 let u=s.t-R.down
 if(u>=R.wake||b.hp<=0&&s.t>0)return end()
 if(s.t<11)out.a=actor(s.u,f,s.t<8?'throw-5':'mid-11')
 out.b=actor(s.v,-f,u<0?'down':u<3?'mid-05':u<8?'crouch':'mid-04')
 if(u===R.wake-1)out.protection=R.protection
 }
 out.phase=s.phase;s.t++
 return out
}
