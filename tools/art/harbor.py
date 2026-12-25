"""對戰場景：由擁有者提供的兩張港灣圖取景，補掉角色、火花與介面遮住的部分，拆成可捲動的圖層。
  python3 tools/art/harbor.py            寫入 public/assets/stage 與血條頭像
座標以 1672×941 原圖標示，1 邏輯單位 = 1672/480 px。"""
import os,sys
import numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import distance_transform_edt as edt,gaussian_filter,gaussian_filter1d
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve
HERE=os.path.dirname(os.path.abspath(__file__)); ROOT=os.path.join(HERE,'..','..'); OUT=os.path.join(ROOT,'public','assets')
load=lambda p:np.asarray(Image.open(p).convert('RGB'),float)
F=load(os.path.join(HERE,'cutout','source','fight.png')); D=load(os.path.join(OUT,'title','harbor_duo.png')); H,W=F.shape[:2]
def poly(shape,*ps):
    im=Image.new('L',(shape[1],shape[0])); d=ImageDraw.Draw(im)
    for p in ps: d.polygon([tuple(q) for q in p],fill=255)
    return np.asarray(im)>0
box=lambda x0,y0,x1,y1:[(x0,y0),(x1,y0),(x1,y1),(x0,y1)]
def warp(src,fx,fy,x0,y0,x1,y1):
    """取樣 src(fx(x),fy(y))，雙線性；範圍為目的座標"""
    X=np.clip(fx(np.arange(x0,x1,dtype=float)),0,src.shape[1]-1.001); Y=np.clip(fy(np.arange(y0,y1,dtype=float)),0,src.shape[0]-1.001); xi,yi=X.astype(int),Y.astype(int); u,v=(X-xi)[None,:,None],(Y-yi)[:,None,None]
    g=lambda a,b:src[np.ix_(yi+a,xi+b)]; return (g(0,0)*(1-u)+g(0,1)*u)*(1-v)+(g(1,0)*(1-u)+g(1,1)*u)*v
def blend(dst,mask,patches,cut=None):
    """梯度域融合。patches=[(遮罩, 與 dst 同尺寸的來源)]，後者優先；遮罩內的梯度取自來源，邊界接上 dst；cut 內的邊界（亮雲、吊車）不參與，避免滲色"""
    h,w=mask.shape; lab=np.full((h,w),-1)
    for i,(m,_) in enumerate(patches): lab[m&mask]=i
    assert (lab[mask]>=0).all(),'有未指定來源的區域'
    idx=np.full((h,w),-1); ys,xs=np.nonzero(mask); n=len(ys); idx[ys,xs]=np.arange(n); S=np.stack([s for _,s in patches]); L=lab[ys,xs]
    diag=np.zeros(n); b=np.zeros((n,3)); I,J=[],[]
    for dy,dx in ((0,1),(0,-1),(1,0),(-1,0)):
        y,x=ys+dy,xs+dx; ok=(y>=0)&(y<h)&(x>=0)&(x<w); y,x=np.clip(y,0,h-1),np.clip(x,0,w-1); ok&=(cut is None)or~(cut[y,x]&~mask[y,x]); diag+=ok; q=idx[y,x]; L2=np.where(q>=0,lab[y,x],L)
        g=.5*(S[L,ys,xs]-S[L,y,x]+S[L2,ys,xs]-S[L2,y,x]); b+=g*ok[:,None]; inn=ok&(q>=0); I.append(np.nonzero(inn)[0]); J.append(q[inn]); o=ok&(q<0); b[o]+=dst[y[o],x[o]]
    I,J=np.concatenate(I),np.concatenate(J); M=coo_matrix((np.r_[diag,-np.ones(len(I))],(np.r_[np.arange(n),I],np.r_[np.arange(n),J])),(n,n)).tocsc()
    from scipy.sparse.linalg import splu
    lu=splu(M,permc_spec='MMD_AT_PLUS_A',options=dict(SymmetricMode=True)); out=dst.copy(); out[ys,xs]=np.stack([lu.solve(b[:,k]) for k in range(3)],1); return out.clip(0,255)
