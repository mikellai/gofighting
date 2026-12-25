// BREAKWATER, 60 Hz, y positive downwards.
export const skills={
 rex:{name:'破浪拳・蒼雷穿波',slot:'special1',command:'236+LP',release:9,duration:31,speed:8,reach:480,r:13,height:78,offset:80,damage:85,chip:8},
 rin:{name:'回風架・碧潮輪',slot:'special2',command:'214+LP',release:3,duration:35,speed:4.5,reach:510,r:24,height:100,offset:66,damage:75,chip:7}
}
export function launch(id,owner,x,feetY,dir){
 const skill=skills[id]
 if(dir!==1&&dir!==-1)throw Error('dir must be 1 or -1')
 return {id,owner,x:x+dir*skill.offset,y:feetY-skill.height,dir,age:0,travel:0,origin:x+dir*18}
}
// boxes are world-space hurtboxes {x,y,w,h}. A null shot means consumed.
export function advance(shot,enemy,minX=0,maxX=768){
 if(!shot)return {shot:null}
 const s=shot,skill=skills[s.id],r=skill.r,dist=Math.min(skill.speed,skill.reach-s.travel)
 const from=s.age===0?s.origin:s.x,to=s.x+s.dir*dist
 let first=Infinity
 if(enemy&&enemy.id!==s.owner&&!enemy.invulnerable&&enemy.hp>0){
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
 return {shot:null,event:{id:s.id,dir:s.dir,type:blocked?'block':'hit',owner:s.owner,target:enemy.id,x:from+s.dir*first,y:s.y,damage:blocked?Math.max(0,Math.min(skill.chip,enemy.hp-1)):skill.damage,stun:blocked?12:20,push:s.dir*(blocked?6:12)}}
 }
 if(to<minX-r||to>maxX+r||s.travel+dist>=skill.reach)return {shot:null}
 return {shot:{...s,x:to,age:s.age+1,travel:s.travel+dist}}
}
export function drawWave(c,img,s,quiet=false){
 const water=s.id==='rin',t=s.age,pi=Math.PI
 c.save();c.translate(s.x,s.y);c.scale(s.dir,1)
 if(!quiet){
 for(let i=0;i<24;i++){
 let p=(t*(water?1:2)+i*7)%31/31,x=-p*Math.min(104,s.travel),y=Math.sin(i*23+t*.13)*(water?28:18)
 c.globalAlpha=(1-p)*.85;c.fillStyle=i%3?(water?'#64ffe5':'#26caff'):'#efe6ff'
 if(water){c.beginPath();c.arc(x,y,1+i%3*.55,0,2*pi);c.fill()}
 else c.fillRect(x,y,-10-i%5*4,1)
 }}
 c.globalAlpha=1
 if(water){
 c.rotate(t*(quiet?.04:.205));let r=Math.min(36,18+t*3)
 c.drawImage(img,-r,-r,2*r,2*r)
 if(!quiet)for(let j=0;j<3;j++){c.rotate(2*pi/3);c.strokeStyle=j?'#81fff9':'#d498ff';c.beginPath();c.arc(0,0,r+4,0,1.25);c.stroke()}
 }else{
 let w=Math.min(156,42+s.travel),h=w*(quiet?.66:.66+.04*Math.sin(t*.57))
 c.drawImage(img,13-w,-h*.53,w,h)
 }
 c.restore()
}
export function burst(c,s,age,quiet=false){
 let p=age/18;if(p<0||p>=1)return
 let water=s.id==='rin',block=s.type==='block',color=block?'#ffc67d':water?'#49ffee':'#369dff'
 c.save();c.translate(s.x,s.y);c.scale(s.dir,1);c.globalAlpha=1-p;c.globalCompositeOperation='lighter'
 let g=c.createRadialGradient(0,0,0,0,0,45);g.addColorStop(0,'white');g.addColorStop(.3,color);g.addColorStop(1,color+'00')
 c.fillStyle=g;c.fillRect(-45,-45,90,90)
 c.lineWidth=2;c.strokeStyle=color;c.beginPath();c.ellipse(0,0,block?10:15+p*44,24+p*44,0,0,7);c.stroke()
 if(!quiet)for(let i=0;i<30;i++){
 c.rotate(2.4);c.fillStyle=i%3?color:'#fefcff';let x=p*(44+i%10*6)
 if(water){c.beginPath();c.arc(x,0,1+i%4,0,7);c.fill()}else c.fillRect(x,0,6+i%7*3,1.6)}
 c.restore()
}
