// 60 Hz. x is the foot pivot. Bounds already include character margins.
export const rules=Object.freeze({reach:76,startup:5,tech:8,flight:19,damage:120,recovery:19,down:27,wake:12,protection:6})
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x))

export function begin(a,b,back=false,left=55,right=425){
 if(!a.grounded||a.busy||a.hp<=0||b.hp<=0||a.id===b.id||right-left<rules.reach)return null
 return {owner:a.id,target:b.id,back,dir:Math.sign(b.x-a.x)||a.facing||1,left,right,phase:'start',t:0,buffer:false}
}
function pair(x,dir,gap,l,r){
 let a=clamp(x,dir>0?l:l+gap,dir>0?r-gap:r)
 return [a,a+gap*dir]
}
// Call once per unpaused tick. Apply returned overrides only to listed actors.
// Events are one-shot. Input flags are edges, not held levels.
export function step(s,a,b,{tech=false,interrupt=false,abort=false}={}){
 if(!s||s.phase==='end')return {done:true}
 const R=rules,d=s.dir,f=s.back?-d:d,L=s.left,H=s.right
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
 return {phase:'miss',a:actor(a.x,d,s.t++<5?'punch-extend':s.t<13?'punch-return':'mid-11')}
 }
 if(s.phase==='hold'){
 if(s.t>=R.tech)enter('flight')
 else if(tech||s.buffer){enter('escape');out.event='tech';[s.u,s.v]=pair(s.x-d*30,d,134,L,H);s.x=a.x;s.y=b.x}
 else{
 let [x,y]=pair(s.x,d,67,L,H)
 out.a=actor(x,d,s.t<4?'punch-extend':'mid-10')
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
 if(!s.t)[s.u,s.v]=pair(s.x,f,Math.max(67,Math.min(s.back?131:165,f>0?H-s.x:s.x-L)),L,H)
 if(s.t>=R.flight){enter('down');out.event='slam';out.damage=R.damage;out.at=s.v}
 else{
 let p=(s.t+1)/R.flight,q=p*p*(3-2*p)
 out.a=actor(s.x+(s.u-s.x)*q,p<.42?d:f,p<.25?'crouch':p<.54?'mid-09':p<.79?'punch-extend':'punch-return')
 out.b=actor(s.y+(s.v-s.y)*q,p<.47?-d:-f,p<.2?'recoil':p<.4?'mid-07':p<.85?'fall':'mid-08',4*p*(1-p)*(s.back?88:60))
 }
 }
 if(s.phase==='down'){
 let u=s.t-R.down
 if(u>=R.wake||b.hp<=0&&s.t>0)return end()
 if(s.t<11)out.a=actor(s.u,f,s.t<5?'landing':'mid-11')
 out.b=actor(s.v,-f,u<0?'down':u<3?'mid-05':u<8?'crouch':'mid-04')
 if(u===R.wake-1)out.protection=R.protection
 }
 out.phase=s.phase;s.t++
 return out
}
