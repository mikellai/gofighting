// GoFighting • 六人專屬摔技（素材包 Breakwater_Signature_Throws 提供）。與原檔的差異：
// 1. 抓住後以 PULL 步把間距漸進拉到 grip，原檔一步到位，守方會瞬間移動。
// 2. 守方位置以攻方「目前」位置為準；原檔用抓取時的位置，牆角攻方被推開時會脫手。
// 3. 軌跡依遊戲內的角色大小重新對位，避免手部抓空；release 為放手的步數。
// 4. 牆角落地的最小間距由 67 加大到 SPACE，落點離牆至少 INSET，攻方會順勢退開。
// 5. turn 為背摔換邊的 [開始, 結束, 轉身] 步數；原檔六人共用，DIEGO 膝撞與 LUNA 剪刀腿會打在錯邊。
// [clip tick, attack cel, attack lift, victim pose, victim forward distance, victim lift]
// Forward distance 'end' is resolved against arena boundaries.
export const throws={
 rex:{name:'雷霆過肩摔',reach:157,grip:57,release:22,turn:[4,16,11],track:[
 [0,1,0,'recoil',50,0],[2,1,0,'recoil',43,0],[5,2,0,'mid-07',30,9],[10,3,0,'fall',-8,55],[14,3,0,'mid-08',-15,104],[18,3,0,'mid-08',26,112],[19,4,0,'mid-08',42,100],[22,4,0,'mid-08',92,56],[26,5,0,'down','end',18],[28,5,0,'down','end',0]]},
 rin:{name:'流水合氣摔',reach:165,grip:54,release:20,turn:[4,16,11],track:[
 [0,1,0,'recoil',47,0],[2,1,0,'recoil',41,0],[5,2,0,'mid-07',32,6],[10,2,0,'mid-07',18,24],[12,3,0,'fall',18,42],[15,3,0,'fall',26,72],[19,3,0,'mid-08',54,90],[23,4,0,'mid-08',104,56],[28,5,0,'down','end',15],[30,5,0,'down','end',0]]},
 diego:{name:'炎獄鎖頸摔',reach:125,grip:57,release:21,turn:[0,8,4],track:[
 [0,1,0,'recoil',57,0],[5,2,0,'recoil',48,0],[10,3,0,'mid-07',48,9],[14,3,0,'mid-07',52,16],[17,4,0,'fall',64,30],[21,4,0,'mid-08',90,33],[24,5,0,'down','end',10],[26,5,0,'down','end',0]]},
 luna:{name:'星月剪刀摔',reach:149,grip:54,release:22,turn:[9,18,14],track:[
 [0,1,8,'recoil',48,0],[5,2,38,'recoil',50,0],[11,3,40,'mid-07',44,14],[16,3,30,'fall',48,42],[20,4,3,'mid-08',62,68],[25,4,0,'mid-08',106,48],[29,5,0,'down','end',15],[31,5,0,'down','end',0]]},
 victor:{name:'大地爆裂摔',reach:118,grip:62,release:26,turn:[4,16,11],track:[
 [0,1,0,'mid-07',57,0],[3,1,0,'mid-07',48,4],[6,2,0,'mid-08',38,46],[9,2,0,'mid-08',22,90],[10,3,0,'mid-08',14,110],[12,3,0,'down',2,150],[18,3,0,'down',2,152],[20,4,0,'down',20,126],[24,4,0,'down',62,66],[26,4,0,'down',78,50],[30,5,0,'down','end',12],[32,5,0,'down','end',0]]},
 kenji:{name:'震岳一本背負投',reach:132,grip:58,release:20,turn:[4,15,10],track:[
 [0,1,0,'recoil',49,0],[2,1,0,'recoil',40,0],[4,2,0,'mid-07',27,2],[9,3,0,'fall',0,40],[13,3,0,'mid-08',-3,89],[16,4,0,'mid-08',30,94],[20,4,0,'mid-08',80,62],[24,5,0,'down','end',14],[26,5,0,'down','end',0]]},
 // 以下六人為兵器角色（素材包 Tide_Battle）：名稱、最高點、摔出距離、握距與步數取自 roster.json，軌跡依各自的姿勢圖對位
 nagi:{name:'引舟返',reach:123,grip:55,release:16,turn:[4,14,9],track:[
 [0,1,0,'recoil',50,0],[3,1,0,'recoil',42,3],[6,2,0,'mid-07',30,28],[10,3,0,'fall',6,68],[14,3,0,'mid-08',22,95],[18,4,0,'mid-08',62,74],[22,4,0,'mid-08',100,36],[24,5,0,'down','end',14],[26,5,0,'down','end',0]]},
 akane:{name:'翻帆投',reach:138,grip:61,release:18,turn:[4,16,10],track:[
 [0,1,0,'recoil',56,0],[4,1,0,'mid-07',54,16],[9,2,0,'fall',42,58],[14,3,0,'mid-08',46,88],[18,4,0,'mid-08',74,76],[23,4,0,'mid-08',116,34],[26,5,0,'down','end',12],[28,5,0,'down','end',0]]},
 ganzo:{name:'起錨摔',reach:112,grip:59,release:24,turn:[8,20,15],track:[
 [0,1,0,'recoil',54,0],[3,1,0,'mid-07',46,10],[8,1,0,'mid-08',34,74],[12,2,0,'down',18,122],[15,2,0,'down',10,139],[20,3,0,'down',14,134],[24,4,0,'down',52,88],[28,5,0,'down',94,30],[30,5,0,'down','end',10],[32,5,0,'down','end',0]]},
 sumire:{name:'舞袖返',reach:140,grip:54,release:17,turn:[2,14,8],track:[
 [0,1,0,'recoil',50,0],[3,2,0,'recoil',46,4],[7,2,0,'mid-07',34,24],[11,3,0,'fall',26,56],[15,3,0,'mid-08',42,86],[19,4,0,'mid-08',84,68],[23,5,0,'mid-08',124,32],[26,5,0,'down','end',8],[27,5,0,'down','end',0]]},
 hayate:{name:'絞盤翻',reach:144,grip:66,release:20,turn:[4,16,10],track:[
 [0,1,0,'recoil',62,0],[4,1,0,'recoil',52,6],[8,2,0,'mid-07',44,32],[12,2,0,'fall',34,60],[16,3,0,'mid-08',44,79],[20,4,0,'mid-08',82,70],[25,4,0,'mid-08',130,26],[28,5,0,'down','end',6],[29,5,0,'down','end',0]]},
 nera:{name:'轉舵摔',reach:116,grip:56,release:16,turn:[3,13,8],track:[
 [0,1,0,'recoil',52,0],[3,1,0,'mid-07',46,8],[7,2,0,'mid-07',34,38],[11,3,0,'fall',28,74],[14,3,0,'mid-08',40,84],[18,4,0,'mid-08',72,62],[21,5,0,'mid-08',96,32],[23,5,0,'down','end',14],[25,5,0,'down','end',0]]}
}
// 60 Hz. x is the foot pivot. Bounds already include character margins.
export const rules=Object.freeze({reach:76,startup:5,tech:8,damage:120,recovery:19,down:27,wake:12,protection:6})
const PULL=6
// 落地時雙方至少相隔這個距離；原檔為 67，牆角時倒地者會疊在攻方腳下
const SPACE=100
// 落點離牆的最小距離，躺下時身體與撞擊特效才會完整留在畫面內
const INSET=36
const lerp=(a,b,p)=>a+(b-a)*p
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
 s.x=s.p=a.x;s.y=s.q=b.x;enter('hold');out.event='grab'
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
 const [gx,gy]=pair(s.p,d,m.grip,L,H),k=Math.min(1,(s.t+1)/PULL)
 const x=s.p+(gx-s.p)*k,y=s.q+(gy-s.q)*k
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
 if(!s.t){s.v=clamp(s.x+f*m.reach,L+INSET,H-INSET);s.u=(s.v-s.x)*f>=SPACE?s.x:s.v-f*SPACE}
 if(s.t>=keys.at(-1)[0]){enter('down');out.event='slam';out.damage=R.damage;out.at=s.v}
 else{
 const ax=lerp(s.x,s.u,s.t/keys.at(-1)[0])
 let i=keys.findIndex(k=>k[0]>s.t),k=keys[i-1],next=keys[i]
 let p=(s.t-k[0])/(next[0]-k[0])
 const [from,to,flip]=m.turn,side=d*(s.back?1-2*clamp((s.t-from)/(to-from),0,1):1)
 const at=v=>v==='end'?s.v:clamp(ax+side*v,L,H)
 out.a=actor(ax,s.t<flip?d:f,'throw-'+k[1],lerp(k[2],next[2],p))
 out.b=actor(lerp(at(k[4]),at(next[4]),p),s.t<flip?-d:-f,k[3],lerp(k[5],next[5],p))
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