def save(a,name,alpha=None,q=90):
    a=a.clip(0,255); im=Image.fromarray((a if alpha is None else np.dstack([a,alpha*255])).round().astype(np.uint8)); p=os.path.join(OUT,name); os.makedirs(os.path.dirname(p),exist_ok=True); im.save(p,quality=q,method=6,alpha_quality=95); print(name,im.size,os.path.getsize(p)//1024,'KB')
def tex(src,x0,x1,gain=1.25):
    """只留 x0..x1 這段的紋理（去掉大範圍明暗），之後疊到目的地的色調上"""
    o=np.zeros_like(src); a=src[:,x0:x1]; o[:,x0:x1]=(a-gaussian_filter(a,(12,60,0),mode='nearest'))*gain; return o
def patch(dst,mask,layers,f=12,g=14):
    """柔邊拼接。layers=[(區域, 圖)] 由下往上疊；mask 內全部換掉，往外 f px 漸淡"""
    o=layers[0][1].copy()
    for m,t,*q in layers[1:]: w=np.clip(1-edt(~m)/(q[0] if q else g),0,1)[...,None]; o=o*(1-w)+t*w
    w=np.clip(1-edt(~mask)/f,0,1); w=(w*w*(3-2*w))[...,None]; return dst*(1-w)+o*w
def field(a,ok,sig=((12,320),(9,110),(6,42))):
    """由 ok 的像素往外插出平滑色調：先寬後窄，資料足夠處採用較細的尺度"""
    o=None
    for g in sig:
        w=gaussian_filter(ok*1.,g); t=np.stack([gaussian_filter(a[...,c]*ok,g) for c in range(3)],-1)/np.maximum(w,1e-6)[...,None]; k=np.clip(w/.22,0,1)[...,None]; o=t if o is None else o*(1-k)+t*k
    return o
def tone(a,ok,sig=6):
    """每一列暗處的色調"""
    t=np.stack([np.median(a[y][ok[y]],0) if ok[y].sum()>8 else np.full(3,np.nan) for y in range(len(a))]); k=np.isfinite(t[:,0]); y=np.arange(len(t)); return gaussian_filter1d(np.stack([np.interp(y,y[k],t[k,c]) for c in range(3)],1),sig,axis=0,mode='nearest')
lum=lambda a:a@[.35,.45,.2]
near=lambda x,*c:np.max([np.exp(-((x-q)/w)**2) for q,w in c],0)[None,:,None]      # 靠近夕陽倒影的程度
DY=58      # harbor_duo 的地平線比 fight 低 58 px
# ── 天空、城市、貨輪與吊車
def far():
    h=500; d=F[:h].copy(); full=lambda fx,fy=lambda y:y+DY:warp(D,fx,fy,0,0,W,h); fl=lambda k:np.asarray(k)
    sky=[(poly((h,W),box(0,0,930,140)),full(lambda x:x+170,lambda y:y)),(poly((h,W),box(930,0,W,140)),full(lambda x:x-690,lambda y:y))]
    top=[[(0,0),(W,0),(W,130),(1500,130),(1495,106),(1490,102),(1430,102),(1425,106),(925,106),(905,110),(775,110),(755,104),(182,104),(158,128),(0,128)]]
    self_=lambda dx,dy:np.roll(np.roll(F[:h],-dy,0),-dx,1)
    gull=[(box(208,144,306,196),full(lambda x:x+90,lambda y:y)),(box(336,190,406,228),self_(80,0)),(box(508,166,590,210),self_(92,0)),(box(876,411,909,432),self_(-44,-8)),(box(910,437,925,457),self_(18,0))]
    rex=[(396,500),(396,412),(404,400),(404,300),(425,296),(540,280),(545,228),(690,228),(690,318),(800,322),(845,330),(845,404),(800,408),(700,412),(670,440),(652,500)]
    spk=[(800,322),(840,270),(905,240),(990,222),(1035,222),(1075,250),(1050,280),(1120,250),(1172,330),(1174,372),(1163,440),(1163,500),(985,500),(985,470),(925,462),(905,414),(845,404)]
    tail=[(1100,259),(1180,259),(1300,260),(1413,260),(1418,262),(1418,340),(1408,365),(1370,372),(1362,408),(1346,408),(1335,402),(1326,414),(1282,416),(1262,384),(1240,380),(1228,392),(1200,394),(1160,380)]
    p=[(poly((h,W),box(380,200,700,h)),full(lambda x:x-150)),(poly((h,W),box(690,200,1180,h)),full(lambda x:1250-x)),(poly((h,W),box(1172,200,1420,420)),full(lambda x:x-850,lambda y:y+30))]
    m=poly((h,W),*top,rex,spk,tail,*[g[0] for g in gull]); o=blend(d,m,cut=poly((h,W),box(1015,90,1500,140)),patches=sky+p+[(poly((h,W),g),s) for g,s in gull]); w=np.clip((122-np.arange(107,122))/16,0,1)[:,None,None]*np.clip(np.minimum((np.arange(W)-930)/40,(1420-np.arange(W))/30),0,1)[None,:,None]; o[107:122]=o[107:122]*(1-w)+o[104]*w; return o
# ── 海面：y 480–632（以下被護岸擋住）
def sea():
    y0,y1=480,632; d=F[y0:y1].copy(); sh=(y1-y0,W); TD,TF=tex(D,262,524),tex(F,1345,1490,1.); b=lambda x0,x1:poly(sh,box(x0,0,x1,y1-y0)); pt=lambda *p:[(x,y-y0) for x,y in p]
    m=poly(sh,box(0,0,140,190),box(130,54,283,190),pt((396,470),(425,520),(388,560),(345,640),(782,640),(777,595),(752,553),(667,518),(657,470)),pt((910,570),(1030,515),(1028,470),(1175,470),(1178,486),(1240,494),(1350,508),(1350,592),(1290,640),(870,640),(882,610)),pt((915,555),(965,495),(925,490),(905,540)),box(1484,54,W,190),box(1380,142,1480,190),box(975,0,1010,42))
    tl,tr=tone(d,b(36,88)&(lum(d)<90)),tone(d,b(1346,1488)&(lum(d)<90)); u=np.clip(np.arange(W)/1300,0,1)[None,:,None]; g=near(np.arange(W),(335,85),(815,85)); T=(tl[:,None]*(1-u)+tr[:,None]*u)*(1-g)+field(d,(edt(~m)>3)&(lum(d)<100))*g
    fold=lambda x,a,b:a+np.abs((x-a+(b-a))%(2*(b-a))-(b-a))      # 只在乾淨區段內來回取樣
    hd=lambda dx,fl=False:T+warp(TD,(lambda x:fold(dx-x,264,522)) if fl else (lambda x:fold(x+dx,264,522)),lambda y:y+60,0,y0,W,y1); ff=lambda fx:T+warp(TF,lambda x:fold(fx(x),1347,1488),lambda y:np.where(y<500,1000-y,y),0,y0,W,y1); raw=lambda fx:warp(F,fx,lambda y:y,0,y0,W,y1)
    P=[(None,T),(b(0,130),hd(266)),(b(130,290),hd(654,True)),(b(314,395),raw(lambda x:x+478),24),(b(405,660),hd(-138)),(b(660,775),hd(1050,True)),(b(872,1070),hd(872+500,True)),(b(1070,1205),ff(lambda x:1070+1486-x)),(b(1205,1348),ff(lambda x:x+142)),(b(1484,1626),ff(lambda x:x-138)),(b(1626,W),ff(lambda x:x-235))]
    return patch(d,m,P,f=8,g=60),y0
# ── 碼頭：寬 768 單位，原圖放中央，兩側用主選單圖的地板延伸
SW,OX=2676,502
def fy(y): return np.interp(y,[640,672,680,746,808,912,960],[704,735,741,771,814,893,937])
def dock():
    y0=640; h=H-y0; d=np.zeros((h,SW,3)); d[:,OX:OX+W]=F[y0:]; sh=(h,SW); b=lambda x0,x1,a=0,c=h:poly(sh,box(x0+OX,a,x1+OX-1,c)); ff=lambda dx:warp(F,lambda x:x-OX+dx,lambda y:y,0,y0,SW,H); BD=33
    p=lambda *q:[(x+OX,y-y0) for x,y in q]
    m=poly(sh,p((276,636),(462,636),(446,680),(402,706),(360,746),(334,776),(322,802),(690,797),(688,740),(655,690),(650,636),(778,636),(795,700),(812,735),(848,772),(846,818),(772,820),(766,941),(180,941),(190,840),(200,800),(255,725)),
        p((880,636),(1062,636),(1030,680),(1005,718),(970,748),(945,768),(940,797),(1285,797),(1280,775),(1215,752),(1150,714),(1100,672),(1096,636),(1292,636),(1316,700),(1345,740),(1382,795),(1392,815),(1465,870),(1465,941),(850,941),(848,800),(872,730)),p((0,868),(470,868),(470,934),(0,934)),p((1200,868),(W,868),(W,934),(1200,934)))
    ins=np.zeros(sh,bool); ins[:,OX:OX+W-1]=1; flr=np.zeros(sh,bool); flr[BD-1:]=1; paint=(d[...,0]>150)&(d[...,2]<75); ok=ins&~paint&(edt(~m)>4)
    X_=np.arange(SW)-OX; dark=ok&(lum(d)<85); dark[:,(X_>225)&(X_<465)|(X_>735)&(X_<885)]=0; t=tone(d,dark); v=np.clip((760-np.arange(y0,H))/40,0,1)[:,None,None]; g=near(X_,(345,95),(808,95))*(1-v)+near(X_,(345,190),(808,190))*v; T=t[:,None]*(1-g)+field(d,ok&flr&(lum(d)<105))*g; T=np.where(flr[...,None],T,d); TD=tex(D,0,575,1.2); td=tone(D[700:],poly((H-700,W),box(380,0,530,H))); td=np.stack([np.interp(fy(np.arange(y0,H))-700,np.arange(len(td)),td[:,c]) for c in range(3)],1)
    hd=lambda dx,fl=False:T+warp(TD,(lambda x:dx-(x-OX)) if fl else (lambda x:x-OX+dx),fy,0,y0,SW,H)
    P=[(None,T),(b(0,235),hd(330)),(b(235,690),hd(-235+30)),(b(332,366),warp(F,lambda x:x-OX+462,lambda y:np.where((y>735)&(y<836),1672-y,y),0,y0,SW,H)),(b(766,815),warp(F,lambda x:1630-x+OX,lambda y:np.where((y>725)&(y<836),1672-y,y),0,y0,SW,H)),(b(850,1140),hd(850+340,True)),(b(1140,1420),hd(1140+560,True)),(b(1420,W),hd(1420+400,True)),
       (b(276,470,0,BD-1),ff(175)),(b(645,780,0,BD-1),ff(-192)),(b(870,1066,0,BD-1),ff(-417)),(b(1088,1296,0,BD-1),ff(-640))]
    o=np.where(flr[...,None],patch(d,m&flr,P[:8],f=14,g=30),patch(d,m&~flr,[P[0]]+P[8:],f=5,g=6))
    # 兩側延伸：地板取自主選單圖，護岸取自補好的中央
    C=o[:,OX:OX+W].copy(); fc=lambda dx:warp(np.concatenate([np.zeros((y0,W,3)),C]),lambda x:x-OX+dx,lambda y:y,0,y0,SW,H); me=poly(sh,box(0,0,OX-1,h),box(OX+W,0,SW,h)); o[me]=0
    o=np.where(flr[...,None],patch(o,me&flr,[(None,T),(b(-OX,0),hd(505)),(b(W,W+OX+2),hd(W+505,True))],f=40),patch(o,me&~flr,[(None,T),(b(-OX,0),fc(1390)),(b(W,W+OX+2),fc(790-W))],f=4))
    # 欄杆、纜樁與繩圈立在護岸上，需要透明背景
    top=480; A=np.zeros((H-top,SW,3)); al=np.zeros((H-top,SW)); A[y0-top:]=o; al[y0-top:]=1; al[y0-top]=.5; Y,X=np.mgrid[top:H,0:SW]
    def put(ps,dx=0,flip=None,soft=.7):
        big=Image.new('L',(W*3,(H-top)*3)); g=ImageDraw.Draw(big)
        for q in ps: g.polygon([(x*3,(y-top)*3) for x,y in q],fill=255)
        a=gaussian_filter(np.asarray(big.resize((W,H-top),1),float)/255,soft*.5); s=F[top:]
        if flip is not None: a,s=a[:,::-1],s[:,::-1]
        x0=OX+dx; l,r=max(0,x0),min(SW,x0+W); a,s=a[:,l-x0:r-x0],s[:,l-x0:r-x0]; A[:,l:r]=A[:,l:r]*(1-a[...,None])+s*a[...,None]; al[:,l:r]=np.maximum(al[:,l:r],a)
    bar=lambda x0,x1:[box(x0,488,x1,501),box(x0,523,x1,530.5),box(x0,565,x1,571.5),box(x0,611,x1,618)]; post=lambda a,b,y=495:box(a,y,b,643)
    for k in range(1,8): put([*bar(23,97),post(91,103.5)],-74*k)
    put([box(0,488,118,501),*bar(0,122)[1:],post(20,32),post(91,103.5),[(112,488),(122,489),(130,494),(133.5,503),(133.5,643),(119.5,643),(119.5,506),(112,501)]])
    BL=[(165,545),(178,541.5),(236,541.5),(250,546),(259,554),(260,564),(254,574),(245,579),(246,602),(262,612),(271,622),(273,634),(272,652),(140,652),(137,632),(142,620),(158,608),(170,602),(169,579),(158,573),(153,564),(154,553)]
    BR=[(1508,547),(1520,543),(1578,543),(1592,547),(1601,555),(1603,565),(1597,574),(1588,580),(1588,603),(1604,611),(1620,619),(1630,630),(1632,652),(1482,652),(1484,630),(1497,614),(1512,604),(1512,580),(1501,574),(1496,565),(1498,555)]
    put([BL]); put([BR]); put([[(1392,632),(1397,628),(1457,628),(1462,632),(1462,645),(1392,645)]]); put([BL],W-20)
    return A,al,top
def faces():
    # 血條頭像：取自示意圖的框內
    for n,q in (('rex',(12,12,184,126)),('rin',(1498,12,1670,126))): save(F[q[1]:q[3],q[0]:q[2]],f'portraits/hud_{n}.webp',q=94)
def main():
    from concurrent.futures import ProcessPoolExecutor as E
    with E(3) as e: a,b,c=[e.submit(f) for f in (far,sea,dock)]; a,(s,sy),(k,al,top)=a.result(),b.result(),c.result()
    Y,X=np.mgrid[0:a.shape[0],0:W]; edge=np.interp(X,[0,1163,1168,1384,1388,W],[484,484,487,487,496,496]); save(a,'stage/sky.webp',np.clip(edge-Y+.5,0,1))
    save(s,'stage/sea.webp'); save(k,'stage/dock.webp',al)
    # 波光：把海面亮部依斜向雜訊分成三組，輪流閃爍
    L=s@[.3,.5,.2]; hi=np.clip((L-gaussian_filter(L,(1.5,14))-10)/38,0,1); r=np.random.default_rng(7); n=gaussian_filter(r.random((3,)+L.shape),(0,1.6,9)); n=(n-n.mean((1,2),keepdims=True))/n.std((1,2),keepdims=True); b=n.argmax(0)
    for i in range(3): save(np.clip(s*1.25+[58,40,14],0,255),f'stage/glint{i}.webp',gaussian_filter(hi*(b==i),.6)*.95,q=82)
    faces()
if __name__=='__main__': main()
