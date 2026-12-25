// 60 Hz. t excludes dramatic pause and hitstop. Local +X faces opponent.
export const moves={
 rex:{name:'蒼雷・破音拳',color:'#38caff',start:11,range:455,beats:[0],power:[340],target:394},
 rin:{name:'滄龍・迴天舞',color:'#24f5db',start:9,range:232,beats:[0,6,12,18],power:[45,50,65,150],target:196},
 diego:{name:'焚天・鳳凰膝',color:'#ff8533',start:11,range:207,beats:[0,7],power:[100,230],target:186},
 luna:{name:'星蝕・三日月',color:'#f38aff',start:10,range:370,beats:[0,8,16],power:[70,85,155],target:314},
 victor:{name:'斷層・翡翠崩城',color:'#b6ff42',start:19,range:490,beats:[0,6,12,18],power:[350],target:422}
}
export function cast(id,owner,x,y,dir=1){
 if(!moves[id]||Math.abs(dir)!==1)throw Error('invalid cast')
 return {id,owner,x,y,dir,seen:new Set(),contact:null}
}
export function boxes(s,t){
 const m=moves[s.id],a=t-m.start,out=[]
 if(a<0)return out
 function add(i,l,r,top,bottom){out.push({i,x:s.x+(s.dir===1?l:-r),y:s.y-top,w:r-l,h:top-bottom})}
 if(s.id==='rex'&&a<=17)add(0,a?25+a*22:0,Math.min(455,86+a*22),133,53)
 else if(s.id==='victor'){let k=Math.floor(a/6);if(k<4&&a%6<4)add(0,k*120,130+k*120,68+k*16,0)}
 else if(s.id==='luna')m.beats.forEach((b,i)=>{let u=a-b;if(u>=0&&u<=10)add(i,u*30,Math.min(370,94+u*30),[158,200,127][i],[61,88,14][i])})
 else if(s.id==='rin'&&a<21&&a%6<3)add(Math.floor(a/6),0,232,186,30)
 else if(s.id==='diego'&&a<11&&a%7<4)add(Math.floor(a/7),0,207,a<7?145:234,a<7?25:93)
 return out
}
export function step(s,t,enemy){
 if(!enemy||enemy.id===s.owner||enemy.invulnerable||enemy.hp<=0)return
 for(let b of boxes(s,t)){
 if(s.seen.has(b.i)||!enemy.boxes.some(h=>h.x<b.x+b.w&&h.x+h.w>b.x&&h.y<b.y+b.h&&h.y+h.h>b.y))continue
 s.seen.add(b.i)
 const p=moves[s.id].power,block=enemy.blocking,last=b.i===p.length-1
 const event={tick:t,type:block?'block':'hit',target:enemy.id,owner:s.owner,index:b.i,damage:block?Math.min(enemy.hp-1,Math.round(p[b.i]/10)):p[b.i],push:s.dir*(last?(block?9:32):0),stun:last?(block?15:32):12,stop:last?7:2}
 s.contact=event;return event
 }
}
const sat=n=>Math.max(0,Math.min(1,n))
export function renderFX(c,img,s,t,quiet=false){
 const {id,x,y,dir,contact}=s,m=moves[id],a=t-m.start,col=m.color,pi=Math.PI
 c.save();c.translate(x,y);c.scale(dir,1)
 function sprite(X,Y,w,h,r,alpha){c.save();c.translate(X,Y);c.rotate(r);c.globalAlpha=sat(alpha);c.drawImage(img,-w/2,-h/2,w,h);c.restore()}
 function ring(X,Y,r,v,theta,alpha){c.save();c.globalAlpha=sat(alpha);c.strokeStyle=col;c.lineWidth=1.6;c.beginPath();c.ellipse(X,Y,r,v,theta,0,pi*2);c.stroke();c.restore()}
 function spray(X,Y,q,n=48,color=col){
 c.save();c.globalCompositeOperation='lighter';c.globalAlpha=sat(1-q)
 let g=c.createRadialGradient(X,Y,0,X,Y,90);g.addColorStop(0,'#ffffff');g.addColorStop(.27,color);g.addColorStop(1,color+'00');c.fillStyle=g;c.fillRect(X-90,Y-90,180,180)
 if(!quiet)for(let i=0;i<n;i++){let z=i*2.4,d=q*(60+i%9*16);c.save();c.translate(X,Y);c.rotate(z);c.fillStyle=i%3?color:'#ffffff';c.fillRect(d,0,5+i%6*4,1+i%3);c.restore()}
 c.restore()}
 if(a<0){let p=sat(1+a/30);ring(18,-80,98-48*p,105,t*.09,p);ring(18,-80,108,85-57*p,-t*.13,p);spray(37,-81,1-p)}
 else if(id==='rex'){
 let u=Math.min(17,a,(contact?.tick??100)-m.start),f=86+22*u,w=155+130*sat(a/8),fade=1-(a-u)/10
 if(a<24){sprite(f-w/2,-96,w,w*.83,0,Math.min(fade,(24-a)/6));for(let j=0;j<3;j++)ring(f-85-47*j,-94,14,77+j*9,.15,Math.min(fade,(24-a)/8)*.7)}
 }else if(id==='rin'){
 let q=sat((30-a)/10),r=225+Math.sin(a*.32)*25
 sprite(106,-113,r,r,-.84+a*.075,q)
 for(let j=0;j<3;j++)ring(110,-110,126,74,j*pi/3+a*.12,q*.58)
 }else if(id==='diego'){
 let p=sat(a/12),z=164+108*p
 sprite(97+39*p,-78-78*p,z,z,.25-.39*p,(24-a)/10)
 if(!quiet)for(let i=0;i<58;i++){let v=(i*27+6*a)%236;c.fillStyle=i%2?col:'#fff7ac';c.globalAlpha=sat((24-a)/9);c.fillRect(18+Math.sin(i*81)*72+v*.4,-v,2,5+i%8)}
 }else if(id==='luna'){
 m.beats.forEach((b,i)=>{let u=a-b;if(u<0||u>17)return
 let f=94+30*Math.min(10,u);sprite(f-90,[-105,-144,-79][i],190,196,[.84,-.72,.2][i]+.035*u,(17-u)/7)
 if(!quiet)for(let j=0;j<18;j++){let X=f-j*11,Y=-105+Math.cos(j*.21+i*3)*66;c.fillStyle='#ffdfff';c.globalAlpha=sat((17-u)/8);c.fillRect(X,Y,8,1);c.fillRect(X+3,Y-3,1,8)}})
 }else{
 m.beats.forEach((b,i)=>{let u=a-b;if(u<0||u>23)return
 let h=(115+i*39)*Math.min(1,.44+u*.21)
 sprite(65+i*120,-h*.46,176+i*10,h,0,(23-u)/13);ring(65+i*120,0,50+u*4,8+u*.7,0,(17-u)/14)})
 }
 c.restore()
}
export function impact(c,e,t,x,y,color,quiet=false){
 let p=(t-e.tick)/21;if(p<0||p>=1)return
 c.save();c.translate(x,y);c.globalAlpha=1-p;c.globalCompositeOperation='lighter';c.strokeStyle=c.fillStyle=e.type==='block'?'#52caff':color;c.lineWidth=3
 c.beginPath();c.ellipse(0,0,(18+95*p)*(e.type==='block'?.4:1),25+95*p,0,0,7);c.stroke()
 if(!quiet)for(let i=0;i<36;i++){c.rotate(2.4);c.fillRect(p*(72+i%6*15),0,8+i%7*3,2)}
 c.restore()
}
