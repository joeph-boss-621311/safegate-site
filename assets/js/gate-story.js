(function(){
const track=document.getElementById('storyTrack'),host=document.getElementById('storySvg'),cap=document.getElementById('storyCap'),title=document.getElementById('storyTitle'),dotsEl=document.getElementById('storyDots');
if(!track||!host||!cap)return;
const NS='http://www.w3.org/2000/svg';
const cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const sm=x=>{x=cl(x);return x*x*(3-2*x)};
const seg=(t,a,b)=>cl((t-a)/(b-a));
const eo=x=>1-Math.pow(1-x,3);
const eb=x=>{const c=1.6;return 1+(c+1)*Math.pow(x-1,3)+c*Math.pow(x-1,2)};
const mk=(p,k,o,txt)=>{const e=document.createElementNS(NS,k);for(const a in o)e.setAttribute(a,o[a]);if(txt!=null)e.textContent=txt;p.appendChild(e);return e};
const G=(p)=>mk(p,'g',{});
const svg=document.createElementNS(NS,'svg');svg.setAttribute('role','img');svg.setAttribute('aria-label','Animation: you pay, SafeGate holds the payment in escrow, the seller ships, you confirm and the seller is paid');
svg.innerHTML='<defs><linearGradient id="sg-ag" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2ECC8A"/><stop offset="1" stop-color="#5E68E6"/></linearGradient><linearGradient id="sg-agh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2ECC8A"/><stop offset="1" stop-color="#5E68E6"/></linearGradient><linearGradient id="sg-or" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFC48A"/><stop offset="1" stop-color="#F0905A"/></linearGradient><linearGradient id="sg-rd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7B84EE" stop-opacity=".30"/><stop offset="1" stop-color="#7B84EE" stop-opacity="0"/></linearGradient><radialGradient id="sg-gl"><stop offset="0" stop-color="#FFF3C9"/><stop offset=".6" stop-color="#FFD98A" stop-opacity=".6"/><stop offset="1" stop-color="#FFD98A" stop-opacity="0"/></radialGradient><radialGradient id="sg-orb"><stop offset="0" stop-color="#2ECC8A" stop-opacity=".30"/><stop offset="1" stop-color="#2ECC8A" stop-opacity="0"/></radialGradient><radialGradient id="sg-orb2"><stop offset="0" stop-color="#5E68E6" stop-opacity=".34"/><stop offset="1" stop-color="#5E68E6" stop-opacity="0"/></radialGradient><filter id="sg-sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity=".28"/></filter><linearGradient id="sg-hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#46E3A4"/><stop offset="1" stop-color="#1B9C68"/></linearGradient><linearGradient id="sg-rf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8A92F5"/><stop offset="1" stop-color="#4650C9"/></linearGradient><linearGradient id="sg-sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7B84EE" stop-opacity=".26"/><stop offset="1" stop-color="#7B84EE" stop-opacity=".02"/></linearGradient><linearGradient id="sg-hl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FFF1B8" stop-opacity=".55"/><stop offset="1" stop-color="#FFF1B8" stop-opacity="0"/></linearGradient><linearGradient id="sg-gi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF8DC"/><stop offset="1" stop-color="#FFC25E"/></linearGradient><radialGradient id="sg-es"><stop offset="0" stop-color="#000" stop-opacity=".38"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient><clipPath id="sg-gc"><path d="M-126 0V-270A126 126 0 0 1 126 -270V0Z"/></clipPath></defs>';
host.appendChild(svg);
const camG=G(svg);
// parallax
let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const far=G(camG),mid=G(camG),world=G(camG);
for(let i=0;i<14;i++){const x=-700+i*210+rnd()*90,h=140+rnd()*260,w=70+rnd()*70;mk(far,'path',{d:`M${x} 560V${560-h+w/2}A${w/2} ${w/2} 0 0 1 ${x+w} ${560-h+w/2}V560Z`,fill:'url(#sg-sk)'});if(i%3==0)for(let k=0;k<3;k++)mk(far,'rect',{x:x+w/2-4+(k-1)*0,y:560-h*(.25+k*.2),width:8,height:8,rx:3,fill:'#FFE7A8',opacity:.35})}
for(let i=0;i<60;i++)mk(far,'circle',{cx:-700+rnd()*3400,cy:20+rnd()*300,r:.8+rnd()*1.6,class:'sg-star'});
for(let i=0;i<7;i++){mk(far,'circle',{cx:-300+i*420,cy:250+rnd()*160,r:170+rnd()*90,fill:i%2?'url(#sg-orb2)':'url(#sg-orb)'})}
for(let i=0;i<10;i++){const x=-600+i*420+rnd()*120,y=120+rnd()*220,w=120+rnd()*120;mk(mid,'rect',{x,y,width:w,height:26,rx:13,class:'sg-cloud'});mk(mid,'rect',{x:x+w*.25,y:y-16,width:w*.5,height:26,rx:13,class:'sg-cloud'})}
// road
mk(world,'rect',{x:-600,y:560,width:6600,height:260,fill:'url(#sg-rd)'});
const dashes=G(world);for(let i=0;i<64;i++)mk(dashes,'rect',{x:-500+i*100,y:640,width:54,height:9,rx:4.5,class:'sg-dash'});
const guide=mk(world,'path',{d:'M500 566H4600',fill:'none',stroke:'url(#sg-agh)','stroke-width':4,'stroke-linecap':'round',opacity:.7,pathLength:100,'stroke-dasharray':100,'stroke-dashoffset':100});
// builders (origin = base centre)
const shd=(g,w)=>mk(g,'ellipse',{cx:0,cy:2,rx:w,ry:12,fill:'url(#sg-es)'});
function house(p){const g=G(p);shd(g,140);mk(g,'rect',{x:52,y:-215,width:26,height:60,rx:6,fill:'#3A43B8'});mk(g,'rect',{x:-90,y:-130,width:180,height:130,rx:16,fill:'url(#sg-hg)'});mk(g,'path',{d:'M-110 -120L0 -210L110 -120Z',fill:'url(#sg-rf)',stroke:'url(#sg-rf)','stroke-width':16,'stroke-linejoin':'round'});mk(g,'rect',{x:-24,y:-86,width:48,height:86,rx:12,fill:'#F0905A'});mk(g,'rect',{x:-72,y:-100,width:34,height:34,rx:9,fill:'#FFE7A8'});mk(g,'rect',{x:38,y:-100,width:34,height:34,rx:9,fill:'#FFE7A8'});mk(g,'circle',{cx:-55,cy:-83,r:40,fill:'url(#sg-gl)',opacity:.5});mk(g,'circle',{cx:55,cy:-83,r:40,fill:'url(#sg-gl)',opacity:.5});return g}
function shop(p){const g=G(p);shd(g,150);mk(g,'rect',{x:-100,y:-140,width:200,height:140,rx:18,fill:'#fff',filter:'url(#sg-sh)'});for(let i=0;i<5;i++)mk(g,'path',{d:`M${-110+i*44} -140h44v34a22 22 0 0 1 -44 0Z`,fill:i%2?'#fff':'#F0905A',stroke:'#F0905A','stroke-width':2});mk(g,'rect',{x:-30,y:-80,width:60,height:80,rx:12,fill:'#5E68E6'});mk(g,'rect',{x:50,y:-84,width:36,height:36,rx:9,fill:'#D9F7EA'});return g}
const wheels=[];
function truck(p){const g=G(p);mk(g,'ellipse',{cx:-20,cy:14,rx:170,ry:12,fill:'url(#sg-es)'});mk(g,'path',{d:'M126 -62L420 -130V10L126 -40Z',fill:'url(#sg-hl)'});mk(g,'rect',{x:-150,y:-150,width:170,height:120,rx:16,fill:'url(#sg-or)'});mk(g,'rect',{x:-110,y:-125,width:50,height:26,rx:7,fill:'#fff',opacity:.85});mk(g,'path',{d:'M30 -125h50a20 20 0 0 1 17 10l28 45v40H30Z',fill:'#F25B5B'});mk(g,'path',{d:'M44 -108h34a10 10 0 0 1 9 5l18 30H44Z',fill:'#BFE4FF'});mk(g,'rect',{x:-150,y:-44,width:278,height:22,rx:11,fill:'#E04848'});for(const cx of[-90,60]){mk(g,'circle',{cx,cy:-18,r:30,fill:'#222'});const w=G(g);w.dataset.cx=cx;mk(w,'circle',{r:14,fill:'#bbb'});mk(w,'rect',{x:-3,y:-14,width:6,height:28,fill:'#777'});wheels.push(w)}return g}
function coin(p){const g=G(p);mk(g,'circle',{r:22,fill:'#FFC857',stroke:'#E8A32A','stroke-width':4});mk(g,'text',{'text-anchor':'middle',y:9,'font-size':26,'font-weight':700,fill:'#B9770E'},'₦');return g}
function chip(p,txt,w,grad){const g=G(p);mk(g,'rect',{x:-w/2,y:-30,width:w,height:60,rx:30,fill:grad?'url(#sg-agh)':'#fff',filter:'url(#sg-sh)'});mk(g,'text',{'text-anchor':'middle',y:9,'font-size':24,'font-weight':700,fill:grad?'#fff':'#0B7A4B'},txt);return g}
function shieldP(p,s){const g=G(p);mk(g,'path',{d:`M0 ${-s}L${s*.8} ${-s*.6}V${s*.1}C${s*.8} ${s*.6} ${s*.3} ${s*.9} 0 ${s}C${-s*.3} ${s*.9} ${-s*.8} ${s*.6} ${-s*.8} ${s*.1}V${-s*.6}Z`,fill:'url(#sg-ag)','stroke-linejoin':'round'});mk(g,'path',{d:`M${-s*.32} 0 l${s*.22} ${s*.24} l${s*.42} ${-s*.46}`,fill:'none',stroke:'#fff','stroke-width':s*.16,'stroke-linecap':'round','stroke-linejoin':'round'});return g}
// phone (buyer)
svg.querySelector('defs').insertAdjacentHTML('beforeend','<linearGradient id="sg-bz" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4A5275"/><stop offset=".5" stop-color="#10152A"/><stop offset="1" stop-color="#2B3150"/></linearGradient><linearGradient id="sg-im" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFB27A"/><stop offset="1" stop-color="#F0647E"/></linearGradient><clipPath id="sg-pc"><rect x="-128" y="-528" width="256" height="516" rx="38"/></clipPath><clipPath id="sg-cc"><rect x="-128" y="-430" width="256" height="418"/></clipPath>');
const FF="Inter,'Segoe UI',Arial,sans-serif";
const tx=(p,x,y,t,o)=>mk(p,'text',Object.assign({x,y,'font-family':FF},o),t);
const phoneG=G(world);const ph=G(phoneG);
mk(ph,'rect',{x:-142,y:-540,width:284,height:540,rx:50,fill:'url(#sg-bz)',filter:'url(#sg-sh)'});
mk(ph,'rect',{x:-141,y:-539,width:282,height:538,rx:49,fill:'none',stroke:'#fff','stroke-opacity':.18,'stroke-width':2});
for(const [y,h] of [[-430,34],[-380,60],[-310,60]])mk(ph,'rect',{x:-146,y,width:5,height:h,rx:2.5,fill:'#2B3150'});
mk(ph,'rect',{x:141,y:-390,width:5,height:84,rx:2.5,fill:'#2B3150'});
const scr=G(ph);scr.setAttribute('clip-path','url(#sg-pc)');
mk(scr,'rect',{x:-128,y:-528,width:256,height:516,fill:'#EAEFF8'});
const chatClip=G(scr);chatClip.setAttribute('clip-path','url(#sg-cc)');const chatIn=G(chatClip);
for(let i=0;i<9;i++)for(let j=0;j<6;j++)mk(chatIn,'circle',{cx:-110+j*44+(i%2)*22,cy:-420+i*48,r:1.6,fill:'#C9D2E6',opacity:.7});
// header
mk(scr,'rect',{x:-128,y:-528,width:256,height:98,fill:'#fff'});mk(scr,'rect',{x:-128,y:-431,width:256,height:1.5,fill:'#DDE3ED'});
tx(scr,-100,-503,'9:41',{'font-size':14,'font-weight':700,fill:'#0B1020'});mk(scr,'rect',{x:-42,y:-520,width:84,height:24,rx:12,fill:'#0B1020'});
for(let i=0;i<4;i++)mk(scr,'rect',{x:64+i*6,y:-510-i*2.5,width:4,height:5+i*2.5,rx:1,fill:'#0B1020'});mk(scr,'rect',{x:92,y:-516,width:22,height:11,rx:3.5,fill:'none',stroke:'#0B1020','stroke-width':1.4});mk(scr,'rect',{x:94,y:-514,width:15,height:7,rx:2,fill:'#2ECC8A'});
mk(scr,'path',{d:'M-108 -462l-8 8 8 8',fill:'none',stroke:'#5E68E6','stroke-width':3,'stroke-linecap':'round','stroke-linejoin':'round'});
mk(scr,'circle',{cx:-82,cy:-454,r:19,fill:'url(#sg-ag)'});tx(scr,-82,-448,'A',{'font-size':18,'font-weight':700,fill:'#fff','text-anchor':'middle'});
tx(scr,-56,-458,"Amaka's Closet",{'font-size':15,'font-weight':700,fill:'#0B1020'});
mk(scr,'circle',{cx:-52,cy:-442,r:4,fill:'#2ECC8A'});tx(scr,-44,-438,'online · verified seller',{'font-size':11,fill:'#5C6A82'});
// messages
const mg=()=>G(chatIn);
const m1=mg();mk(m1,'path',{d:'M110 -372L130 -362L96 -368Z',fill:'url(#sg-ag)'});mk(m1,'rect',{x:-70,y:-408,width:196,height:40,rx:20,fill:'url(#sg-ag)'});tx(m1,-58,-383,'Hi, is this still available?',{'font-size':13.5,'font-weight':500,fill:'#fff'});tx(m1,106,-374,'✓✓',{'font-size':8,fill:'#fff','text-anchor':'end',opacity:.85});
const typ=mg();mk(typ,'rect',{x:-118,y:-350,width:64,height:34,rx:17,fill:'#fff'});const dots=[0,1,2].map(i=>mk(typ,'circle',{cx:-98+i*16,cy:-333,r:4,fill:'#8A95A8'}));
const card=mg();mk(card,'path',{d:'M-104 -236L-124 -226L-90 -232Z',fill:'#fff'});mk(card,'rect',{x:-118,y:-352,width:198,height:124,rx:20,fill:'#fff'});mk(card,'rect',{x:-110,y:-344,width:182,height:66,rx:14,fill:'url(#sg-im)'});
mk(card,'path',{d:'M-72 -296C-62 -316 -42 -318 -32 -306L-6 -300C14 -298 40 -296 48 -288L48 -284H-72Z',fill:'#fff',opacity:.95});mk(card,'rect',{x:-74,y:-286,width:124,height:6,rx:3,fill:'#fff',opacity:.6});
tx(card,-106,-258,'Air Runner sneakers',{'font-size':13,'font-weight':700,fill:'#1B2142'});tx(card,-106,-238,'₦47,500',{'font-size':18,'font-weight':800,fill:'#0B7A4B'});tx(card,70,-236,'9:41',{'font-size':9,fill:'#8A95A8','text-anchor':'end'});
const m3=mg();mk(m3,'path',{d:'M-104 -182L-124 -172L-90 -178Z',fill:'#fff'});mk(m3,'rect',{x:-118,y:-216,width:224,height:40,rx:20,fill:'#fff'});tx(m3,-106,-191,"Yes! Pay with SafeGate, it's safe.",{'font-size':13,fill:'#1B2142'});
const m4=mg();mk(m4,'path',{d:'M110 -126L130 -116L96 -122Z',fill:'url(#sg-ag)'});mk(m4,'rect',{x:-14,y:-170,width:140,height:40,rx:20,fill:'url(#sg-ag)'});tx(m4,-2,-145,'Great, paying now.',{'font-size':13.5,'font-weight':500,fill:'#fff'});
// input bar
mk(scr,'rect',{x:-128,y:-62,width:256,height:50,fill:'#fff',opacity:.0});
// scrim + pay sheet
const scrim=mk(scr,'rect',{x:-128,y:-528,width:256,height:516,fill:'#0B1020',opacity:0});
const sheet=G(scr);mk(sheet,'path',{d:'M-128 0V-148A34 34 0 0 1 -94 -182H94A34 34 0 0 1 128 -148V0Z',fill:'#fff',filter:'url(#sg-sh)'});mk(sheet,'rect',{x:-22,y:-174,width:44,height:5,rx:2.5,fill:'#D5DBE8'});
const shi=shieldP(sheet,15);shi.setAttribute('transform','translate(-98 -146)');tx(sheet,-76,-142,'Pay with SafeGate',{'font-size':16,'font-weight':700,fill:'#0B1020'});tx(sheet,-76,-126,'Held in escrow while the seller ships',{'font-size':10.5,fill:'#5C6A82'});
const btn=mk(sheet,'rect',{x:-104,y:-104,width:208,height:50,rx:25,fill:'url(#sg-ag)'});const btnT=tx(sheet,0,-73,'Pay now',{'font-size':17,'font-weight':700,fill:'#fff','text-anchor':'middle'});
mk(sheet,'rect',{x:-36,y:-24,width:72,height:5,rx:2.5,fill:'#0B1020',opacity:.8});
const ripple=mk(sheet,'circle',{cx:0,cy:-79,r:10,fill:'none',stroke:'#fff','stroke-width':4,opacity:0});
// gate
const gateG=G(world);const gate=G(gateG);
shd(gate,190);mk(gate,'path',{d:'M-150 0V-270A150 150 0 0 1 150 -270V0Z',fill:'rgba(255,255,255,.10)',stroke:'url(#sg-ag)','stroke-width':9,filter:'url(#sg-sh)'});
const gin=G(gate);gin.setAttribute('clip-path','url(#sg-gc)');
mk(gin,'rect',{x:-130,y:-400,width:260,height:400,fill:'url(#sg-gi)'});mk(gin,'path',{d:'M0 -190L-130 0H-70ZM0 -190L-20 0H30ZM0 -190L70 0H130Z',fill:'#fff',opacity:.28});mk(gin,'circle',{cx:0,cy:-190,r:46,fill:'#fff',opacity:.6});
const dL=G(gin),dR=G(gin);
mk(dL,'rect',{x:-126,y:-400,width:126,height:400,fill:'url(#sg-ag)'});mk(dL,'rect',{x:-28,y:-230,width:10,height:90,rx:5,fill:'#fff',opacity:.8});
mk(dR,'rect',{x:0,y:-400,width:126,height:400,fill:'url(#sg-ag)'});mk(dR,'rect',{x:18,y:-230,width:10,height:90,rx:5,fill:'#fff',opacity:.8});
mk(dL,'path',{d:'M-126 0V-270A126 126 0 0 1 0 -396V0Z',fill:'#000',opacity:.0});
const lockS=shieldP(gate,52);
const gGlow=mk(gateG,'circle',{cx:0,cy:-200,r:230,fill:'url(#sg-orb)',opacity:0});gateG.insertBefore(gGlow,gate);
const heldC=chip(gateG,'Held in escrow',230,true);
// shop, truck, house
const shopG=G(world);const shopB=shop(shopG);
const orderC=chip(shopG,'New order',170,false);
const paidC=chip(shopG,'Seller paid',190,true);
const houseG=G(world);house(houseG);
const confC=chip(houseG,'✓ Confirmed',210,false);
const dayC=chip(houseG,'7 days to check',250,false);
const stepBox=G(houseG);mk(stepBox,'rect',{x:-20,y:-34,width:40,height:34,rx:7,fill:'url(#sg-or)'});
const truckG=G(world);truck(truckG);
const parcels=[0,1].map(()=>{const g=G(world);mk(g,'rect',{x:-22,y:-34,width:44,height:34,rx:8,fill:'url(#sg-or)'});mk(g,'rect',{x:-4,y:-34,width:8,height:34,fill:'#fff',opacity:.6});return g});
const coinsIn=[0,1,2].map(()=>coin(world)),coinsOut=[0,1,2].map(()=>coin(world));
const trail=n=>Array.from({length:n},()=>mk(world,'circle',{r:5,fill:'#FFC857'}));
const trIn=coinsIn.map(()=>trail(5)),trOut=coinsOut.map(()=>trail(5));
const T=(g,x,y,s=1,r=0)=>g.setAttribute('transform',`translate(${x} ${y}) scale(${s}) rotate(${r})`);
const pop=(g,x,y,t,a,b=.55)=>{const k=eo(seg(t,a,a+b));T(g,x,y+(1-k)*26,1);g.setAttribute('opacity',k)};
const CAMK=[[0,600,1],[3.2,600,1],[3.8,1000,1],[5.2,1700,1.04],[6.4,1700,1.04],[7.6,2800,1],[9.0,2950,1],[14,4400,1],[16.4,4600,1],[18.4,2250,.84],[20,2250,.8]];
function cam(t){for(let i=0;i<CAMK.length-1;i++){const a=CAMK[i],b=CAMK[i+1];if(t<=b[0]){const k=sm((t-a[0])/(b[0]-a[0]));return[a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k]}}const l=CAMK[CAMK.length-1];return[l[1],l[2]]}
const arc=(a,b,s,h)=>[a[0]+(b[0]-a[0])*s,a[1]+(b[1]-a[1])*s-Math.sin(s*Math.PI)*h];
const PX=500,PY=505,GX=1700,GY=560,SX=2800,SY=560,HX=4600,HY=560;
const CAPS=[[0.3,'Found it on WhatsApp or Instagram'],[2.3,'You pay. SafeGate holds it in escrow.'],[7.0,'The seller ships. You track it.'],[14.2,'You check and confirm.'],[17.6,'The seller is paid.'],[19.4,'']];
let capIdx=-1,vbW=0;
function setVB(){const w=innerWidth<700?680:1200;if(w!==vbW){vbW=w;svg.setAttribute('viewBox',`${600-w/2} 70 ${w} ${w<700?640:570}`)}}
const DOTS=[0.3,2.8,7.0,14.2,17.6];
if(dotsEl){dotsEl.innerHTML='';DOTS.forEach(()=>{const s=document.createElement('span');dotsEl.appendChild(s)})}
function setT(t){
 setVB();
 const [cx,z]=cam(t);
 camG.setAttribute('transform',`translate(600 330) scale(${z}) translate(${-cx} -330)`);
 far.setAttribute('transform',`translate(${cx*.72} 0)`);
 mid.setAttribute('transform',`translate(${cx*.45} 0)`);
 guide.setAttribute('stroke-dashoffset',100*(1-seg(cx,600,4600)));
 // phone
 const bob=Math.sin(t*1.6)*6;T(phoneG,PX,PY+bob,.78);
 const fadePhone=1-seg(t,4.6,6.2)*0.0;
 const pp_=(g,a)=>{const k=eo(seg(t,a,a+.4));g.setAttribute('transform',`translate(0 ${(1-k)*22})`);g.setAttribute('opacity',k)};
 pp_(m1,.3);pp_(m3,1.6);pp_(m4,2.0);
 const tv=seg(t,.7,.85)*(1-seg(t,1.2,1.3));typ.setAttribute('opacity',tv);dots.forEach((d,k)=>d.setAttribute('cy',-333-Math.max(0,Math.sin(t*9+k*1.2))*4));pp_(card,1.2);card.setAttribute('opacity',seg(t,1.25,1.5));
 chatIn.setAttribute('transform',`translate(0 ${-62*sm(seg(t,1.9,2.4))})`);
 const sk=sm(seg(t,2.1,2.7));sheet.setAttribute('transform',`translate(0 ${(1-sk)*200})`);scrim.setAttribute('opacity',.28*sk);
 const rp=seg(t,2.9,3.4);ripple.setAttribute('opacity',rp>0&&rp<1?.9-rp*.9:0);ripple.setAttribute('r',10+rp*40);
 btnT.textContent=t>3.5?'✓ Sent to escrow':'Pay now';btn.setAttribute('fill',t>3.5?'#1B9C68':'url(#sg-ag)');
 // coins in
 coinsIn.forEach((c,i)=>{const s=seg(t,3.4+i*.22,4.9+i*.22);const p=arc([PX,PY+bob-62],[GX,GY-200],eo(s),230);T(c,p[0],p[1],1,s*360);c.setAttribute('opacity',s>0&&s<.985?1:0);
  trIn[i].forEach((d,k)=>{const q=cl(s-k*.035);const pp=arc([PX,PY+bob-62],[GX,GY-200],eo(q),230);d.setAttribute('cx',pp[0]);d.setAttribute('cy',pp[1]);d.setAttribute('r',5-k*.8);d.setAttribute('opacity',s>0&&s<.985&&q>0?.55-k*.1:0)})});
 // gate
 const dc=sm(seg(t,4.8,5.5))*(1-sm(seg(t,17.7,18.5)));
 T(gateG,GX,GY,1);dL.setAttribute('transform',`translate(${-130*(1-dc)} 0)`);dR.setAttribute('transform',`translate(${130*(1-dc)} 0)`);
 T(lockS,0,-215,(.001+dc)*(1+.08*Math.sin(t*3)),0);lockS.setAttribute('opacity',dc);
 gGlow.setAttribute('opacity',(.9*dc+.5*sm(seg(t,17.7,18.6))*(1-dc)));
 T(heldC,0,-420-6*Math.sin(t*2),eb(seg(t,5.4,6.0))*(1-sm(seg(t,17.6,18.0)))||.001);
 // shop
 T(shopG,SX,SY,1);const oc=eb(seg(t,7.6,8.1))*(1-sm(seg(t,9.2,9.6)));T(orderC,0,-190,oc||.001);
 T(paidC,0,-190,eb(seg(t,19.2,19.7))||.001);
 // parcel 1: shop -> truck
 const TS=3150,TE=4350;const tk=sm(seg(t,9.2,14.0));const tx=TS+(TE-TS)*tk;
 T(truckG,tx,590,1);wheels.forEach(w=>w.setAttribute('transform',`translate(${w.dataset.cx} -18) rotate(${tx*1.1})`));
 const p1=seg(t,8.3,9.1);const pp1=arc([SX,SY-70],[TS-30,SY-120],eo(p1),140);T(parcels[0],pp1[0],pp1[1],1,p1*20);parcels[0].setAttribute('opacity',p1>0&&p1<.985?1:0);
 // parcel 2: truck -> doorstep
 const p2=seg(t,14.2,15.1);const pp2=arc([tx+10,SY-150],[HX+70,SY],eo(p2),150);T(parcels[1],pp2[0],pp2[1],1,p2*-20);parcels[1].setAttribute('opacity',p2>0?1:0);
 T(stepBox,70,0,1);stepBox.setAttribute('opacity',0);
 // house
 T(houseG,HX,HY,1);T(dayC,0,-250,eb(seg(t,15.3,15.9))||.001);T(confC,0,-310,eb(seg(t,15.9,16.5))||.001);
 // coins out
 coinsOut.forEach((c,i)=>{const s=seg(t,18.2+i*.22,19.4+i*.22);const p=arc([GX,GY-200],[SX,SY-120],eo(s),220);T(c,p[0],p[1],1,s*360);c.setAttribute('opacity',s>0&&s<.985?1:0);
  trOut[i].forEach((d,k)=>{const q=cl(s-k*.035);const pp=arc([GX,GY-200],[SX,SY-120],eo(q),220);d.setAttribute('cx',pp[0]);d.setAttribute('cy',pp[1]);d.setAttribute('r',5-k*.8);d.setAttribute('opacity',s>0&&s<.985&&q>0?.55-k*.1:0)})});
 // caption + dots + title
 let idx=-1;for(let i=0;i<CAPS.length;i++)if(t>=CAPS[i][0])idx=i;
 if(idx!==capIdx){capIdx=idx;cap.style.opacity=0;setTimeout(()=>{cap.textContent=idx>=0?CAPS[idx][1]:'';cap.style.opacity=cap.textContent?1:0},140)}
 if(dotsEl)[...dotsEl.children].forEach((d,i)=>d.classList.toggle('on',i<=idx&&idx<5));
 const tt=sm(seg(t,19.0,19.8));if(title){title.style.opacity=tt;title.style.transform=`translateY(${(1-tt)*24}px) scale(${.96+.04*tt})`}
 svg.style.opacity=1-.82*tt;
}
const END=19.8;const map=p=>p<.2?p/.2*3.2:3.2+(p-.2)/.8*(END-3.2);let cur=0,tgt=0,raf=0;
const prog=()=>{const r=track.getBoundingClientRect();return cl(-r.top/Math.max(1,r.height-innerHeight))};
function frame(){cur+=(tgt-cur)*.085;if(Math.abs(tgt-cur)<.0006)cur=tgt;setT(map(cur));raf=cur===tgt?0:requestAnimationFrame(frame)}
function onS(){tgt=prog();if(!raf)raf=requestAnimationFrame(frame)}
if(matchMedia('(prefers-reduced-motion: reduce)').matches){setT(19.9);cap.textContent='';}
else{addEventListener('scroll',onS,{passive:true});addEventListener('resize',onS);tgt=cur=prog();setT(map(cur))}
})();
