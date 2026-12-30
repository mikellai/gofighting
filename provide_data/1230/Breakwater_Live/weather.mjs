// BREAKWATER | clock in seconds, destination in the same coordinates as the background.
const tau=2*Math.PI,{sin,cos}=Math,mod=(v,n)=>((v%n)+n)%n
let seed=65463
function rnd(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const pool=Array.from({length:256},()=>[rnd(),rnd(),rnd(),rnd(),rnd(),rnd()])
const colors=['#ffb047','#ff568d','#65d9ff','#ffeba0','#cf83ff']
export function drawWeather(c,id,t,x=0,y=0,w=640,h=360,{quality='high',layer='back',intensity=1}={}){
 if(quality==='off'||intensity<=0)return
 const front=layer==='front',low=quality==='low',rate=low?.5:1,base=c.globalAlpha*Math.min(1,intensity)
 if(front&&(low||!['arena1','arena2','arena5'].includes(id)))return
 c.save();c.translate(x,y);c.scale(w/640,h/360);c.beginPath();c.rect(0,0,640,360);c.clip()
 const alpha=v=>c.globalAlpha=base*Math.min(1,Math.max(0,v))
 function glow(x,y,r,col,a,fy=1){
 c.save();alpha(a);c.translate(x,y);c.scale(1,fy)
 let g=c.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,col);g.addColorStop(1,col+'00')
 c.fillStyle=g;c.fillRect(-r,-r,2*r,2*r);c.restore()}
 function dot(x,y,r,col,a){alpha(a);c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,tau);c.fill()}
 function flicker(px,py,v){glow(px,py,10,'#ff842d',v);dot(px,py,1.1,'#fffcd3',v)}
 function water(l,r,top,bottom,source,col,n=100){
 for(let i=0;i<n*rate;i++){
 let [a,b,z,q,u]=pool[i],k=sin(t*(1.5+u*3)+q*30),xx=l+a*(r-l)+4*k
 let hot=Math.exp(-Math.abs(xx-source)/31)
 alpha((.12+hot*.74)*(.5+.5*sin(t*(3+b)+a*50))**2);c.fillStyle=hot>.23?col:'#c8eeff'
 c.fillRect(xx,top+b*(bottom-top)+k,2+11*z,.35+.85*u)
 }}
 function fall(kind){
 let snow=kind===0,leaf=kind===2
 let n=front?(snow?24:8):(snow?215:leaf?30:82)
 for(let i=0;i<n*rate;i++){
 let [a,b,z,q,u,v]=pool[front?i+224:i],depth=front?1.3:.35+.65*z
 let phase=mod(b+t*depth*(snow?.108:leaf?.15:.115),1)
 let yy=phase*390-15,angle=q*7+t*(u+1.3)
 let xx=mod(a*728+phase*(snow?73:-194)+18*sin(angle)+7*sin(t*.61+yy*.013),728)-44
 let op=Math.min(1,phase*16,(1-phase)*11)*(front?.52:.85)
 if(snow){dot(xx,yy,depth*(front?1.6:1.2),'#effaff',op*(.55+.45*v));continue}
 c.save();c.translate(xx,yy);c.rotate(angle+sin(phase*11));c.scale(depth*(.95+v),depth*(.28+Math.abs(cos(angle*1.7))))
 alpha(op);c.fillStyle=leaf?(q>.5?'#a1c739':'#477927'):(q>.45?'#ffa6c5':'#ffdeea')
 c.beginPath();c.moveTo(-3,0)
 if(leaf){c.quadraticCurveTo(0,-2,6,0);c.quadraticCurveTo(1,2,-3,0)}
 else{c.bezierCurveTo(-1,-2,3,-2.5,3,-.7);c.lineTo(2,0);c.bezierCurveTo(4,1.5,1,2.6,-3,0)}
 c.fill();c.restore()
 }}
 if(front){fall(id==='arena1'?0:id==='arena2'?1:2);c.restore();return}
 if(id==='harbor'){
 c.globalCompositeOperation='lighter';water(53,563,187,244,115,'#ffbb65',191)
 glow(118,213,39,'#ff9b49',.15+.07*sin(t*2),.8)
 for(let [a,b,q] of [[559,43,0],[455,86,1],[477,151,2],[511,163,3],[618,76,4],[345,168,5]])flicker(a,b,(.5+.5*cos(t*2.8+q))**7)
 for(let i=0;i<32;i++){let [a,b,z]=pool[i];alpha(.35*(1+sin(t*3+a*15)));c.fillStyle='#ffc477';c.fillRect(82+a*66,262+90*b,2+13*z,.7)}
 }else if(id==='arena1'){
 glow(169,58,96,'#c0ddff',.13+.05*sin(t*.62))
 for(let i=0;i<6;i++)glow(mod(165*i+8*t,950)-155,177+22*sin(i*4+.26*t),161,'#c9e6ff',.13,.135)
 fall(0)
 }else if(id==='arena2'){
 c.globalCompositeOperation='lighter';water(211,617,218,260,314,'#ffd88e',112)
 glow(320,155,63,'#ffd492',.16+.06*sin(t*1.1));c.globalCompositeOperation='source-over';fall(1)
 }else if(id==='arena3'){
 c.globalCompositeOperation='lighter'
 const hot=.75+.11*sin(8*t)+.08*sin(13*t)+.06*cos(22*t)
 glow(64,202,84,'#ff6b0c',hot*.59);glow(65,276,82,'#ff691c',hot*.43,.43);glow(476,114,46,'#ff5729',hot*.48)
 for(let i=0;i<14;i++){
 let [a,b,z]=pool[i],x=39+52*a,ht=(13+30*z)*(.82+.21*sin(t*(5+4*b)+15*i)+.1*cos(t*14+i)),dx=7*sin(7*t+10*b)
 alpha(.52);c.fillStyle=i%2?'#ff9a14':'#ff5f0c'
 c.beginPath();c.moveTo(x-6,211);c.bezierCurveTo(x-12,202,x+dx,210-ht*.64,x+dx*.65,211-ht);c.bezierCurveTo(x+dx+3,211-ht*.5,x+11,202,x+6,211);c.fill()
 }
 for(let i=0;i<98*rate;i++){
 let [a,b,z,q]=pool[i],p=mod(b+t*(.29+.4*a),1),far=i%4===0
 let x=(far?476:65)+(a-.5)*(far?20:43)+p*(q*88-30)+sin(11*p+9*q)*p*12,y=(far?118:210)-p*(55+z*105)
 dot(x,y,(1-p)*1.32+.25,i%2?'#ff7127':'#ffe182',sin(Math.PI*p)*.98)
 }
 }else if(id==='arena4'){
 c.globalCompositeOperation='lighter';water(233,400,209,246,357,'#ff9487')
 for(let [x,y] of [[76,63],[105,56],[135,41],[167,25],[538,21],[567,39],[593,50],[615,60],[634,66]])glow(x,y,16,'#ff7320',.4+.22*sin(x+2.4*t))
 for(let j=0;j<3;j++){
 const t0=t+1.4-j*1.68,cycle=Math.floor(t0/5.04),u=mod(t0,5.04),[a,b,q]=pool[mod(3*cycle+j,256)]
 if(u>2.55)continue
 const X=231+j*83+45*(a-.5),Y=42+35*b,col=colors[mod(cycle+j*2,5)]
 if(u<.68){
 for(let k=0;k<12;k++){let p=Math.max(0,(u-.012*k)/.68);dot(X-8*(1-p),Y+(129-Y)*(1-p)**1.5,1.16-.07*k,'#ffcd84',1-k/12)}
 continue}
 let p=(u-.68)/1.87,L=49+q*31
 glow(X,Y,70,col,.6*(1-p)**3);glow(X,232,42,col,.63*(1-p)**2,.37)
 for(let k=0;k<24;k++){alpha((1-p)*(.27+.22*sin(k+10*t)));c.fillStyle=col;c.fillRect(X+sin(k*3)*16,213+mod(k*7,32),9,1)}
 c.lineCap='round'
 for(let i=0;i<(low?42:84);i++){
 let [r,z,v]=pool[i],th=i*2.39996,rad=L*(.76+.24*r)*(i%4?1:.54)
 let f=s=>rad*(1-Math.exp(-4.1*s))
 let point=s=>[X+cos(th)*f(s)+s*s*6,Y+sin(th)*f(s)+s*s*35]
 let [xx,yy]=point(p)
 alpha((1-p)**1.2*(.7+.3*sin(t*17+i)));c.lineWidth=.65+v*.7;c.strokeStyle=i%6?col:'#fff2ba';c.beginPath();c.moveTo(xx,yy)
 for(let k=1;k<=4;k++)c.lineTo(...point(Math.max(0,p-k*.027)));c.stroke()
 dot(xx,yy,.6+z*.58,'#fff2d6',(1-p)*(.7+.3*sin(35*t+i)))
 }}
 }else if(id==='arena5'){
 c.globalCompositeOperation='lighter'
 for(let [x,y,w,h,drift] of [[298,121,20,48,-6],[365,145,10,42,-5],[388,139,9,46,-3],[458,107,33,100,-18],[479,103,15,73,-9]]){
 for(let i=0;i<42*rate;i++){
 let [a,b,z,q]=pool[i],p=mod(t*(.55+q*.77)+a,1),l=Math.min(1,p+.06+z*.19)
 alpha(.4*sin(p*Math.PI));c.lineWidth=.6+1.8*z;c.strokeStyle=i%2?'#9de3ff':'#efffff'
 c.beginPath();c.moveTo(x+b*w+drift*p,y+h*p*p);c.lineTo(x+b*w+drift*l,y+h*l*l);c.stroke()
 }
 glow(x+drift+w/2,y+h,30,'#a3f6ff',.22+.05*sin(3*t+x),.5)
 }
 for(let i=0;i<8;i++)glow(365+sin(i*7+t*.42)*101,210+9*sin(t*.8+i),59,'#acf3f9',.17,.35)
 water(170,525,243,262,426,'#befaff',97);c.globalCompositeOperation='source-over';fall(2)
 }
 c.restore()
}
