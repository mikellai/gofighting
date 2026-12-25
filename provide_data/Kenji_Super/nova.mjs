// BREAKWATER • KENJI super. Logical units, 60 ticks/s, Y increases downwards.
export const skill = Object.freeze({name:'赤雷・天轟波',command:'236236+HP',release:16,duration:44,speed:10,reach:900,r:73,height:94,offset:91,damage:320,chip:32})
export function launch(owner,x,feetY,dir){
 if(dir!==1&&dir!==-1)throw Error('dir must be 1 or -1')
 return {owner,x:x+dir*skill.offset,y:feetY-skill.height,dir,age:0,travel:0,origin:x+dir*18}
}
// boxes are world-space hurtboxes {x,y,w,h}. A null shot means consumed.
export function advance(shot,enemy,minX=0,maxX=768){
 if(!shot)return {shot:null}
 const s=shot,r=skill.r,dist=Math.min(skill.speed,skill.reach-s.travel)
 const from=s.age===0?s.origin:s.x,to=s.x+s.dir*dist
 let first=Infinity
 if(enemy&&enemy.id!==s.owner&&!enemy.invulnerable){
 for(const b of enemy.boxes){
 const dy=Math.max(0,b.y-s.y,s.y-b.y-b.h)
 if(dy>r)continue
 const dx=Math.sqrt(r*r-dy*dy)
 const lo=s.dir===1?b.x-dx-from:from-(b.x+b.w+dx)
 const hi=s.dir===1?b.x+b.w+dx-from:from-b.x+dx
 if(hi>=0&&lo<=Math.abs(to-from))first=Math.min(first,Math.max(0,lo))
 }}
 if(isFinite(first)){
 const blocked=!!enemy.blocking
 return {shot:null,event:{type:blocked?'block':'hit',owner:s.owner,target:enemy.id,x:from+s.dir*first,y:s.y,damage:blocked?Math.max(0,Math.min(skill.chip,enemy.hp-1)):skill.damage,stun:blocked?20:38,push:s.dir*(blocked?14:36)}}
 }
 if(to<minX-r||to>maxX+r||s.travel+dist>=skill.reach)return {shot:null}
 return {shot:{...s,x:to,age:s.age+1,travel:s.travel+dist}}
}
// Canvas2D: local world units, before camera transform. progress 0..1
export function novaFX(c,img,phase,x,y,dir,age,progress=0,quiet=false){
 c.save();c.translate(x,y);c.scale(dir,1)
 const tau=2*Math.PI,charge=phase==='charge',flight=phase==='flight',block=phase==='block',p=Math.min(1,Math.max(0,progress)),r=charge?9+55*p:flight?84+3*Math.sin(age*.64):block?58:120
 const gold=block?'#55efff':'#ffac2b',red=block?'#168aff':'#ff3514'
 function halo(size,color){let g=c.createRadialGradient(0,0,0,0,0,size);g.addColorStop(0,color);g.addColorStop(1,color+'00');c.fillStyle=g;c.fillRect(-size,-size,2*size,2*size)}
 function ring(a,b,angle,w,color,l=tau){c.beginPath();c.ellipse(0,0,a,b,angle,0,l);c.strokeStyle=color;c.lineWidth=w;c.stroke()}
 c.globalCompositeOperation='lighter'
 if(!flight&&!charge)c.globalAlpha=Math.min(1,2*(1-p))
 halo(r*1.64,red)
 if(flight){
  for(let i=0;i<24;i++){let h=Math.sin(i*63)*72,d=(i*29+age*11)%144;c.fillStyle=i%3?red:gold;c.fillRect(-d-36,h,-(17+i%5*8),i%3?.65:1.3)}
  c.globalCompositeOperation='screen';c.drawImage(img,-r*1.96,-r*1.28,r*3.84,r*2.56);c.globalCompositeOperation='lighter'
  ring(34,r*1.08,.15,1.6,'#ffdb76',Math.PI)
 }else{
  let z=charge?r:r*(.32+1.36*Math.sqrt(p))
  ring(z,z,0,2,gold);ring(z*.88,z*.88,0,.7,'white')
  if(charge){for(let j=0;j<3;j++)ring(r*1.38,r*.51,age*.08+j*2.1,1.7,j?'#ff7922':'#f5aeff',5)}
  else {ring(z*1.55,z*.21,-.19,3,gold);ring(z*.32,z*1.38,.31,2,'white')}
  halo(charge?r:r*(1-p),gold);halo(charge?r*.72:r*.88*(1-p),'#ffffff')
 }
 if(!quiet){
 for(let i=0;i<4;i++){
 let a=age*.11+i*1.57;c.beginPath()
 for(let j=0;j<17;j++){let v=a+j*.066,h=r*(.93+.22*Math.sin(i*51+j*43+Math.floor(age/3)*5));c.lineTo(h*Math.cos(v),h*Math.sin(v))}
 c.strokeStyle=i%2?'#ff75ef':'#ffe58b';c.lineWidth=1.8;c.stroke()
 }
 for(let i=0;i<54;i++){
 let a=i*2.4,q=charge?1-((age+i*7)%31)/31:flight?((age+i*7)%22)/22:p,
 h=charge?r+q*84:flight?85+q*56:r*q*(1+i%6*.3),l=2+i%8*2
 c.save();c.rotate(a);c.fillStyle=i%2?gold:'white';c.fillRect(h,0,l,1+i%3*.5);c.restore()
 }
 }
 c.restore()
}
