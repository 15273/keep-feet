
/* ---------- helpers ---------- */
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=n=>Math.round(n).toLocaleString('he-IL');
const r1=n=>Math.round(n*10)/10;
/** RTL-safe a/b ratios; keep numbers LTR-isolated so consumed/target never flip. Unit is Hebrew. */
const ratioHtml=(a,b,unit='')=>{
  const A=typeof a==='number'?fmt(a):String(a??'');
  const B=typeof b==='number'?fmt(b):String(b??'');
  return `<span class="ratio num" style="white-space:nowrap" dir="ltr"><bdi>${A}</bdi> / <bdi>${B}</bdi>${unit?` ${unit}`:''}</span>`;
};
const gUnit=n=>`<span class="num" dir="ltr"><bdi>${typeof n==='number'?r1(n):n}</bdi> גר׳</span>`;
const DAYN=['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'];
const SHORT=['א׳','ב׳','ג׳','ד׳','ה׳','ו׳','ש׳'];
const TODAY=8;
const rt=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
const ICON={
 home:'<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
 cal:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
 dumb:'<path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12"/>',
 food:'<path d="M7 3v8a2 2 0 0 0 2 2v8M11 3v8a2 2 0 0 1-2 2M17 3c-2 2-3 5-3 8h3v10"/>',
 chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
 check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
 back:'<path d="M9 5l7 7-7 7"/>',
 lib:'<path d="M5 4h4v16H5zM11 4h4v16h-4zM17.5 5l3.5 1-3 14-3.5-1z"/>',
 tpl:'<rect x="5" y="4" width="14" height="17" rx="3"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
 users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 5a3.5 3.5 0 0 1 0 7M18.5 14c2 .8 3 2.8 3.2 6"/>',
 bell:'<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z"/><path d="M10 21h4"/>',bag:'<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
 up:'<path d="M6 15l6-6 6 6"/>',down:'<path d="M6 9l6 6 6-6"/>',x:'<path d="M6 6l12 12M18 6L6 18"/>'
};
const svgI=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

/* ---------- exercise animation engine (figure driven by 2-bone IK; side view + one front view) ---------- */
const D=Math.PI/180,LEN={t:34,th:28,sh:28,ua:20,fa:19};
const fk=(a,deg,l)=>({x:a.x+l*Math.cos(deg*D),y:a.y+l*Math.sin(deg*D)});
function ik(a,b,l1,l2,pref){
  const dx=b.x-a.x,dy=b.y-a.y;let d=Math.hypot(dx,dy);d=Math.max(1,Math.min(d,l1+l2-.01));
  const base=Math.atan2(dy,dx),c=(l1*l1+d*d-l2*l2)/(2*l1*d),an=Math.acos(Math.max(-1,Math.min(1,c)));
  const p={x:a.x+l1*Math.cos(base+an),y:a.y+l1*Math.sin(base+an)},q={x:a.x+l1*Math.cos(base-an),y:a.y+l1*Math.sin(base-an)};
  const better={up:(m,n)=>m.y<n.y,down:(m,n)=>m.y>n.y,fwd:(m,n)=>m.x>n.x,back:(m,n)=>m.x<n.x}[pref];
  return better(p,q)?p:q;
}
const STAND={head:{x:106,y:31},sh:{x:100,y:42},hip:{x:97,y:76},knee:{x:99,y:104},foot:{x:96,y:130}};
const benchBase=()=>{const sh={x:98,y:91},hip={x:62,y:91},foot={x:34,y:128};return{head:{x:111,y:88},sh,hip,knee:ik(hip,foot,LEN.th,LEN.sh,'up'),foot}};
function squatPose(u,g){const foot={x:100,y:130},hip={x:100-30*u,y:80+30*u},knee=ik(hip,foot,LEN.th,LEN.sh,'fwd'),ln=(8+38*u)*D,
  sh={x:hip.x+LEN.t*Math.sin(ln),y:hip.y-LEN.t*Math.cos(ln)},wr=g?{x:sh.x+13,y:sh.y+12}:{x:sh.x+10,y:sh.y+2};
  return{head:{x:sh.x+6,y:sh.y-12},sh,hip,knee,foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'down'),wr,eq:g?'db':'plate',eqAt:g?wr:{x:sh.x-3,y:sh.y-3},hl:{x:hip.x-5,y:hip.y+2},eff:u}}
const POSE={
 bench(u){const b=benchBase(),wr={x:98,y:52+u*32};return{...b,elb:ik(b.sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'plate',hl:{x:96,y:86},eff:1-u}},
 incline(u){const sh={x:90,y:70},hip={x:62,y:100},foot={x:84,y:128},knee=ik(hip,foot,LEN.th,LEN.sh,'up'),s=36-24*u,wr={x:sh.x-.73*s,y:sh.y-.68*s};
   return{head:{x:100,y:60},sh,hip,knee,foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'down'),wr,eq:'db',hl:{x:sh.x-5,y:sh.y-6},eff:1-u}},
 pushdown(u){const elb={x:104,y:62},wr=fk(elb,-80+160*u,LEN.fa);return{...STAND,elb,wr,eq:'handle',cable:{x:130,y:6},hl:{x:98,y:60},eff:u}},
 ovext(u){const sh={x:100,y:44},elb={x:98,y:22},wr=fk(elb,150-240*u,LEN.fa);return{...STAND,head:{x:110,y:34},sh,elb,wr,eq:'db',hl:{x:92,y:26},eff:u}},
 row(u){const hip={x:76,y:82},sh=fk(hip,-22,LEN.t),foot={x:84,y:130},knee=ik(hip,foot,LEN.th,LEN.sh,'fwd'),wr={x:sh.x+4-12*u,y:sh.y+34-22*u};
   return{head:fk(sh,-10,13),sh,hip,knee,foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'plate',hl:{x:sh.x-8,y:sh.y+2},eff:u}},
 pulldown(u){const sh={x:78,y:72},wr={x:90,y:38+30*u};
   return{head:{x:82,y:60},sh,hip:{x:76,y:106},knee:{x:106,y:102},foot:{x:108,y:130},elb:ik(sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'bar',cable:{x:96,y:4},hl:{x:sh.x-7,y:sh.y+4},eff:u}},
 curl(u){const elb={x:103,y:62},wr=fk(elb,88-140*u,LEN.fa);return{...STAND,elb,wr,eq:'db',hl:{x:108,y:54},eff:u}},
 squat(u){return squatPose(u,false)},
 goblet(u){return squatPose(u,true)},
 rdl(u){const hip={x:92-18*u,y:78},foot={x:96,y:130},knee=ik(hip,foot,LEN.th,LEN.sh,'fwd'),a=(6+66*u)*D,
   sh={x:hip.x+LEN.t*Math.sin(a),y:hip.y-LEN.t*Math.cos(a)},wr={x:sh.x+4,y:sh.y+35};
   return{head:{x:sh.x+8*Math.sin(a)+4,y:sh.y-12*Math.cos(a)},sh,hip,knee,foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'fwd'),wr,eq:'plate',hl:{x:hip.x-7,y:hip.y+14},eff:u}},
 ohp(u){const sh={x:100,y:44},wr={x:106-5*u,y:44-38*u};return{...STAND,sh,head:{x:106,y:33},elb:ik(sh,wr,LEN.ua,LEN.fa,'fwd'),wr,eq:'plate',hl:{x:sh.x-1,y:sh.y-4},eff:u}},
 fraise(u){const sh=STAND.sh,a=88-88*u;return{...STAND,elb:fk(sh,a,LEN.ua),wr:fk(sh,a,LEN.ua+LEN.fa),eq:'db',hl:{x:sh.x+4,y:sh.y-2},eff:u}},
 pushup(u){const foot={x:36,y:127},th=(24-14*u)*D,L=90,sh={x:foot.x+L*Math.cos(th),y:foot.y-L*Math.sin(th)},
   hip={x:foot.x+56/90*(sh.x-foot.x),y:foot.y+56/90*(sh.y-foot.y)},knee=ik(hip,foot,LEN.th,LEN.sh,'up'),wr={x:128,y:127};
   return{head:{x:sh.x+12,y:sh.y-6},sh,hip,knee,foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'none',hl:{x:sh.x-6,y:sh.y+6},eff:u}},
 pullup(u){const wr={x:100,y:16},sh={x:100,y:54-30*u},hip={x:sh.x-4,y:sh.y+34},foot={x:hip.x-12,y:hip.y+40},knee=ik(hip,foot,LEN.th,LEN.sh,'fwd');
   return{head:{x:sh.x+5,y:sh.y-12-2*u},sh,hip,knee,foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'none',hl:{x:sh.x-7,y:sh.y+9},eff:u}},
 deadlift(u){const hip={x:94-26*u,y:78+16*u},foot={x:96,y:130},knee=ik(hip,foot,LEN.th,LEN.sh,'fwd'),a=(8+52*u)*D,
   sh={x:hip.x+LEN.t*Math.sin(a),y:hip.y-LEN.t*Math.cos(a)},wr={x:sh.x+2,y:Math.min(sh.y+38,112)};
   return{head:{x:sh.x+8*Math.sin(a)+4,y:sh.y-12*Math.cos(a)},sh,hip,knee,foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'fwd'),wr,eq:'plate',hl:{x:hip.x-5,y:hip.y-7},eff:u}},
 lunge(u){const hip={x:88,y:78+24*u},f1={x:114,y:130},f2={x:60,y:130},sh={x:hip.x+3,y:hip.y-34},wr={x:sh.x+2,y:sh.y+38};
   return{head:{x:sh.x+6,y:sh.y-12},sh,hip,knee:ik(hip,f1,LEN.th,LEN.sh,'fwd'),foot:f1,leg2:{knee:ik(hip,f2,LEN.th,LEN.sh,'down'),foot:f2},elb:ik(sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'db',hl:{x:hip.x+9,y:hip.y+8},eff:u}},
 hipthrust(u){const sh={x:46,y:91},ph=(45-45*u)*D,hip={x:sh.x+34*Math.cos(ph),y:sh.y+34*Math.sin(ph)},foot={x:112,y:129},wr={x:hip.x+2,y:hip.y-9};
   return{head:{x:34,y:88},sh,hip,knee:ik(hip,foot,LEN.th,LEN.sh,'up'),foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'down'),wr,eq:'plate',eqAt:{x:hip.x+3,y:hip.y-10},hl:{x:hip.x,y:hip.y+1},eff:u}},
 legpress(u){const hip={x:56,y:112},sh={x:26,y:96},d=55-33*u,foot={x:hip.x+d*.866,y:hip.y-d*.5},knee=ik(hip,foot,LEN.th,LEN.sh,'up'),wr={x:hip.x-4,y:hip.y-10};
   return{head:{x:15,y:88},sh,hip,knee,foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'down'),wr,eq:'pad',eqAt:{x:foot.x+5,y:foot.y-3},hl:{x:(hip.x+knee.x)/2,y:(hip.y+knee.y)/2},eff:u,toe:null}},
 legext(u){const hip={x:62,y:100},sh={x:58,y:66},knee={x:92,y:100},foot=fk(knee,90-90*u,LEN.sh),wr={x:hip.x+4,y:hip.y-8};
   return{head:{x:60,y:54},sh,hip,knee,foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'handle',eqAt:foot,hl:{x:(hip.x+knee.x)/2,y:hip.y-4},eff:u}},
 legcurl(u){const hip={x:112,y:104},sh={x:78,y:104},knee={x:140,y:104},foot=fk(knee,-120*u,LEN.sh),wr={x:54,y:108};
   return{head:{x:65,y:101},sh,hip,knee,foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'up'),wr,eq:'handle',eqAt:foot,hl:{x:128,y:101},eff:u,toe:null}},
 calf(u){const dy=-8-12*u,sh={x:100,y:42+dy},wr={x:102,y:80+dy};
   return{head:{x:106,y:31+dy},sh,hip:{x:97,y:76+dy},knee:{x:99,y:104+dy},foot:{x:96,y:130+dy},elb:ik(sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'db',hl:{x:96,y:119+dy},eff:u,toe:{x:108,y:122}}},
 crunch(u){const hip={x:104,y:125},foot={x:128,y:126},al=40*u*D,sh={x:hip.x-34*Math.cos(al),y:hip.y-34*Math.sin(al)},hd=al+15*D,head={x:sh.x-13*Math.cos(hd),y:sh.y-13*Math.sin(hd)},wr={x:head.x+3,y:head.y+3};
   return{head,sh,hip,knee:ik(hip,foot,LEN.th,LEN.sh,'up'),foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'up'),wr,eq:'none',hl:{x:(hip.x+sh.x)/2,y:(hip.y+sh.y)/2-2},eff:u}},
 plank(u){const foot={x:36,y:127},sh={x:122,y:106},hip0={x:foot.x+56/90*(sh.x-foot.x),y:foot.y+56/90*(sh.y-foot.y)},hip={x:hip0.x,y:hip0.y-2+3*u};
   return{head:{x:sh.x+12,y:sh.y-5},sh,hip,knee:ik(hip,foot,LEN.th,LEN.sh,'up'),foot,elb:{x:121,y:126},wr:{x:139,y:126},eq:'none',hl:{x:hip.x+14,y:hip.y+3},eff:.55+.3*u}},
 shrug(u){const dy=-6*u,sh={x:100,y:42+dy},wr={x:102,y:80+dy};return{...STAND,sh,head:{x:106,y:31+dy*.5},elb:ik(sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'db',hl:{x:sh.x-6,y:sh.y-5},eff:u}},
 facepull(u){const sh={x:100,y:44},wr={x:139-33*u,y:42-8*u};return{...STAND,sh,elb:ik(sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'handle',cable:{x:152,y:34},hl:{x:sh.x-4,y:sh.y-2},eff:u}},
 seatedrow(u){const hip={x:66,y:98},sh={x:70-4*u,y:64},wr={x:sh.x+36-29*u,y:sh.y+12+12*u},foot={x:120,y:110};
   return{head:{x:sh.x+4,y:52},sh,hip,knee:ik(hip,foot,LEN.th,LEN.sh,'up'),foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'handle',cable:{x:150,y:100},hl:{x:sh.x-6,y:sh.y+10},eff:u}},
 chestfly(u){const b=benchBase(),wr={x:98,y:84-32*u};return{...b,elb:ik(b.sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'db',hl:{x:96,y:86},eff:u}},
 cablefly(u){const sh={x:100,y:44},wr={x:sh.x+2+34*u,y:sh.y+4+14*u};return{...STAND,elb:ik(sh,wr,LEN.ua,LEN.fa,'down'),wr,eq:'handle',cable:{x:152,y:6},hl:{x:sh.x+4,y:sh.y+6},eff:u}},
 skull(u){const b=benchBase(),elb={x:98,y:71},wr=fk(elb,-90+90*u,LEN.fa);return{...b,elb,wr,eq:'plate',hl:{x:98,y:81},eff:u}},
 dips(u){const wr={x:100,y:74},sh={x:100,y:36+16*u},hip={x:sh.x-4,y:sh.y+34},foot={x:hip.x-12,y:hip.y+42};
   return{head:{x:sh.x+4,y:sh.y-13},sh,hip,knee:ik(hip,foot,LEN.th,LEN.sh,'fwd'),foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'none',hl:{x:sh.x-5,y:sh.y+7},eff:u}},
 legraise(u){const wr={x:100,y:4},sh={x:100,y:42},hip={x:97,y:74},ph=90-85*u,knee=fk(hip,ph,LEN.th),foot=fk(knee,ph,LEN.sh);
   return{head:{x:104,y:30},sh,hip,knee,foot,elb:ik(sh,wr,LEN.ua,LEN.fa,'back'),wr,eq:'none',hl:{x:hip.x+4,y:hip.y-8},eff:u,toe:null}}
};
/* front view (arms moving sideways) */
const FRONT={
 latraise(u){const a=(4+82*u)*D,sh=[{x:86,y:46},{x:114,y:46}],arm=(s,k)=>{const e={x:s.x+k*20*Math.sin(a),y:s.y+20*Math.cos(a)},b=a*.93,w={x:e.x+k*19*Math.sin(b),y:e.y+19*Math.cos(b)};return[e,w]};
   return{L:arm(sh[0],-1),R:arm(sh[1],1),sh,eff:u}}
};
const MUSLAB={bench:'חזה',incline:'חזה עליון',pushdown:'יד אחורית',ovext:'יד אחורית',row:'גב',pulldown:'גב רחב',curl:'יד קדמית',squat:'רגליים וישבן',goblet:'רגליים וישבן',rdl:'ירכיים אחוריות',ohp:'כתפיים',fraise:'כתף קדמית',pushup:'חזה',pullup:'גב רחב',deadlift:'גב תחתון וישבן',lunge:'רגליים וישבן',hipthrust:'ישבן',legpress:'רגליים',legext:'ירך קדמית',legcurl:'ירך אחורית',calf:'שוקיים',crunch:'בטן',plank:'ליבה',shrug:'טרפז',facepull:'כתף אחורית',seatedrow:'גב',chestfly:'חזה',cablefly:'חזה',skull:'יד אחורית',dips:'חזה ויד אחורית',legraise:'בטן תחתונה',latraise:'כתף צדדית'};

const TOWER=x=>`<rect x="${x-11}" y="0" width="24" height="132" fill="#59636D"/><rect x="${x-7}" y="34" width="16" height="84" fill="#3A444D"/>`+[0,1,2,3,4,5,6,7,8,9,10].map(i=>`<rect x="${x-6}" y="${36+i*7.4}" width="14" height="5.4" rx="1" fill="${i<4?'#9AA5AE':'#C3CBD2'}"/>`).join('');
const PAD='#3A444D',FR='#6B7782',FR2='#8B97A2';
const BENCHP=`<rect x="30" y="98" width="96" height="10" rx="5" fill="${PAD}"/><rect x="36" y="100" width="84" height="2.5" rx="1.2" fill="#5A6671"/><rect x="40" y="108" width="6" height="23" fill="${FR}"/><rect x="108" y="108" width="6" height="23" fill="${FR}"/><rect x="32" y="130" width="20" height="3" rx="1.5" fill="${FR2}"/><rect x="100" y="130" width="20" height="3" rx="1.5" fill="${FR2}"/>`;
const RACK=`<rect x="126" y="58" width="5" height="75" fill="${FR}"/><rect x="118" y="58" width="13" height="3.5" rx="1.5" fill="${FR2}"/>`;
const BAR=`<rect x="70" y="13" width="60" height="4" rx="2" fill="#8A95A0"/><rect x="68" y="17" width="6" height="115" fill="${FR}"/><rect x="126" y="17" width="6" height="115" fill="${FR}"/><rect x="62" y="130" width="18" height="3" rx="1.5" fill="${FR2}"/><rect x="120" y="130" width="18" height="3" rx="1.5" fill="${FR2}"/>`;
const SCENE={
 bench:BENCHP+RACK,chestfly:BENCHP,skull:BENCHP+RACK,
 incline:`<path d="M50 104 L88 68 L98 77 L64 114Z" fill="${PAD}"/><rect x="46" y="106" width="46" height="8" rx="4" fill="${PAD}"/><rect x="62" y="114" width="6" height="18" fill="${FR}"/><rect x="54" y="130" width="22" height="3" rx="1.5" fill="${FR2}"/>`,
 pushdown:TOWER(138)+'<circle cx="130" cy="6" r="6" fill="#9AA5AE"/><circle cx="130" cy="6" r="2" fill="#39424B"/>',
 pulldown:`<rect x="64" y="106" width="36" height="9" rx="4" fill="${PAD}"/><rect x="60" y="100" width="6" height="22" rx="2" fill="${PAD}"/><rect x="70" y="115" width="6" height="17" fill="${FR}"/><rect x="88" y="0" width="16" height="6" rx="2" fill="${FR2}"/><circle cx="96" cy="4" r="4" fill="#C3CBD2"/>`,
 pullup:BAR,
 legraise:`<rect x="70" y="1" width="60" height="4" rx="2" fill="#8A95A0"/><rect x="68" y="5" width="6" height="127" fill="${FR}"/><rect x="126" y="5" width="6" height="127" fill="${FR}"/>`,
 dips:`<rect x="82" y="72" width="40" height="5" rx="2.5" fill="#8A95A0"/><rect x="98" y="77" width="6" height="55" fill="${FR}"/><rect x="86" y="130" width="30" height="3" rx="1.5" fill="${FR2}"/>`,
 hipthrust:`<rect x="12" y="97" width="46" height="10" rx="5" fill="${PAD}"/><rect x="22" y="107" width="6" height="25" fill="${FR}"/>`,
 legpress:`<line x1="10" y1="88" x2="58" y2="118" stroke="${PAD}" stroke-width="10" stroke-linecap="round"/><line x1="58" y1="124" x2="134" y2="72" stroke="${FR}" stroke-width="4" stroke-linecap="round"/><rect x="48" y="122" width="18" height="10" fill="${FR}"/><rect x="126" y="100" width="40" height="32" fill="#59636D"/>${[0,1,2,3].map(i=>`<rect x="130" y="${103+i*7}" width="32" height="5" rx="1" fill="#C3CBD2"/>`).join('')}`,
 legext:`<rect x="40" y="103" width="56" height="9" rx="4" fill="${PAD}"/><rect x="40" y="50" width="9" height="58" rx="4" fill="${PAD}"/><rect x="60" y="112" width="6" height="20" fill="${FR}"/><rect x="104" y="40" width="40" height="92" fill="#59636D"/>${[0,1,2,3,4,5,6].map(i=>`<rect x="110" y="${50+i*10}" width="28" height="7" rx="1" fill="#C3CBD2"/>`).join('')}`,
 legcurl:`<rect x="44" y="111" width="104" height="9" rx="4" fill="${PAD}"/><rect x="52" y="120" width="6" height="12" fill="${FR}"/><rect x="136" y="120" width="6" height="12" fill="${FR}"/><rect x="170" y="70" width="26" height="62" fill="#59636D"/>${[0,1,2,3,4].map(i=>`<rect x="174" y="${78+i*10}" width="18" height="7" rx="1" fill="#C3CBD2"/>`).join('')}`,
 calf:`<rect x="76" y="124" width="52" height="8" rx="2" fill="${PAD}"/>`,
 crunch:`<rect x="26" y="128" width="148" height="5" rx="2.5" fill="#4F8F86"/>`,
 facepull:TOWER(158)+'<circle cx="152" cy="34" r="6" fill="#9AA5AE"/><circle cx="152" cy="34" r="2" fill="#39424B"/>',
 cablefly:TOWER(158)+'<circle cx="152" cy="6" r="6" fill="#9AA5AE"/><circle cx="152" cy="6" r="2" fill="#39424B"/>',
 seatedrow:`<rect x="44" y="102" width="46" height="8" rx="4" fill="${PAD}"/><rect x="118" y="108" width="6" height="24" fill="${FR}"/><rect x="110" y="104" width="16" height="6" rx="2" fill="${PAD}"/>`+TOWER(162)+'<circle cx="150" cy="100" r="6" fill="#9AA5AE"/><circle cx="150" cy="100" r="2" fill="#39424B"/>'
};
const ANIM=new Map();
const HEX=r=>Array.from({length:6},(_,i)=>`${(r*Math.cos(i*Math.PI/3)).toFixed(1)},${(r*Math.sin(i*Math.PI/3)).toFixed(1)}`).join(' ');
const EQSVG={
 plate:'<circle data-e r="14" fill="#2B333B"/><circle data-e2 r="10" fill="none" stroke="#56626D" stroke-width="2"/><circle data-e3 r="3.4" fill="#C9D2D9"/>',
 db:`<polygon points="${HEX(8.5)}" fill="#2B333B"/><polygon points="${HEX(4.5)}" fill="#56626D"/>`,
 handle:'<rect rx="3" width="16" height="6" x="-8" y="-3" fill="#2B333B"/><rect rx="2" width="8" height="3" x="-4" y="-1.5" fill="#8B97A2"/>',
 bar:'<rect rx="2.5" width="38" height="5" x="-19" y="-2.5" fill="#8B97A2"/><rect rx="2" width="7" height="8" x="-19" y="-4" fill="#2B333B"/><rect rx="2" width="7" height="8" x="12" y="-4" fill="#2B333B"/>',
 pad:'<rect rx="3.5" width="8" height="32" x="-4" y="-16" fill="#2B333B" transform="rotate(-30)"/>',none:''};
const SK='#D6DCE1',SK2='#C2CAD1',OUT='#8D98A2';
function limb(a,b,w1,w2){const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,nx=-dy/d,ny=dx/d,r1=w1/2,r2=w2/2,f=n=>n.toFixed(1);
  return `M${f(a.x+nx*r1)} ${f(a.y+ny*r1)}L${f(b.x+nx*r2)} ${f(b.y+ny*r2)}A${r2} ${r2} 0 0 0 ${f(b.x-nx*r2)} ${f(b.y-ny*r2)}L${f(a.x-nx*r1)} ${f(a.y-ny*r1)}A${r1} ${r1} 0 0 0 ${f(a.x+nx*r1)} ${f(a.y+ny*r1)}Z`}
function chipHTML(key){const lab=MUSLAB[key]||'',w=Math.round(lab.length*6.3+28);
  return `<g class="lab"><rect x="7" y="7" width="${w}" height="20" rx="10" fill="#fff" opacity=".94"/><circle cx="${w-3}" cy="17" r="4.2" fill="#E5473E"/><text x="${w-12}" y="21" text-anchor="end" font-size="10.5" font-weight="700" font-family="Heebo,sans-serif" fill="#2F3942">${lab}</text></g>`}
const DEFS='<defs><radialGradient id="mg"><stop offset="0" stop-color="#E5473E" stop-opacity=".95"/><stop offset=".6" stop-color="#E5473E" stop-opacity=".55"/><stop offset="1" stop-color="#E5473E" stop-opacity="0"/></radialGradient><linearGradient id="fl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D5DCE2"/><stop offset="1" stop-color="#C3CBD2"/></linearGradient></defs>';
function mountAnim(svg){
  const key=svg.dataset.anim;svg.setAttribute('viewBox','0 0 200 150');svg.setAttribute('aria-hidden','true');
  const base=`${DEFS}<rect x="0" y="132" width="200" height="18" fill="url(#fl)"/><rect x="0" y="132" width="200" height="1.4" fill="#fff" opacity=".6"/><ellipse cx="100" cy="134" rx="64" ry="3" fill="#000" opacity=".1"/>`;
  const P=(n,c,sw=.8)=>`<path data-p="${n}" fill="${c}" stroke="${OUT}" stroke-width="${sw}" stroke-linejoin="round"/>`;
  if(FRONT[key]){
    svg.innerHTML=`${base}<g stroke-linecap="round" stroke-linejoin="round"><path d="${limb({x:93,y:80},{x:93,y:130},13,9)}" fill="${SK}" stroke="${OUT}" stroke-width=".8"/><path d="${limb({x:107,y:80},{x:107,y:130},13,9)}" fill="${SK}" stroke="${OUT}" stroke-width=".8"/><rect x="86" y="128" width="12" height="5" rx="2.5" fill="#39424B"/><rect x="102" y="128" width="12" height="5" rx="2.5" fill="#39424B"/>
    <path d="M84 80 L116 80 L112 62 L118 46 Q100 40 82 46 L88 62Z" fill="${SK}" stroke="${OUT}" stroke-width=".8"/><path d="M85 78 L115 78 L114 96 L86 96Z" fill="#2B333B"/><rect x="95" y="38" width="10" height="9" rx="4" fill="${SK}"/><circle cx="100" cy="30" r="9.5" fill="${SK}" stroke="${OUT}" stroke-width=".8"/>
    <ellipse data-p="hl0" rx="9" ry="10" fill="url(#mg)"/><ellipse data-p="hl1" rx="9" ry="10" fill="url(#mg)"/>
    ${P('ua0',SK)}${P('fa0',SK)}${P('ua1',SK)}${P('fa1',SK)}
    <g data-p="e0">${EQSVG.db}</g><g data-p="e1">${EQSVG.db}</g></g>${chipHTML(key)}`;
    const q=n=>svg.querySelector(`[data-p="${n}"]`);
    ANIM.set(svg,{key,front:true,p:{hl:[q('hl0'),q('hl1')],ua:[q('ua0'),q('ua1')],fa:[q('fa0'),q('fa1')],e:[q('e0'),q('e1')]}});return;
  }
  if(!POSE[key])return;
  svg.innerHTML=`${base}${SCENE[key]||''}${chipHTML(key)}<line data-p="cab" stroke="#7E8993" stroke-width="1.4"/>
  <g stroke-linecap="round" stroke-linejoin="round">
   ${P('thigh2',SK2)}${P('shin2',SK2)}
   ${P('shin',SK)}${P('thigh',SK)}${P('shorts','#2B333B',0)}${P('toe','#39424B',0)}
   ${P('torso',SK)}<circle data-p="head" r="8.8" fill="${SK}" stroke="${OUT}" stroke-width=".8"/><path data-p="neck" fill="${SK}"/>
   <ellipse data-p="hl" rx="12" ry="9" fill="url(#mg)"/>
   ${P('uarm',SK)}${P('farm',SK)}<circle data-p="hand" r="3.6" fill="${SK}" stroke="${OUT}" stroke-width=".8"/>
   <g data-p="eq"></g></g>`;
  const q=n=>svg.querySelector(`[data-p="${n}"]`),names=['cab','thigh2','shin2','shin','thigh','shorts','toe','torso','head','neck','hl','uarm','farm','hand','eq'],p={};names.forEach(n=>p[n]=q(n));
  ANIM.set(svg,{key,p,eqk:''});
}
const dstr=(el,d)=>el.setAttribute('d',d);
function animFrame(now){
  for(const [svg,a] of ANIM){
    if(!svg.isConnected){ANIM.delete(svg);continue}
    const t=(now/3400)%1,u=.5-.5*Math.cos(2*Math.PI*t),p=a.p;
    if(a.front){const o=FRONT[a.key](u);
      [o.L,o.R].forEach((arm,i)=>{const s=o.sh[i];dstr(p.ua[i],limb(s,arm[0],9,7.5));dstr(p.fa[i],limb(arm[0],arm[1],7.5,5.5));p.e[i].setAttribute('transform',`translate(${arm[1].x.toFixed(1)} ${arm[1].y.toFixed(1)})`);
        p.hl[i].setAttribute('cx',(s.x+(i?6:-6)).toFixed(1));p.hl[i].setAttribute('cy',(s.y+3).toFixed(1));p.hl[i].setAttribute('opacity',(.35+.65*o.eff).toFixed(2))});
      continue}
    const o=POSE[a.key](u);
    dstr(p.shin,limb(o.knee,o.foot,10,6.5));dstr(p.thigh,limb(o.hip,o.knee,14,10.5));
    const mid={x:o.hip.x+(o.knee.x-o.hip.x)*.42,y:o.hip.y+(o.knee.y-o.hip.y)*.42};dstr(p.shorts,limb(o.hip,mid,14.5,12));
    dstr(p.torso,limb(o.hip,o.sh,16,20));
    if(o.leg2){p.thigh2.style.display='';p.shin2.style.display='';dstr(p.thigh2,limb(o.hip,o.leg2.knee,13,10));dstr(p.shin2,limb(o.leg2.knee,o.leg2.foot,9.5,6.5))}else{p.thigh2.style.display='none';p.shin2.style.display='none'}
    const toe=o.toe===null?null:(o.toe||{x:o.foot.x+9,y:o.foot.y+(o.foot.y>124?1:2)});
    if(toe){p.toe.style.display='';dstr(p.toe,limb(o.foot,toe,7,5))}else p.toe.style.display='none';
    p.head.setAttribute('cx',o.head.x.toFixed(1));p.head.setAttribute('cy',o.head.y.toFixed(1));dstr(p.neck,limb(o.sh,o.head,7,6.5));
    dstr(p.uarm,limb(o.sh,o.elb,9,7));dstr(p.farm,limb(o.elb,o.wr,7,5.2));p.hand.setAttribute('cx',o.wr.x.toFixed(1));p.hand.setAttribute('cy',o.wr.y.toFixed(1));
    p.hl.setAttribute('cx',o.hl.x.toFixed(1));p.hl.setAttribute('cy',o.hl.y.toFixed(1));p.hl.setAttribute('opacity',(.35+.65*o.eff).toFixed(2));
    if(o.cable){p.cab.style.display='';setLine(p.cab,o.cable,o.wr)}else p.cab.style.display='none';
    if(a.eqk!==o.eq){a.eqk=o.eq;p.eq.innerHTML=EQSVG[o.eq]||''}
    const at=o.eqAt||o.wr;p.eq.setAttribute('transform',`translate(${at.x.toFixed(1)} ${at.y.toFixed(1)})`);
    const e=p.eq.querySelector('[data-e]');if(e&&e.tagName==='circle'){['data-e','data-e2','data-e3'].forEach(k=>{const c=p.eq.querySelector('['+k+']');c.setAttribute('cx',0);c.setAttribute('cy',0)})}
  }
  requestAnimationFrame(animFrame);
}
function setLine(l,a,b){l.setAttribute('x1',a.x.toFixed(1));l.setAttribute('y1',a.y.toFixed(1));l.setAttribute('x2',b.x.toFixed(1));l.setAttribute('y2',b.y.toFixed(1))}
function mountAll(root=document){root.querySelectorAll('svg[data-anim]').forEach(s=>{if(!s.dataset.m){s.dataset.m='1';mountAnim(s)}})}
requestAnimationFrame(animFrame);

/* ---------- libraries (sample data) ---------- */
/* ---------- libraries (sample data) ---------- */
const MUSCLES=['חזה','גב','כתפיים','יד קדמית','יד אחורית','רגליים','ישבן','שוקיים','בטן'];
const EQUIP=['מוט','משקולות','כבל','מכונה','משקל גוף','קטלבל','גומיות'];
const ANIMS={bench:'לחיצה בשכיבה',incline:'לחיצה בשיפוע',chestfly:'מעבר פרפר בשכיבה',cablefly:'קרוס אובר בכבל',pushup:'שכיבות סמיכה',dips:'מקבילים',pushdown:'פשיטה בכבל',ovext:'פשיטה מעל הראש',skull:'פשיטה בשכיבה',row:'חתירה בכיפוף',seatedrow:'חתירה בכבל בישיבה',pulldown:'משיכה עליונה',pullup:'מתח',deadlift:'דדליפט',curl:'כפיפת מרפקים',squat:'סקוואט',goblet:'סקוואט גובלט',lunge:'לאנג׳ / בולגרי',rdl:'דדליפט רומני',hipthrust:'הרמת אגן',legpress:'מכבש רגליים',legext:'פשיטת ברכיים',legcurl:'כפיפת ברכיים',calf:'הרמת עקבים',ohp:'לחיצת כתפיים',fraise:'הרמה קדמית',latraise:'הרמה צידית',facepull:'משיכה לפנים',shrug:'שראגס',crunch:'כפיפות בטן',plank:'פלאנק',legraise:'הרמת רגליים בתלייה'};
const LIB={ex:[
 {id:'e1',n:'לחיצת חזה בשכיבה עם מוט',en:'Barbell Bench Press',m:'חזה',eq:'מוט',an:'bench',w:100,sets:5,reps:'8-12',rest:90,hist:[100,100,100,105,99,104,105,112,92,84,86,100],how:['שכב על הספסל כשהעיניים מתחת למוט.','אחוז במוט ברוחב מעט רחב מהכתפיים.','משוך את השכמות לאחור ושקע אותן לתוך הספסל.','הורד את המוט באיטיות עד מגע קל בחלק התחתון של החזה.','דחוף למעלה עד יישור מלא של המרפקים.','נשוף בזמן הדחיפה.']},
 {id:'e2',n:'לחיצת חזה בשיפוע חיובי עם משקולות',en:'Incline Dumbbell Press',m:'חזה',eq:'משקולות',an:'incline',w:32,sets:4,reps:'8-12',rest:90,hist:[28,28,30,30,32,32,30,32],how:['כוון את הספסל לשיפוע של כ-30 עד 45 מעלות.','החזק משקולות בגובה החזה העליון.','דחוף למעלה עד יישור המרפקים.','הורד באיטיות עד מתיחה נוחה בחזה.']},
 {id:'e3',n:'פשיטת מרפקים בפולי עליון',en:'Cable Triceps Pushdown',m:'יד אחורית',eq:'כבל',an:'pushdown',w:25,sets:4,reps:'12-15',rest:60,hist:[20,22,22,25,25,27,25],how:['עמוד מול הפולי עם גב ישר.','הצמד את המרפקים לצלעות ושמור אותם במקום.','פשוט את המרפקים עד הסוף.','חזור באיטיות למעלה עד זווית של 90 מעלות.']},
 {id:'e4',n:'פשיטת מרפקים עם משקולת מעל הראש',en:'Overhead Triceps Extension',m:'יד אחורית',eq:'משקולות',an:'ovext',w:20,sets:3,reps:'12-15',rest:60,hist:[15,17,17,20,20],how:['החזק משקולת אחת בשתי הידיים מעל הראש.','שמור את המרפקים קרובים לראש.','הורד את המשקולת לאחור הראש בבקרה.','פשוט את המרפקים והחזר למעלה.']},
 {id:'e5',n:'חתירה בכיפוף עם מוט',en:'Barbell Row',m:'גב',eq:'מוט',an:'row',w:70,sets:4,reps:'8-10',rest:90,hist:[60,60,65,65,70,70],how:['התכופף מהמותן עם גב ישר.','משוך את המוט אל הבטן התחתונה.','סחוט את השכמות בסוף התנועה.','הורד בבקרה עד יישור הידיים.']},
 {id:'e6',n:'משיכת פולי עליון',en:'Lat Pulldown',m:'גב',eq:'כבל',an:'pulldown',w:55,sets:4,reps:'10-12',rest:75,hist:[45,47,50,50,55,55],how:['שב עם הירכיים מקובעות מתחת לכרית.','אחוז במוט ברוחב רחב מהכתפיים.','משוך את המוט לחזה העליון.','החזר למעלה באיטיות.']},
 {id:'e7',n:'כפיפת מרפקים עם מוט',en:'Barbell Curl',m:'יד קדמית',eq:'מוט',an:'curl',w:30,sets:3,reps:'10-12',rest:60,hist:[25,25,27,30,30],how:['עמוד זקוף עם המרפקים צמודים לגוף.','כופף את המרפקים והעלה את המוט לכתפיים.','עצור רגע בקצה ואז הורד באיטיות.']},
 {id:'e8',n:'כפיפת מרפקים עם משקולות',en:'Dumbbell Curl',m:'יד קדמית',eq:'משקולות',an:'curl',w:14,sets:3,reps:'10-12',rest:60,hist:[12,12,14,14],how:['החזק משקולת בכל יד.','כופף מרפק אחד בכל פעם בלי להניע את הכתף.','הורד באיטיות.']},
 {id:'e9',n:'סקוואט עם מוט על הגב',en:'Barbell Back Squat',m:'רגליים',eq:'מוט',an:'squat',w:90,sets:5,reps:'6-10',rest:120,hist:[70,75,80,80,85,90],how:['הנח את המוט על השכמות העליונות.','פתח את הרגליים ברוחב הכתפיים.','רד עם גב ישר עד ירכיים מקבילות לרצפה.','דחוף דרך העקבים חזרה למעלה.']},
 {id:'e10',n:'דדליפט רומני',en:'Romanian Deadlift',m:'רגליים',eq:'מוט',an:'rdl',w:80,sets:4,reps:'8-10',rest:90,hist:[60,65,70,75,80],how:['עמוד עם המוט מול הירכיים.','דחוף את האגן אחורה עם ברכיים מעט כפופות.','הורד את המוט צמוד לרגליים עד מתיחה בירכיים האחוריות.','חזור למעלה בדחיפת האגן קדימה.']},
 {id:'e11',n:'לחיצת כתפיים בעמידה',en:'Standing Overhead Press',m:'כתפיים',eq:'מוט',an:'ohp',w:45,sets:4,reps:'6-10',rest:90,hist:[35,37,40,40,42,45],how:['החזק את המוט בגובה הכתפיים.','כווץ את הבטן והישבן.','דחוף את המוט למעלה עד יישור הידיים.','הורד בבקרה חזרה לכתפיים.']},
 {id:'e12',n:'הרמה קדמית עם משקולות',en:'Dumbbell Front Raise',m:'כתפיים',eq:'משקולות',an:'fraise',w:10,sets:3,reps:'12-15',rest:60,hist:[8,8,10,10],how:['עמוד עם משקולות לפני הירכיים.','הרם זרוע ישרה קדימה עד גובה הכתף.','הורד באיטיות בלי להתנדנד.']}
],tpl:[
 {id:'t1',name:'אימון A · חזה ויד אחורית',exs:[['e1',5,'8-12',90],['e2',4,'8-12',90],['e3',4,'12-15',60],['e4',3,'12-15',60]]},
 {id:'t2',name:'אימון B · גב ויד קדמית',exs:[['e5',4,'8-10',90],['e6',4,'10-12',75],['e7',3,'10-12',60],['e8',3,'10-12',60]]},
 {id:'t3',name:'אימון C · רגליים',exs:[['e9',5,'6-10',120],['e10',4,'8-10',90]]},
 {id:'t4',name:'אימון D · כתפיים',exs:[['e11',4,'6-10',90],['e12',3,'12-15',60]]}
]};
LIB.tpl.forEach(t=>t.exs=t.exs.map(([exId,sets,reps,rest])=>({exId,sets,reps,rest})));
LIB.plans=[
 {id:'p1',n:'מנוי דו-שבועי, 3 חודשים',kind:'period',price:1600,months:3,perWeek:2,perDay:1,perMonth:0,active:true},
 {id:'p2',n:'מנוי תלת-שבועי, 3 חודשים',kind:'period',price:2400,months:3,perWeek:3,perDay:1,perMonth:0,active:true},
 {id:'p4',n:'מנוי חופשי חודשי',kind:'period',price:650,months:1,perWeek:0,perDay:1,perMonth:0,active:true},
 {id:'p3',n:'כרטיסיית 10 כניסות',kind:'card',price:750,entries:10,valid:90,perWeek:0,perDay:1,perMonth:0,active:true}
];
LIB.products=[
 {id:'s1',n:'אבקת חלבון 1 ק״ג',price:180,stock:12,desc:'טעם וניל',active:true},
 {id:'s2',n:'שייקר AVIVFIT',price:35,stock:30,desc:'600 מ״ל',active:true},
 {id:'s3',n:'מגבת אימון',price:45,stock:3,desc:'מיקרופייבר',active:true},
 {id:'s4',n:'רצועות התנגדות',price:60,stock:9,desc:'סט של 3',active:true}
];
const BWHIST=(reps)=>{const b=parseInt(reps)||10;return Array.from({length:8},(_,i)=>Math.max(1,Math.round(b*(.6+.4*i/7))))};
const WHIST=(w)=>Array.from({length:8},(_,i)=>i===7?w:Math.max(1,Math.round(w*(.74+.26*i/7+(((i*7+Math.round(w))%5)-2)*.012)*(w<20?2:1))/(w<20?2:1)));
const NEWEX=[
['e13','לחיצת חזה בשיפוע עם מוט','Incline Barbell Press','חזה','מוט','incline',60,4,'8-10',90,['כוון את הספסל לשיפוע של 30 עד 45 מעלות.','הורד את המוט לחזה העליון בבקרה.','דחוף למעלה עד יישור המרפקים.']],
['e14','לחיצת חזה במכונה','Machine Chest Press','חזה','מכונה','bench',50,3,'10-12',75,['כוון את הכיסא כך שהידיות בגובה אמצע החזה.','דחוף קדימה בלי לנעול את המרפקים.','חזור באיטיות לנקודת ההתחלה.']],
['e15','מעבר פרפר עם משקולות','Dumbbell Fly','חזה','משקולות','chestfly',12,3,'12-15',60,['שכב עם משקולות מעל החזה ומרפקים מעט כפופים.','פתח את הידיים לצדדים עד מתיחה בחזה.','סגור בקשת חזרה עד המפגש מעל החזה.']],
['e16','קרוס אובר בכבלים','Cable Crossover','חזה','כבל','cablefly',15,3,'12-15',60,['עמוד מול הפולי בהטיה קלה קדימה.','משוך את הידיות בקשת קדימה ולמטה.','עצור רגע בהצטלבות וחזור באיטיות.']],
['e17','שכיבות סמיכה','Push-Up','חזה','משקל גוף','pushup',0,4,'10-15',60,['כפות הידיים מתחת לכתפיים והגוף בקו ישר.','הורד את החזה עד כמעט נגיעה ברצפה.','דחוף חזרה למעלה עם בטן מכווצת.'],{bw:1}],
['e18','מקבילים','Dips','חזה','משקל גוף','dips',0,3,'8-12',90,['אחוז במקבילים בזרועות ישרות.','רד עם הטיה קלה קדימה עד 90 מעלות במרפקים.','דחוף למעלה עד יישור מלא.'],{bw:1}],
['e47','לחיצת חזה עם משקולות','Dumbbell Bench Press','חזה','משקולות','bench',34,4,'8-12',90,['שכב על הספסל עם משקולות בגובה החזה.','דחוף למעלה עד יישור הידיים.','הורד בשליטה עד מתיחה קלה בחזה.']],
['e19','מתח','Pull-Up','גב','משקל גוף','pullup',0,4,'6-10',90,['אחוז במוט ברוחב מעט רחב מהכתפיים.','משוך את החזה אל המוט כשהמרפקים יורדים לצדדים.','הורד בבקרה עד יישור הידיים.'],{bw:1}],
['e20','חתירה עם משקולת ביד אחת','One-Arm Dumbbell Row','גב','משקולות','row',28,4,'10-12',75,['תמוך ביד אחת בספסל ושמור גב ישר.','משוך את המשקולת אל המותן.','הורד באיטיות עם מתיחה בגב.']],
['e21','חתירה בכבל בישיבה','Seated Cable Row','גב','כבל','seatedrow',50,4,'10-12',75,['שב עם גב זקוף וברכיים מעט כפופות.','משוך את הידית אל הבטן וסחוט שכמות.','החזר לאט בלי להתכופף.']],
['e22','דדליפט','Deadlift','גב','מוט','deadlift',100,4,'5-8',150,['עמוד כשהמוט מעל מרכז כף הרגל.','אחוז במוט, כווץ גב ודחוף את הרצפה ברגליים.','יישר את הגוף למעלה ושמור את המוט צמוד.','הורד בבקרה חזרה לרצפה.']],
['e23','משיכת פולי באחיזה צרה','Close-Grip Pulldown','גב','כבל','pulldown',50,3,'10-12',75,['אחוז בידית צרה ושב זקוף.','משוך לחזה העליון.','החזר באיטיות עד מתיחה.']],
['e24','לחיצת כתפיים עם משקולות','Dumbbell Shoulder Press','כתפיים','משקולות','ohp',20,4,'8-12',90,['עמוד או שב עם משקולות בגובה הכתפיים.','דחוף מעלה עד יישור הידיים.','הורד בבקרה לגובה האוזניים.']],
['e25','הרמה צידית עם משקולות','Dumbbell Lateral Raise','כתפיים','משקולות','latraise',8,3,'12-15',60,['עמוד עם משקולות לצד הגוף.','הרם את הזרועות לצדדים עד גובה הכתפיים.','הורד באיטיות בלי להתנדנד.']],
['e26','משיכה לפנים (פייס פול)','Face Pull','כתפיים','כבל','facepull',20,3,'12-15',60,['כוון את הפולי לגובה הפנים.','משוך את החבל אל המצח כשהמרפקים גבוהים.','סחוט את השכמות וחזור לאט.']],
['e27','הרמת כתפיים (שראגס)','Dumbbell Shrug','כתפיים','משקולות','shrug',24,3,'12-15',60,['עמוד עם משקולות לצד הגוף.','הרם את הכתפיים כלפי האוזניים.','עצור רגע והורד בשליטה.']],
['e28','כפיפת פטישים','Hammer Curl','יד קדמית','משקולות','curl',12,3,'10-12',60,['החזק משקולות באחיזה ניטרלית.','כופף את המרפקים בלי להניע כתפיים.','הורד באיטיות.']],
['e29','כפיפת מרפקים בכבל','Cable Curl','יד קדמית','כבל','curl',25,3,'10-12',60,['עמוד מול פולי תחתון.','כופף מרפקים כשהם צמודים לגוף.','הורד לאט לפתיחה מלאה.']],
['e30','כפיפה על ספסל סקוט','Preacher Curl','יד קדמית','מוט','curl',25,3,'8-12',60,['הנח את הזרועות על הכרית.','כופף עד כיווץ מלא בשריר.','הורד לאט בלי לנעול את המרפק בפתיחה.']],
['e31','פשיטת מרפקים בשכיבה','Skull Crusher','יד אחורית','מוט','skull',25,3,'10-12',60,['שכב עם מוט מעל החזה וידיים ישרות.','כופף מרפקים והורד את המוט לכיוון המצח.','פשוט חזרה למעלה בלי להזיז כתפיים.']],
['e32','לחיצת חזה באחיזה צרה','Close-Grip Bench Press','יד אחורית','מוט','bench',70,3,'8-10',90,['אחוז במוט ברוחב הכתפיים.','הורד לחזה התחתון עם מרפקים צמודים.','דחוף למעלה בשליטה.']],
['e33','לאנג׳ים עם משקולות','Dumbbell Lunge','רגליים','משקולות','lunge',16,3,'10-12 לכל רגל',75,['עמוד עם משקולות ועשה פסיעה ארוכה קדימה.','רד עד שהברך האחורית קרובה לרצפה.','דחוף דרך העקב הקדמי חזרה.']],
['e34','סקוואט גובלט','Goblet Squat','רגליים','משקולות','goblet',24,3,'10-12',75,['החזק משקולת צמודה לחזה.','רד עם גב זקוף ומרפקים בין הברכיים.','דחוף דרך העקבים למעלה.']],
['e35','מכבש רגליים','Leg Press','רגליים','מכונה','legpress',140,4,'10-12',90,['שב עם גב צמוד לכרית והרגליים ברוחב הכתפיים.','הורד את המשקל עד זווית של 90 מעלות בברכיים.','דחוף בלי לנעול את הברכיים.']],
['e36','פשיטת ברכיים במכונה','Leg Extension','רגליים','מכונה','legext',45,3,'12-15',60,['כוון את הכרית על החלק התחתון של השוק.','פשוט את הברכיים עד הסוף.','הורד באיטיות.']],
['e37','כפיפת ברכיים בשכיבה','Lying Leg Curl','רגליים','מכונה','legcurl',35,3,'10-12',60,['שכב על הבטן כשהכרית מעל העקבים.','כופף ברכיים והעלה עקבים לכיוון הישבן.','הורד בשליטה.']],
['e38','סקוואט קדמי','Front Squat','רגליים','מוט','squat',60,4,'6-10',120,['החזק את המוט על החזה הקדמי והכתפיים.','רד עם גו זקוף.','דחוף למעלה דרך כל כף הרגל.']],
['e39','סקוואט בולגרי','Bulgarian Split Squat','רגליים','משקולות','lunge',14,3,'8-12 לכל רגל',75,['הנח רגל אחורית על ספסל.','רד ישר מטה עם גו זקוף.','דחוף דרך הרגל הקדמית.']],
['e46','דדליפט רומני עם משקולות','Dumbbell Romanian Deadlift','רגליים','משקולות','rdl',30,3,'10-12',90,['עמוד עם משקולות מול הירכיים.','דחוף את האגן אחורה עם גב ישר.','חזור למעלה בדחיפת האגן קדימה.']],
['e40','הרמת אגן (היפ טראסט)','Hip Thrust','ישבן','מוט','hipthrust',80,4,'8-12',90,['הישען עם השכמות על ספסל והמוט על האגן.','דחוף את האגן למעלה עד קו ישר מהכתפיים לברכיים.','כווץ ישבן בנקודה העליונה והורד לאט.']],
['e41','הרמת עקבים בעמידה','Standing Calf Raise','שוקיים','מכונה','calf',60,4,'12-20',45,['עמוד על קצה מדרגה או במכונה.','הרם עקבים עד הגובה המקסימלי.','הורד לפתיחה מלאה.']],
['e42','הרמת עקבים עם משקולות','Dumbbell Calf Raise','שוקיים','משקולות','calf',20,3,'15-20',45,['עמוד עם משקולות בידיים על קצה מדרגה.','הרם עקבים והחזק רגע.','הורד לפתיחה מלאה.']],
['e43','כפיפות בטן','Crunch','בטן','משקל גוף','crunch',0,3,'15-20',45,['שכב עם ברכיים כפופות וידיים ליד האוזניים.','קרב את הצלעות לאגן בכיווץ בטן.','חזור לאט בלי למשוך בצוואר.'],{bw:1}],
['e44','פלאנק','Plank','בטן','משקל גוף','plank',0,3,'45 שניות',45,['תמוך על האמות עם מרפקים מתחת לכתפיים.','שמור גוף בקו ישר מהראש לעקבים.','נשום והחזק בלי להפיל אגן.'],{bw:1,unit:'שניות'}],
['e45','הרמת רגליים בתלייה','Hanging Leg Raise','בטן','משקל גוף','legraise',0,3,'8-12',60,['תלה על מתח ובטן מכווצת.','הרם רגליים ישרות עד גובה האגן.','הורד בשליטה בלי להתנדנד.'],{bw:1}]
];
NEWEX.forEach(([id,n,en,m,eq,an,w,sets,reps,rest,how,o])=>{const x={id,n,en,m,eq,an,w,sets,reps,rest,how,...(o||{})};x.hist=x.bw?BWHIST(reps):WHIST(w);LIB.ex.push(x)});
LIB.ex.slice(1,12).forEach(x=>{if(x.hist.length<8){const l=x.hist.at(-1);while(x.hist.length<8)x.hist.unshift(Math.max(1,Math.round(x.hist[0]*.94)))}});
const EXO=id=>LIB.ex.find(e=>e.id===id);
let UID=100;
function makeInst(tpl,day){return{id:'w'+(++UID),tplId:tpl.id,name:tpl.name,day,status:'todo',startAt:0,result:null,
  exs:tpl.exs.map(e=>{const x=EXO(e.exId);return{exId:e.exId,reps:e.reps,rest:e.rest,rows:Array.from({length:e.sets},()=>({w:x.w,r:parseInt(e.reps)||10,done:false}))}})}}
const estMin=w=>Math.round(w.exs.reduce((a,e)=>a+e.rows.length,0)*2.6);
const lastStr=x=>x.hist.length?(x.bw?`${x.hist.at(-1)} ${x.unit==='שניות'?'שנ׳':'חז׳'}`:`${x.hist.at(-1)}×${parseInt(x.reps)||10}`):'—';

/* ---------- state (memory only; sample data) ---------- */
const S={
  role:'client',tab:'home',sub:{sched:'classes',prog:'weight',lib:'ex',biz:'plans'},day:TODAY,cday:TODAY,
  member:{planId:'p1',plan:'מנוי דו-שבועי, 3 חודשים',kind:'period',limit:2,perDay:1,perMonth:0,until:'08/03/2027',entries:null},
  booked:new Set(['9-17:00']),waitlist:new Set(),invoices:[{d:'08/12/2026',t:'מנוי דו-שבועי, 3 חודשים',p:1600}],
  health:{done:false,a:{}},
  program:LIB.tpl.map((t,i)=>makeInst(t,['היום · ג׳ 8/12','ה׳ 10/12','ו׳ 11/12','א׳ 13/12'][i])),
  run:null,justDone:null,flash:null,restLeft:0,detail:null,q:'',mf:'הכל',ef:'הכל',te:null,
  notifs:[],cd:null,cq:'',cf:'הכל',ps:null,pr:null,sl:null,att:{},orders:[],excNotified:false,sold:{p1:14,p2:9,p3:21,p4:6},
  nutPeriod:'week',nutReport:null,heightCm:178,bfVals:[],bfLabs:[],nutritionFlags:[],
  mysummary:false,weeklySummary:null,weeklyWeeks:null,membershipCard:null,bcSel:{},dashTiles:null,cftag:''
};
const wk=id=>S.program.find(w=>w.id===id);
const doneCount=()=>S.program.filter(w=>w.status==='done').length;
const nextW=()=>S.program.find(w=>w.status!=='done');
const planOf=id=>LIB.plans.find(p=>p.id===(id||S.member.planId));
const TYPES=['פונקציונלי / כוח','HIIT','פילאטיס','קרוספיט','יוגה'];
const TRAINERS=['אביב חכמון'];

/* classes: recurring weekly slots (dow 0=Sunday) */
let SLID=0;
const SLOTS=[];
[['08:00',10],['09:00',10],['10:00',10],['17:00',12],['18:00',12]].forEach(([t,c])=>[0,1,2,3,4].forEach(d=>SLOTS.push({id:'sl'+(++SLID),dow:d,time:t,type:TYPES[0],cap:c,coach:TRAINERS[0]})));
SLOTS.push({id:'sl'+(++SLID),dow:5,time:'08:00',type:TYPES[0],cap:10,coach:TRAINERS[0]},{id:'sl'+(++SLID),dow:5,time:'09:00',type:TYPES[0],cap:10,coach:TRAINERS[0]});
const SEED={'6-08:00':3,'7-08:00':4,'8-08:00':2,'8-09:00':1,'8-10:00':9,'8-17:00':7,'8-18:00':5,'9-08:00':6,'9-09:00':5,'9-10:00':10,'9-17:00':8,'9-18:00':12,'10-08:00':2,'10-17:00':4,'10-18:00':3,'11-08:00':7,'11-09:00':3,'12-08:00':4};
const classKey=(d,t)=>d+'-'+t;
const classesOn=d=>SLOTS.filter(s=>s.dow===d-6).sort((a,b)=>a.time.localeCompare(b.time));
const capOf=(d,t)=>(SLOTS.find(s=>s.dow===d-6&&s.time===t)||{cap:10}).cap;
const count=(d,t)=>Math.min(capOf(d,t),(SEED[classKey(d,t)]||0))+(S.booked.has(classKey(d,t))?1:0);
const weekUsed=()=>S.booked.size;
const ROSTER=['מאיה כהן','יובל לוי','דנה ישראלי','איתי ברק','רוני אברהם','שירה מזרחי','אורי דהן','ליאור פרץ','טל אזולאי','עדי מלכה','גיל חדד','נועה שמש','אלון כץ','הדר בן דוד'];
function namesFor(d,t){const k=classKey(d,t),n=Math.min(capOf(d,t),SEED[k]||0),off=(d*3+parseInt(t))%ROSTER.length,a=[];for(let i=0;i<n;i++)a.push(ROSTER[(off+i)%ROSTER.length]);if(S.booked.has(k))a.unshift('נועם');return a}
function memLine(){const m=S.member,p=planOf();
  if(m.kind==='card')return{txt:`${m.entries} כניסות נותרו`,frac:m.entries/(p?.entries||10),sub:`בתוקף עד ${m.until}`};
  return{txt:m.limit?`${weekUsed()} מתוך ${m.limit} שיעורים השבוע`:`${weekUsed()} שיעורים השבוע · ללא הגבלה`,frac:m.limit?weekUsed()/m.limit:0,sub:`בתוקף עד ${m.until}`}}
function canBook(k){const m=S.member,[dd]=k.split('-');
  if(m.kind==='card'&&m.entries<=0)return 'אין לך כניסות בכרטיסייה. אפשר לרכוש כרטיסייה בחנות.';
  const perDay=[...S.booked].filter(x=>x.startsWith(dd+'-')).length;
  if(perDay>=(m.perDay||1))return `אפשר להירשם עד ${m.perDay||1} שיעורים ביום.`;
  if(m.limit&&weekUsed()>=m.limit)return `הגעת למכסה של ${m.limit} שיעורים בשבוע. אפשר לשדרג בחנות.`;
  if(m.perMonth&&weekUsed()+4>=m.perMonth)return `הגעת למכסה של ${m.perMonth} שיעורים בחודש.`;
  return ''}

/* notifications to the coach */
const clock=()=>new Date().toLocaleTimeString('he-IL',{hour:'2-digit',minute:'2-digit'});
let NID=0;
function notify(ty,txt,who='נועם',cid='c0'){S.notifs.unshift({id:'n'+(++NID),ty,txt,who,cid,t:'היום · '+clock(),read:false})}
[['workout','סיימה אימון B · גב ויד קדמית · 16 סטים · 5,420 ק״ג','מאיה כהן','c1','היום · 07:42'],['alert','חרג מיעד הקלוריות היומי ב-380 קלוריות','איתי ברק','c4','אתמול · 22:15'],['meal','סימנה את כל הארוחות להיום · 1,790 קק״ל מתוך 1,800','דנה ישראלי','c3','אתמול · 21:05'],['buy','רכשה כרטיסיית 10 כניסות · ₪750','דנה ישראלי','c3','אתמול · 18:30'],['cancel','ביטל הרשמה לשיעור 18:00 של יום ד׳','יובל לוי','c2','אתמול · 12:10'],['weight','עדכנה משקל: 61.4 ק״ג','שירה מזרחי','c6','לפני יומיים']].forEach(([ty,txt,who,cid,t])=>S.notifs.push({id:'n'+(++NID),ty,txt,who,cid,t,read:true}));
S.notifs.slice(0,2).forEach(n=>n.read=false);

/* clients (coach side). c0 is the live demo client, others are generated sample data */
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const WDAY=['ד׳','ה׳','ו׳','ש׳','א׳','ב׳','ג׳'],WDATE=[2,3,4,5,6,7,8];

/* nutrition */
const MEALS=[
 {n:'ארוחת בוקר',t:'08:00',items:[{n:'שיבולת שועל 80 גרם',k:300,p:10,c:54,f:6},{n:'יוגורט 0% 250 גרם',k:105,p:18,c:8,f:0},{n:'בננה',k:105,p:1,c:27,f:0},{n:'אבקת חלבון 30 גרם',k:120,p:24,c:3,f:2}]},
 {n:'ארוחת צהריים',t:'14:00',items:[{n:'חזה עוף אחרי בישול 250 גרם',k:413,p:77.5,c:0,f:8.8,alts:[{n:'חזה עוף אחרי בישול 250 גרם',k:413,p:77.5,c:0,f:8.8},{n:'צלי כתף לאחר בישול 185 גרם',k:380,p:52,c:0,f:18},{n:'פרגיות אחרי בישול 230 גרם',k:420,p:58,c:0,f:20},{n:'סינטה לאחר בישול 194 גרם',k:395,p:55,c:0,f:18}]},{n:'אורז לבן מבושל 200 גרם',k:260,p:5,c:56,f:.5},{n:'סלט ירקות וכף שמן זית',k:130,p:2,c:8,f:10}]},
 {n:'ביניים',t:'17:00',items:[{n:'קוטג׳ 5% 250 גרם',k:210,p:28,c:8,f:9},{n:'תפוח',k:95,p:0,c:25,f:0}]},
 {n:'ארוחת ערב',t:'20:30',items:[{n:'3 ביצים',k:210,p:18,c:1.5,f:15},{n:'פיתה מלאה',k:140,p:5,c:28,f:1},{n:'ירקות חתוכים',k:40,p:2,c:8,f:0}]}
];
MEALS.forEach(m=>m.items.forEach(i=>i.eaten=false));
const EXTRA=[];
const sumItems=a=>a.reduce((s,i)=>{const x=i||{};return{k:s.k+(+x.k||0),p:s.p+(+x.p||0),c:s.c+(+x.c||0),f:s.f+(+x.f||0)}},{k:0,p:0,c:0,f:0});
let TARGET=sumItems(MEALS.flatMap(m=>(m.items||[]).map(i=>i&&i.alts&&i.alts.length?i.alts[0]:i)).filter(Boolean));
function refreshTargets(){TARGET=sumItems(MEALS.flatMap(m=>(m.items||[]).map(i=>i&&i.alts&&i.alts.length?i.alts[0]:i)).filter(Boolean));}
const eatenTot=()=>sumItems([...MEALS.flatMap(m=>(m.items||[]).filter(i=>i&&i.eaten)),...EXTRA]);

/* progress — girth areas: v1.0 preferred (חזה/מותן/טבור/אגן/בטן תחתונה/צוואר) + legacy */
const GIRTH_DEFAULT={
  'חזה':[104,103.5,103],'מותן':[88,87.4,86.4],'טבור':[86,87.5,86.4],'אגן':[98,97.5,97],
  'בטן תחתונה':[90,89.5,89],'צוואר':[38,37.8,37.5],
  'ירכיים':[98,97.5,97],'זרוע שמאל':[34,34.2,34.4],'זרוע ימין':[34.5,34.8,35],
  'ירך שמאל':[58,58.2,58.4],'ירך ימין':[58.5,58.6,58.8],'שוק':[38,37.8,37.6],
  'ירך':[58,58.5,58.6],'זרוע':[34,34.2,35.4]
};
const GIRTH_PREFERRED=['חזה','מותן','טבור','אגן','בטן תחתונה','צוואר'];
const WS_CHART_TITLES={calories:'קלוריות שבועיות',steps:'צעדים שבועיים',weights:'שיפור במשקלי עבודה',bodyWeight:'משקל גוף',girths:'היקפים'};
const WS_CHART_ORDER=['calories','steps','weights','bodyWeight','girths'];
const PROG={
 weight:{label:'משקל',unit:'ק״ג',vals:[86.8,86.1,85.6,85.0,84.4,83.9,83.4,83.0,82.7,82.5],labs:['מרץ','אפר׳','מאי','יוני','יולי','אוג׳','ספט׳','אוק׳','נוב׳','דצמ׳']},
 steps:{label:'צעדים',unit:'',vals:[8800,5400,4800,3700,1900,7200,7013],labs:['1','2','3','4','5','6','7'],goal:10000,hint:'בדצמבר. בגרסה המותקנת הצעדים יתעדכנו אוטומטית מ-Apple Health או Health Connect.'},
 water:{label:'מים',unit:'ליטר',vals:[2.1,1.8,2.4,1.5,2.0,2.6,1.9],labs:['2','3','4','5','6','7','8'],goal:2.5},
 girth:{label:'היקפים',unit:'ס״מ',measures:GIRTH_DEFAULT,labs:['מרץ','אפר׳','מאי','יוני','יולי','אוג׳','ספט׳','אוק׳','נוב׳','דצמ׳'].slice(0,3),cur:'מותן'}
};
function clientBmi(){const w=PROG.weight.vals.at(-1),h=(S.heightCm||178)/100;return w&&h? (w/(h*h)).toFixed(1):'—'}
function pieMacro(split){
  const p=split?.proteinPct||0,c=split?.carbsPct||0,f=split?.fatPct||0,t=Math.max(1,p+c+f);
  const a1=(p/t)*360,a2=a1+(c/t)*360;
  const polar=(deg)=>{const r=(deg-90)*Math.PI/180;return [50+42*Math.cos(r),50+42*Math.sin(r)]};
  const arc=(from,to,col)=>{const [x1,y1]=polar(from),[x2,y2]=polar(to);const large=to-from>180?1:0;return `<path d="M50 50 L${x1} ${y1} A42 42 0 ${large} 1 ${x2} ${y2} Z" fill="${col}"/>`};
  return `<svg class="chart macro-pie" dir="ltr" viewBox="0 0 100 100" width="120" height="120" role="img" aria-label="פיצול מקרו">${arc(0,a1,'var(--accent)')}${arc(a1,a2,'#5B8DEF')}${arc(a2,360,'#E3A93B')}</svg>
  <div class="small" style="display:flex;flex-direction:column;gap:4px;justify-content:center"><span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--accent);margin-inline-end:6px"></i>חלבון ${p}%</span><span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#5B8DEF;margin-inline-end:6px"></i>פחמימות ${c}%</span><span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#E3A93B;margin-inline-end:6px"></i>שומן ${f}%</span></div>`;
}
function nutReportHTML(){
  const r=S.nutReport,per=S.nutPeriod||'day';
  let h=seg([['day','יומי'],['week','שבועי'],['month','חודשי']],per,'nutperiod');
  h+=`<section class="card nut-report" id="nut-report"><div class="row between"><h2 style="margin:0">דוח תזונה</h2><div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn sm soft" data-a="nutcsv">ייצוא CSV</button><button class="btn sm ghost" data-a="nutprint">הדפסה / PDF</button></div></div>`;
  if(!r){return h+`<div class="small muted" style="margin-top:8px">טוען סיכום מהשרת… או הצג נתוני היום למטה.</div></section>`}
  const avg=r.averages||{},adh=avg.adherencePct,trend=(r.calorieTrend||[]).map(d=>d.kcal),labs=(r.calorieTrend||[]).map(d=>String(d.date||'').slice(0,10));
  h+=`<div class="tiles" style="margin-top:10px"><div class="tile"><b>${fmt(Math.round(avg.kcal||0))}</b><span>ממוצע קק״ל</span></div><div class="tile"><b>${adh!=null?adh+'%':'—'}</b><span>עמידה ביעד</span></div><div class="tile"><b>${avg.daysLogged||0}/${avg.daysTotal||0}</b><span>ימים עם תיעוד</span></div></div>`;
  h+=`<div class="row" style="gap:14px;margin-top:12px;align-items:stretch;flex-wrap:wrap">${pieMacro(r.macroSplit)}<div style="flex:1;min-width:160px"><div class="small muted" style="margin-bottom:6px">מגמת קלוריות</div>${trend.length?bars(trend,labs,{line:r.targets?.kcal,name:'קלוריות',f:v=>fmt(Math.round(v))}):'<div class="muted small">אין נתונים</div>'}</div></div>`;
  h+=`<div class="small muted" style="margin-top:10px">חלבונים ${r1(avg.protein||0)} · פחמימות ${r1(avg.carbs||0)} · שומן ${r1(avg.fat||0)} · סיבים ${r1(avg.fiber||0)} · סוכר ${r1(avg.sugar||0)} · נתרן ${r1(avg.sodiumMg||0)} מ״ג</div></section>`;
  return h;
}

/* ---------- ui bits ---------- */
function toast(msg){const o=$('.toast');if(o)o.remove();const t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.textContent=msg;$('#app').appendChild(t);setTimeout(()=>t.remove(),2600)}
function sheet(html){const ae=document.activeElement;if(ae&&ae!==document.body&&$('#ov')&&$('#ov').contains(ae))ae.blur();const old=$('.sheet'),sc=old?old.scrollTop:0;closeSheet();const o=document.createElement('div');o.className='ov';o.id='ov';o.innerHTML=`<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;o.addEventListener('click',e=>{if(e.target===o)closeSheet()});const onEsc=e=>{if(e.key==='Escape'){closeSheet();document.removeEventListener('keydown',onEsc)}};document.addEventListener('keydown',onEsc);o._esc=onEsc;$('#app').appendChild(o);const focusable=o.querySelector('button,input,textarea,select,[href]');(focusable||o.firstChild).focus?.();o.firstChild.scrollTop=sc;mountAll(o)}
function closeSheet(){const o=$('#ov');if(o&&o._esc)document.removeEventListener('keydown',o._esc);if(o&&o.parentNode)o.parentNode.removeChild(o)}
const seg=(opts,cur,act)=>`<div class="seg" role="group">${opts.map(([k,l])=>`<button data-a="${act}" data-v="${k}" aria-pressed="${String(k)===String(cur)}">${l}</button>`).join('')}</div>`;
const ring=(frac,size,label,sub)=>{const R=size/2-8,C=2*Math.PI*R,f=Math.max(0,Math.min(1,frac));return `<div style="position:relative;width:${size}px;height:${size}px;flex:none"><svg width="${size}" height="${size}" style="transform:rotate(-90deg)" aria-hidden="true"><circle cx="${size/2}" cy="${size/2}" r="${R}" fill="none" stroke="var(--surface2)" stroke-width="9"/><circle cx="${size/2}" cy="${size/2}" r="${R}" fill="none" stroke="var(--accent)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C*(1-f)}"/></svg><div style="position:absolute;inset:0;display:grid;place-content:center;text-align:center"><div class="big" style="font-size:${size>110?26:20}px">${label}</div><div class="small muted">${sub}</div></div></div>`};
const macroBar=(n,v,t)=>`<div><div class="row between small"><span>${n}</span><span class="muted">${ratioHtml(v,t,'גר׳')}</span></div><div class="bar"><i style="width:${Math.min(100,t?v/t*100:0)}%"></i></div></div>`;
const MEDIA={};
/* Licensed original SVG start/peak pairs (CC0) — see docs/media-licenses.md.
   OED WebP → Everkinetic → CC0 resolved via window.__EXERCISE_MEDIA__ (media provider). */
(function seedExerciseMedia(){
  const keys=['bench','incline','pushdown','ovext','row','pulldown','curl','squat','goblet','rdl','ohp','fraise','pushup','pullup','deadlift','lunge','hipthrust','legpress','legext','legcurl','calf','crunch','plank','shrug','facepull','seatedrow','chestfly','cablefly','skull','dips','legraise','latraise'];
  for(const k of keys){
    MEDIA[k]={type:'flip',srcs:[`/exercises/${k}-start.svg`,`/exercises/${k}-peak.svg`],credit:'איורים מקוריים AVIVFIT (CC0)'};
  }
})();

const mediaApi=()=>typeof window!=='undefined'?window.__EXERCISE_MEDIA__:null;
const mediaEl=(m,cls,alt='')=>m.type==='video'?`<video class="anim mediael ${cls}" src="${esc(m.src)}" autoplay loop muted playsinline aria-label="${esc(alt)}"></video>`:m.type==='flip'?`<div class="anim mediael flipbox ${cls}" role="img" aria-label="${esc(alt)}"><img class="a" src="${esc(m.srcs[0])}" alt="" loading="lazy" decoding="async"><img class="b" src="${esc(m.srcs[1])}" alt="" loading="lazy" decoding="async"></div>`:`<img class="anim mediael ${cls}" src="${esc(m.src)}" alt="${esc(alt)}" loading="lazy" decoding="async">`;
/** @param {string} key anim_key @param {string} [cls] @param {string} [alt] @param {string} [code] exercise code for provider lookup */
const anim=(key,cls='',alt='',code='')=>{
  const api=mediaApi();
  if(api&&api.animHtml)return api.animHtml({animKey:key,code:code||undefined,alt:alt||MUSLAB[key]||'תרגיל',cls});
  return MEDIA[key]?mediaEl(MEDIA[key],cls,alt||MUSLAB[key]||'תרגיל'):`<svg class="anim ${cls}" data-anim="${key}" viewBox="0 0 200 150" aria-label="${esc(alt||MUSLAB[key]||'תרגיל')}"></svg>`;
};
const mediaCredit=(key,code='')=>{
  const api=mediaApi();
  if(api&&api.creditHtml)return api.creditHtml({animKey:key,code:code||undefined});
  const m=MEDIA[key];return m&&m.credit?`<div class="small muted media-credit">${esc(m.credit)}</div>`:'';
};
const muscleBlock=(x)=>{
  const api=mediaApi();
  if(api&&api.muscleMapHtml)return api.muscleMapHtml({code:x.id,primary:x.primary,secondary:x.secondary});
  return '';
};

/** Aggregate series to one point per calendar day (latest wins). labs/dates stay aligned. */
function seriesByDay(vals,labs,extra){
  const map=new Map();
  for(let i=0;i<vals.length;i++){
    const raw=String(labs[i]||i), key=raw.length>=10?raw.slice(0,10):raw;
    map.set(key,{v:vals[i],l:raw,e:extra?extra[i]:undefined,i});
  }
  const keys=[...map.keys()].sort();
  return{vals:keys.map(k=>map.get(k).v),labs:keys.map(k=>map.get(k).l),extra:extra?keys.map(k=>map.get(k).e):undefined,dates:keys};
}
function fmtChartLab(raw){
  const s=String(raw||'');
  // YYYY-MM-DD or ISO → dd/MM
  const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if(m)return `${m[3]}/${m[2]}`;
  // already MM-DD
  const m2=/^(\d{2})-(\d{2})/.exec(s);
  if(m2)return `${m2[2]}/${m2[1]}`;
  return s.slice(0,5);
}
/** Monotone cubic Hermite (Fritsch–Carlson) — no overshoot. */
function monotoneLine(pts){
  const n=pts.length;
  if(!n)return'';
  if(n===1)return`M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  const dx=[],dy=[],m=[];
  for(let i=0;i<n-1;i++){dx[i]=pts[i+1][0]-pts[i][0];dy[i]=pts[i+1][1]-pts[i][1];m[i]=dx[i]?dy[i]/dx[i]:0}
  const t=[m[0]];
  for(let i=1;i<n-1;i++)t[i]=m[i-1]*m[i]<=0?0:(m[i-1]+m[i])/2;
  t[n-1]=m[n-2];
  for(let i=0;i<n-1;i++){
    if(Math.abs(m[i])<1e-12){t[i]=0;t[i+1]=0;continue}
    const a=t[i]/m[i],b=t[i+1]/m[i],s=a*a+b*b;
    if(s>9){const k=3/Math.sqrt(s);t[i]=k*a*m[i];t[i+1]=k*b*m[i]}
  }
  let d=`M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for(let i=0;i<n-1;i++){
    const x1=pts[i][0],y1=pts[i][1],x2=pts[i+1][0],y2=pts[i+1][1];
    const h=dx[i]/3;
    d+=`C${(x1+h).toFixed(1)} ${(y1+t[i]*h).toFixed(1)} ${(x2-h).toFixed(1)} ${(y2-t[i+1]*h).toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  return d;
}
function chart(vals,labs,o={}){
  if(!vals||!vals.length)return'<div class="muted small">אין מדידות עדיין</div>';
  // Dedupe same-day labels when caller did not pre-aggregate
  let V=vals,L=labs||vals.map((_,i)=>String(i+1)),D=o.dates;
  if(!o.raw&&L.some((l,i)=>i&&l===L[i-1])){const a=seriesByDay(V,L);V=a.vals;L=a.labs;D=a.dates}
  const W=340,H=170,Lpad=38,R=12,T=16,B=28;
  let lo=Math.min(...V,o.goal??Infinity),hi=Math.max(...V,o.goal??-Infinity);
  if(!(hi>lo)){lo=lo-1;hi=hi+1}
  const pad=Math.max((hi-lo)*.18, Math.abs(hi)*.02||0.5);lo-=pad;hi+=pad;
  // Time-proportional x when dates available
  let xs;
  if(D&&D.length===V.length){
    const ts=D.map(d=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(d));return m?Date.UTC(+m[1],+m[2]-1,+m[3]):NaN});
    if(ts.every(Number.isFinite)){
      const t0=Math.min(...ts),t1=Math.max(...ts),span=Math.max(1,t1-t0);
      xs=ts.map(t=>Lpad+((t-t0)/span)*(W-Lpad-R));
    }
  }
  if(!xs)xs=V.map((_,i)=>Lpad+(V.length===1?(W-Lpad-R)/2:i*(W-Lpad-R)/(V.length-1)));
  const X=i=>xs[i],Y=v=>T+(hi-v)*(H-T-B)/(hi-lo),dec=hi-lo<8?1:0;
  let g='';for(let i=0;i<4;i++){const v=lo+(hi-lo)*i/3,y=Y(v);g+=`<line class="grid" x1="${Lpad}" x2="${W-R}" y1="${y}" y2="${y}"/><text x="${Lpad-5}" y="${y+3}" text-anchor="end">${dec?r1(v):fmt(Math.round(v))}</text>`}
  const pts=V.map((v,i)=>[X(i),Y(v)]);
  const line=monotoneLine(pts);
  const area=line+`L${pts.at(-1)[0]} ${H-B}L${pts[0][0]} ${H-B}Z`;
  const gl=o.goal!=null?`<line class="gl" x1="${Lpad}" x2="${W-R}" y1="${Y(o.goal)}" y2="${Y(o.goal)}"/><text x="${W-R}" y="${Y(o.goal)-4}" text-anchor="end" style="fill:var(--good)">יעד ${fmt(o.goal)}</text>`:'';
  // Thin labels: at most ~5 on narrow viewports / dense series
  const compact=o.compact|| (typeof window!=='undefined'&&window.innerWidth<=420)||V.length>8;
  const maxLabs=compact?Math.min(5,V.length):Math.min(8,V.length);
  const step=Math.max(1,Math.ceil((V.length-1)/Math.max(1,maxLabs-1)));
  const show=new Set([0,V.length-1]);
  for(let i=step;i<V.length-1;i+=step)show.add(i);
  const xl=[...show].sort((a,b)=>a-b).map(i=>{
    const lab=fmtChartLab(L[i]);
    return`<text x="${X(i)}" y="${H-8}" text-anchor="middle">${esc(lab)}</text>`;
  }).join('');
  const last=pts.at(-1),lv=V.at(-1);
  return `<svg class="chart" dir="ltr" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="גרף ${esc(o.name||'')}">${g}${gl}<path class="ar" d="${area}"/><path class="ln" d="${line}"/><circle class="pt" cx="${last[0]}" cy="${last[1]}" r="4.5"/><text x="${last[0]}" y="${last[1]-9}" text-anchor="middle" style="fill:var(--ink);font-weight:700">${dec?r1(lv):fmt(lv)}</text>${xl}</svg>`;
}

/* ---------- client screens ---------- */
function homeView(){
  const lh=S.liveHome||{};
  const e=lh.todayNutrition?{k:+lh.todayNutrition.k||0,p:+lh.todayNutrition.p||0,c:+lh.todayNutrition.c||0,f:+lh.todayNutrition.f||0}:eatenTot();
  const T=lh.targets?{k:+lh.targets.kcal||TARGET.k,p:+lh.targets.protein||TARGET.p,c:+lh.targets.carbs||TARGET.c,f:+lh.targets.fat||TARGET.f}:TARGET;
  const left=Math.max(0,T.k-e.k),mem=S.member,nw=lh.nextWorkout||nextW(),n=S.program.length;
  const weekDone=lh.workoutsThisWeek!=null?lh.workoutsThisWeek:doneCount();
  const weekPlan=lh.workoutsPlan!=null?lh.workoutsPlan:n;
  const stepsY=lh.stepsYesterday!=null?lh.stepsYesterday:(PROG.steps.vals.at(-1)||0);
  const stepsTarget=lh.stepsTarget!=null?lh.stepsTarget:(PROG.steps.goal||10000);
  const waterToday=lh.waterToday!=null?+lh.waterToday:(PROG.water.vals.at(-1)||0);
  const waterTarget=lh.waterTarget!=null?+lh.waterTarget:(PROG.water.goal||2.5);
  const streak=lh.loggingStreak!=null?lh.loggingStreak:0;
  const coach=(lh.client&&lh.client.coach)||lh.coach||null;
  const mine=[...S.booked].map(k=>{const i=k.lastIndexOf('-');return [k.slice(0,i),k.slice(i+1)]}).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))||a[1].localeCompare(b[1]));
  const nxt=Array.isArray(lh.nextClass)?lh.nextClass:mine[0];
  const nxtLabel=nxt?(/^\d{4}-\d{2}-\d{2}$/.test(String(nxt[0]))?(()=>{const d=new Date(nxt[0]+'T12:00:00');return Number.isNaN(d.getTime())?`${esc(String(nxt[0]))} · ${nxt[1]}`:'יום '+DAYN[d.getDay()]+', '+d.getDate()+'/'+(d.getMonth()+1)+' · '+nxt[1]})():('יום '+(DAYN[+nxt[0]-6]||'')+', '+nxt[0]+'/12 · '+nxt[1])):"";
  const nxtMeta=lh.nextClassMeta||'פונקציונלי / כוח · אביב חכמון';
  const memExpired=!!mem.expired||mstat(CL[0]).k==='bad';
  return `${heroHTML()}
  <button class="btn full" data-a="mysummary" style="margin-bottom:4px;font-size:16px;min-height:52px">הסיכום השבועי שלי</button>
  ${coach?`<section class="card"><div class="row between"><div style="min-width:0"><div class="small muted">המאמן שלך</div><h2 style="margin:2px 0 0">${esc(coach.name||'')}</h2></div>${coach.whatsappUrl||coach.phone?`<a class="btn soft wa-btn" href="${esc(coach.whatsappUrl||('https://wa.me/'+String(coach.phone).replace(/\D/g,'').replace(/^0/,'972')))}" target="_blank" rel="noopener">וואטסאפ</a>`:''}</div></section>`:''}
  <section class="card"><div class="row between"><div style="min-width:0"><div class="small muted">האימון הבא</div>${nw?`<h2 style="margin:2px 0 0">${esc(nw.name)}</h2><div class="small muted">${(nw.exs&&nw.exs.length)||nw.exCount||0} תרגילים · כ-${nw.estMin||estMin(nw)} דקות · ${esc(nw.day||'')}</div>`:`<h2 style="margin:2px 0 0">כל האימונים השבוע בוצעו</h2>`}</div><button class="btn" data-a="tab" data-v="work">${nw?(nw.status==='active'?'המשך':'התחל'):'לתוכנית'}</button></div></section>
  <div class="grid2">
    <section class="card"><div class="small muted">אימונים השבוע</div><div class="big" style="margin:6px 0"><span class="ratio" dir="ltr"><bdi>${weekDone}</bdi><span class="muted" style="font-size:16px">/</span><bdi class="muted" style="font-size:16px">${weekPlan||n||1}</bdi></span></div><div class="bar good"><i style="width:${(weekPlan?weekDone/weekPlan:0)*100}%"></i></div></section>
    <section class="card"><div class="small muted">רצף תיעוד</div><div class="big" style="margin:6px 0"><span class="num" dir="ltr"><bdi>${streak}</bdi></span> <span class="muted" style="font-size:15px">ימים</span></div><div class="small muted">ימים רצופים עם לוג</div></section>
  </div>
  <div class="grid2 home-metrics">
    <section class="card"><div class="small muted">צעדים מול יעד</div><div class="big steps-ratio" style="margin:6px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><span class="num" dir="ltr"><bdi>${fmt(stepsY)}</bdi><span class="tgt"> / <bdi>${fmt(stepsTarget)}</bdi></span></span></div><div class="bar"><i style="width:${Math.min(100,stepsTarget?stepsY/stepsTarget*100:0)}%"></i></div></section>
    <section class="card"><div class="row between" style="align-items:flex-start;gap:6px"><div style="min-width:0;flex:1;overflow:hidden"><div class="small muted">מים היום</div><div class="big water-ratio" style="margin:6px 0;font-size:18px;white-space:nowrap;overflow:hidden"><span class="num" dir="ltr"><bdi>${r1(waterToday)}</bdi> / <bdi>${r1(waterTarget)}</bdi></span> ל׳</div></div><button class="btn sm" data-a="addwater" aria-label="הוספת מים" style="flex-shrink:0">+</button></div><div class="bar good"><i style="width:${Math.min(100,waterTarget?waterToday/waterTarget*100:0)}%"></i></div></section>
  </div>
  <section class="card"><h2>קלוריות להיום</h2><div class="row" style="gap:16px">${ring(T.k?left/T.k:0,112,fmt(left),'נותרו')}<div style="flex:1;display:flex;flex-direction:column;gap:9px">${macroBar('חלבון',e.p,T.p)}${macroBar('פחמימות',e.c,T.c)}${macroBar('שומן',e.f,T.f)}</div></div></section>
  <section class="card"><div class="row between"><div style="min-width:0"><div class="small muted">השיעור הקרוב</div>${nxt?`<h2 class="truncate" style="margin:2px 0 0"><span class="num">${esc(nxtLabel)}</span></h2><div class="small muted truncate">${esc(nxtMeta)}</div>`:`<h2 style="margin:2px 0 0">אין שיעור קרוב</h2>`}</div><button class="btn ${nxt?'ghost':''}" data-a="tab" data-v="sched">${nxt?'ליומן':'הזמן שיעור'}</button></div></section>
  <section class="card" style="${memExpired?'border:2px solid var(--bad)':''}"><div class="row between"><h2 class="truncate" style="margin:0">${esc(mem.plan)}</h2>${memPill()}</div><div class="small muted" style="margin:6px 0 8px">בתוקף עד <span class="num" dir="ltr">${esc(mem.until)}</span></div><div class="row between small"><span>${mem.kind==='card'?'כניסות':'שיעורים השבוע'}</span><span class="muted">${mem.kind==='card'?`<span class="num" dir="ltr"><bdi>${mem.entries}</bdi></span> נותרו`:ratioHtml(weekUsed(),mem.limit||'∞')}</span></div><div class="bar" style="margin:6px 0 10px"><i style="width:${memLine().frac*100}%"></i></div><button class="lnk" data-a="tab" data-v="sched" data-s="member">לניהול המנוי</button></section>
  ${S.health.done?'':`<section class="card" style="border-color:var(--warn)"><div class="row between"><div><h2 style="margin:0">הצהרת בריאות</h2><div class="small muted">נדרשת לפני האימון הראשון</div></div><button class="btn sm" data-a="health">למילוי</button></div></section>`}
  <p class="small muted" style="text-align:center;margin:4px 0">AVIVFIT · נתונים מהשרת. הזמנות בחנות נרשמות ללא חיוב באפליקציה. · <button class="lnk" data-a="credits" type="button" style="min-height:auto;padding:0;display:inline">אודות וקרדיטים</button></p>`;
}

function apiDayKey(iso){return iso} // YYYY-MM-DD when using live schedule
function membershipBadgeHTML(badge){
  const map={פעיל:'good','עומד לפוג':'warn',פג:'bad',מוקפא:'mute'};
  const k=map[badge]||'mute';
  return `<span class="pill ${k}">${esc(badge||'—')}</span>`;
}
function membershipCardHTML(){
  const mc=S.membershipCard,m=S.member,ml=memLine();
  if(mc){
    const badge=mc.badge||(mc.expired?'פג':mc.status==='frozen'?'מוקפא':'פעיל');
    const until=mc.endsAt?String(mc.endsAt).slice(0,10).split('-').reverse().join('/'):(m.until||'—');
    const border=badge==='פג'||mc.expired?'border:2px solid var(--bad)':badge==='עומד לפוג'?'border:2px solid var(--warn)':'';
    return `<section class="card mem-card" style="padding:18px;${border}"><div class="row between"><div style="min-width:0"><div class="small muted">${esc(mc.typeLabel||'')}</div><h2 style="margin:4px 0 0;font-size:20px">${esc(mc.planName||m.plan||'')}</h2></div>${membershipBadgeHTML(badge)}</div>
    <div class="big" style="margin:14px 0 4px">${typeof mc.bigNumber==='number'?`<span class="num" dir="ltr"><bdi>${fmt(mc.bigNumber)}</bdi></span>`:`<span class="ratio num" dir="ltr">${esc(String(mc.bigNumber??'—'))}</span>`}</div>
    <div class="small muted">${esc(mc.bigLabel||'')}</div>
    ${mc.progress!=null?`<div class="bar" style="margin:10px 0"><i style="width:${Math.min(100,(+mc.progress||0)*100)}%"></i></div>`:''}
    <div class="row between small" style="margin-top:10px"><span>בתוקף עד <span class="num" dir="ltr">${esc(until)}</span></span>${mc.daysLeft!=null&&mc.daysLeft>=0?`<span class="muted">נותרו <b class="num" dir="ltr">${mc.daysLeft}</b> ימים</span>`:''}</div></section>`;
  }
  return `<section class="card mem-card" style="padding:18px"><div class="row between"><h2 class="truncate" style="margin:0;font-size:20px">${esc(m.plan)}</h2>${memPill()}</div><div class="tiles" style="margin-top:12px"><div class="tile"><b>${m.kind==='card'?`<span dir="ltr"><bdi>${m.entries}</bdi></span>`:ratioHtml(weekUsed(),m.limit||'∞')}</b><span>${m.kind==='card'?'כניסות נותרו':'שיעורים השבוע'}</span></div><div class="tile"><b dir="ltr">${(m.until||'').slice(0,5)}</b><span>תוקף עד</span></div><div class="tile"><b>${m.perDay||1}</b><span>שיעורים ביום</span></div></div><div class="bar" style="margin:10px 0 0"><i style="width:${ml.frac*100}%"></i></div></section>`;
}
function weeklySummaryView(){
  const ws=S.weeklySummary,weeks=S.weeklyWeeks||[],charts=(ws&&(ws.charts||(ws.summary&&ws.summary.computed)))||null;
  const summary=ws&&ws.summary,urls=(summary&&summary.chartUrls)||(ws&&ws.chartUrls)||{};
  const periodStart=(ws&&ws.periodStart)||(summary&&summary.period_start)||'';
  const periodEnd=(ws&&ws.periodEnd)||(summary&&summary.period_end)||'';
  const minLogged=Number((ws&&ws.minLoggedDays)||(charts&&charts.minLoggedDays)||(S.settings&&S.settings.minLoggedDays)||4);
  const loggedDays=charts?(charts.loggedKcalDays!=null?Number(charts.loggedKcalDays):(charts.dailyKcal||[]).filter(v=>v!=null).length):null;
  const isPartial=loggedDays!=null?loggedDays<minLogged:!!(charts&&charts.isPartial)||!!(summary&&summary.is_partial);
  const isEmpty=!!(ws&&ws.empty)||!!(charts&&charts.isEmpty);
  const periodLabel=periodStart&&periodEnd?`${String(periodStart).slice(5).split('-').reverse().join('/') } – ${String(periodEnd).slice(5).split('-').reverse().join('/')}`:'';
  let weekPick='';
  if(weeks.length){
    weekPick=`<div class="chips" style="margin-bottom:8px">${weeks.slice(0,8).map(w=>{
      const ps=w.period_start||w.start,pe=w.period_end||w.end;
      const lab=`${String(ps).slice(5).split('-').reverse().join('/')}`;
      const on=ps===periodStart;
      const partialChip=!!w.is_partial;
      return `<button class="chip" data-a="wsumweek" data-v="${esc(ps)}|${esc(pe)}" aria-pressed="${on}">${lab}${partialChip?' · חלקי':''}</button>`;
    }).join('')}</div>`;
  }
  const weightRow=(r)=>{
    const start=+r.startWeight||0,end=+r.endWeight||0,chg=r.changeKg!=null?+r.changeKg:(end-start);
    const pct=r.changePct!=null?+r.changePct:(start? (chg/start)*100 : 0);
    const sign=chg>0?'+':''
    const pctSign=pct>0?'+':'';
    return `<div class="item"><div class="nm"><b>${esc(r.name)}</b><div class="small muted" dir="rtl"><span class="num" dir="ltr">${r1(start)}</span> ק״ג → <span class="num" dir="ltr">${r1(end)}</span> ק״ג (<span class="num" dir="ltr">${sign}${r1(chg)}</span> ק״ג · <span class="num" dir="ltr">${pctSign}${r1(pct)}%</span>)</div></div><span class="pill ${chg>=0?'good':'warn'} num" dir="ltr">${sign}${r1(chg)} ק״ג</span></div>`;
  };
  const card=(kind)=>{
    const title=WS_CHART_TITLES[kind]||kind;
    const url=urls[kind];
    let body='';
    if(url) body=`<img src="${esc(url)}" alt="${esc(title)}" style="width:100%;border-radius:12px;display:block">`;
    else if(!charts) body=`<div class="muted small">טוען…</div>`;
    else if(kind==='calories'){
      const vals=(charts.dailyKcal||[]).map(v=>v==null?null:v);
      const has=vals.some(v=>v!=null);
      body=has?bars(vals,charts.dayLabels||WDAY,{line:charts.targetKcal,color:v=>v>charts.targetKcal*1.1?'var(--bad)':v<charts.targetKcal*.85?'var(--warn)':'var(--accent)',name:title})+`<div class="small muted" style="margin-top:6px">ממוצע: ${charts.avgKcal!=null?`<b class="num">${fmt(charts.avgKcal)}</b>`:'לא תועד'}</div>`:`<div class="muted small">לא תועד</div>`;
    }else if(kind==='steps'){
      const vals=(charts.dailySteps||[]).map(v=>v==null?null:v);
      const has=vals.some(v=>v!=null);
      body=has?bars(vals,charts.dayLabels||WDAY,{line:charts.stepsTarget,color:v=>v>=charts.stepsTarget?'var(--good)':'var(--accent)',name:title})+`<div class="small muted" style="margin-top:6px">ממוצע: ${charts.avgSteps!=null?`<b class="num">${fmt(charts.avgSteps)}</b>`:'לא תועד'}</div>`:`<div class="muted small">לא תועד</div>`;
    }else if(kind==='weights'){
      const rows=charts.workingWeightChanges||[];
      body=rows.length?rows.slice(0,6).map(weightRow).join(''):`<div class="muted small">לא תועד</div>`;
    }else if(kind==='bodyWeight'){
      const vals=(charts.dailyBodyWeight||[]).filter(v=>v!=null);
      body=vals.length?`<div class="big" style="margin:4px 0">${charts.bodyWeight!=null?`<span class="num" dir="ltr"><bdi>${r1(charts.bodyWeight)}</bdi></span> ק״ג`:'לא תועד'}</div>
        <div class="small muted">שינוי מול שבוע קודם: ${charts.bodyWeightChange!=null?`<b class="num" dir="ltr">${charts.bodyWeightChange>0?'+':''}${r1(charts.bodyWeightChange)}</b>`:'—'}</div>
        ${chart(vals,charts.dayLabels||[],{name:title})}`:`<div class="muted small">לא תועד</div>`;
    }else if(kind==='girths'){
      const rows=charts.girthChanges||[];
      body=rows.length?rows.map(g=>`<div class="item"><div class="nm"><b>${esc(g.area)}</b><div class="small muted">${g.measuredThisWeek?'השבוע':'לא תועד השבוע'} · ${esc(g.latestDate||'')}</div></div><span class="num" dir="ltr">${r1(g.from)}←${r1(g.to)} <span class="${g.change<=0?'pill good':'pill warn'}">${g.change>0?'+':''}${r1(g.change)}</span></span></div>`).join(''):`<div class="muted small">לא תועד</div>`;
    }
    return `<section class="card"><h2 style="margin:0 0 8px">${esc(title)}</h2>${body}</section>`;
  };
  return `<div class="layer"><div class="lh"><button class="back" data-a="mysumclose" aria-label="חזרה">${svgI('back')}</button><h2>הסיכום השבועי שלי</h2>${isPartial?'<span class="pill warn">נתונים חלקיים</span>':''}</div>
  <div class="lb">${weekPick}
  <div class="small muted" style="margin-bottom:8px">${periodLabel?`שבוע ${periodLabel}`:'השבוע האחרון'}${isEmpty?' · אין נתונים':''}${isPartial?'':''}</div>
  ${isEmpty?`<div class="card muted" style="text-align:center">${esc((ws&&ws.message)||'אין סיכום לשבוע זה')}</div>`:WS_CHART_ORDER.map(card).join('')}
  <div class="row" style="flex-wrap:wrap;gap:8px;margin-top:8px"><button class="btn" data-a="wsumdl">הורדת תמונה</button><button class="btn soft" data-a="wsumshare">שיתוף תמונה</button></div>
  </div></div>`;
}
function schedView(){
  const sub=S.sub.sched,m=S.member,ml=memLine();
  let h=membershipCardHTML()+seg([['classes','שיעורים'],['member','המנוי שלי'],['shop','חנות']],sub,'sub-sched');
  if(sub==='classes'){
    if(S.apiSchedule&&S.apiSchedule.days&&S.apiSchedule.days.length){
      const days=S.apiSchedule.days;
      if(!days.includes(S.day))S.day=days[0];
      h+=`<div class="week">${days.map(iso=>{const d=new Date(String(iso).slice(0,10)+'T12:00:00');const ok=!Number.isNaN(d.getTime());const dn=ok?d.getDay():0;const dom=ok?d.getDate():String(iso).slice(8,10);
        return `<button data-a="day" data-v="${iso}" aria-pressed="${S.day===iso}" class="${[...S.booked].some(k=>k.startsWith(iso+'-'))?'has':''}"><span>${SHORT[dn]||''}</span><b>${dom}</b><i class="dot"></i></button>`;}).join('')}</div>`;
      const list=(S.apiSchedule.byDate[S.day]||[]);
      const dlabel=(()=>{const d=new Date(String(S.day).slice(0,10)+'T12:00:00');return Number.isNaN(d.getTime())?String(S.day):`יום ${DAYN[d.getDay()]}, ${d.getDate()}/${d.getMonth()+1}`})();
      h+=`<div class="row between small muted"><span>${dlabel}</span><span>${m.kind==='card'?ml.txt:weekUsed()+' מתוך '+(m.limit||'∞')+' שיעורים בשבוע'}</span></div>`;
      if(!list.length)h+=`<div class="card muted" style="text-align:center">אין שיעורים ביום זה</div>`;
      h+=list.map(s=>{
        const t=s.time,k=S.day+'-'+t,c=s.confirmed+(S.booked.has(k)&&s.myStatus!=='confirmed'?1:0),cap=s.capacity;
        const mine=S.booked.has(k)||s.myStatus==='confirmed',wl=S.waitlist.has(k)||s.myStatus==='waitlist',full=s.free<=0&&!mine;
        const btn=mine?`<button class="btn danger sm" data-a="cancel" data-v="${k}">ביטול</button>`:wl?`<button class="btn ghost sm" data-a="unwait" data-v="${k}">ברשימת המתנה</button>`:full?`<button class="btn soft sm" data-a="wait" data-v="${k}">להמתנה</button>`:`<button class="btn sm" data-a="book" data-v="${k}">הרשמה</button>`;
        return `<div class="card cls ${mine?'mine':''}"><div class="t">${t}</div><div style="min-width:0"><div class="truncate" style="font-weight:700">${esc(s.type)}</div><div class="small muted truncate">${esc(s.coach)} · ${ratioHtml(c,cap)} ${mine?'· <span class="pill good">רשום</span>':full?'· <span class="pill bad">מלא</span>':''}</div><div class="bar" style="margin-top:6px"><i style="width:${Math.min(100,c/cap*100)}%"></i></div></div>${btn}</div>`;
      }).join('');
    }else{
    h+=`<div class="week">${[6,7,8,9,10,11,12].map(d=>`<button data-a="day" data-v="${d}" aria-pressed="${S.day===d}" class="${[...S.booked].some(k=>k.startsWith(d+'-'))?'has':''}"><span>${SHORT[d-6]}</span><b>${d}</b><i class="dot"></i></button>`).join('')}</div>`;
    const list=classesOn(S.day);
    h+=`<div class="row between small muted"><span>יום ${DAYN[S.day-6]}, ${S.day} בדצמבר</span><span>${m.kind==='card'?ml.txt:weekUsed()+' מתוך '+(m.limit||'∞')+' שיעורים בשבוע'}</span></div>`;
    if(!list.length)h+=`<div class="card muted" style="text-align:center">אין שיעורים ביום זה</div>`;
    h+=list.map(s=>{
      const t=s.time,k=classKey(S.day,t),c=count(S.day,t),cap=s.cap,mine=S.booked.has(k),wl=S.waitlist.has(k),full=c>=cap&&!mine;
      const btn=mine?`<button class="btn danger sm" data-a="cancel" data-v="${k}">ביטול</button>`:wl?`<button class="btn ghost sm" data-a="unwait" data-v="${k}">ברשימת המתנה</button>`:full?`<button class="btn soft sm" data-a="wait" data-v="${k}">להמתנה</button>`:`<button class="btn sm" data-a="book" data-v="${k}">הרשמה</button>`;
      return `<div class="card cls ${mine?'mine':''}"><div class="t">${t}</div><div style="min-width:0"><div class="truncate" style="font-weight:700">${esc(s.type)}</div><div class="small muted truncate">${esc(s.coach)} · ${ratioHtml(c,cap)} ${mine?'· <span class="pill good">רשום</span>':full?'· <span class="pill bad">מלא</span>':''}</div><div class="bar" style="margin-top:6px"><i style="width:${c/cap*100}%"></i></div></div>${btn}</div>`}).join('');
    }
  }else if(sub==='member'){
    h+=`<button class="btn ghost full" style="margin-top:4px" data-a="sub-sched" data-v="shop">חידוש או שדרוג</button>
    <section class="card"><h2>חיובים</h2>${S.invoices.map(i=>`<div class="item"><div class="nm"><div>${esc(i.t)}</div><div class="small muted">${i.d}</div></div><span class="num">₪${fmt(i.p)}</span></div>`).join('')}</section>`;
  }else{
    h+=`<h2 style="margin:0;font-size:15px">מנויים וכרטיסיות</h2>`+LIB.plans.filter(p=>p.active).map(p=>`<section class="card">${p.img?imgTag(p.img,"shopimg"):""}<div class="row between"><div style="min-width:0"><div style="font-weight:700">${esc(p.n)}</div><div class="small muted">${planLimits(p)}</div></div><button class="btn" data-a="buy" data-v="${p.id}"><span class="num">₪${fmt(p.price)}</span></button></div></section>`).join('');
    const pr=LIB.products.filter(p=>p.active&&p.stock>0);
    if(pr.length)h+=`<h2 style="margin:6px 0 0;font-size:15px">מוצרים</h2>`+pr.map(p=>`<section class="card">${p.img?imgTag(p.img,"shopimg"):""}<div class="row between"><div style="min-width:0"><div style="font-weight:700">${esc(p.n)}</div><div class="small muted">${esc(p.desc||'')}${p.stock<=3?' · נשארו '+p.stock:''}</div></div><button class="btn soft" data-a="buy" data-v="${p.id}"><span class="num">₪${fmt(p.price)}</span></button></div></section>`).join('');
  }
  return h;
}

/* workouts */
function workView(){
  if(S.justDone)return doneView();
  if(S.run)return runView(wk(S.run));
  const n=S.program.length,d=doneCount(),nw=nextW();
  let h=`<section class="card"><div class="row between"><div><div class="small muted">התוכנית השבועית</div><h2 style="margin:2px 0 0;font-size:18px">האימונים שלי</h2></div><div class="big">${d}<span class="muted" style="font-size:16px">/${n}</span></div></div><div class="bar good" style="margin-top:12px"><i style="width:${d/n*100}%"></i></div></section>`;
  if(S.flash)h+=`<div class="note">${esc(S.flash)}</div>`;
  h+=S.program.map((w,i)=>{
    const st=w.status==='done'?`<span class="pill good">${svgI('check')} בוצע</span>`:w.status==='active'?'<span class="pill warn">בתהליך</span>':(nw&&nw.id===w.id?'<span class="pill">הבא בתור</span>':'<span class="pill mute">ממתין</span>');
    const meta=w.status==='done'?`${w.result.sets} סטים · ${fmt(w.result.vol)} ק״ג · ${w.result.date}`:`${w.exs.length} תרגילים · כ-${estMin(w)} דק׳ · ${esc(w.day)}`;
    return `<button class="card wcard ${w.status==='done'?'done':nw&&nw.id===w.id?'next':''}" data-a="open" data-v="${w.id}"><span class="lt">${w.status==='done'?svgI('check').replace('<svg','<svg style="width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round"'):'ABCDEFGH'[i]||i+1}</span><span style="min-width:0"><b style="display:block">${esc(w.name.replace(/^אימון [A-Z] · /,''))}</b><span class="small muted">${meta}</span></span>${st}</button>`}).join('');
  return h;
}
function runView(w){
  const done=w.exs.reduce((a,e)=>a+e.rows.filter(r=>r.done).length,0),total=w.exs.reduce((a,e)=>a+e.rows.length,0);
  const back=`<button class="back" data-a="closerun" aria-label="חזרה">${svgI('back')}</button>`;
  if(w.status==='done'){
    return `<div class="runbar">${back}<h2>${esc(w.name)}</h2><span class="pill good">${svgI('check')} בוצע</span></div>
    <div class="tiles"><div class="tile"><b>${w.result.sets}</b><span>סטים</span></div><div class="tile"><b>${fmt(w.result.vol)}</b><span>נפח בק״ג</span></div><div class="tile"><b>${w.result.min}</b><span>דקות</span></div></div>
    <section class="card"><h2>מה בוצע</h2>${w.exs.map(e=>{const x=EXO(e.exId);return `<div class="item"><button class="thumb" data-a="exdetail" data-v="${x.id}" aria-label="${esc(x.n)}" style="width:64px">${anim(x.an,'',x.n,x.id)}</button><div class="nm"><div>${esc(x.n)}</div><div class="small muted num">${e.rows.filter(r=>r.done).map(r=>r.w+'×'+r.r).join(' · ')||'לא בוצע'}</div></div></div>`}).join('')}</section>
    <button class="btn ghost full" data-a="redo" data-v="${w.id}">בצע שוב</button>`;
  }
  let h=`<div class="runbar">${back}<h2>${esc(w.name)}</h2>${w.status==='active'?'<button class="btn green sm" data-a="finish">סיים אימון</button>':'<button class="btn green sm" data-a="start">התחל אימון</button>'}</div>
  <section class="card"><div class="row between"><div class="row" style="gap:10px"><span class="big" id="elapsed">${w.status==='active'?rt(Math.floor((Date.now()-w.startAt)/1000)):'--:--'}</span><span class="small muted">${done}/${total} סטים</span></div><span class="small muted">${esc(w.day)}</span></div><div class="bar" style="margin-top:10px"><i style="width:${done/total*100}%"></i></div></section>`;
  h+=w.exs.map((e,ei)=>{const x=EXO(e.exId);return `<section class="card ex-card"><div class="exh"><button class="thumb" data-a="exdetail" data-v="${x.id}" aria-label="פרטי תרגיל">${anim(x.an,'',x.n,x.id)}</button><div style="min-width:0"><button class="lnk" style="font-size:15px;font-weight:700" data-a="exdetail" data-v="${x.id}">${esc(x.n)}</button><div class="small muted">${esc(x.m)} · ${esc(x.eq)}</div></div></div>
   <button class="lnk small" data-a="swapopen" data-v="${ei}" style="margin-bottom:6px">החלף תרגיל</button><div class="chipbox"><span class="cb"><b>${e.rows.length}</b> סטים</span><span class="cb"><b>${e.reps}</b> חזרות</span><span class="cb">מנוחה <b>${rt(e.rest)}</b></span></div>
   <div class="set hd"><span>סט</span><span>קודם</span><span style="text-align:center">משקל</span><span style="text-align:center">חזרות</span><span></span></div>
   ${e.rows.map((r,ri)=>`<div class="set"><span class="num muted">${ri+1}</span><span class="small muted num" dir="ltr" style="text-align:start">${lastStr(x)}</span><input id="w-${ei}-${ri}" data-w="${ei}-${ri}" inputmode="decimal" dir="ltr" value="${r.w}" aria-label="משקל סט ${ri+1}"><input id="r-${ei}-${ri}" data-r="${ei}-${ri}" inputmode="numeric" dir="ltr" value="${r.r}" aria-label="חזרות סט ${ri+1}"><button class="chk" data-a="setdone" data-v="${ei}-${ri}" aria-pressed="${r.done}" aria-label="סיימתי סט ${ri+1}">${svgI('check')}</button></div>`).join('')}
   <button class="lnk small" data-a="addset" data-v="${ei}" style="margin-top:6px">+ הוספת סט</button></section>`}).join('');
  h+=`<div class="rest" id="restbar" style="display:${S.restLeft>0?'flex':'none'}"><span>מנוחה</span><b class="num" id="rest">${rt(S.restLeft)}</b><button class="btn sm soft" data-a="skiprest">דלג</button></div>`;
  return h;
}
function doneView(){
  const w=wk(S.justDone),r=w.result,rest=S.program.filter(x=>x.status!=='done');
  return `<section class="card" style="text-align:center"><div class="bigcheck pop">${svgI('check')}</div><h2 style="margin:14px 0 2px;font-size:19px">האימון סומן כבוצע</h2><div class="muted small">${esc(w.name)}</div><div class="pill" style="margin-top:8px">${svgI('bell')} המאמן קיבל התראה</div>
  <div class="tiles" style="margin:14px 0 0"><div class="tile"><b>${r.sets}</b><span>סטים</span></div><div class="tile"><b>${fmt(r.vol)}</b><span>נפח בק״ג</span></div><div class="tile"><b>${r.min}</b><span>דקות</span></div></div></section>
  <div class="row between"><b>${rest.length?'האימונים הבאים':'סיימת את כל האימונים'}</b><span class="small muted">${doneCount()} מתוך ${S.program.length} בוצעו</span></div>
  ${rest.map((x,i)=>`<button class="card wcard ${i===0?'next':''}" data-a="open" data-v="${x.id}"><span class="lt">${'ABCDEFGH'[S.program.indexOf(x)]||'•'}</span><span style="min-width:0"><b style="display:block">${esc(x.name.replace(/^אימון [A-Z] · /,''))}</b><span class="small muted">${x.exs.length} תרגילים · כ-${estMin(x)} דק׳ · ${esc(x.day)}</span></span><span class="pill ${i===0?'':'mute'}">${i===0?'הבא בתור':'ממתין'}</span></button>`).join('')}
  <button class="btn ghost full" data-a="alldone">לכל התוכנית</button>`;
}
function detailLayer(){
  const d=S.detail;if(!d)return '';const x=EXO(d.id),tab=d.tab;
  const hist=x.hist,labs=hist.map((_,i)=>String(i+1));
  let body='';
  if(tab==='sum'){
    body=`<div class="ex-sheet">
      <div class="ex-hero">${anim(x.an,'ex-hero-anim',x.n,x.id)}${mediaCredit(x.an,x.id)}</div>
      <div class="ex-meta"><h2 style="margin:0;font-size:18px">${esc(x.n)}</h2><div class="muted num" dir="ltr" style="text-align:start">${esc(x.en)}</div><div class="small muted">${esc(x.m)} · ${esc(x.eq)}</div></div>
      ${muscleBlock(x)}
      <section class="card"><h2>התקדמות בתרגיל <span class="muted small" style="font-weight:400">${x.bw?(x.unit||'חזרות'):'ק״ג'}</span></h2>${hist.length?chart(hist,labs,{name:x.n}):'<div class="muted small" style="text-align:center;padding:12px 0">אין היסטוריית משקלים עדיין</div>'}</section>
      <div class="tiles"><div class="tile"><b>${hist.length?Math.max(...hist):'—'}</b><span>שיא אישי</span></div><div class="tile"><b>${hist.length?hist.at(-1):'—'}</b><span>אחרון</span></div><div class="tile"><b>${hist.length}</b><span>אימונים</span></div></div>
    </div>`;
  }else if(tab==='his'){
    body=hist.length?hist.map((v,i)=>{const p=i?Math.round((v-hist[i-1])/hist[i-1]*100):null;return {v,i,p}}).reverse().map(({v,i,p})=>`<div class="card row between"><div><div class="num" style="font-size:18px;font-weight:700">${v} ${x.bw?(x.unit==='שניות'?'שנ׳':'חז׳'):'ק״ג'}</div><div class="small muted">לפני ${hist.length-1-i} שבועות</div></div>${p===null?'<span class="pill mute">התחלה</span>':`<span class="pill ${p>=0?'good':'bad'} num" dir="ltr">${p>=0?'▲':'▼'} ${Math.abs(p)}%</span>`}</div>`).join(''):'<div class="card muted" style="text-align:center">אין היסטוריה להצגה</div>';
  }else{
    body=`<div class="ex-sheet">
      <div class="ex-hero">${anim(x.an,'ex-hero-anim',x.n,x.id)}${mediaCredit(x.an,x.id)}</div>
      ${muscleBlock(x)}
      <section class="card ex-cues"><h2 style="margin:0 0 10px;font-size:16px">דגשים לביצוע</h2>${x.how&&x.how.length?`<ol class="how">${x.how.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`:'<div class="muted small">אין הוראות לתרגיל זה עדיין</div>'}</section>
    </div>`;
  }
  return `<div class="layer"><div class="lh"><button class="back" data-a="closedetail" aria-label="סגירה">${svgI('back')}</button><h2>${esc(x.n)}</h2></div>
  <div class="tabs" role="group">${[['sum','סיכום'],['his','היסטוריה'],['how','איך לבצע']].map(([k,l])=>`<button data-a="dtab" data-v="${k}" aria-pressed="${tab===k}">${l}</button>`).join('')}</div><div class="lb">${body}</div></div>`;
}

function mealIc(t){const h=parseInt(t)||12;
  if(h<11)return['linear-gradient(135deg,#e6f9fb,#cdeff3)','<svg viewBox="0 0 32 32" fill="none" stroke="#1f9bb0" stroke-width="2.2" stroke-linecap="round"><path d="M5 22h22M9 22a7 7 0 0114 0M16 8v3M7 12l2 2M25 12l-2 2"/></svg>'];
  if(h<16)return['linear-gradient(135deg,#fff3dc,#fde3b4)','<svg viewBox="0 0 32 32" fill="none" stroke="#f08a00" stroke-width="2.2" stroke-linecap="round"><circle cx="16" cy="16" r="5" fill="#ffb02e"/><path d="M16 4v3M16 25v3M4 16h3M25 16h3M7.5 7.5l2 2M22.5 22.5l2 2M7.5 24.5l2-2M22.5 9.5l2-2"/></svg>'];
  if(h<19)return['linear-gradient(135deg,#e8f7e4,#cdeec5)','<svg viewBox="0 0 32 32" fill="none" stroke="#3d9a3a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 11c-5-4-11 0-9 7 1 4 5 8 9 6 4 2 8-2 9-6 2-7-4-11-9-7z" fill="#7fd36b"/><path d="M16 11c0-3 1-5 4-6"/></svg>'];
  return['linear-gradient(135deg,#2b2a5c,#46438f)','<svg viewBox="0 0 32 32" fill="none" stroke="#c9c4ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a9 9 0 11-10-12 7 7 0 0010 12z" fill="#8b84f0"/><path d="M24 6v4M22 8h4M27 14v3M25.5 15.5h3"/></svg>']}
function nutView(){
  const e=eatenTot(),left=TARGET.k-e.k;
  let h=nutReportHTML();
  h+=`<div class="nday"><span>היום</span><span class="muted">${ratioHtml(e.k,TARGET.k,'קק״ל')}</span></div><section class="card nsum"><div class="row" style="gap:18px">${ring(TARGET.k?Math.max(0,left)/TARGET.k:0,116,fmt(Math.max(0,left)),left<0?'חריגה':'נותרו')}<div style="flex:1;display:flex;flex-direction:column;gap:10px">${macroBar('חלבון',e.p,TARGET.p)}${macroBar('פחמימות',e.c,TARGET.c)}${macroBar('שומן',e.f,TARGET.f)}</div></div>${left<0?`<div class="pill bad" style="margin-top:12px">חרגת מהיעד ב-${fmt(-left)} קלוריות</div>`:''}</section>`;
  h+=MEALS.map((m,mi)=>{const t=sumItems(m.items),n=m.items.filter(i=>i.eaten).length,[bg,ic]=mealIc(m.t),all=n===m.items.length&&m.items.length;
   return `<section class="card nm4"><div class="hd4"><span class="ic4" style="background:${bg}">${ic}</span><div class="tt4"><div><b class="truncate">${esc(m.n)}</b><span class="tm4" style="color:var(--accent)">${esc(m.t)}</span></div><div class="sm4"><span><b class="num">${fmt(t.k)}</b> קק״ל</span><span>ח <b class="num">${r1(t.p)}</b></span><span>פ <b class="num">${r1(t.c)}</b></span><span>ש <b class="num">${r1(t.f)}</b></span></div></div></div><div class="pg4"><i style="width:${m.items.length?n/m.items.length*100:0}%"></i></div>
   ${m.items.map((i,ii)=>{const key=mi+'-'+ii,open=S.altOpen===key;return `<div class="it4"><div class="r4"><button class="ck4" data-a="eat" data-v="${key}" aria-pressed="${i.eaten}" aria-label="סמן כנאכל">${svgI('check')}</button><div class="nmx ${i.eaten?'done':''}"><div class="t truncate">${esc(i.n)}</div><div class="mc"><span class="k">${fmt(i.k)} קק״ל</span><span class="p">חלבון ${gUnit(i.p)}</span><span class="c">פחמימה ${gUnit(i.c)}</span><span class="f">שומן ${gUnit(i.f)}</span></div>
    ${i.alts&&i.alts.length>1?`<button class="altb" data-a="altopen" data-v="${key}" aria-expanded="${open}">${i.alts.length-1} חלופות ${open?'▴':'▾'}</button>${open?`<div class="altl">${i.alts.map((a,x)=>a.n===i.n?'':`<button class="alt4" data-a="altpick" data-v="${key}-${x}"><span class="truncate">${esc(a.n)}</span><small>${fmt(a.k)} קק״ל</small></button>`).join('')}</div>`:''}`:''}</div></div></div>`}).join('')}
   <div class="ft4"><button class="btn soft" data-a="eatmeal" data-v="${mi}">${all?'בטל סימון ארוחה':'סמן ארוחה כנאכלת'}</button><button class="btn ghost" data-a="addfood" data-v="${mi}">הוספת מוצר</button></div></section>`}).join('');
  h+=`<section class="card"><div class="row between"><h2 style="margin:0">תוספות</h2><button class="btn sm soft" data-a="addfood">הוספת מוצר</button></div>${EXTRA.length?EXTRA.map((i,xi)=>`<div class="item"><div class="nm"><div class="truncate">${esc(i.n)}</div><div class="small muted">${fmt(i.k)} קק״ל · חלבון ${gUnit(i.p)}${i.qtyG?` · ${r1(i.qtyG)} ג׳`:''}</div></div><div class="row" style="gap:4px"><button class="btn sm soft" data-a="editextra" data-v="${xi}">עריכה</button><button class="btn sm danger" data-a="delextra" data-v="${xi}">מחיקה</button></div></div>`).join(''):'<div class="small muted" style="margin-top:6px">מה שאכלת מחוץ לתפריט יירשם כאן.</div>'}</section>`;
  return h;
}
function progView(){
  if(S.sub.prog==='photos')return photosView();
  const k=S.sub.prog,P=PROG[k],vals=k==='girth'?(P.measures[P.cur]||[]):P.vals,name=P.label;
  const cur=vals.at(-1)||0,avg=vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:0,chg=vals.length?cur-vals[0]:0,f=v=>k==='steps'?fmt(v):r1(v);
  let h=seg([['weight','משקל'],['steps','צעדים'],['water','מים'],['girth','היקפים'],['photos','תמונות']],k,'sub-prog');
  if(k==='girth')h+=`<div class="field"><label for="meas">מדידה</label><select id="meas" data-a="meas">${Object.keys(P.measures).map(m=>`<option ${m===P.cur?'selected':''}>${m}</option>`).join('')}</select></div>`;
  if(k==='weight'){
    const bf=S.bfVals||[],bmi=clientBmi();
    h+=`<div class="tiles four"><div class="tile"><b>${f(cur)}</b><span>משקל</span></div><div class="tile"><b>${bmi}</b><span>BMI</span></div><div class="tile"><b>${bf.length?r1(bf.at(-1))+'%':'—'}</b><span>שומן גוף</span></div><div class="tile"><b dir="ltr" style="color:${chg<=0?'var(--good)':'var(--warn)'}">${chg>0?'+':chg<0?'−':''}${f(Math.abs(chg))}</b><span>מההתחלה</span></div></div>`;
  } else {
    h+=`<div class="tiles"><div class="tile"><b>${f(cur)}</b><span>נוכחי</span></div><div class="tile"><b>${f(avg)}</b><span>ממוצע</span></div><div class="tile"><b dir="ltr" style="color:${chg<=0?'var(--good)':'var(--warn)'}">${chg>0?'+':chg<0?'−':''}${f(Math.abs(chg))}</b><span>שינוי</span></div></div>`;
  }
  const chartLabs=k==='girth'?(P.labsByArea&&P.labsByArea[P.cur])||P.labs||[]:P.labs||[];
  h+=`<section class="card"><h2>${name}${k==='girth'?' · '+P.cur:''} <span class="muted small" style="font-weight:400">${P.unit}</span></h2>${vals.length?chart(vals,chartLabs,{goal:P.goal,name,dates:chartLabs}):'<div class="muted small">אין מדידות עדיין</div>'}${P.hint?`<div class="small muted" style="margin-top:6px">${P.hint}</div>`:''}</section>`;
  if(k==='weight'&&(S.bfVals||[]).length)h+=`<section class="card"><h2>אחוז שומן גוף</h2>${chart(S.bfVals,S.bfLabs||PROG.weight.labs,{name:'שומן %',dates:S.bfLabs||PROG.weight.labs})}</section>`;
  if(k==='weight'){
    h+=`<section class="card"><h2>שקילה חדשה</h2><div class="grid2"><div class="field"><label for="newval">משקל (ק״ג)</label><input id="newval" inputmode="decimal" dir="ltr" placeholder="${f(cur)}"></div><div class="field"><label for="newbf">שומן גוף % <span class="muted">(אופציונלי)</span></label><input id="newbf" inputmode="decimal" dir="ltr" placeholder="18.5"></div></div><button class="btn" data-a="addval" style="margin-top:10px">שמירה</button></section>`;
  } else {
    h+=`<section class="card"><h2>עדכון חדש</h2><div class="row"><div class="field" style="flex:1"><label for="newval">${name} ${P.unit?'('+P.unit+')':''}</label><input id="newval" inputmode="decimal" dir="ltr" placeholder="${f(cur)}"></div><button class="btn" data-a="addval" style="align-self:flex-end">שמירה</button></div></section>`;
  }
  return h;
}

/* ---------- coach screens ---------- */
function libListHTML(){
  const q=S.q.trim(),eq=S.ef||'הכל',L=LIB.ex.filter(x=>(S.mf==='הכל'||x.m===S.mf)&&(eq==='הכל'||x.eq===eq)&&(!q||x.n.includes(q)||(x.en||'').toLowerCase().includes(q.toLowerCase())));
  if(!L.length)return '<div class="card muted" style="text-align:center">לא נמצאו תרגילים. נסו לשנות סינון שריר / ציוד או את מילת החיפוש.</div>';
  return L.map(x=>`<div class="card libitem ex-card"><button class="thumb" style="width:84px" data-a="exdetail" data-v="${x.id}" aria-label="${esc(x.n)}">${anim(x.an,'',x.n,x.id)}</button><div style="min-width:0"><div style="font-weight:700">${esc(x.n)}</div><div class="small muted">${esc(x.m)} · ${esc(x.eq)} · <span class="num">${x.sets}×${x.reps}</span></div></div><button class="btn sm soft" data-a="editex" data-v="${x.id}">עריכה</button></div>`).join('');
}
function libView(){
  if(S.ef==null)S.ef='הכל';
  return `<div class="row between"><div><h2 style="margin:0;font-size:18px">מאגר תרגילים</h2><div class="small muted">${LIB.ex.length} תרגילים · סינון לפי שריר וציוד</div></div><button class="btn" data-a="newex">תרגיל חדש</button></div>
  <input id="q" class="search" placeholder="חיפוש תרגיל (עברית / אנגלית)" value="${esc(S.q)}" aria-label="חיפוש תרגיל">
  <div class="chips" aria-label="סינון שריר">${['הכל',...MUSCLES].map(m=>`<button class="chip" data-a="mf" data-v="${m}" aria-pressed="${S.mf===m}">${m}</button>`).join('')}</div>
  <div class="chips" aria-label="סינון ציוד" style="margin-top:6px">${['הכל',...EQUIP].map(m=>`<button class="chip" data-a="ef" data-v="${m}" aria-pressed="${S.ef===m}">${m}</button>`).join('')}</div>
  <div id="liblist" class="cg">${libListHTML()}</div>`;
}
function tplView(){
  return `<div class="row between"><div><h2 style="margin:0;font-size:18px">מאגר אימונים</h2><div class="small muted">${LIB.tpl.length} אימונים</div></div><button class="btn" data-a="newtpl">אימון חדש</button></div>`+'<div class="cg">'+
  LIB.tpl.map(t=>{const sets=t.exs.reduce((a,e)=>a+e.sets,0),names=t.exs.map(e=>EXO(e.exId)?.n).filter(Boolean);
    return `<section class="card"><div class="row between" style="align-items:flex-start"><div style="min-width:0"><div style="font-weight:700">${esc(t.name)}</div><div class="small muted">${t.exs.length} תרגילים · ${sets} סטים · כ-${Math.round(sets*2.6)} דקות</div></div><button class="btn sm soft" data-a="edittpl" data-v="${t.id}">עריכה</button></div>
    <div class="small muted" style="margin:8px 0 10px">${names.map(esc).join(' · ')}</div><button class="btn ghost full" data-a="assign" data-v="${t.id}">הוסף לתוכנית של נועם</button></section>`}).join('')+'</div>';
}
function asgView(){
  return `<section class="card"><div class="row between"><div><div class="small muted">לקוח</div><h2 style="margin:2px 0 0;font-size:18px">נועם · לקוח לדוגמה</h2></div><span class="pill good">${doneCount()}/${S.program.length} בוצעו</span></div></section>
  <h2 style="margin:0;font-size:15px">התוכנית השבועית</h2>`+
  S.program.map(w=>`<section class="card row between"><div style="min-width:0"><div style="font-weight:700">${esc(w.name)}</div><div class="small muted">${w.exs.length} תרגילים · ${esc(w.day)}</div></div>${w.status==='done'?'<span class="pill good">'+svgI('check')+' בוצע</span>':`<button class="btn sm danger" data-a="unassign" data-v="${w.id}">הסרה</button>`}</section>`).join('')+
  `<section class="card"><h2>הוספה מהמאגר</h2><div class="row"><div class="field" style="flex:1"><label for="asel">אימון</label><select id="asel">${LIB.tpl.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div><button class="btn" data-a="assignsel" style="align-self:flex-end">הוספה</button></div></section>
  <button class="btn ghost full" data-a="viewas">צפייה כלקוח</button>`;
}

/* editors */
function exSheet(x){S.exm=null;
  const n=!x,d=x||{n:'',en:'',m:MUSCLES[0],eq:EQUIP[0],an:'bench',w:20,sets:3,reps:'8-12',rest:90,how:[]};
  sheet(`<h3>${n?'תרגיל חדש':'עריכת תרגיל'}</h3>${anim(d.an,'').replace('<svg','<svg id="ef-prev"')}
  <div class="field"><label for="ef-n">שם התרגיל</label><input id="ef-n" value="${esc(d.n)}"></div>
  <div class="field"><label for="ef-en">שם באנגלית</label><input id="ef-en" dir="ltr" value="${esc(d.en)}"></div>
  <div class="grid2"><div class="field"><label for="ef-m">קבוצת שרירים</label><select id="ef-m">${MUSCLES.map(m=>`<option ${m===d.m?'selected':''}>${m}</option>`).join('')}</select></div><div class="field"><label for="ef-eq">ציוד</label><select id="ef-eq">${EQUIP.map(m=>`<option ${m===d.eq?'selected':''}>${m}</option>`).join('')}</select></div></div>
  <div class="field"><label for="ef-an">אנימציה</label><select id="ef-an" data-a="anpick">${Object.entries(ANIMS).map(([k,l])=>`<option value="${k}" ${k===d.an?'selected':''}>${l}</option>`).join('')}</select></div>
  <div class="grid2" style="grid-template-columns:repeat(3,1fr)"><div class="field"><label for="ef-sets">סטים</label><input id="ef-sets" inputmode="numeric" dir="ltr" value="${d.sets}"></div><div class="field"><label for="ef-reps">חזרות</label><input id="ef-reps" dir="ltr" value="${esc(d.reps)}"></div><div class="field"><label for="ef-rest">מנוחה (שנ׳)</label><input id="ef-rest" inputmode="numeric" dir="ltr" value="${d.rest}"></div></div>
  <div class="field"><label for="ef-w">משקל התחלתי (ק״ג)</label><input id="ef-w" inputmode="decimal" dir="ltr" value="${d.w}"></div>
  <div class="field"><label for="ef-how">איך לבצע (שורה לכל שלב)</label><textarea id="ef-how">${esc((d.how||[]).join('\n'))}</textarea></div>
  <button class="btn" data-a="saveex" data-v="${n?'':d.id}">שמירה</button>${n?'':`<button class="btn danger" data-a="delex" data-v="${d.id}">מחיקת תרגיל</button>`}<button class="btn ghost" data-a="closesheet">ביטול</button>`);
}
function tplSheet(){
  const t=S.te;
  sheet(`<h3>${t.id?'עריכת אימון':'אימון חדש'}</h3>
  <div class="field"><label for="te-name">שם האימון</label><input id="te-name" data-te="name" value="${esc(t.name)}"></div>
  <div><div class="trow hd" style="border:0"><span>תרגיל</span><span style="text-align:center">סטים</span><span style="text-align:center">חזרות</span><span style="text-align:center">מנוחה</span><span></span></div>
  ${t.exs.map((e,i)=>`<div class="trow"><div style="min-width:0"><div style="font-size:13px;font-weight:500">${esc(EXO(e.exId)?.n||'')}</div><div class="row" style="gap:4px;margin-top:4px"><button class="mini" data-a="teup" data-v="${i}" aria-label="הזז למעלה" ${i===0?'disabled':''}>${svgI('up').replace('<svg','<svg style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2.4"')}</button><button class="mini" data-a="tedown" data-v="${i}" aria-label="הזז למטה" ${i===t.exs.length-1?'disabled':''}>${svgI('down').replace('<svg','<svg style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2.4"')}</button></div></div>
   <input data-te="${i}:sets" inputmode="numeric" dir="ltr" value="${e.sets}" aria-label="סטים"><input data-te="${i}:reps" dir="ltr" value="${esc(e.reps)}" aria-label="חזרות"><input data-te="${i}:rest" inputmode="numeric" dir="ltr" value="${e.rest}" aria-label="מנוחה בשניות"><button class="mini" data-a="tedel" data-v="${i}" aria-label="הסרה">${svgI('x').replace('<svg','<svg style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2.4"')}</button></div>`).join('')}</div>
  <div class="row"><div class="field" style="flex:1"><label for="te-sel">הוספת תרגיל מהמאגר</label><select id="te-sel">${LIB.ex.map(x=>`<option value="${x.id}">${esc(x.n)}</option>`).join('')}</select></div><button class="btn soft" data-a="teadd" style="align-self:flex-end">הוספה</button></div>
  <button class="btn" data-a="tesave">שמירה</button>${t.id?`<button class="btn danger" data-a="tedelete">מחיקת אימון</button>`:''}<button class="btn ghost" data-a="closesheet">ביטול</button>`);
}

/* ---------- coach: clients, notifications, classes, business ---------- */
const NOW=new Date(2026,11,8);
const parseD=s=>{const[a,b,c]=s.split('/').map(Number);return new Date(c,b-1,a)};
const daysLeft=s=>Math.round((parseD(s)-NOW)/864e5);
const addDays=(s,n)=>{const d=parseD(s);d.setDate(d.getDate()+n);return String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear()};
const avgA=a=>a.reduce((x,y)=>x+y,0)/(a.length||1);
const CL=[];
function mkClient(id,n,planId,until,tk,seed,o={}){
  const r=rng(seed),k=Math.round(tk/10)*10,kc=Array.from({length:7},()=>Math.round(tk*(.8+.42*r())/10)*10);
  const w0=55+Math.round(r()*30),wt=Array.from({length:10},(_,i)=>r1(w0-i*(.1+r()*.35)+(r()-.5)*.6));
  const g=(b)=>Array.from({length:7},(_,i)=>r1(b-i*.25+(r()-.5)*1.4));
  return{id,n,phone:'05'+(0+Math.floor(r()*9)+0)+'-'+String(1000000+Math.floor(r()*8999999)),planId,until,entries:o.entries,frozen:false,
    target:{k,p:Math.round(k*.28/4),c:Math.round(k*.42/4),f:Math.round(k*.3/9)},kcal:kc,
    steps:Array.from({length:7},()=>Math.round(2500+r()*9500)),work:{done:o.done??Math.floor(r()*4),plan:o.plan||4},wt,wl:[...PROG.weight.labs],
    girth:{'טבור':g(w0+8),'ירך':g(52+r()*8),'זרוע':g(30+r()*6)},notes:'',
    inv:o.inv||[{d:'01/12/2026',t:(LIB.plans.find(p=>p.id===planId)||{}).n,p:(LIB.plans.find(p=>p.id===planId)||{}).price}],mult:.6+r()*.5}}
CL.push({id:'c0',n:'נועם',live:true,phone:'052-1234567',notes:'',frozen:false,mult:1});
CL.push(mkClient('c1','מאיה כהן','p2','15/12/2026',1800,11,{done:3,plan:4}),mkClient('c2','יובל לוי','p1','20/02/2027',2600,22,{done:1,plan:3}),
  mkClient('c3','דנה ישראלי','p3','01/03/2027',1700,33,{done:2,plan:3,entries:3}),mkClient('c4','איתי ברק','p4','05/12/2026',2900,44,{done:0,plan:3}),
  mkClient('c5','רוני אברהם','p2','10/03/2027',2200,55,{done:4,plan:4}),mkClient('c6','שירה מזרחי','p1','28/02/2027',1650,66,{done:2,plan:3}));
CL[4].kcal=CL[4].kcal.map((v,i)=>i%2?Math.round(CL[4].target.k*1.22/10)*10:v);
function live(c){if(!c.live)return c;return{...c,target:TARGET,kcal:[2310,2150,2280,2090,2420,2200,Math.round(eatenTot().k)],steps:PROG.steps.vals,work:{done:doneCount(),plan:S.program.length},wt:PROG.weight.vals,wl:PROG.weight.labs,girth:PROG.girth.measures,inv:S.invoices}}
function cplan(c){if(c.live){const m=S.member;return{n:m.plan,kind:m.kind,entries:m.entries,until:m.until,frozen:c.frozen}}const p=LIB.plans.find(x=>x.id===c.planId)||{};return{n:p.n,kind:p.kind,entries:c.entries,until:c.until,frozen:c.frozen}}
function cstat(c){const d=live(c),pl=cplan(c),over=d.kcal.filter(k=>k>d.target.k*1.1).length,dl=daysLeft(pl.until);
  return{d,pl,avgK:avgA(d.kcal),overDays:over,overWeek:over>=2,stepsAvg:avgA(d.steps),dl,expired:dl<0,exp:dl<=14}}
const ini=n=>n.split(' ').map(w=>w[0]).join('').slice(0,2);
const bellIcon={workout:['dumb','good'],meal:['food',''],alert:['bell','bad'],book:['cal',''],cancel:['cal','warn'],buy:['bag','warn'],weight:['chart',''],ok:['check','good']};

function bars(vals,labs,o={}){
  const V=vals&&vals.length?vals:[0],Lb=labs&&labs.length===V.length?labs:V.map((_,i)=>String(i+1));
  const numeric=V.map(v=>v==null?0:Number(v)||0);
  const W=340,H=150,L=8,R=8,T=22,B=22,n=Math.max(1,V.length),mx=Math.max(...numeric,o.line||0,1)*1.15,bw=(W-L-R)/n*.55,X=i=>L+(i+.5)*(W-L-R)/n,Y=v=>T+(1-v/mx)*(H-T-B);
  const b=V.map((raw,i)=>{
    const gap=raw==null;
    const v=gap?0:Number(raw)||0;
    const h=v>0?Math.max(2,H-B-Y(v)):0;
    const lab=fmtChartLab(Lb[i]||'');
    const valTxt=gap?`<text x="${X(i).toFixed(1)}" y="${(H-B-14).toFixed(1)}" text-anchor="middle" fill="currentColor" opacity=".55" font-size="8">לא תועד</text>`:(v>0?`<text x="${X(i).toFixed(1)}" y="${(Y(v)-4).toFixed(1)}" text-anchor="middle">${o.f?o.f(v):fmt(Math.round(v))}</text>`:'');
    const rect=(!gap&&v>0)?`<rect x="${(X(i)-bw/2).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="5" fill="${o.color?o.color(v,i):'var(--accent)'}"/>`:'';
    return `${rect}${valTxt}<text x="${X(i).toFixed(1)}" y="${H-7}" text-anchor="middle">${esc(lab)}</text>`;
  }).join('');
  const ln=o.line?`<line class="gl" x1="${L}" x2="${W-R}" y1="${Y(o.line)}" y2="${Y(o.line)}"/>`:'';
  return `<svg class="chart" dir="ltr" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(o.name||'גרף')}">${ln}${b}</svg>`}

function clientsView(){
  const rows=CL.filter(c=>!c.invited).map(c=>({c,s:cstat(c)})),list=clRows();
  const flags=S.nutritionFlags||[];
  const noLog=flags.filter(f=>f.flag==='no_log').length||rows.filter(r=>r.c.noNutritionLog).length;
  const farOff=flags.filter(f=>f.flag==='over'||f.flag==='under').length||rows.filter(r=>r.c.farOffTarget).length;
  const dash=S.dashTiles;
  const T=dash&&dash.length?dash.map(t=>[t.label,t.value,t.filter||'הכל']):[['פעילים',rows.filter(r=>!r.s.expired&&!r.c.frozen).length,'הכל'],['חרגו מהיעד',rows.filter(r=>r.s.overWeek).length,'חרגו'],['בלי תיעוד תזונה',noLog,'הכל'],['רחוקים מהיעד',farOff,'חרגו'],['לא התאמנו',rows.filter(r=>r.s.d.work.done===0).length,'לא התאמנו'],['מנוי לסיום',rows.filter(r=>r.s.exp).length,'מנוי']];
  const allTags=[...new Set(CL.flatMap(c=>c.tags||[]))];
  const selCount=Object.keys(S.bcSel||{}).filter(id=>S.bcSel[id]).length;
  const filterMap={all:'הכל',over:'חרגו',notrain:'לא התאמנו',membership:'מנוי',inactive:'לא פעילים',billing:'הכל',debts:'הכל'};
  return `<div class="row between"><div><h2 style="margin:0;font-size:18px">לקוחות</h2><div class="small muted">מעקב שבועי · תזונה ומדדים</div></div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn soft" data-a="bcopen">סיכום שבועי לפעילים</button><button class="btn soft" data-a="exportcsv">ייצוא CSV</button><button class="btn" data-a="newclient">לקוח חדש</button></div></div>
  <div class="tiles" style="grid-template-columns:repeat(3,1fr)">${T.map(([l,v,f])=>{const fv=filterMap[f]||f||'הכל';return `<button type="button" class="tile" data-a="cf" data-v="${esc(fv)}" style="cursor:pointer;text-align:center;border:0;background:inherit;color:inherit;font:inherit"><b>${v}</b><span>${l}</span></button>`}).join('')}</div>
  ${flags.length?`<section class="card"><h2>דגשי תזונה</h2><div class="cg">${flags.slice(0,8).map(f=>`<button class="item" data-a="cdopen" data-v="${f.clientId}" style="width:100%;text-align:start"><div class="nm"><b>${esc(f.name)}</b><div class="small muted">${f.flag==='no_log'?'לא תיעד השבוע':f.flag==='over'?'מעל היעד':'מתחת ליעד'} · ממוצע ${fmt(f.avgKcal)}/${fmt(f.targetKcal)}</div></div><span class="pill ${f.flag==='no_log'?'warn':f.flag==='over'?'bad':'warn'}">${f.flag==='no_log'?'בלי לוג':f.adherencePct!=null?f.adherencePct+'%':'—'}</span></button>`).join('')}</div></section>`:''}
  <input id="cq" class="search" placeholder="חיפוש לקוח" value="${esc(S.cq)}" aria-label="חיפוש לקוח">
  <div class="chips">${['הכל','חרגו','לא התאמנו','מנוי','לא פעילים'].map(m=>`<button class="chip" data-a="cf" data-v="${m}" aria-pressed="${S.cf===m}">${m==='מנוי'?'מנוי לסיום/פג':m==='חרגו'?'חרגו מהיעד':m}</button>`).join('')}</div>
  ${allTags.length?`<div class="chips" style="margin-top:6px">${allTags.map(t=>`<button class="chip" data-a="cftag" data-v="${esc(t)}" aria-pressed="${S.cftag===t}">${esc(t)}</button>`).join('')}${S.cftag?`<button class="chip" data-a="cftag" data-v="">הכל תגיות</button>`:''}</div>`:''}
  <div class="row between small muted" style="margin:4px 0"><span>${selCount?selCount+' נבחרו לסיכום':'סמן לקוחות לסיכום מרוכז'}</span><button class="lnk" data-a="bcselall" type="button" style="min-height:auto;padding:0">${selCount?'נקה בחירה':'בחר פעילים'}</button></div>
  <div class="cg" id="cllist">${clListHTML(list)}</div>`}
function clListHTML(list){
  if(!list.length)return '<div class="card muted" style="text-align:center">לא נמצאו לקוחות</div>';
  return list.map(({c,s})=>{
    const tags=(c.tags||[]).map(t=>`<span class="pill mute" style="font-size:11px">${esc(t)}</span>`).join('');
    const checked=!!(S.bcSel&&S.bcSel[c.id]);
    const statusPills=`${tags}${s.overWeek?'<span class="pill bad">חריגה</span>':''}${c.noNutritionLog?'<span class="pill warn">בלי תזונה</span>':''}${c.farOffTarget?'<span class="pill bad">רחוק מיעד</span>':''}${s.d.work.done===0?'<span class="pill warn">לא התאמן</span>':''}${s.expired?'<span class="pill bad">מנוי פג</span>':s.exp?'<span class="pill warn">מנוי לסיום</span>':''}`;
    return `<div class="card clc">
      <div class="row" style="gap:10px;align-items:flex-start">
        <label class="row" style="gap:8px;flex-shrink:0;margin-top:2px" onclick="event.stopPropagation()"><input type="checkbox" data-a="bcsel" data-v="${c.id}" ${checked?'checked':''} style="width:20px;height:20px" aria-label="בחירה לסיכום"></label>
        <button data-a="cdopen" data-v="${c.id}" style="display:flex;gap:10px;align-items:flex-start;background:none;border:0;color:inherit;font:inherit;padding:0;text-align:start;min-width:0;flex:1">
          <span class="av" style="flex-shrink:0">${ini(c.n)}</span>
          <span style="text-align:start;min-width:0;flex:1;overflow:hidden">
            <b style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.n)}</b>
            <span class="small muted" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.pl.n||'')}</span>
          </span>
        </button>
      </div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">${statusPills}</div>
      <button data-a="cdopen" data-v="${c.id}" style="display:block;width:100%;background:none;border:0;color:inherit;font:inherit;padding:0;text-align:start;margin-top:8px"><div class="clst"><div><b class="num">${fmt(s.avgK)}</b><span>ממוצע קק״ל · יעד ${fmt(s.d.target.k)}</span></div><div><b class="num">${fmt(s.stepsAvg)}</b><span>צעדים ביום</span></div><div><b class="num">${s.d.work.done}/${s.d.work.plan}</b><span>אימונים</span></div></div></button>
    </div>`;
  }).join('')}

function notifView(){
  const un=S.notifs.filter(n=>!n.read).length;
  return `<div class="row between"><div><h2 style="margin:0;font-size:18px">התראות</h2><div class="small muted">${un?un+' חדשות':'אין התראות חדשות'}</div></div><button class="btn sm soft" data-a="readall">סמן הכל כנקרא</button></div>
  <div class="note">בהדגמה: עבור ל"לקוח", סיים אימון או סמן ארוחות, וחזור לכאן. בגרסה האמיתית ההתראה מגיעה לטלפון ולדף האינטרנט של המאמן בזמן אמת.</div>
  <div class="cg">${S.notifs.map(n=>{const[ic,cl]=bellIcon[n.ty]||['bell',''];return `<button class="card nt ${n.read?'':'unread'}" data-a="notifopen" data-v="${n.id}"><span class="nti ${cl}">${svgI(ic)}</span><span style="min-width:0;text-align:start"><b>${esc(n.who)}</b><span class="small" style="display:block">${esc(n.txt)}</span><span class="small muted">${n.t}</span></span>${n.read?'':'<i class="udot" aria-label="חדש"></i>'}</button>`}).join('')}</div>`}

function trainView(){
  const sub=S.sub.lib;
  return seg([['ex','תרגילים'],['tpl','אימונים'],['asg','שיוך ללקוח']],sub,'sub-lib')+(sub==='ex'?libView():sub==='tpl'?tplView():asgView())}

function clsView(){
  const d=S.cday,list=classesOn(d);
  return `<div class="row between"><div><h2 style="margin:0;font-size:18px">מערכת שעות</h2><div class="small muted">${SLOTS.length} שיעורים קבועים בשבוע</div></div><button class="btn" data-a="newslot">שיעור חדש</button></div>
  <div class="week">${[6,7,8,9,10,11,12].map(x=>`<button data-a="cday" data-v="${x}" aria-pressed="${d===x}"><span>${SHORT[x-6]}</span><b>${x}</b><i class="dot"></i></button>`).join('')}</div>
  <div class="small muted">יום ${DAYN[d-6]}, ${d} בדצמבר</div>
  ${list.length?'<div class="cg">'+list.map(s=>{const c=count(d,s.time),names=namesFor(d,s.time),w=Math.max(0,c-names.length),k=classKey(d,s.time);
   return `<section class="card"><div class="row between"><div class="row" style="gap:12px"><span class="num big" style="font-size:22px">${s.time}</span><div><b>${esc(s.type)}</b><div class="small muted">${esc(s.coach)}</div></div></div><span class="pill ${c>=s.cap?'bad':''} num">${c}/${s.cap}</span></div>
   <div class="bar" style="margin:10px 0"><i style="width:${c/s.cap*100}%"></i></div><div class="small muted" style="min-height:36px">${names.slice(0,6).map(esc).join(' · ')}${names.length>6?' ועוד '+(names.length-6):''}${S.waitlist.has(k)?' · <b>המתנה: נועם</b>':''}</div>
   <div class="row" style="margin-top:10px"><button class="btn sm soft" data-a="attend" data-v="${k}">נוכחות</button><button class="btn sm soft" data-a="editslot" data-v="${s.id}">עריכה</button></div></section>`}).join('')+'</div>':'<div class="card muted" style="text-align:center">אין שיעורים ביום זה</div>'}`}

const kindLbl=p=>p.kind==='card'?'כרטיסייה':'מנוי תקופתי';
function planLimits(p){const a=[];if(p.kind==='card'){a.push(`${p.entries} כניסות`);a.push(`תוקף ${p.valid} ימים`)}else a.push(p.months+' חודשים');
  a.push(p.perWeek?`עד ${p.perWeek} בשבוע`:'ללא הגבלה שבועית');if(p.perMonth)a.push(`עד ${p.perMonth} בחודש`);a.push(`עד ${p.perDay||1} ביום`);return a.join(' · ')}
function bizView(){
  const sub=S.sub.biz;let h=seg([['plans','מנויים וכרטיסיות'],['shop','חנות'],['bill','חיובים ותוקף'],['media','מדיה']],sub,'sub-biz');
  if(sub==='plans'){
    h+=`<div class="row between"><div><h2 style="margin:0;font-size:18px">סוגי מנויים</h2><div class="small muted">מה שמוגדר כאן מופיע לכל הלקוחות בחנות</div></div><button class="btn" data-a="newplan">מנוי חדש</button></div><div class="cg">`+
    LIB.plans.map(p=>`<section class="card"><div class="row between" style="align-items:flex-start"><div style="min-width:0"><b>${esc(p.n)}</b><div class="small muted" style="margin-top:2px">${planLimits(p)}</div></div><span class="num big" style="font-size:20px">₪${fmt(p.price)}</span></div>
     <div class="row between" style="margin-top:10px"><div class="row" style="gap:6px"><span class="pill ${p.kind==='card'?'warn':''}">${kindLbl(p)}</span><span class="pill ${p.active?'good':'mute'}">${p.active?'למכירה':'מוסתר'}</span><span class="small muted">נמכרו ${S.sold[p.id]||0}</span></div><button class="btn sm soft" data-a="editplan" data-v="${p.id}">עריכה</button></div></section>`).join('')+'</div>';
  }else if(sub==='shop'){
    h+=`<div class="row between"><div><h2 style="margin:0;font-size:18px">מוצרי חנות</h2><div class="small muted">${LIB.products.length} מוצרים</div></div><button class="btn" data-a="newprod">מוצר חדש</button></div><div class="cg">`+
    LIB.products.map(p=>`<section class="card"><div class="row between" style="align-items:flex-start"><div style="min-width:0"><b>${esc(p.n)}</b><div class="small muted">${esc(p.desc||'')}</div></div><span class="num big" style="font-size:20px">₪${fmt(p.price)}</span></div>
     <div class="row between" style="margin-top:10px"><div class="row" style="gap:6px"><span class="pill ${p.stock<=3?'bad':p.stock<=8?'warn':'good'}">מלאי ${p.stock}</span><span class="pill ${p.active?'good':'mute'}">${p.active?'למכירה':'מוסתר'}</span></div><button class="btn sm soft" data-a="editprod" data-v="${p.id}">עריכה</button></div></section>`).join('')+'</div>'+
    `<h2 style="margin:6px 0 0;font-size:15px">הזמנות אחרונות</h2>`+(S.orders.length?S.orders.map(o=>`<div class="card row between"><span>${esc(o.n)} · ${esc(o.who)}</span><b class="num">₪${fmt(o.p)}</b></div>`).join(''):'<div class="card muted small">אין הזמנות עדיין. רכישה של לקוח בחנות תופיע כאן.</div>');
  }else if(sub==='media'){h+=mediaView()}else{
    const rows=CL.filter(c=>!c.invited).map(c=>({c,s:cstat(c)})),income=rows.reduce((a,{c,s})=>a+(s.d.inv||[]).reduce((x,i)=>x+(i.p||0),0),0);
    const prefs=S.settings.bizPrefs||{nutrition_targets:true,portion_split:true,hide_meal_times:false,hide_workout_days:false,clients_choose_workout:false,self_body_fat:true,screenshot_protection:false,min_logged_days:4};
    const prefLabels={nutrition_targets:'יעדי תזונה',portion_split:'חלוקה למנות',hide_meal_times:'הסתרת זמני ארוחות',hide_workout_days:'הסתרת ימי אימון',clients_choose_workout:'לקוחות בוחרים אימון בעצמם',self_body_fat:'אחוזי שומן עצמיים',screenshot_protection:'הגנה מפני צילום מסך'};
    const payRows=LIB.plans.slice(0,6).map(p=>{
      const has=!!(p.paymentLinkUrl||p.payment_link_url||p.payUrl);
      return `<div class="item"><div class="nm"><b>${esc(p.n)}</b><div class="small muted">${has?'קישור תשלום מוגדר':'אין קישור תשלום'}</div></div><span class="pill ${has?'good':'mute'}">${has?'מוגדר':'חסר'}</span></div>`;
    }).join('');
    h+=`<div class="tiles"><div class="tile"><b>₪${fmt(income)}</b><span>חיובים החודש</span></div><div class="tile"><b>${rows.filter(r=>!r.s.expired).length}</b><span>מנויים פעילים</span></div><div class="tile"><b>${rows.filter(r=>r.s.exp).length}</b><span>לסיום בקרוב</span></div></div>
    <section class="card"><h2>הגדרות חיוב</h2><div class="small muted">קישורי תשלום למנויים ומוצרים, מעקב חובות ורישום תשלום.</div>
      <div class="cg" style="margin-top:10px">${payRows||'<div class="muted small">אין מנויים</div>'}</div>
      <div class="row" style="margin-top:10px;flex-wrap:wrap;gap:8px"><button class="btn soft" data-a="billingui">לוח חיובים</button><button class="btn soft" data-a="paylinkui">קישורי תשלום</button></div>
    </section>
    <section class="card"><h2>העדפות עסק</h2><div class="small muted" style="margin-bottom:8px">שליטה בתצוגת לקוח ובסיכום השבועי.</div>
      ${Object.keys(prefLabels).map(k=>`<label class="row between" style="gap:10px;padding:8px 0;border-bottom:1px solid var(--line)"><span>${prefLabels[k]}</span><input type="checkbox" data-bizpref="${k}" ${prefs[k]?'checked':''} style="width:20px;height:20px"></label>`).join('')}
      <div class="field" style="margin-top:10px"><label for="biz-minlog">מינימום ימי תיעוד לסיכום מלא</label><input id="biz-minlog" data-bizpref="min_logged_days" inputmode="numeric" dir="ltr" value="${prefs.min_logged_days||4}"></div>
    </section>
    <h2 style="margin:6px 0 0;font-size:15px">מנויים ותוקף</h2><div class="cg">${rows.sort((a,b)=>a.s.dl-b.s.dl).map(({c,s})=>`<button class="card row between" data-a="cdopen" data-v="${c.id}" style="text-align:start"><div style="min-width:0"><b>${esc(c.n)}</b><div class="small muted">${esc(s.pl.n||'')}${s.pl.kind==='card'?' · '+s.pl.entries+' כניסות':''}</div></div><div style="text-align:end"><div class="num small">${s.pl.until}</div><span class="pill ${s.expired?'bad':s.exp?'warn':'good'}">${s.expired?'פג':s.pl.frozen?'מוקפא':s.exp?'נותרו '+s.dl+' ימים':'פעיל'}</span></div></button>`).join('')}</div>
    <h2 style="margin:6px 0 0;font-size:15px">חיובים אחרונים</h2><div class="cg">${rows.flatMap(({c,s})=>(s.d.inv||[]).map(i=>({...i,who:c.n}))).slice(0,10).map(i=>`<div class="card row between"><div><b>${esc(i.who)}</b><div class="small muted">${esc(i.t)} · ${i.d}</div></div><b class="num">₪${fmt(i.p||0)}</b></div>`).join('')}</div>`;
  }
  return h}

/* client detail (coach) */
function cdLayer(){
  const c=CL.find(x=>x.id===S.cd.id);if(c.invited)return cdInvited(c);const s=cstat(c),d=s.d,tab=S.cd.tab;let b='';
  if(tab==='week'){
    const tk=d.target.k,over=d.kcal.filter(k=>k>tk*1.1).length;
    b=`<div class="tiles four"><div class="tile"><b>${fmt(s.avgK)}</b><span>ממוצע קק״ל</span></div><div class="tile"><b style="color:${over?'var(--bad)':'var(--good)'}">${over}</b><span>ימי חריגה</span></div><div class="tile"><b>${fmt(s.stepsAvg)}</b><span>צעדים ביום</span></div><div class="tile"><b>${d.work.done}/${d.work.plan}</b><span>אימונים</span></div></div>
    <section class="card"><h2>קלוריות מול יעד <span class="muted small" style="font-weight:400">יעד ${fmt(tk)}</span></h2>${bars(d.kcal,WDAY,{line:tk,color:v=>v>tk*1.1?'var(--bad)':v<tk*.85?'var(--warn)':'var(--accent)',name:'קלוריות'})}
    ${d.kcal.map((k,i)=>`<div class="item"><div class="nm">${WDAY[i]} · ${WDATE[i]}/12</div><span class="num">${fmt(k)}</span><span class="pill ${k>tk*1.1?'bad':k<tk*.85?'warn':'good'} num" dir="ltr" style="min-width:64px;justify-content:center">${k-tk>0?'+':'−'}${fmt(Math.abs(k-tk))}</span></div>`).join('')}</section>
    <section class="card"><h2>צעדים <span class="muted small" style="font-weight:400">יעד 10,000</span></h2>${bars(d.steps,WDAY,{line:10000,color:v=>v>=10000?'var(--good)':'var(--accent)',name:'צעדים',f:v=>(v/1000).toFixed(1)+'K'})}<div class="small muted" style="margin-top:6px">סה״כ שבועי: <b class="num">${fmt(d.steps.reduce((x,y)=>x+y,0))}</b></div></section>
    <section class="card"><h2>הערות מאמן</h2><textarea id="cdnote" class="search" style="min-height:84px" placeholder="הערה פרטית על הלקוח">${esc(c.notes)}</textarea></section>`;
  }else if(tab==='nut'){
    b=nutTabHTML(c,d);
  }else if(tab==='train'){
    const ids=c.live?[...new Set(S.program.flatMap(w=>w.exs.map(e=>e.exId)))]:['e1','e5','e9','e11','e6'],f=c.live?1:c.mult;
    b=exTabHTML(c,d)+`<section class="card"><h2>התוכנית השבועית · ${d.work.done}/${d.work.plan} בוצעו</h2>${c.live?S.program.map(w=>`<div class="item"><div class="nm"><b>${esc(w.name)}</b><div class="small muted">${w.exs.length} תרגילים · ${esc(w.day)}</div></div>${w.status==='done'?'<span class="pill good">'+svgI('check')+' בוצע</span>':'<span class="pill mute">ממתין</span>'}</div>`).join('')+`<button class="btn ghost full" style="margin-top:10px" data-a="cdtrain">עריכה ושיוך אימונים</button>`:LIB.tpl.slice(0,d.work.plan).map((t,i)=>`<div class="item"><div class="nm"><b>${esc(t.name)}</b></div><span class="pill ${i<d.work.done?'good':'mute'}">${i<d.work.done?'בוצע':'ממתין'}</span></div>`).join('')}</section>`;
  }else if(tab==='body'){
    b=bodyTabHTML(c,d)+photosCoach(c);
  }else{
    const pl=s.pl,inv=d.inv||[];
    b=`<section class="card"><div class="row between"><h2 style="margin:0">${esc(pl.n||'')}</h2><span class="pill ${s.st.k}">${s.st.l}</span></div>
    <div class="tiles" style="margin-top:12px"><div class="tile"><b class="num">${pl.until.slice(0,5)}</b><span>תוקף עד</span></div><div class="tile"><b>${s.dl<0?'פג':s.dl}</b><span>${s.dl<0?'':'ימים נותרו'}</span></div><div class="tile"><b>${pl.kind==='card'?pl.entries:'∞'}</b><span>${pl.kind==='card'?'כניסות':'כניסות'}</span></div></div>
    <div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn soft" data-a="cdext">הארכה ב-30 יום</button><button class="btn soft" data-a="cdfreeze">${pl.frozen?'ביטול הקפאה':'הקפאת מנוי'}</button>${pl.kind==='card'?'<button class="btn soft" data-a="cdentry">הוספת כניסה</button>':''}</div></section>
    <section class="card"><h2>חיובים</h2>${inv.length?inv.map(i=>`<div class="item"><div class="nm"><div>${esc(i.t||'')}</div><div class="small muted">${i.d}</div></div><b class="num">₪${fmt(i.p||0)}</b></div>`).join(''):'<div class="muted small">אין חיובים</div>'}</section>
    <section class="card"><h2>פרטי קשר</h2><div class="row between"><span class="num" dir="ltr">${c.phone||""}</span></div><div class="small muted" dir="ltr" style="text-align:start">${esc(c.email||"")}</div></section>`;
  }
  return `<div class="layer"><div class="lh"><button class="back" data-a="cdclose" aria-label="חזרה">${svgI('back')}</button><span class="av">${ini(c.n)}</span><h2>${esc(c.n)}</h2><span class="pill ${s.st.k}">${s.st.l}</span><button class="btn sm soft" data-a="cdpush">שליחת פוש</button><button class="btn sm" data-a="cdsum">סיכום שבועי</button></div>
  <div class="tabs" role="group">${[['week','שבועי'],['nut','תזונה'],['train','אימונים'],['body','מדדים'],['mem','מנוי']].map(([k,l])=>`<button data-a="cdtab" data-v="${k}" aria-pressed="${tab===k}">${l}</button>`).join('')}</div><div class="lb cdwrap">${b}</div></div>`}

/* editors: slots, plans, products */
function slotSheet(){const s=S.sl;
  sheet(`<h3>${s.id?'עריכת שיעור':'שיעור חדש'}</h3>
  <div class="grid2"><div class="field"><label for="sl-d">יום</label><select id="sl-d" data-sl="dow">${DAYN.map((n,i)=>`<option value="${i}" ${+s.dow===i?'selected':''}>${n}</option>`).join('')}${s.id?'':'<option value="all">כל ימי א׳-ה׳</option>'}</select></div><div class="field"><label for="sl-t">שעה</label><input id="sl-t" data-sl="time" dir="ltr" value="${esc(s.time)}" placeholder="18:30"></div></div>
  <div class="field"><label for="sl-ty">סוג שיעור</label><select id="sl-ty" data-sl="type">${TYPES.map(t=>`<option ${t===s.type?'selected':''}>${t}</option>`).join('')}</select></div>
  <div class="grid2"><div class="field"><label for="sl-c">מקומות</label><input id="sl-c" data-sl="cap" inputmode="numeric" dir="ltr" value="${s.cap}"></div><div class="field"><label for="sl-co">מאמן</label><input id="sl-co" data-sl="coach" value="${esc(s.coach)}"></div></div>
  <button class="btn" data-a="saveslot">שמירה</button>${s.id?'<button class="btn danger" data-a="delslot">מחיקת שיעור</button>':''}<button class="btn ghost" data-a="closesheet">ביטול</button>`)}
function planSheet(){const p=S.ps,card=p.kind==='card';
  sheet(`<h3>${p.id?'עריכת מנוי':'מנוי חדש'}</h3>
  <div class="field"><label for="ps-n">שם</label><input id="ps-n" data-ps="n" value="${esc(p.n)}"></div>
  ${seg([['period','מנוי תקופתי'],['card','כרטיסייה']],p.kind,'pkind')}
  <div class="grid2"><div class="field"><label for="ps-p">מחיר (₪)</label><input id="ps-p" data-ps="price" inputmode="numeric" dir="ltr" value="${p.price}"></div>
  ${card?`<div class="field"><label for="ps-e">מספר כניסות</label><input id="ps-e" data-ps="entries" inputmode="numeric" dir="ltr" value="${p.entries??10}"></div>`:`<div class="field"><label for="ps-m">משך (חודשים)</label><input id="ps-m" data-ps="months" inputmode="numeric" dir="ltr" value="${p.months??3}"></div>`}</div>
  ${card?`<div class="field"><label for="ps-v">תוקף הכרטיסייה (ימים)</label><input id="ps-v" data-ps="valid" inputmode="numeric" dir="ltr" value="${p.valid??90}"></div>`:''}
  <div class="small muted" style="margin-top:2px">הגבלות כניסה. 0 פירושו ללא הגבלה.</div>
  <div class="grid2" style="grid-template-columns:repeat(3,1fr)"><div class="field"><label for="ps-pd">ביום</label><input id="ps-pd" data-ps="perDay" inputmode="numeric" dir="ltr" value="${p.perDay??1}"></div><div class="field"><label for="ps-pw">בשבוע</label><input id="ps-pw" data-ps="perWeek" inputmode="numeric" dir="ltr" value="${p.perWeek??0}"></div><div class="field"><label for="ps-pm">בחודש</label><input id="ps-pm" data-ps="perMonth" inputmode="numeric" dir="ltr" value="${p.perMonth??0}"></div></div>
  <label class="row" style="gap:8px"><input type="checkbox" data-ps="active" style="width:20px;height:20px" ${p.active?'checked':''}> למכירה בחנות</label>
  <button class="btn" data-a="saveplan">שמירה</button>${p.id?'<button class="btn danger" data-a="delplan">מחיקת מנוי</button>':''}<button class="btn ghost" data-a="closesheet">ביטול</button>`)}
function prodSheet(){const p=S.pr;
  sheet(`<h3>${p.id?'עריכת מוצר':'מוצר חדש'}</h3>
  <div class="field"><label for="pr-n">שם המוצר</label><input id="pr-n" data-pr="n" value="${esc(p.n)}"></div>
  <div class="field"><label for="pr-d">תיאור</label><input id="pr-d" data-pr="desc" value="${esc(p.desc)}"></div>
  <div class="grid2"><div class="field"><label for="pr-p">מחיר (₪)</label><input id="pr-p" data-pr="price" inputmode="numeric" dir="ltr" value="${p.price}"></div><div class="field"><label for="pr-s">מלאי</label><input id="pr-s" data-pr="stock" inputmode="numeric" dir="ltr" value="${p.stock}"></div></div>
  <label class="row" style="gap:8px"><input type="checkbox" data-pr="active" style="width:20px;height:20px" ${p.active?'checked':''}> למכירה בחנות</label>
  <button class="btn" data-a="saveprod">שמירה</button>${p.id?'<button class="btn danger" data-a="delprod">מחיקת מוצר</button>':''}<button class="btn ghost" data-a="closesheet">ביטול</button>`)}
function attSheet(k){const[d,t]=k.split('-'),names=namesFor(+d,t);
  sheet(`<h3>נוכחות · ${t} · ${d}/12</h3>${names.length?names.map((n,i)=>`<div class="item"><div class="nm">${esc(n)}</div><button class="chk" data-a="att" data-v="${k}|${esc(n)}" aria-pressed="${!!S.att[k+'|'+n]}" aria-label="נכח">${svgI('check')}</button></div>`).join(''):'<div class="muted">אין נרשמים</div>'}<button class="btn" data-a="closesheet">סגירה</button>`)}

const WIDE=()=>S.role==='coach';

/* ---------- render ---------- */
const CLIENT_TABS=[['home','בית','home'],['sched','יומן','cal'],['work','אימונים','dumb'],['nut','תזונה','food'],['prog','התקדמות','chart']];
const COACH_TABS=[['clients','לקוחות','users'],['notifs','התראות','bell'],['train','אימונים','dumb'],['cls','שיעורים','cal'],['biz','עסק','bag']];
const unread=()=>S.notifs.filter(n=>!n.read).length;
function render(keep){
  const m=$('#main'),sc=m.scrollTop,coach=S.role==='coach',un=unread();
  $('#app').classList.toggle('coach',coach);
  const views=coach?{clients:clientsView,notifs:notifView,train:trainView,cls:clsView,biz:bizView}:{home:homeView,sched:schedView,work:workView,nut:nutView,prog:progView};
  if(!views[S.tab]) S.tab=coach?'clients':'home';
  m.innerHTML=views[S.tab]();
  $('#nav').innerHTML=(coach?COACH_TABS:CLIENT_TABS).map(([k,l,i])=>`<button data-a="tab" data-v="${k}" ${S.tab===k?'aria-current="page"':''}>${svgI(i)}<span>${l}</span>${coach&&k==='notifs'&&un?`<i class="bdg">${un}</i>`:''}</button>`).join('');
  if(S.hideRoleSwitch){const rb=document.querySelector('.rolebox');if(rb)rb.style.display='none';$('#roleseg').innerHTML='';}else{$('#roleseg').innerHTML=[['client','לקוח'],['coach','מאמן']].map(([k,l])=>`<button data-a="role" data-v="${k}" aria-pressed="${S.role===k}">${l}${k==='coach'&&!coach&&un?`<i class="bdg in">${un}</i>`:''}</button>`).join('');}
  $('#subline').textContent=coach?'מצב מאמן':'שלום, נועם';
  $('#layer').innerHTML=S.join?joinLayer():coach?(S.cd?cdLayer():''):(S.mysummary?weeklySummaryView():(S.detail?detailLayer():''));
  const hl=$('#hl');if(hl&&!hl.src)hl.src=LOGO_SRC;
  mountAll();
  m.scrollTop=keep?sc:0;
}

/* ---------- events ---------- */
const TPLV=()=>S.te;
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-a]');if(!b||b.tagName==='SELECT'||b.tagName==='INPUT')return;
  const a=b.dataset.a,v=b.dataset.v;
  if(a==='tab'){S.tab=v;S.run=null;S.justDone=null;S.flash=null;if(b.dataset.s)S.sub.sched=b.dataset.s;render();}
  else if(a==='role'){S.role=v;S.tab=v==='coach'?'clients':'home';S.cd=null;S.run=null;S.justDone=null;S.detail=null;S.mysummary=false;closeSheet();render();}
  else if(a==='sub-sched'){S.sub.sched=v;render();}
  else if(a==='sub-prog'){S.sub.prog=v;render();}
  else if(a==='nutperiod'){S.nutPeriod=v;render(true);}
  else if(a==='cdnutperiod'){if(S.cd)S.cd.nutPeriod=v;S.nutPeriod=v;render(true);}
  else if(a==='nutprint'){document.body.classList.add('print-nut');window.print();setTimeout(()=>document.body.classList.remove('print-nut'),500)}
  else if(a==='delextra'){const i=+v;const it=EXTRA[i];if(it){EXTRA.splice(i,1);render(true);toast('הפריט נמחק')}}
  else if(a==='editextra'){const i=+v,it=EXTRA[i];if(!it)return;sheet(`<h3>עריכת פריט</h3><div class="field"><label for="ex-n">שם</label><input id="ex-n" value="${esc(it.n)}"></div><div class="grid2"><div class="field"><label for="ex-g">גרם</label><input id="ex-g" inputmode="decimal" dir="ltr" value="${it.qtyG||100}"></div><div class="field"><label for="ex-k">קק״ל</label><input id="ex-k" inputmode="decimal" dir="ltr" value="${it.k}"></div></div><div class="grid2"><div class="field"><label for="ex-p">חלבון</label><input id="ex-p" inputmode="decimal" dir="ltr" value="${it.p||0}"></div><div class="field"><label for="ex-c">פחמימה</label><input id="ex-c" inputmode="decimal" dir="ltr" value="${it.c||0}"></div></div><div class="field"><label for="ex-f">שומן</label><input id="ex-f" inputmode="decimal" dir="ltr" value="${it.f||0}"></div><button class="btn" data-a="saveextra" data-v="${i}">שמירה</button><button class="btn ghost" data-a="closesheet">ביטול</button>`)}
  else if(a==='saveextra'){const i=+v,it=EXTRA[i];if(!it)return;it.n=$('#ex-n').value.trim()||it.n;it.qtyG=parseFloat($('#ex-g').value)||it.qtyG||100;it.k=+$('#ex-k').value||0;it.p=+$('#ex-p').value||0;it.c=+$('#ex-c').value||0;it.f=+$('#ex-f').value||0;closeSheet();render(true);toast('הפריט עודכן')}
  else if(a==='day'){S.day=String(v).includes('-')?v:+v;render(true);}
  else if(a==='bcsendall'||a==='bcall'){if(window.__AVIVFIT_API__&&window.__AVIVFIT_API__.sendSummaries){window.__AVIVFIT_API__.sendSummaries();return}}
  else if(a==='sumgen'){if(window.__AVIVFIT_API__&&window.__AVIVFIT_API__.genSummaries){window.__AVIVFIT_API__.genSummaries();return}}
  else if(a==='book'){if(window.__AVIVFIT_API__&&window.__AVIVFIT_API__.book){window.__AVIVFIT_API__.book(v);return}const er=canBook(v);if(er){toast(er);return}S.booked.add(v);S.waitlist.delete(v);if(S.member.kind==='card')S.member.entries--;const[bd,bt]=v.split('-');notify('book',`נרשם לשיעור ${bt} ביום ${DAYN[+bd-6]} ${bd}/12`);toast('נרשמת לשיעור');render(true);}
  else if(a==='cancel'){if(window.__AVIVFIT_API__&&window.__AVIVFIT_API__.cancel){window.__AVIVFIT_API__.cancel(v);return}S.booked.delete(v);if(S.member.kind==='card')S.member.entries++;const[cd2,ct]=v.split('-');notify('cancel',`ביטל הרשמה לשיעור ${ct} ביום ${DAYN[+cd2-6]} ${cd2}/12`);toast('ההרשמה בוטלה');render(true);}
  else if(a==='wait'){if(window.__AVIVFIT_API__&&window.__AVIVFIT_API__.wait){window.__AVIVFIT_API__.wait(v);return}S.waitlist.add(v);toast('נוספת לרשימת ההמתנה. נעדכן כשיתפנה מקום');render(true);}
  else if(a==='unwait'){if(window.__AVIVFIT_API__&&window.__AVIVFIT_API__.unwait){window.__AVIVFIT_API__.unwait(v);return}S.waitlist.delete(v);render(true);}
  else if(a==='buy'){const pl=LIB.plans.find(x=>x.id===v),pr=LIB.products.find(x=>x.id===v),it=pl||pr;
    sheet(`<h3>אישור הזמנה</h3><div class="card row between"><span>${esc(it.n)}</span><b class="num">₪${fmt(it.price)}</b></div><div class="note">הדגמה בלבד. בגרסה האמיתית כאן עוברים לדף תשלום מאובטח אצל הסולק, ולא מבוצע חיוב.</div><button class="btn" data-a="confirmbuy" data-v="${v}">אישור הזמנה (הדגמה)</button><button class="btn ghost" data-a="closesheet">ביטול</button>`);}
  else if(a==='confirmbuy'){if(window.__AVIVFIT_API__&&window.__AVIVFIT_API__.confirmBuy){window.__AVIVFIT_API__.confirmBuy(v);return}const pl=LIB.plans.find(x=>x.id===v),pr=LIB.products.find(x=>x.id===v),d='08/12/2026';
    if(pl){const m=S.member;if(pl.kind==='card'){if(m.kind==='card')m.entries+=pl.entries;else S.member={planId:pl.id,plan:pl.n,kind:'card',limit:pl.perWeek,perDay:pl.perDay,perMonth:pl.perMonth,until:addDays(d,pl.valid),entries:pl.entries}}
      else S.member={planId:pl.id,plan:pl.n,kind:'period',limit:pl.perWeek,perDay:pl.perDay,perMonth:pl.perMonth,until:addDays(d,pl.months*30),entries:null};
      S.invoices.unshift({d,t:pl.n,p:pl.price});S.sold[pl.id]=(S.sold[pl.id]||0)+1;notify('buy',`רכש ${pl.n} · ₪${fmt(pl.price)}`);S.sub.sched='member'}
    else if(pr){pr.stock=Math.max(0,pr.stock-1);S.invoices.unshift({d,t:pr.n,p:pr.price});S.orders.unshift({n:pr.n,p:pr.price,who:'נועם'});notify('buy',`הזמין ${pr.n} · ₪${fmt(pr.price)}`);S.sub.sched='member'}
    closeSheet();toast('ההזמנה נקלטה (הדגמה)');render();}
  else if(a==='closesheet'){closeSheet();}
  else if(a==='health'){const Q=['האם הרופא אמר לך שאתה סובל ממחלת לב?','האם אתה חש כאבים בחזה בזמן מנוחה?','האם איבדת הכרה או סבלת מסחרחורות בחצי השנה האחרונה?'];
    sheet(`<h3>הצהרת בריאות</h3><p class="small muted" style="margin:0">ענה על כל שאלה. התשובות יישמרו אצל העסק בלבד.</p>${Q.map((q,i)=>`<div class="field"><label>${q}</label><div class="yn"><button data-a="yn" data-v="${i}-n" aria-pressed="${S.health.a[i]==='n'}">לא</button><button data-a="yn" data-v="${i}-y" aria-pressed="${S.health.a[i]==='y'}">כן</button></div></div>`).join('')}<label class="row" style="gap:8px"><input type="checkbox" id="hconsent" style="width:20px;height:20px"> אני מצהיר שהפרטים נכונים ומסכים לשמירתם</label><button class="btn" data-a="hsubmit">שליחה</button>`);}
  else if(a==='yn'){const[i,x]=v.split('-');S.health.a[i]=x;b.parentNode.querySelectorAll('button').forEach(z=>z.setAttribute('aria-pressed',z===b));}
  else if(a==='hsubmit'){if(Object.keys(S.health.a).length<3||!$('#hconsent').checked){toast('יש לענות על כל השאלות ולאשר את ההצהרה');return}S.health.done=true;notify('ok','מילא הצהרת בריאות');closeSheet();toast('ההצהרה נשלחה');render(true);}
  /* workouts */
  else if(a==='open'){S.run=v;S.justDone=null;S.flash=null;S.tab='work';render();}
  else if(a==='closerun'){S.run=null;render();}
  else if(a==='alldone'){S.justDone=null;S.run=null;render();}
  else if(a==='start'){const w=wk(S.run);w.status='active';w.startAt=Date.now();render(true);}
  else if(a==='finish'){const w=wk(S.run);let sets=0,vol=0;w.exs.forEach(x=>x.rows.forEach(r=>{if(r.done){sets++;vol+=(+r.w||0)*(+r.r||0)}}));
    if(!sets){toast('סמן לפחות סט אחד שבוצע');return}
    w.status='done';w.result={sets,vol,min:Math.max(1,Math.round((Date.now()-w.startAt)/60000)),date:'8/12'};S.restLeft=0;S.justDone=w.id;S.run=null;S.flash=`${w.name} סומן כבוצע`;notify('workout',`סיים ${w.name} · ${sets} סטים · ${fmt(vol)} ק״ג · ${w.result.min} דק׳`);render();}
  else if(a==='redo'){const w=wk(v);w.status='todo';w.result=null;w.exs.forEach(x=>x.rows.forEach(r=>r.done=false));render();}
  else if(a==='setdone'){const w=wk(S.run),[ei,ri]=v.split('-').map(Number),r=w.exs[ei].rows[ri];r.done=!r.done;
    if(r.done){if(w.status!=='active'){w.status='active';w.startAt=Date.now()}S.restLeft=w.exs[ei].rest}render(true);}
  else if(a==='skiprest'){S.restLeft=0;$('#restbar').style.display='none';}
  else if(a==='addset'){const ex=wk(S.run).exs[+v],l=ex.rows.at(-1);ex.rows.push({w:l.w,r:l.r,done:false});render(true);}
  else if(a==='exdetail'){S.detail={id:v,tab:'sum'};render(true);}
  else if(a==='credits'){const cov=mediaApi()&&mediaApi().coverage?mediaApi().coverage():null;
    const oedN=cov&&cov.oed!=null?cov.oed:null;
    sheet(`<h3>אודות וקרדיטים</h3>
    <div class="small muted" style="line-height:1.55">AVIVFIT — אפליקציית לקוח לחדר כושר בוטיק.</div>
    <section class="card" style="margin-top:10px"><h2>מדיה לתרגילים</h2>
      <p class="small muted" style="margin:0;line-height:1.5"><b>Open Exercises Dataset</b> מאת <b>Laurent Wu</b> — אנימציות WebP עם שרירים מסומנים, תחת <b>CC BY 4.0</b>. מקור: <a href="https://github.com/laurentwu/open-exercises-dataset" target="_blank" rel="noopener">github.com/laurentwu/open-exercises-dataset</a> · רישיון: <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. שינויים: העתקה עצמית ל־PWA, חילוץ פריים ראשון ל־prefers-reduced-motion, ואפשרות דחיסה מחדש. קבצי המקור נושאים מטא־נתוני OpenAI C2PA מסוג <code>trainedAlgorithmicMedia</code> (מדיה שנוצרה ב־AI).${oedN!=null?` מותאמים ${oedN} תרגילים.` :''}</p>
      <p class="small muted" style="margin:8px 0 0;line-height:1.5"><b>Everkinetic</b> — איורי תנועה (התחלה↔כיווץ) מ־<a href="https://github.com/everkinetic/data" target="_blank" rel="noopener">github.com/everkinetic/data</a> תחת <b>CC BY-SA 4.0</b>. ShareAlike חל רק על קבצי האמנות. משמש כגיבוי כשאין התאמת OED.</p>
      <p class="small muted" style="margin:8px 0 0;line-height:1.5">איורי SVG מקוריים AVIVFIT (התחלה/שיא) תחת <b>CC0 1.0</b> — גיבוי אחרון. אין להשתמש במדיה מ־Nutrical / Gym Visual / MuscleWiki / ExerciseDB.</p>
      <p class="small muted" style="margin:8px 0 0;line-height:1.5"><b>מפת שרירים</b> — מצולעים מ־react-body-highlighter (MIT), עם סימון אדום חזק לראשי ואדום בהיר למשני.</p>
      <p class="small muted" style="margin:8px 0 0;line-height:1.5">ייבוא ספרייה חינמית (RepDB): <b>Exercise data by RepDB (repdb.co)</b> — יש להציג קרדיט בכל מקום שבו מוצגת מדיה מיובאת.</p>
      <p class="small muted" style="margin:8px 0 0;line-height:1.5">פרטים מלאים: docs/media-licenses.md במאגר.</p>
    </section>
    <button class="btn" data-a="closesheet" style="margin-top:12px">סגירה</button>`);}
  else if(a==='closedetail'){S.detail=null;render(true);}
  else if(a==='dtab'){S.detail.tab=v;render(true);}
  /* nutrition & progress */
  else if(a==='eat'){const[mi,ii]=v.split('-').map(Number),i=MEALS[mi].items[ii];i.eaten=!i.eaten;if(i.eaten){const m=MEALS[mi];if(m.items.every(x=>x.eaten)){const t=sumItems(m.items);notify('meal',`סימן את ${m.n} · ${fmt(t.k)} קק״ל`);toast('נשלחה התראה למאמן')}const tot=eatenTot();if(!S.excNotified&&tot.k>TARGET.k){S.excNotified=true;notify('alert',`חרג מיעד הקלוריות היומי ב-${fmt(tot.k-TARGET.k)} קלוריות`)}}render(true);}
  else if(a==='addfood'){sheet(`<h3>הוספת מוצר</h3><div class="field"><label for="fn">שם המוצר</label><input id="fn" placeholder="למשל: חטיף חלבון"></div><div class="grid2"><div class="field"><label for="fk">קלוריות</label><input id="fk" inputmode="numeric" dir="ltr"></div><div class="field"><label for="fp">חלבון (גרם)</label><input id="fp" inputmode="decimal" dir="ltr"></div></div><button class="btn" data-a="savefood">הוספה</button><button class="btn ghost" data-a="closesheet">ביטול</button>`);}
  else if(a==='savefood'){const n=$('#fn').value.trim(),k=+$('#fk').value;if(!n||!(k>0)){toast('כתוב שם והזן קלוריות');return}EXTRA.push({n,k,p:+$('#fp').value||0,c:0,f:0,eaten:true});closeSheet();render(true);}
  else if(a==='addval'){const raw=$('#newval').value,x=parseFloat(raw.replace(',','.'));if(raw===''||!(x>=0)){toast('הזן ערך מספרי');return}const P=PROG[S.sub.prog],arr=S.sub.prog==='girth'?P.measures[P.cur]:P.vals;arr.push(x);P.labs.push('היום');if(S.sub.prog==='weight'){const bfRaw=$('#newbf')?.value,bf=bfRaw?parseFloat(bfRaw.replace(',','.')):NaN;if(bf>0&&bf<70){S.bfVals=S.bfVals||[];S.bfLabs=S.bfLabs||[];S.bfVals.push(bf);S.bfLabs.push('היום')}}notify('weight',`עדכן ${P.label}${S.sub.prog==='girth'?' '+P.cur:''}: ${x} ${P.unit}`);render(true);toast('העדכון נשמר');}
  /* coach: exercises */
  else if(a==='mf'){S.mf=v;render(true);}
  else if(a==='ef'){S.ef=v;render(true);}
  else if(a==='newex'){exSheet(null);}
  else if(a==='editex'){exSheet(EXO(v));}
  else if(a==='saveex'){
    const n=$('#ef-n').value.trim();if(!n){toast('כתוב שם לתרגיל');return}
    const o={n,en:$('#ef-en').value.trim(),m:$('#ef-m').value,eq:$('#ef-eq').value,an:$('#ef-an').value,sets:Math.max(1,parseInt($('#ef-sets').value)||3),reps:$('#ef-reps').value.trim()||'8-12',rest:parseInt($('#ef-rest').value)||90,w:parseFloat($('#ef-w').value.replace(',','.'))||0,how:$('#ef-how').value.split('\n').map(s=>s.trim()).filter(Boolean),alts:[...document.querySelectorAll('[data-xalt]:checked')].map(i=>i.value)};
    let ex;if(v){ex=EXO(v);Object.assign(ex,o)}else{ex={id:'x'+(++UID),hist:[o.w],...o};LIB.ex.push(ex)}
    const url=($('#ef-mediaurl').value||'').trim(),md=S.exm||(/^https:\/\//.test(url)?{src:url,type:/\.(mp4|webm|mov)(\?|$)/i.test(url)?'video':'image'}:null);
    if(md){MEDIA['m:'+ex.id]=md;if(!String(ex.an).startsWith('m:'))ex.an0=ex.an;ex.an='m:'+ex.id}else if(v&&MEDIA['m:'+ex.id])ex.an='m:'+ex.id;S.exm=null;
    closeSheet();toast('התרגיל נשמר במאגר');render(true);}
  else if(a==='exmediadel'){const x=EXO(v);if(x){delete MEDIA['m:'+x.id];x.an=x.an0||'bench';exSheet(x);toast('חזרה לאנימציה המצוירת')}}
  else if(a==='delex'){if(LIB.tpl.some(t=>t.exs.some(x=>x.exId===v))||S.program.some(w=>w.exs.some(x=>x.exId===v))){toast('התרגיל בשימוש באימון. הסר אותו משם קודם');return}LIB.ex=LIB.ex.filter(x=>x.id!==v);closeSheet();toast('התרגיל נמחק');render(true);}
  /* coach: templates */
  else if(a==='newtpl'){S.te={id:null,name:'',exs:[]};tplSheet();}
  else if(a==='edittpl'){const t=LIB.tpl.find(x=>x.id===v);S.te={id:t.id,name:t.name,exs:t.exs.map(x=>({...x}))};tplSheet();}
  else if(a==='teup'||a==='tedown'){const i=+v,j=a==='teup'?i-1:i+1,x=S.te.exs;[x[i],x[j]]=[x[j],x[i]];tplSheet();}
  else if(a==='tedel'){S.te.exs.splice(+v,1);tplSheet();}
  else if(a==='teadd'){const x=EXO($('#te-sel').value);S.te.exs.push({exId:x.id,sets:x.sets,reps:x.reps,rest:x.rest});tplSheet();}
  else if(a==='tesave'){const t=S.te;if(!t.name.trim()){toast('כתוב שם לאימון');return}if(!t.exs.length){toast('הוסף לפחות תרגיל אחד');return}
    t.exs.forEach(x=>{x.sets=Math.max(1,parseInt(x.sets)||1);x.rest=parseInt(x.rest)||60});
    if(t.id){Object.assign(LIB.tpl.find(x=>x.id===t.id),{name:t.name.trim(),exs:t.exs})}else LIB.tpl.push({id:'t'+(++UID),name:t.name.trim(),exs:t.exs});
    S.te=null;closeSheet();toast('האימון נשמר במאגר');render(true);}
  else if(a==='tedelete'){LIB.tpl=LIB.tpl.filter(x=>x.id!==S.te.id);S.te=null;closeSheet();toast('האימון נמחק מהמאגר. תוכניות קיימות לא משתנות');render(true);}
  else if(a==='assign'||a==='assignsel'){const id=a==='assign'?v:$('#asel').value,t=LIB.tpl.find(x=>x.id===id);S.program.push(makeInst(t,'נוסף ע״י המאמן'));toast(`${t.name} נוסף לתוכנית של נועם`);render(true);}
  else if(a==='unassign'){S.program=S.program.filter(w=>w.id!==v);render(true);}
  else if(a==='viewas'){S.role='client';S.tab='work';S.run=null;S.justDone=null;render();}
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.dataset.alt!==undefined){if(t.value==='')return;const[mi,ii]=t.dataset.alt.split('-').map(Number),i=MEALS[mi].items[ii],a=i.alts[+t.value];Object.assign(i,{n:a.n,k:a.k,p:a.p,c:a.c,f:a.f});render(true);}
  else if(t.id==='meas'){PROG.girth.cur=t.value;if(PROG.girth.labsByArea)PROG.girth.labs=PROG.girth.labsByArea[t.value]||PROG.girth.labs;render(true);}
  else if(t.id==='ef-an'){const s=$('#ef-prev');ANIM.delete(s);s.dataset.anim=t.value;s.dataset.m='';mountAll($('#ov'));}
});
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.dataset.w){const[a,b]=t.dataset.w.split('-').map(Number);wk(S.run).exs[a].rows[b].w=parseFloat(t.value.replace(',','.'))||0}
  else if(t.dataset.r){const[a,b]=t.dataset.r.split('-').map(Number);wk(S.run).exs[a].rows[b].r=parseInt(t.value)||0}
  else if(t.id==='q'){S.q=t.value;$('#liblist').innerHTML=libListHTML();mountAll($('#liblist'))}
  else if(t.dataset.te){if(t.dataset.te==='name')S.te.name=t.value;else{const[i,f]=t.dataset.te.split(':');S.te.exs[+i][f]=t.value}}
});
/* coach events */
function clRows(){const q=S.cq.trim(),f=S.cf;return CL.map(c=>({c,s:cstat(c)})).filter(({c,s})=>(!q||c.n.includes(q))&&(f==='הכל'||(f==='חרגו'&&s.overWeek)||(f==='לא התאמנו'&&s.d.work.done===0)||(f==='מנוי'&&s.exp)))}
const curC=()=>CL.find(x=>x.id===S.cd.id);
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-a]');if(!b||b.tagName==='SELECT'||b.tagName==='INPUT')return;
  const a=b.dataset.a,v=b.dataset.v;
  if(a==='cdopen'){S.cd={id:v,tab:'week',m:'טבור'};render(true)}
  else if(a==='cdclose'){S.cd=null;render(true)}
  else if(a==='cdtab'){S.cd.tab=v;render(true)}
  else if(a==='cf'){S.cf=v;S.cftag='';render(true)}
  else if(a==='cftag'){S.cftag=v||'';render(true)}
  else if(a==='bcsel'){S.bcSel=S.bcSel||{};S.bcSel[v]=!S.bcSel[v];render(true)}
  else if(a==='bcselall'){S.bcSel=S.bcSel||{};const act=activeCl();const any=act.some(c=>S.bcSel[c.id]);if(any){S.bcSel={}}else{act.forEach(c=>S.bcSel[c.id]=true)}render(true)}
  else if(a==='mysummary'){S.mysummary=true;S.weeklySummary=S.weeklySummary||{loading:true};render(true)}
  else if(a==='mysumclose'){S.mysummary=false;render(true)}
  else if(a==='addwater'){const lh=S.liveHome=S.liveHome||{};const cur=+(lh.waterToday!=null?lh.waterToday:(PROG.water.vals.at(-1)||0));const next=Math.round((cur+0.25)*100)/100;lh.waterToday=next;if(PROG.water){PROG.water.vals=[...(PROG.water.vals||[]).slice(0,-1),next];}toast('נוספו 0.25 ל׳ מים');render(true)}
  else if(a==='wsumweek'){/* wire fetches */}
  else if(a==='wsumdl'||a==='wsumshare'){const url=(S.weeklySummary&&S.weeklySummary.summary&&S.weeklySummary.summary.imageUrl)||(S.weeklySummary&&S.weeklySummary.imageUrl);if(!url){toast('אין תמונה עדיין');return}if(a==='wsumshare'&&navigator.share){fetch(url).then(r=>r.blob()).then(bl=>{const f=new File([bl],'weekly-summary.png',{type:'image/png'});if(navigator.canShare&&navigator.canShare({files:[f]}))navigator.share({files:[f],title:'הסיכום השבועי שלי'}).catch(()=>{});else{const l=document.createElement('a');l.href=url;l.download='weekly-summary.png';l.target='_blank';l.click()}}).catch(()=>{window.open(url,'_blank','noopener')});}else{const l=document.createElement('a');l.href=url;l.download='weekly-summary.png';l.target='_blank';l.click();toast('מוריד תמונה…')}}
  else if(a==='readall'){S.notifs.forEach(n=>n.read=true);render(true)}
  else if(a==='notifopen'){const n=S.notifs.find(x=>x.id===v);n.read=true;S.cd={id:n.cid,tab:'week',m:'טבור'};render()}
  else if(a==='sub-lib'){S.sub.lib=v;render()}
  else if(a==='sub-biz'){S.sub.biz=v;render()}
  else if(a==='cday'){S.cday=+v;render(true)}
  else if(a==='newslot'){S.sl={id:null,dow:Math.max(0,S.cday-6),time:'18:00',type:TYPES[0],cap:12,coach:TRAINERS[0]};slotSheet()}
  else if(a==='editslot'){S.sl={...SLOTS.find(x=>x.id===v)};slotSheet()}
  else if(a==='saveslot'){const s=S.sl,m=/^(\d{1,2}):(\d{2})$/.exec((s.time||'').trim());
    if(!m||+m[1]>23||+m[2]>59){toast('כתוב שעה בפורמט 18:30');return}
    const time=m[1].padStart(2,'0')+':'+m[2],cap=Math.max(1,parseInt(s.cap)||10),days=s.dow==='all'?[0,1,2,3,4]:[+s.dow];
    if(days.some(d=>SLOTS.some(x=>x.dow===d&&x.time===time&&x.id!==s.id))){toast('כבר יש שיעור בשעה הזאת ביום הזה');return}
    if(s.id)Object.assign(SLOTS.find(x=>x.id===s.id),{dow:days[0],time,type:s.type,cap,coach:s.coach||TRAINERS[0]});else days.forEach(d=>SLOTS.push({id:'sl'+(++SLID),dow:d,time,type:s.type,cap,coach:s.coach||TRAINERS[0]}));
    S.sl=null;closeSheet();toast('השיעור נשמר במערכת');render(true)}
  else if(a==='delslot'){const i=SLOTS.findIndex(x=>x.id===S.sl.id);if(i>=0)SLOTS.splice(i,1);S.sl=null;closeSheet();toast('השיעור נמחק מהמערכת');render(true)}
  else if(a==='attend'){attSheet(v)}
  else if(a==='att'){const k=v;S.att[k]=!S.att[k];attSheet(k.split('|')[0])}
  else if(a==='newplan'){S.ps={id:null,n:'',kind:'period',price:'',months:3,perWeek:0,perDay:1,perMonth:0,entries:10,valid:90,active:true};planSheet()}
  else if(a==='editplan'){S.ps={...planOf(v)};planSheet()}
  else if(a==='pkind'){S.ps.kind=v;planSheet()}
  else if(a==='saveplan'){const p=S.ps,n=(p.n||'').trim(),price=parseFloat(String(p.price).replace(',','.'));
    if(!n||!(price>0)){toast('כתוב שם ומחיר');return}
    const o={n,kind:p.kind,price,months:parseInt(p.months)||3,entries:parseInt(p.entries)||10,valid:parseInt(p.valid)||90,perDay:Math.max(1,parseInt(p.perDay)||1),perWeek:Math.max(0,parseInt(p.perWeek)||0),perMonth:Math.max(0,parseInt(p.perMonth)||0),active:!!p.active,img:p.img||null};
    if(p.id){Object.assign(planOf(p.id),o);if(S.member.planId===p.id)Object.assign(S.member,{plan:o.n,limit:o.perWeek,perDay:o.perDay,perMonth:o.perMonth})}else LIB.plans.push({id:'p'+(++UID),...o});
    S.ps=null;closeSheet();toast('המנוי נשמר');render(true)}
  else if(a==='delplan'){if(S.member.planId===S.ps.id){toast('זה המנוי הפעיל של הלקוח לדוגמה. אפשר להסתיר אותו מהמכירה במקום');return}LIB.plans=LIB.plans.filter(x=>x.id!==S.ps.id);S.ps=null;closeSheet();toast('המנוי נמחק');render(true)}
  else if(a==='newprod'){S.pr={id:null,n:'',desc:'',price:'',stock:10,active:true};prodSheet()}
  else if(a==='editprod'){S.pr={...LIB.products.find(x=>x.id===v)};prodSheet()}
  else if(a==='saveprod'){const p=S.pr,n=(p.n||'').trim(),price=parseFloat(String(p.price).replace(',','.'));
    if(!n||!(price>0)){toast('כתוב שם ומחיר');return}
    const o={n,desc:(p.desc||'').trim(),price,stock:Math.max(0,parseInt(p.stock)||0),active:!!p.active,img:p.img||null};
    if(p.id)Object.assign(LIB.products.find(x=>x.id===p.id),o);else LIB.products.push({id:'s'+(++UID),...o});
    S.pr=null;closeSheet();toast('המוצר נשמר בחנות');render(true)}
  else if(a==='delprod'){LIB.products=LIB.products.filter(x=>x.id!==S.pr.id);S.pr=null;closeSheet();toast('המוצר נמחק');render(true)}
  else if(a==='cdtarget'){const c=curC(),t={k:+$('#tk').value,p:+$('#tp').value,c:+$('#tc').value,f:+$('#tf').value};
    if(!(t.k>0)){toast('הזן יעד קלוריות');return}
    if(c.live)Object.assign(TARGET,t);else c.target=t;toast('היעדים נשמרו');render(true)}
  else if(a==='cdaddw'){const raw=$('#cdw').value,x=parseFloat(raw.replace(',','.'));if(raw===''||!(x>0)){toast('הזן משקל');return}const c=curC(),d=live(c);d.wt.push(x);d.wl.push('היום');if(!c.live){c.wt=d.wt;c.wl=d.wl}const bfRaw=$('#cdbf')?.value,bf=bfRaw?parseFloat(bfRaw.replace(',','.')):NaN;if(bf>0&&bf<70){c.bfVals=c.bfVals||[];c.bfVals.push(bf)}const hRaw=$('#cdh')?.value;if(hRaw)c.height=parseFloat(hRaw)||c.height;render(true);toast('השקילה נשמרה')}
  else if(a==='cdaddg'){const raw=$('#cdg').value,x=parseFloat(raw.replace(',','.'));if(!(x>0&&x<300)){toast('הזן היקף תקין');return}const c=curC(),d=live(c),m=S.cd.m||Object.keys(d.girth)[0];(d.girth[m]=d.girth[m]||[]).push(x);if(!c.live)c.girth=d.girth;render(true);toast('ההיקף נשמר')}
  else if(a==='cdheight'){const h=parseFloat(($('#cdh')?.value||'').replace(',','.'));if(!(h>=100&&h<=250)){toast('גובה בין 100 ל-250');return}const c=curC();c.height=h;toast('הגובה עודכן');render(true)}
  else if(a==='cdremind'){toast(v==='weigh_in'?'תזכורת שקילה הוגדרה':v==='girth'?'תזכורת היקפים הוגדרה':'תזכורת תזונה הוגדרה')}
  else if(a==='cdext'){const c=curC();if(c.live)S.member.until=addDays(S.member.until,30);else c.until=addDays(c.until,30);toast('התוקף הוארך ב-30 יום');render(true)}
  else if(a==='cdfreeze'){const c=curC();c.frozen=!c.frozen;toast(c.frozen?'המנוי הוקפא':'ההקפאה בוטלה');render(true)}
  else if(a==='cdentry'){const c=curC();if(c.live)S.member.entries++;else c.entries++;toast('נוספה כניסה');render(true)}
  else if(a==='cdtrain'){S.cd=null;S.tab='train';S.sub.lib='asg';render()}
});
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.dataset.sl)S.sl[t.dataset.sl]=t.value;
  else if(t.dataset.ps)S.ps[t.dataset.ps]=t.type==='checkbox'?t.checked:t.value;
  else if(t.dataset.pr)S.pr[t.dataset.pr]=t.type==='checkbox'?t.checked:t.value;
  else if(t.id==='cq'){S.cq=t.value;$('#cllist').innerHTML=clListHTML(clRows())}
  else if(t.id==='cdnote'){curC().notes=t.value}
});
document.addEventListener('change',e=>{const t=e.target;if(t.dataset.a==='cdm'){S.cd.m=t.value;render(true)}});
setInterval(()=>{
  const w=S.run&&wk(S.run),el=$('#elapsed');
  if(el&&w&&w.status==='active')el.textContent=rt(Math.floor((Date.now()-w.startAt)/1000));
  if(S.restLeft>0){S.restLeft--;const r=$('#rest');if(r)r.textContent=rt(S.restLeft);if(S.restLeft===0){const bar=$('#restbar');if(bar)bar.style.display='none'}}
},1000);
/* ---------- v4: logo, media, invites, summaries, menu builder, exercise alternatives ---------- */
const LOGO_SRC='/icons/logo.svg';
Object.assign(S,{media:{home:null,gallery:[]},nc:null,mi:null,sum:null,join:null,imp:null,settings:{link:''},shr:null});
CL[0].email='noam@example.com';
CL.forEach((c,i)=>{if(!c.email)c.email='client'+i+'@example.com';c.height=c.height||[178,165,181,168,184,172,163][i]||170;c.photos=c.photos||[];c.water=c.water||Array.from({length:7},(_,k)=>r1(1.4+((i*3+k*5)%12)/10));c.menu=c.menu||null});
const intl=p=>{const d=String(p||'').replace(/\D/g,'');return d.startsWith('0')?'972'+d.slice(1):d};
const first=n=>(n||'').split(' ')[0];
const APPLINK=()=>S.settings.link||location.href.split('#')[0];
const imgTag=(u,cls='pimg')=>u?`<img class="${cls}" src="${u}" alt="">`:'';
function pickImage(cb,max=900){const i=document.createElement('input');i.type='file';i.accept='image/*';i.onchange=()=>{const f=i.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const k=Math.min(1,max/Math.max(im.width,im.height)),cv=document.createElement('canvas');cv.width=Math.round(im.width*k);cv.height=Math.round(im.height*k);cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);cb(cv.toDataURL('image/jpeg',.82))};im.src=r.result};r.readAsDataURL(f)};i.click()}
function live(c){if(!c.live)return c;return{...c,target:TARGET,kcal:[2310,2150,2280,2090,2420,2200,Math.round(eatenTot().k)],steps:PROG.steps.vals,work:{done:doneCount(),plan:S.program.length},wt:PROG.weight.vals,wl:PROG.weight.labs,water:PROG.water.vals,girth:PROG.girth.measures,inv:S.invoices}}
function cstat(c){
  if(c.invited)return{d:{...c,target:{k:0,p:0,c:0,f:0},kcal:[],steps:[],work:{done:0,plan:0},inv:[]},pl:{n:'ממתין להצטרפות',kind:'',entries:0,until:'',frozen:false},avgK:0,overDays:0,overWeek:false,stepsAvg:0,dl:999,expired:false,exp:false};
  const d=live(c),pl=cplan(c),over=d.kcal.filter(k=>k>d.target.k*1.1).length,dl=daysLeft(pl.until);
  return{d,pl,avgK:avgA(d.kcal),overDays:over,overWeek:over>=2,stepsAvg:avgA(d.steps),dl,expired:dl<0,exp:dl<=14}}
function clRows(){const q=S.cq.trim(),f=S.cf;return CL.map(c=>({c,s:cstat(c)})).filter(({c,s})=>(!q||c.n.includes(q))&&(f==='הכל'||(!c.invited&&((f==='חרגו'&&s.overWeek)||(f==='לא התאמנו'&&s.d.work.done===0)||(f==='מנוי'&&s.exp)))))}
function clListHTML(list){
  if(!list.length)return '<div class="card muted" style="text-align:center">לא נמצאו לקוחות</div>';
  return list.map(({c,s})=>c.invited?`<button class="card clc" data-a="cdopen" data-v="${c.id}"><div class="row between"><div class="row" style="gap:10px"><span class="av">${ini(c.n)}</span><div style="text-align:start"><b>${esc(c.n)}</b><div class="small muted">${esc(c.email||c.phone||'')}</div></div></div><span class="pill warn">הוזמן</span></div><div class="small muted">ממתין שהלקוח יצטרף לאפליקציה</div></button>`:
  `<button class="card clc" data-a="cdopen" data-v="${c.id}"><div class="row between"><div class="row" style="gap:10px"><span class="av">${ini(c.n)}</span><div style="text-align:start"><b>${esc(c.n)}</b><div class="small muted">${esc(s.pl.n||'')}</div></div></div><div class="row" style="gap:4px;flex-wrap:wrap;justify-content:flex-end">${s.overWeek?'<span class="pill bad">חריגה</span>':''}${s.d.work.done===0?'<span class="pill warn">לא התאמן</span>':''}${s.expired?'<span class="pill bad">מנוי פג</span>':s.exp?'<span class="pill warn">מנוי לסיום</span>':''}</div></div>
   <div class="clst"><div><b class="num">${fmt(s.avgK)}</b><span>ממוצע קק״ל · יעד ${fmt(s.d.target.k)}</span></div><div><b class="num">${fmt(s.stepsAvg)}</b><span>צעדים ביום</span></div><div><b class="num">${s.d.work.done}/${s.d.work.plan}</b><span>אימונים</span></div></div></button>`).join('')}

/* hero + gallery (client home) */
function heroHTML(){const m=S.media;return `<section class="hero" style="${m.home?`background-image:linear-gradient(180deg,rgba(0,0,0,.08),rgba(0,0,0,.7)),url(${m.home})`:''}"><div><div class="small" style="opacity:.85">ברוך הבא</div><h2 style="margin:0;font-size:21px">נועם</h2></div></section>${m.gallery.length?`<div class="gal">${m.gallery.map((u,i)=>`<button data-a="galopen" data-v="${i}" aria-label="תמונה ${i+1}"><img src="${u}" alt=""></button>`).join('')}</div>`:''}`}
function mediaView(){const m=S.media;
  return `<div class="note">בהדגמה התמונות נשמרות רק עד סגירת הדף. בגרסה האמיתית הן יישמרו בשרת.</div>
  <section class="card"><h2>תמונת רקע לדף הבית</h2>${m.home?imgTag(m.home):'<div class="muted small">לא נבחרה תמונה. מוצג רקע ברירת מחדל.</div>'}<div class="row" style="margin-top:10px"><button class="btn" data-a="imgpick" data-v="home">${m.home?'החלפת תמונה':'העלאת תמונה'}</button>${m.home?'<button class="btn danger" data-a="imgdel" data-v="home">הסרה</button>':''}</div></section>
  <section class="card"><h2>גלריה</h2>${m.gallery.length?`<div class="galg">${m.gallery.map((u,i)=>`<div class="gi"><img src="${u}" alt=""><button class="mini" data-a="imgdel" data-v="gal:${i}" aria-label="הסרת תמונה">${svgI('x').replace('<svg','<svg style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2.4"')}</button></div>`).join('')}</div>`:'<div class="muted small">אין תמונות בגלריה</div>'}<button class="btn" style="margin-top:10px" data-a="imgpick" data-v="gal">הוספת תמונה לגלריה</button></section>`+
  `<section class="card"><h2>מיתוג והרשאות (אדמין)</h2><div class="small muted">M26 לוגו / ספלאש / גלריה · M27 הרשאות מאמנים · M28 ייצוא ומחיקה ממסך הלקוח.</div><div class="row" style="margin-top:10px;flex-wrap:wrap;gap:8px"><button class="btn soft" data-a="brandingui">ניהול מיתוג</button><button class="btn soft" data-a="brandup" data-v="logo">העלאת לוגו</button><button class="btn soft" data-a="brandup" data-v="splash">העלאת ספלאש</button><button class="btn soft" data-a="brandup" data-v="gallery">הוספה לגלריה</button><button class="btn soft" data-a="permsui">הרשאות מאמנים</button></div></section>
  <div class="note">תמונה לכל סוג מנוי ולכל מוצר מוגדרת בעריכת המנוי או המוצר. ייצוא CSV לכל הלקוחות זמין במסך הלקוחות; ייצוא מלא ומחיקה — בכרטיס הלקוח.</div>`}
const imgField=(k,u)=>`<div class="field"><label>תמונה</label>${imgTag(u)}<div class="row"><button class="btn sm soft" data-a="imgpick" data-v="${k}">${u?'החלפת תמונה':'העלאת תמונה'}</button>${u?`<button class="btn sm danger" data-a="imgdel" data-v="${k}">הסרה</button>`:''}</div></div>`;
function planSheet(){const p=S.ps,card=p.kind==='card';
  sheet(`<h3>${p.id?'עריכת מנוי':'מנוי חדש'}</h3>
  <div class="field"><label for="ps-n">שם</label><input id="ps-n" data-ps="n" value="${esc(p.n)}"></div>
  ${seg([['period','מנוי תקופתי'],['card','כרטיסייה']],p.kind,'pkind')}
  <div class="grid2"><div class="field"><label for="ps-p">מחיר (₪)</label><input id="ps-p" data-ps="price" inputmode="numeric" dir="ltr" value="${p.price}"></div>
  ${card?`<div class="field"><label for="ps-e">מספר כניסות</label><input id="ps-e" data-ps="entries" inputmode="numeric" dir="ltr" value="${p.entries??10}"></div>`:`<div class="field"><label for="ps-m">משך (חודשים)</label><input id="ps-m" data-ps="months" inputmode="numeric" dir="ltr" value="${p.months??3}"></div>`}</div>
  ${card?`<div class="field"><label for="ps-v">תוקף הכרטיסייה (ימים)</label><input id="ps-v" data-ps="valid" inputmode="numeric" dir="ltr" value="${p.valid??90}"></div>`:''}
  <div class="small muted" style="margin-top:2px">הגבלות כניסה. 0 פירושו ללא הגבלה.</div>
  <div class="grid2" style="grid-template-columns:repeat(3,1fr)"><div class="field"><label for="ps-pd">ביום</label><input id="ps-pd" data-ps="perDay" inputmode="numeric" dir="ltr" value="${p.perDay??1}"></div><div class="field"><label for="ps-pw">בשבוע</label><input id="ps-pw" data-ps="perWeek" inputmode="numeric" dir="ltr" value="${p.perWeek??0}"></div><div class="field"><label for="ps-pm">בחודש</label><input id="ps-pm" data-ps="perMonth" inputmode="numeric" dir="ltr" value="${p.perMonth??0}"></div></div>
  ${imgField('plan',p.img)}
  <label class="row" style="gap:8px"><input type="checkbox" data-ps="active" style="width:20px;height:20px" ${p.active?'checked':''}> למכירה בחנות</label>
  <button class="btn" data-a="saveplan">שמירה</button>${p.id?'<button class="btn danger" data-a="delplan">מחיקת מנוי</button>':''}<button class="btn ghost" data-a="closesheet">ביטול</button>`)}
function prodSheet(){const p=S.pr;
  sheet(`<h3>${p.id?'עריכת מוצר':'מוצר חדש'}</h3>
  <div class="field"><label for="pr-n">שם המוצר</label><input id="pr-n" data-pr="n" value="${esc(p.n)}"></div>
  <div class="field"><label for="pr-d">תיאור</label><input id="pr-d" data-pr="desc" value="${esc(p.desc)}"></div>
  <div class="grid2"><div class="field"><label for="pr-p">מחיר (₪)</label><input id="pr-p" data-pr="price" inputmode="numeric" dir="ltr" value="${p.price}"></div><div class="field"><label for="pr-s">מלאי</label><input id="pr-s" data-pr="stock" inputmode="numeric" dir="ltr" value="${p.stock}"></div></div>
  ${imgField('prod',p.img)}
  <label class="row" style="gap:8px"><input type="checkbox" data-pr="active" style="width:20px;height:20px" ${p.active?'checked':''}> למכירה בחנות</label>
  <button class="btn" data-a="saveprod">שמירה</button>${p.id?'<button class="btn danger" data-a="delprod">מחיקת מוצר</button>':''}<button class="btn ghost" data-a="closesheet">ביטול</button>`)}

/* invites + join */
const randCode=()=>Math.random().toString(36).slice(2,8).toUpperCase();
function inviteText(c){return `שלום ${first(c.n)}, הוזמנת להצטרף לאפליקציה של AVIVFIT.\nלהצטרפות: ${APPLINK()}#join=${c.code}\nקוד הצטרפות: ${c.code}\nכתובת המייל שלך: ${c.email||''}`}
function shareButtons(c,text,subject){return `<div class="row" style="flex-wrap:wrap">${c.phone?`<a class="btn" id="sh-wa" target="_blank" rel="noopener" href="https://wa.me/${intl(c.phone)}?text=${encodeURIComponent(text)}">שליחה בוואטסאפ</a>`:''}${c.email?`<a class="btn soft" id="sh-ml" href="mailto:${esc(c.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}">שליחה במייל</a>`:''}<button class="btn soft" data-a="copytxt">העתקה</button></div>`}
function shareSheet(title,c,text,subject,note){S.shr={c:c.id,subject};
  sheet(`<h3>${title}</h3>${note?`<div class="small muted">${note}</div>`:''}<textarea id="sh-t" class="search" style="min-height:190px">${esc(text)}</textarea>${shareButtons(c,text,subject)}${!c.phone||!c.email?'<div class="small muted">חסר '+(!c.phone?'טלפון':'מייל')+' ללקוח הזה, ולכן אין כפתור שליחה מתאים.</div>':''}<button class="btn ghost" data-a="closesheet">סגירה</button>`)}
function inviteSheet(cid){const c=CL.find(x=>x.id===cid);shareSheet('הזמנה ל'+esc(c.n),c,inviteText(c),'הצטרפות לאפליקציה של AVIVFIT','שלח ללקוח את הקישור. הוא יזין את המייל ויקבע סיסמה.')}
function joinLayer(){const j=S.join;
  return `<div class="layer"><div class="lb" style="justify-content:center"><div style="max-width:380px;width:100%;margin:auto;display:flex;flex-direction:column;gap:12px"><img src="${LOGO_SRC}" style="width:210px;align-self:center;background:#fff;border-radius:16px;padding:8px" alt="AVIVFIT"><h2 style="text-align:center;margin:4px 0 0;font-size:21px">ברוכים הבאים</h2><div class="small muted" style="text-align:center">הצטרפות לאפליקציה של AVIVFIT. המאמן שלח לך הזמנה למייל.</div>
  <div class="field"><label for="j-e">כתובת מייל</label><input id="j-e" type="email" dir="ltr" data-j="email" value="${esc(j.email||'')}"></div>
  <div class="field"><label for="j-p">סיסמה (לפחות 6 תווים)</label><input id="j-p" type="password" dir="ltr" data-j="pw" value="${esc(j.pw||'')}"></div>
  <div class="field"><label for="j-p2">אימות סיסמה</label><input id="j-p2" type="password" dir="ltr" data-j="pw2" value="${esc(j.pw2||'')}"></div>
  <label class="row" style="gap:8px;align-items:flex-start"><input type="checkbox" data-j="ok" style="width:20px;height:20px;flex:none" ${j.ok?'checked':''}><span class="small">אני מסכים לתנאי השימוש ולשמירת נתוני הבריאות והתזונה שלי אצל העסק</span></label>
  ${j.err?`<div class="pill bad" style="align-self:flex-start">${esc(j.err)}</div>`:''}
  <button class="btn" data-a="joinok">יצירת חשבון</button><button class="btn ghost" data-a="joinskip">דלג (הדגמה)</button>
  <div class="small muted" style="text-align:center">בהדגמה, אחרי ההצטרפות תראה את אפליקציית הלקוח לדוגמה.</div></div></div></div>`}
function ncSheet(){const n=S.nc;
  sheet(`<h3>לקוח חדש</h3><div class="field"><label for="nc-n">שם מלא</label><input id="nc-n" data-nc="n" value="${esc(n.n)}"></div>
  <div class="field"><label for="nc-e">מייל</label><input id="nc-e" type="email" dir="ltr" data-nc="email" value="${esc(n.email)}"></div>
  <div class="field"><label for="nc-p">טלפון (לוואטסאפ)</label><input id="nc-p" inputmode="tel" dir="ltr" data-nc="phone" value="${esc(n.phone)}"></div>
  <div class="field"><label for="nc-pl">מנוי</label><select id="nc-pl" data-nc="planId"><option value="">ללא מנוי</option>${LIB.plans.map(p=>`<option value="${p.id}" ${n.planId===p.id?'selected':''}>${esc(p.n)}</option>`).join('')}</select></div>
  <button class="btn" data-a="savenc">יצירה ושליחת הזמנה</button><button class="btn ghost" data-a="closesheet">ביטול</button>`)}
function cdInvited(c){
  return `<div class="layer"><div class="lh"><button class="back" data-a="cdclose" aria-label="חזרה">${svgI('back')}</button><span class="av">${ini(c.n)}</span><h2>${esc(c.n)}</h2></div><div class="lb cdwrap">
  <section class="card"><div class="row between"><h2 style="margin:0">ממתין להצטרפות</h2><span class="pill warn">הוזמן</span></div><div class="small muted" style="margin:8px 0">מייל: <span dir="ltr">${esc(c.email||'—')}</span> · טלפון: <span dir="ltr">${esc(c.phone||'—')}</span><br>קוד הצטרפות: <b class="num">${c.code}</b></div>
  <div class="row" style="flex-wrap:wrap"><button class="btn" data-a="invsend" data-v="${c.id}">שליחת הזמנה</button><button class="btn ghost" data-a="joindemo" data-v="${c.id}">פתיחת מסך ההצטרפות (הדגמה)</button><button class="btn soft" data-a="exportclient" data-v="${c.id}">ייצוא נתוני לקוח</button><button class="btn danger" data-a="delclient" data-v="${c.id}">מחיקת לקוח וכל הנתונים</button></div></section></div></div>`}

/* weekly summary */
function summaryText(c){const s=cstat(c),d=s.d,tk=d.target.k,w=d.wt,chg=w.at(-1)-w[0];
  const lines=[`שלום ${first(c.n)}, הסיכום השבועי שלך (2 עד 8 בדצמבר):`,'',
   `🍽️ קלוריות: ממוצע ${fmt(s.avgK)} מתוך יעד ${fmt(tk)}${s.overDays?` · ${s.overDays} ימי חריגה`:' · בלי חריגות'}`,
   `👟 צעדים: ממוצע ${fmt(s.stepsAvg)} ביום · סה״כ ${fmt(d.steps.reduce((a,b)=>a+b,0))}`,
   `🏋️ אימונים: ${d.work.done} מתוך ${d.work.plan}`,
   `⚖️ משקל: ${r1(w.at(-1))} ק״ג (${chg<=0?'ירידה':'עלייה'} של ${r1(Math.abs(chg))} ק״ג מההתחלה)`];
  if(c.notes)lines.push('','📝 '+c.notes);lines.push('','המשך שבוע מעולה! אביב');return lines.join('\n')}
function pushIcon(){return ''}

/* menu builder */
const FOODS=[['חזה עוף מבושל',165,31,0,3.6],['פרגית מבושלת',190,27,0,9],['סינטה מבושלת',217,26,0,12],['טונה במים',116,26,0,1],['סלמון אפוי',206,22,0,12],['ביצה',143,13,1.1,10],['יוגורט יווני 0%',59,10,3.6,.4],['קוטג׳ 5%',98,11,3.4,4.3],['גבינה לבנה 5%',110,9,3.5,5],['חלב 3%',61,3.2,4.8,3.3],['אבקת חלבון',400,80,8,6],['אורז לבן מבושל',130,2.7,28,.3],['פסטה מבושלת',158,5.8,31,.9],['קינואה מבושלת',120,4.4,21,1.9],['בטטה אפויה',90,2,21,.1],['תפוח אדמה מבושל',87,1.9,20,.1],['שיבולת שועל',389,17,66,7],['לחם מלא',250,10,45,3.5],['פיתה מלאה',275,9,55,3],['עדשים מבושלות',116,9,20,.4],['חומוס מוכן',166,8,14,10],['אבוקדו',160,2,9,15],['שמן זית',884,0,0,100],['טחינה',595,17,21,54],['שקדים',579,21,22,50],['חמאת בוטנים',588,25,20,50],['בננה',89,1.1,23,.3],['תפוח',52,.3,14,.2],['ברוקולי',34,2.8,7,.4],['מלפפון',15,.7,3.6,.1],['עגבנייה',18,.9,3.9,.2],['דבש',304,0,82,0]];
const foodM=(f,g)=>{const m=g/100;return{k:Math.round(f[1]*m),p:r1(f[2]*m),c:r1(f[3]*m),f:r1(f[4]*m)}};
const menuOf=c=>c.live?MEALS:(c.menu||(c.menu=JSON.parse(JSON.stringify(MEALS)).map(m=>(m.items.forEach(i=>i.eaten=false),m))));
const snap=i=>({n:i.n,k:i.k,p:i.p,c:i.c,f:i.f});
const mealCard=(m,mi)=>{const t=sumItems(m.items);return `<div class="mb"><div class="row between"><div><b>${esc(m.n)}</b> <span class="num muted small">${esc(m.t||'')}</span></div><div class="row" style="gap:6px"><span class="small muted num">${fmt(t.k)} קק״ל</span><button class="btn sm soft" data-a="editmeal" data-v="${mi}">עריכה</button></div></div>
 ${m.items.map((i,ii)=>`<div class="item"><div class="nm"><div>${esc(i.n)}</div><div class="small muted num">${fmt(i.k)} קק״ל · ח ${r1(i.p)} · פ ${r1(i.c)} · ש ${r1(i.f)}</div></div><button class="btn sm soft" data-a="altitem" data-v="${mi}-${ii}">חלופות${i.alts&&i.alts.length>1?' ('+(i.alts.length-1)+')':''}</button><button class="mini" data-a="edititem" data-v="${mi}-${ii}" aria-label="עריכת מוצר">${svgI('tpl').replace('<svg','<svg style="width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2"')}</button></div>`).join('')}
 <button class="lnk small" data-a="additem" data-v="${mi}" style="margin-top:6px">+ הוספת מוצר</button></div>`};
function nutTabHTML(c,d){const t=d.target,M=menuOf(c),tot=sumItems(M.flatMap(m=>m.items)),diff=tot.k-t.k;
  const r=c.nutReport||S.nutReport,per=S.cd?.nutPeriod||S.nutPeriod||'week';
  const avg=r?.averages||{},trend=(r?.calorieTrend||d.kcal||[]).map(x=>typeof x==='object'?x.kcal:x);
  const labs=(r?.calorieTrend||[]).map(x=>String(x.date||'').slice(0,10));
  const trendLabs=labs.length===trend.length&&labs.length?labs:(trend.length===7?WDAY:trend.map((_,i)=>String(i+1)));
  return `<section class="card coach-nut-report" id="coach-nut-report"><div class="row between"><h2 style="margin:0">דוח תזונה של ${esc(c.n)}</h2><div class="row" style="gap:6px"><button class="btn sm soft" data-a="nutcsv">CSV</button><button class="btn sm ghost" data-a="nutprint">הדפסה</button></div></div>
  ${seg([['day','יומי'],['week','שבועי'],['month','חודשי']],per,'cdnutperiod')}
  <div class="tiles" style="margin-top:10px"><div class="tile"><b>${fmt(Math.round(avg.kcal||avgA(d.kcal||[])))}</b><span>ממוצע קק״ל</span></div><div class="tile"><b>${avg.adherencePct!=null?avg.adherencePct+'%':(t.k?Math.round(avgA(d.kcal||[])/t.k*100)+'%':'—')}</b><span>עמידה ביעד</span></div><div class="tile"><b>${avg.daysLogged!=null?`${avg.daysLogged}/${avg.daysTotal}`:(d.kcal||[]).filter(x=>x>0).length+'/7'}</b><span>ימים עם תיעוד</span></div></div>
  <div class="row" style="gap:14px;margin-top:12px;flex-wrap:wrap;align-items:stretch">${pieMacro(r?.macroSplit||{proteinPct:Math.round((t.p*4)/(t.k||1)*100),carbsPct:Math.round((t.c*4)/(t.k||1)*100),fatPct:Math.round((t.f*9)/(t.k||1)*100)})}<div style="flex:1;min-width:160px">${bars(trend.length?trend:d.kcal||[],trendLabs,{line:t.k,name:'קלוריות',f:v=>fmt(Math.round(v))})}</div></div></section>
  <section class="card"><h2>יעדי תזונה יומיים</h2><div class="grid2"><div class="field"><label for="tk">קלוריות</label><input id="tk" inputmode="numeric" dir="ltr" value="${Math.round(t.k)}"></div><div class="field"><label for="tp">חלבון (גרם)</label><input id="tp" inputmode="numeric" dir="ltr" value="${Math.round(t.p)}"></div><div class="field"><label for="tc">פחמימות (גרם)</label><input id="tc" inputmode="numeric" dir="ltr" value="${Math.round(t.c)}"></div><div class="field"><label for="tf">שומן (גרם)</label><input id="tf" inputmode="numeric" dir="ltr" value="${Math.round(t.f)}"></div></div><div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn" data-a="cdtarget">שמירת יעדים</button><button class="btn soft" data-a="cdtfrommenu">חישוב יעדים מהתפריט</button></div></section>
  <section class="card"><div class="row between"><h2 style="margin:0">התפריט</h2><span class="pill ${Math.abs(diff)<=t.k*.05?'good':'warn'}">${ratioHtml(tot.k,t.k,'קק״ל')}</span></div>
  <div class="small muted" style="margin:4px 0 10px">חלבון ${gUnit(tot.p)} · פחמימות ${gUnit(tot.c)} · שומן ${gUnit(tot.f)}${Math.abs(diff)>t.k*.05?` · הפער מהיעד: ${diff>0?'+':'−'}${fmt(Math.abs(diff))}`:''}</div>
  <div style="display:flex;flex-direction:column;gap:12px">${M.map(mealCard).join('')}</div>
  <div class="row" style="flex-wrap:wrap;margin-top:12px"><button class="btn soft" data-a="addmeal">הוספת ארוחה</button><button class="btn ghost" data-a="impopen">ייבוא תפריט</button></div></section>`}
const foodOpts=sel=>`<option value="">בחירה מרשימת המזונות</option>`+FOODS.map((f,i)=>`<option value="${i}" ${String(sel)===String(i)?'selected':''}>${esc(f[0])}</option>`).join('');
function mealSheet(){const m=S.mi;sheet(`<h3>${m.mi==null?'ארוחה חדשה':'עריכת ארוחה'}</h3><div class="grid2"><div class="field"><label for="m-n">שם הארוחה</label><input id="m-n" data-mi="n" value="${esc(m.n)}"></div><div class="field"><label for="m-t">שעה</label><input id="m-t" data-mi="t" dir="ltr" value="${esc(m.t)}" placeholder="08:00"></div></div><button class="btn" data-a="savemeal">שמירה</button>${m.mi==null?'':'<button class="btn danger" data-a="delmeal">מחיקת ארוחה</button>'}<button class="btn ghost" data-a="closesheet">ביטול</button>`)}
function itemSheet(){const m=S.mi;sheet(`<h3>${m.ii==null?'מוצר חדש':'עריכת מוצר'}</h3>
  <div class="grid2"><div class="field"><label for="i-f">מזון מהרשימה</label>${foodInput(m.fid,'i-f')}</div><div class="field"><label for="i-g">כמות (גרם)</label><input id="i-g" data-mi="g" inputmode="numeric" dir="ltr" value="${m.g||100}"></div></div>
  <div class="small muted">הערכים לפי 100 גרם הם משוערים. אפשר לתקן ידנית.</div>
  <div class="field"><label for="i-n">שם המוצר</label><input id="i-n" data-mi="n" value="${esc(m.n)}"></div>
  <div class="grid2" style="grid-template-columns:repeat(4,1fr)"><div class="field"><label for="i-k">קק״ל</label><input id="i-k" data-mi="k" inputmode="numeric" dir="ltr" value="${m.k}"></div><div class="field"><label for="i-p">חלבון</label><input id="i-p" data-mi="p" inputmode="decimal" dir="ltr" value="${m.p}"></div><div class="field"><label for="i-c">פחמימה</label><input id="i-c" data-mi="c" inputmode="decimal" dir="ltr" value="${m.c}"></div><div class="field"><label for="i-fa">שומן</label><input id="i-fa" data-mi="f" inputmode="decimal" dir="ltr" value="${m.f}"></div></div>
  <button class="btn" data-a="saveitem">שמירה</button>${m.ii==null?'':'<button class="btn danger" data-a="delitem">מחיקת מוצר</button>'}<button class="btn ghost" data-a="closesheet">ביטול</button>`)}
function dom(x){const a=[x.p*4,x.c*4,x.f*9],m=Math.max(...a);return a.indexOf(m)}
function suggestAlts(it){const base=it.alts?it.alts[0]:it,d=dom(base),have=new Set((it.alts||[]).map(a=>a.n));
  const bs=base.k||1,bv=[base.p*4/bs,base.c*4/bs,base.f*9/bs];
  return FOODS.map((f,i)=>{const g=Math.max(5,Math.round(base.k/(f[1]/100)/5)*5),x=foodM(f,g),k=x.k||1,v=[x.p*4/k,x.c*4/k,x.f*9/k];
    return{i,g,x,f,dist:Math.abs(v[0]-bv[0])+Math.abs(v[1]-bv[1])+Math.abs(v[2]-bv[2]),ok:dom(x)===d&&g<=600&&f[1]>30&&!have.has(`${f[0]} ${g} גרם`)&&!base.n.includes(f[0])}}).filter(o=>o.ok).sort((a,b)=>a.dist-b.dist).slice(0,6)}
function altSheet(){const m=S.mi,it=menuOf(curC())[m.mi].items[m.ii],alts=(it.alts||[]).slice(1),f=m.fid!==''&&m.fid!=null?FOODS[+m.fid]:null,mainK=it.alts?it.alts[0].k:it.k;
  const g=f?(m.g?+m.g:Math.round(mainK/(f[1]/100)/5)*5):0,pv=f?foodM(f,g):null;
  sheet(`<h3>חלופות ל${esc(it.alts?it.alts[0].n:it.n)}</h3><div class="small muted">חלופה עם אותן קלוריות בכמות אחרת. הלקוח יוכל להחליף בין האפשרויות.</div>
  ${alts.length?alts.map((a,i)=>`<div class="item"><div class="nm"><div>${esc(a.n)}</div><div class="small muted num">${fmt(a.k)} קק״ל · ח ${r1(a.p)} · פ ${r1(a.c)} · ש ${r1(a.f)}</div></div><button class="mini" data-a="delalt" data-v="${i+1}" aria-label="הסרה">${svgI('x').replace('<svg','<svg style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2.4"')}</button></div>`).join(''):'<div class="muted small">אין חלופות עדיין</div>'}
  <div class="grid2"><div class="field"><label for="a-f">מזון חלופי</label>${foodInput(m.fid,'a-f')}</div><div class="field"><label for="a-g">כמות (גרם)</label><input id="a-g" data-mi="g" inputmode="numeric" dir="ltr" value="${f?g:''}" placeholder="אוטומטי"></div></div>
  <button class="btn soft" data-a="sugalt">הצעת חלופות אוטומטית</button>
  ${m.sug?`<div class="small muted">הצעות עם אותן קלוריות ופרופיל מקרו דומה. ערכים משוערים, מומלץ לבדוק.</div>${suggestAlts(it).map(o=>`<div class="item"><div class="nm"><div>${esc(o.f[0])} ${o.g} גרם</div><div class="small muted num">${fmt(o.x.k)} קק״ל · ח ${o.x.p} · פ ${o.x.c} · ש ${o.x.f}</div></div><button class="btn sm" data-a="addsug" data-v="${o.i}">הוספה</button></div>`).join('')||'<div class="muted small">לא נמצאו הצעות</div>'}`:''}
  ${pv?`<div class="note">${esc(f[0])} ${g} גרם · ${fmt(pv.k)} קק״ל · ח ${pv.p} · פ ${pv.c} · ש ${pv.f}</div><button class="btn" data-a="addalt">הוספת חלופה</button>`:''}
  <button class="btn ghost" data-a="closesheet">סגירה</button>`)}
/* import */
function splitRows(text){const lines=text.replace(/\r/g,'').split('\n').filter(l=>l.trim());const delim=lines.some(l=>l.includes('\t'))?'\t':(lines[0].split(';').length>lines[0].split(',').length?';':',');
  return lines.map(l=>{const out=[];let cur='',q=false;for(const ch of l){if(ch==='"')q=!q;else if(ch===delim&&!q){out.push(cur);cur=''}else cur+=ch}out.push(cur);return out.map(s=>s.trim())})}
const HD={meal:['ארוחה','meal'],name:['מוצר','פריט','שם','מזון','item','name'],qty:['כמות','גרם','גרמים','quantity'],k:['קלוריות','קק״ל','קקל','kcal','calories'],p:['חלבון','protein'],c:['פחמימות','פחמימה','carbs'],f:['שומן','שומנים','fat'],alt:['חלופה','אלטרנטיבה','קבוצה','alt'],time:['שעה','time']};
const hn=s=>String(s||'').replace(/["'׳״]/g,'').toLowerCase();
function parseMenu(text){const rows=splitRows(text);if(rows.length<2)return{err:'לא נמצאו שורות. הדבק טבלה עם שורת כותרות.'};
  const head=rows[0].map(hn),col={};for(const k in HD)col[k]=head.findIndex(h=>HD[k].some(x=>h===hn(x)));
  if(col.name<0||col.k<0)return{err:'חסרות העמודות "מוצר" ו"קלוריות". אפשר להוסיף גם: ארוחה, כמות, חלבון, פחמימות, שומן, חלופה, שעה.'};
  const num=v=>parseFloat(String(v||'').replace(/[^\d.\-]/g,''))||0,meals=[],by={},groups={};
  rows.slice(1).forEach(r=>{const nm=r[col.name];if(!nm)return;const mn=(col.meal>=0&&r[col.meal])||'ארוחה';let m=by[mn];if(!m){m={n:mn,t:(col.time>=0&&r[col.time])||'',items:[]};by[mn]=m;meals.push(m)}
    const qv=col.qty>=0?r[col.qty]:'',it={n:nm+(qv&&!nm.includes(qv)?' '+qv:''),k:num(r[col.k]),p:num(r[col.p]),c:num(r[col.c]),f:num(r[col.f]),eaten:false},g=col.alt>=0?(r[col.alt]||'').trim():'';
    if(g){const key=mn+'|'+g;if(groups[key])groups[key].alts.push(snap(it));else{it.alts=[snap(it)];groups[key]=it;m.items.push(it)}}else m.items.push(it)});
  const T=['08:00','14:00','17:00','20:30'];meals.forEach((m,i)=>{if(!m.t)m.t=T[i]||'—'});
  return{meals}}
function loadXLSX(){return new Promise((res,rej)=>{if(window.XLSX)return res(window.XLSX);const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';s.onload=()=>res(window.XLSX);s.onerror=()=>rej(new Error('x'));document.head.appendChild(s)})}
function impSheet(){const i=S.imp,c=curC(),others=CL.filter(x=>x.id!==c.id&&!x.invited);
  const pv=i.res?(i.res.err?`<div class="pill bad">${esc(i.res.err)}</div>`:`<div class="note">נמצאו ${i.res.meals.length} ארוחות · ${i.res.meals.reduce((a,m)=>a+m.items.length,0)} מוצרים · ${i.res.meals.reduce((a,m)=>a+m.items.filter(x=>x.alts).length,0)} עם חלופות</div>${i.res.meals.map(m=>`<div class="small"><b>${esc(m.n)}</b> · ${m.items.length} מוצרים</div>`).join('')}`):'';
  sheet(`<h3>ייבוא תפריט ל${esc(c.n)}</h3>
  <div class="field"><label>מקובץ או מהדבקה</label><div class="small muted">עמודות: ארוחה, מוצר, כמות, קלוריות, חלבון, פחמימות, שומן, חלופה. שורות עם אותו ערך בעמודת חלופה (באותה ארוחה) הן חלופות של מוצר אחד.</div></div>
  <input type="file" id="imp-f" accept=".csv,.tsv,.txt,.xlsx,.xls" class="search">
  <textarea id="imp-t" class="search" style="min-height:110px" data-imp="text" placeholder="הדבק כאן טבלה מאקסל">${esc(i.text||'')}</textarea>
  ${seg([['replace','החלפת התפריט'],['append','הוספה לתפריט']],i.mode,'impmode')}
  <button class="btn soft" data-a="impcheck">בדיקה</button>${pv}${i.res&&!i.res.err?'<button class="btn" data-a="impapply">ייבוא</button>':''}
  ${others.length?`<div class="field" style="margin-top:6px"><label for="imp-c">או העתקה מתפריט של לקוח אחר</label><div class="row"><select id="imp-c" class="search" style="flex:1">${others.map(o=>`<option value="${o.id}">${esc(o.n)}</option>`).join('')}</select><button class="btn soft" data-a="impcopy">העתקה</button></div></div>`:''}
  <button class="btn ghost" data-a="closesheet">ביטול</button>`)}

/* exercise alternatives */
function altIds(x,w){const ids=(x.alts&&x.alts.length)?x.alts:LIB.ex.filter(e=>e.m===x.m&&e.id!==x.id).map(e=>e.id);return ids.filter(id=>id!==x.id&&EXO(id)&&!w.exs.some(e=>e.exId===id)).slice(0,8)}
function swapSheet(ei){const w=wk(S.run),e=w.exs[ei],x=EXO(e.exId),ids=altIds(x,w);
  sheet(`<h3>חלופה ל${esc(x.n)}</h3>${e.rows.some(r=>r.done)?'<div class="note">כבר סימנת סטים בתרגיל הזה, ולכן אי אפשר להחליף אותו.</div>':ids.length?ids.map(id=>{const y=EXO(id);return `<div class="item"><div class="thumb" style="width:84px">${anim(y.an,'',y.n,y.id)}</div><div class="nm"><b>${esc(y.n)}</b><div class="small muted">${esc(y.m)} · ${esc(y.eq)}</div></div><button class="btn sm" data-a="swap" data-v="${ei}|${id}">החלף</button></div>`}).join(''):'<div class="muted">אין חלופות מוגדרות לתרגיל הזה.</div>'}<button class="btn ghost" data-a="closesheet">סגירה</button>`)}
function exSheet(x){S.exm=null;
  const n=!x,d=x||{n:'',en:'',m:MUSCLES[0],eq:EQUIP[0],an:'bench',w:20,sets:3,reps:'8-12',rest:90,how:[],alts:[]};
  sheet(`<h3>${n?'תרגיל חדש':'עריכת תרגיל'}</h3>${anim(d.an,'').replace('<svg','<svg id="ef-prev"')}
  <div class="field"><label for="ef-n">שם התרגיל</label><input id="ef-n" value="${esc(d.n)}"></div>
  <div class="field"><label for="ef-en">שם באנגלית</label><input id="ef-en" dir="ltr" value="${esc(d.en)}"></div>
  <div class="grid2"><div class="field"><label for="ef-m">קבוצת שרירים</label><select id="ef-m">${MUSCLES.map(m=>`<option ${m===d.m?'selected':''}>${m}</option>`).join('')}</select></div><div class="field"><label for="ef-eq">ציוד</label><select id="ef-eq">${EQUIP.map(m=>`<option ${m===d.eq?'selected':''}>${m}</option>`).join('')}</select></div></div>
  <div class="field"><label for="ef-an">אנימציה</label><select id="ef-an" data-a="anpick">${Object.entries(ANIMS).map(([k,l])=>`<option value="${k}" ${k===d.an?'selected':''}>${l}</option>`).join('')}</select></div>
  <div class="grid2" style="grid-template-columns:repeat(3,1fr)"><div class="field"><label for="ef-sets">סטים</label><input id="ef-sets" inputmode="numeric" dir="ltr" value="${d.sets}"></div><div class="field"><label for="ef-reps">חזרות</label><input id="ef-reps" dir="ltr" value="${esc(d.reps)}"></div><div class="field"><label for="ef-rest">מנוחה (שנ׳)</label><input id="ef-rest" inputmode="numeric" dir="ltr" value="${d.rest}"></div></div>
  <div class="field"><label for="ef-w">משקל התחלתי (ק״ג)</label><input id="ef-w" inputmode="decimal" dir="ltr" value="${d.w}"></div>
  <div class="field"><label for="ef-how">איך לבצע (שורה לכל שלב)</label><textarea id="ef-how">${esc((d.how||[]).join('\n'))}</textarea></div>
  <div class="field"><label for="ef-media">אנימציה מקצועית (GIF, וידאו או תמונה)</label><div class="small muted">אם יש לך רישיון לספריית תרגילים, העלה כאן את הקובץ או הדבק קישור. הוא יחליף את האנימציה המצוירת בתרגיל הזה.</div><input type="file" id="ef-media" accept="image/*,video/*" class="search"><input id="ef-mediaurl" dir="ltr" class="search" placeholder="או קישור https://…" value="${esc(MEDIA[d.an]&&MEDIA[d.an].src&&!/^(data|blob):/.test(MEDIA[d.an].src)?MEDIA[d.an].src:'')}">${MEDIA[d.an]?`<button class="lnk small" data-a="exmediadel" data-v="${d.id}" type="button">חזרה לאנימציה המצוירת</button>`:''}</div>
  <div class="field"><label>חלופות שהלקוח יוכל לבחור (ללא בחירה: תרגילים לאותה קבוצת שרירים)</label><div class="altbox">${LIB.ex.filter(e=>!x||e.id!==x.id).map(e=>`<label class="row" style="gap:8px;padding:4px 0"><input type="checkbox" data-xalt value="${e.id}" ${(d.alts||[]).includes(e.id)?'checked':''} style="width:18px;height:18px;flex:none"><span class="small">${esc(e.n)} <span class="muted">· ${esc(e.m)}</span></span></label>`).join('')}</div></div>
  <button class="btn" data-a="saveex" data-v="${n?'':d.id}">שמירה</button>${n?'':`<button class="btn danger" data-a="delex" data-v="${d.id}">מחיקת תרגיל</button>`}<button class="btn ghost" data-a="closesheet">ביטול</button>`);
}

/* client detail tabs: exercises, body, photos */
function exTabHTML(c,d){
  const ids=c.live?[...new Set(S.program.flatMap(w=>w.exs.map(e=>e.exId)))]:['e1','e5','e9','e11','e6','e19','e22'],f=c.live?1:c.mult;
  const sel=(S.cd.ex&&ids.includes(S.cd.ex))?S.cd.ex:ids[0],x=EXO(sel),mode=S.cd.em||'w',rp=parseInt(x.reps)||10,hist=x.hist.map(v=>Math.round(v*f*10)/10);
  const vals=mode==='w'?hist:mode==='v'?hist.map(v=>Math.round(v*rp*x.sets)):hist.map(v=>Math.round(v*rp)),unit=x.bw?(x.unit||'חזרות'):mode==='w'?'ק״ג':'ק״ג';
  return `<div class="field"><label for="cdex">בחר תרגיל</label><select id="cdex" data-a="cdex" class="search">${ids.map(id=>`<option value="${id}" ${id===sel?'selected':''}>${esc(EXO(id).n)}</option>`).join('')}</select></div>
  <section class="card">${seg([['w','התקדמות במשקל'],['v','נפח כולל'],['r','נפח לסט']],mode,'cdem')}<div style="margin-top:10px">${chart(vals,vals.map((_,i)=>String(i+1)),{name:x.n})}</div></section>
  <section class="card"><h2>היסטוריה · ${unit}</h2>${vals.map((v,i)=>({v,i,p:i?Math.round((v-vals[i-1])/(vals[i-1]||1)*100):null})).reverse().map(({v,i,p})=>`<div class="item"><div class="nm">לפני ${vals.length-1-i} שבועות</div><b class="num">${fmt(v)}</b>${p===null?'<span class="pill mute">התחלה</span>':`<span class="pill ${p>=0?'good':'bad'} num" dir="ltr" style="min-width:64px;justify-content:center">${p>=0?'▲':'▼'} ${Math.abs(p)}%</span>`}</div>`).join('')}</section>`}
function bodyTabHTML(c,d){
  const vals=d.wt||[],labs=d.wl||[],girth=d.girth||GIRTH_DEFAULT,m=S.cd.m||Object.keys(girth)[0]||'מותן',gv=girth[m]||[],hCm=c.height||170,hm=hCm/100;
  const bf=c.bfVals||[],bfLabs=c.bfLabs||labs;
  const gLabs=(c.girthLabs&&c.girthLabs[m])||labs;
  const rows=vals.map((v,i)=>({v,l:fmtChartLab(labs[i]||''),bf:bf[i]})).reverse().slice(0,8);
  const last=vals.at(-1)||0;
  const st=v=>v>=10000?['good','הגיע ליעד']:v>=9000?['warn','קרוב ליעד']:v>=5000?['warn','חצי יעד']:['bad','מתחת ליעד'];
  return `<div class="tiles four coach-body-tiles"><div class="tile"><b>${r1(last)}</b><span>משקל</span></div><div class="tile"><b dir="ltr" style="color:${vals.length&&last<=vals[0]?'var(--good)':'var(--warn)'}">${vals.length?(last>vals[0]?'+':'−')+r1(Math.abs(last-vals[0])):'—'}</b><span>מההתחלה</span></div><div class="tile"><b>${vals.length?(last/(hm*hm)).toFixed(1):'—'}</b><span>BMI</span></div><div class="tile"><b>${bf.length?r1(bf.at(-1))+'%':'—'}</b><span>שומן</span></div></div>
  <section class="card"><h2>שקילות <span class="muted small" style="font-weight:400">ק״ג</span></h2>${vals.length?chart(vals,labs,{name:'משקל',dates:labs}):'<div class="muted small">אין שקילות</div>'}
  <div class="grid2" style="margin-top:10px"><div class="field"><label for="cdw">משקל</label><input id="cdw" inputmode="decimal" dir="ltr" placeholder="${r1(last||70)}"></div><div class="field"><label for="cdbf">שומן % (אופציונלי)</label><input id="cdbf" inputmode="decimal" dir="ltr"></div></div>
  <div class="row" style="margin-top:8px;flex-wrap:wrap"><div class="field" style="width:92px"><label for="cdh">גובה</label><input id="cdh" inputmode="numeric" dir="ltr" value="${hCm}"></div><button class="btn" data-a="cdaddw" style="align-self:flex-end">שמירת שקילה</button><button class="btn soft" data-a="cdheight" style="align-self:flex-end">עדכון גובה</button></div>
  <div class="trow hd" style="grid-template-columns:1fr 1fr 1fr 1fr;border:0;margin-top:8px"><span>תאריך</span><span style="text-align:center">משקל</span><span style="text-align:center">BMI</span><span style="text-align:center">שומן</span></div>${rows.map(r=>`<div class="trow" style="grid-template-columns:1fr 1fr 1fr 1fr"><span class="small">${esc(r.l||'')}</span><b class="num" style="text-align:center">${r1(r.v)}</b><span class="num" style="text-align:center">${(r.v/(hm*hm)).toFixed(1)}</span><span class="num" style="text-align:center">${r.bf!=null?r1(r.bf)+'%':'—'}</span></div>`).join('')}</section>
  <section class="card"><div class="row between"><h2 style="margin:0">היקפים <span class="muted small" style="font-weight:400">ס״מ</span></h2><select id="cdm" data-a="cdm" aria-label="מדידה" class="search" style="width:auto;min-height:36px;padding:4px 8px">${Object.keys(girth).map(k=>`<option ${k===m?'selected':''}>${k}</option>`).join('')}</select></div>${gv.length?chart(gv,gLabs.slice(-gv.length),{name:'היקף '+m,dates:gLabs.slice(-gv.length)}):'<div class="muted small">אין מדידות</div>'}
  <div class="row" style="margin-top:10px"><div class="field" style="flex:1"><label for="cdg">הוספת היקף</label><input id="cdg" inputmode="decimal" dir="ltr" placeholder="ס״מ"></div><button class="btn" data-a="cdaddg" style="align-self:flex-end">שמירה</button></div></section>
  <section class="card"><h2>תזכורות מעקב</h2><div class="small muted">התראה ללקוח דרך מערכת ההתראות הקיימת.</div><div class="row" style="margin-top:10px;flex-wrap:wrap;gap:8px"><button class="btn soft" data-a="cdremind" data-v="weigh_in">שקילה שבועית</button><button class="btn soft" data-a="cdremind" data-v="nutrition">תזונה יומית</button><button class="btn soft" data-a="cdremind" data-v="girth">היקפים דו-שבועי</button></div></section>
  <section class="card"><h2>צעדים <span class="muted small" style="font-weight:400">יעד 10,000</span></h2>${bars(d.steps||[],WDAY,{line:10000,color:v=>v>=10000?'var(--good)':'var(--accent)',name:'צעדים',f:v=>(v/1000).toFixed(1)+'K'})}
  <div class="tiles" style="margin:10px 0"><div class="tile"><b>${fmt(avgA(d.steps||[]))}</b><span>ממוצע צעדים</span></div><div class="tile"><b>${(avgA(d.steps||[])*.000704).toFixed(2)}</b><span>ק״מ ביום</span></div><div class="tile"><b>${Math.round(avgA(d.steps||[])/100)}%</b><span>מהיעד</span></div></div>
  <div class="trow hd" style="grid-template-columns:1fr 1fr 1fr 1fr;border:0"><span>תאריך</span><span style="text-align:center">צעדים</span><span style="text-align:center">סטטוס</span><span style="text-align:center">ק״מ</span></div>${(d.steps||[]).map((v,i)=>({v,i})).reverse().map(({v,i})=>{const s=st(v);return `<div class="trow" style="grid-template-columns:1fr 1fr 1fr 1fr"><span class="small">${WDATE[i]}/12</span><b class="num" style="text-align:center">${fmt(v)}</b><span class="pill ${s[0]}" style="justify-content:center">${s[1]}</span><span class="num" style="text-align:center">${(v*.000704).toFixed(2)}</span></div>`}).join('')}</section>
  <section class="card"><h2>צריכת מים <span class="muted small" style="font-weight:400">יעד 2.5 ליטר</span></h2>${bars(d.water||[],WDAY,{line:2.5,color:v=>v>=2.5?'var(--good)':'var(--accent)',name:'מים',f:v=>r1(v)})}</section>`}
function photosCoach(c){const ph=c.photos||[];return `<section class="card"><div class="row between"><h2 style="margin:0">תמונות התקדמות</h2><button class="btn sm" data-a="imgpick" data-v="cphoto">הוספת תמונה</button></div>${ph.length?`<div class="galg" style="margin-top:10px">${ph.map(p=>`<div class="gi"><img src="${p.u}" alt=""><span class="gd">${p.d||''}</span></div>`).join('')}</div>`:'<div class="muted small" style="margin-top:8px">הלקוח עדיין לא העלה תמונות.</div>'}</section>`}
function photosView(){const c=CL[0];return seg([['weight','משקל'],['steps','צעדים'],['water','מים'],['girth','היקפים'],['photos','תמונות']],S.sub.prog,'sub-prog')+`<section class="card"><div class="row between"><h2 style="margin:0">תמונות התקדמות</h2><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn sm soft" data-a="photocmp" ${c.photos.length<2?'disabled':''}>לפני / אחרי</button><button class="btn sm" data-a="imgpick" data-v="cphoto0">הוספת תמונה</button></div></div>${c.photos.length?`<div class="galg" style="margin-top:10px">${c.photos.map((p,i)=>`<button class="gi" data-a="photopick" data-v="${i}" type="button"><img src="${p.u}" alt="תמונת התקדמות"><span class="gd">${esc(p.d||'')}</span></button>`).join('')}</div>`:'<div class="muted small" style="margin-top:8px">אין תמונות עדיין. צלם תמונה כל כמה שבועות כדי לראות שינוי.</div>'}</section>`}
function photoCmpSheet(){const c=CL[0],ph=c.photos||[];
  if(ph.length<2){toast('צריך לפחות שתי תמונות להשוואה');return}
  const a=S.cmpA!=null?S.cmpA:ph.length-1,b=S.cmpB!=null?S.cmpB:0;
  sheet(`<h3>לפני / אחרי</h3><div class="small muted">בחרו שתי תמונות להשוואה זה לצד זה.</div>
  <div class="grid2" style="gap:12px"><div><div class="small muted">לפני</div><img class="pimg" src="${ph[a].u}" alt="לפני"><div class="field"><label for="cmp-a">בחירה</label><select id="cmp-a" data-a="cmpa">${ph.map((p,i)=>`<option value="${i}" ${i===a?'selected':''}>${esc(p.d||('תמונה '+(i+1)))}</option>`).join('')}</select></div></div>
  <div><div class="small muted">אחרי</div><img class="pimg" src="${ph[b].u}" alt="אחרי"><div class="field"><label for="cmp-b">בחירה</label><select id="cmp-b" data-a="cmpb">${ph.map((p,i)=>`<option value="${i}" ${i===b?'selected':''}>${esc(p.d||('תמונה '+(i+1)))}</option>`).join('')}</select></div></div></div>
  <button class="btn ghost" data-a="closesheet">סגירה</button>`)}

/* v4 events */
function copyTxt(){const t=$('#sh-t');t.select();try{navigator.clipboard.writeText(t.value).then(()=>toast('הועתק'),()=>{document.execCommand('copy');toast('הועתק')})}catch(e){document.execCommand('copy');toast('הועתק')}}
function refreshShare(){const t=$('#sh-t'),c=CL.find(x=>x.id===S.shr.c);if(!t)return;const wa=$('#sh-wa'),ml=$('#sh-ml');if(wa)wa.href=`https://wa.me/${intl(c.phone)}?text=${encodeURIComponent(t.value)}`;if(ml)ml.href=`mailto:${c.email}?subject=${encodeURIComponent(S.shr.subject)}&body=${encodeURIComponent(t.value)}`}
const mIdx=v=>v.split('-').map(Number);
function fillFromFood(m){if(m.fid===''||m.fid==null)return;const f=FOODS[+m.fid],g=parseFloat(m.g)||100,x=foodM(f,g);Object.assign(m,{n:`${f[0]} ${g} גרם`,k:x.k,p:x.p,c:x.c,f:x.f})}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-a]');if(!b||b.tagName==='SELECT'||b.tagName==='INPUT')return;
  const a=b.dataset.a,v=b.dataset.v;
  if(a==='galopen'){sheet(`<img class="pimg" style="height:auto;max-height:60vh;object-fit:contain" src="${S.media.gallery[+v]}" alt=""><button class="btn ghost" data-a="closesheet">סגירה</button>`)}
  else if(a==='photocmp'){S.cmpA=null;S.cmpB=null;photoCmpSheet()}
  else if(a==='imgpick'){pickImage(u=>{
    if(v==='home'){S.media.home=u;render(true)}else if(v==='gal'){S.media.gallery.push(u);render(true)}
    else if(v==='plan'){S.ps.img=u;planSheet()}else if(v==='prod'){S.pr.img=u;prodSheet()}
    else if(v==='cphoto'){curC().photos.unshift({d:'08/12',u});render(true)}
    else if(v==='cphoto0'){CL[0].photos.unshift({d:'08/12',u});notify('ok','העלה תמונת התקדמות');toast('התמונה נשלחה למאמן');render(true)}},v==='cphoto0'||v==='cphoto'?700:900)}
  else if(a==='imgdel'){if(v==='home')S.media.home=null;else if(v.startsWith('gal:'))S.media.gallery.splice(+v.slice(4),1);else if(v==='plan'){S.ps.img=null;planSheet();return}else if(v==='prod'){S.pr.img=null;prodSheet();return}render(true)}
  else if(a==='copytxt'){copyTxt()}
  else if(a==='newclient'){S.nc={n:'',email:'',phone:'',planId:''};ncSheet()}
  else if(a==='savenc'){const n=S.nc,em=(n.email||'').trim();
    if(!n.n.trim()){toast('כתוב שם ללקוח');return}
    if(!em&&!(n.phone||'').trim()){toast('הזן מייל או טלפון לשליחת ההזמנה');return}
    if(em&&!/^\S+@\S+\.\S+$/.test(em)){toast('כתובת המייל לא תקינה');return}
    const id='c'+(++UID),z=Array(7).fill(0);
    CL.push({id,n:n.n.trim(),email:em,phone:(n.phone||'').trim(),planId:n.planId,until:'',invited:true,code:randCode(),entries:null,frozen:false,target:{k:0,p:0,c:0,f:0},kcal:z,steps:z,work:{done:0,plan:0},wt:[],wl:[],girth:{'טבור':[0]},water:z,notes:'',inv:[],photos:[],menu:null,height:170,mult:1});
    S.nc=null;closeSheet();render(true);inviteSheet(id)}
  else if(a==='invsend'){inviteSheet(v)}
  else if(a==='delclient'){/* API-wired path in main.ts handles admin delete+confirm; demo fallback only without session */
    if(window.__API_MAP__?.user){return}
    if(!confirm('למחוק את הלקוח ואת כל הנתונים?'))return;
    CL.splice(CL.findIndex(x=>x.id===v),1);S.cd=null;toast('הלקוח נמחק');render(true)}
  else if(a==='joindemo'){const c=CL.find(x=>x.id===v);closeSheet();S.role='client';S.tab='home';S.cd=null;S.join={code:c.code,email:c.email||''};render()}
  else if(a==='joinok'){const j=S.join;j.err='';
    if(!/^\S+@\S+\.\S+$/.test(j.email||''))j.err='כתובת המייל לא תקינה';else if((j.pw||'').length<6)j.err='הסיסמה צריכה להכיל לפחות 6 תווים';else if(j.pw!==j.pw2)j.err='הסיסמאות לא זהות';else if(!j.ok)j.err='יש לאשר את תנאי השימוש';
    if(!j.err){const c=CL.find(x=>x.invited&&(x.code===j.code||(x.email||'').toLowerCase()===j.email.toLowerCase()));if(!c)j.err='לא נמצאה הזמנה לכתובת הזאת. בקש הזמנה מהמאמן.';else{c.invited=false;c.until=c.until||addDays('08/12/2026',90);notify('ok','הצטרף לאפליקציה',c.n,c.id);S.join=null;toast('החשבון נוצר. ברוך הבא!')}}
    render()}
  else if(a==='joinskip'){S.join=null;render()}
  else if(a==='cdsum'){const c=curC();shareSheet('סיכום שבועי ל'+esc(c.n),c,summaryText(c),'הסיכום השבועי שלך מ-AVIVFIT','אפשר לערוך את הטקסט לפני השליחה.')}
  else if(a==='cdpush'){toast('נשלחה התראת פוש ללקוח (הדגמה)')}
  else if(a==='cdex'){}
  else if(a==='cdem'){S.cd.em=v;render(true)}
  else if(a==='cdtfrommenu'){const c=curC(),t=sumItems(menuOf(c).flatMap(m=>m.items)),o={k:Math.round(t.k),p:Math.round(t.p),c:Math.round(t.c),f:Math.round(t.f)};if(c.live)Object.assign(TARGET,o);else c.target=o;toast('היעדים עודכנו לפי התפריט');render(true)}
  /* menu builder */
  else if(a==='addmeal'){S.mi={mi:null,n:'',t:''};mealSheet()}
  else if(a==='editmeal'){const m=menuOf(curC())[+v];S.mi={mi:+v,n:m.n,t:m.t};mealSheet()}
  else if(a==='savemeal'){const m=S.mi,M=menuOf(curC());if(!m.n.trim()){toast('כתוב שם לארוחה');return}if(m.mi==null)M.push({n:m.n.trim(),t:m.t.trim(),items:[]});else Object.assign(M[m.mi],{n:m.n.trim(),t:m.t.trim()});S.mi=null;closeSheet();render(true)}
  else if(a==='delmeal'){menuOf(curC()).splice(S.mi.mi,1);S.mi=null;closeSheet();render(true)}
  else if(a==='additem'){S.mi={mi:+v,ii:null,fid:'',g:100,n:'',k:'',p:'',c:'',f:''};itemSheet()}
  else if(a==='edititem'){const[mi,ii]=mIdx(v),i=menuOf(curC())[mi].items[ii];S.mi={mi,ii,fid:'',g:100,n:i.n,k:i.k,p:i.p,c:i.c,f:i.f};itemSheet()}
  else if(a==='saveitem'){const m=S.mi,M=menuOf(curC());if(!m.n.trim()||!(parseFloat(m.k)>=0)||m.k===''){toast('כתוב שם והזן קלוריות');return}
    const o={n:m.n.trim(),k:Math.round(parseFloat(m.k)),p:parseFloat(m.p)||0,c:parseFloat(m.c)||0,f:parseFloat(m.f)||0};
    if(m.ii==null)M[m.mi].items.push({...o,eaten:false});else{const it=M[m.mi].items[m.ii];Object.assign(it,o);if(it.alts)it.alts[0]=snap(it)}
    S.mi=null;closeSheet();render(true)}
  else if(a==='delitem'){menuOf(curC())[S.mi.mi].items.splice(S.mi.ii,1);S.mi=null;closeSheet();render(true)}
  else if(a==='altitem'){const[mi,ii]=mIdx(v);S.mi={mi,ii,fid:'',g:''};altSheet()}
  else if(a==='addalt'){const m=S.mi,it=menuOf(curC())[m.mi].items[m.ii],f=FOODS[+m.fid],mainK=it.alts?it.alts[0].k:it.k,g=m.g?+m.g:Math.round(mainK/(f[1]/100)/5)*5,x=foodM(f,g);
    if(!it.alts)it.alts=[snap(it)];it.alts.push({n:`${f[0]} ${g} גרם`,k:x.k,p:x.p,c:x.c,f:x.f});S.mi={mi:m.mi,ii:m.ii,fid:'',g:''};altSheet();render(true)}
  else if(a==='sugalt'){S.mi.sug=true;altSheet()}
  else if(a==='addsug'){const m=S.mi,it=menuOf(curC())[m.mi].items[m.ii],f=FOODS[+v],mainK=it.alts?it.alts[0].k:it.k,g=Math.max(5,Math.round(mainK/(f[1]/100)/5)*5),x=foodM(f,g);
    if(!it.alts)it.alts=[snap(it)];it.alts.push({n:`${f[0]} ${g} גרם`,k:x.k,p:x.p,c:x.c,f:x.f});altSheet();render(true)}
  else if(a==='delalt'){const m=S.mi,it=menuOf(curC())[m.mi].items[m.ii];it.alts.splice(+v,1);if(it.alts.length<2)delete it.alts;altSheet();render(true)}
  else if(a==='impopen'){S.imp={text:'',mode:'replace',res:null};impSheet()}
  else if(a==='impmode'){S.imp.mode=v;impSheet()}
  else if(a==='impcheck'){S.imp.res=parseMenu(S.imp.text||'');impSheet()}
  else if(a==='impapply'){const c=curC(),M=menuOf(c),meals=S.imp.res.meals;if(S.imp.mode==='replace')M.length=0;meals.forEach(m=>M.push(m));S.imp=null;closeSheet();toast('התפריט יובא');render(true)}
  else if(a==='impcopy'){const o=CL.find(x=>x.id===$('#imp-c').value),c=curC(),M=menuOf(c),src=JSON.parse(JSON.stringify(menuOf(o)));src.forEach(m=>m.items.forEach(i=>i.eaten=false));M.length=0;src.forEach(m=>M.push(m));S.imp=null;closeSheet();toast('התפריט הועתק מ'+o.n);render(true)}
  else if(a==='altopen'){S.altOpen=S.altOpen===v?null:v;render(true)}
  else if(a==='altpick'){const[mi,ii,x]=v.split('-').map(Number),i=MEALS[mi].items[ii],al=i.alts[x];Object.assign(i,{n:al.n,k:al.k,p:al.p,c:al.c,f:al.f});S.altOpen=null;render(true)}
  else if(a==='eatmeal'){const m=MEALS[+v],all=m.items.every(i=>i.eaten);m.items.forEach(i=>i.eaten=!all);if(!all){notify('meal',`סימן את ${m.n} · ${fmt(sumItems(m.items).k)} קק״ל`);toast('נשלחה התראה למאמן');const tot=eatenTot();if(!S.excNotified&&tot.k>TARGET.k){S.excNotified=true;notify('alert',`חרג מיעד הקלוריות היומי ב-${fmt(tot.k-TARGET.k)} קלוריות`)}}render(true)}
  /* exercise swap */
  else if(a==='swapopen'){swapSheet(+v)}
  else if(a==='swap'){const[ei,id]=v.split('|'),w=wk(S.run),e=w.exs[+ei],x=EXO(e.exId),y=EXO(id);e.rows.forEach(r=>{r.w=y.w;r.r=parseInt(e.reps)||10});e.exId=id;notify('workout',`החליף ${x.n} ב${y.n} באימון ${w.name}`);closeSheet();toast('התרגיל הוחלף');render(true)}
});
document.addEventListener('input',e=>{const t=e.target;
  if(t.dataset.nc)S.nc[t.dataset.nc]=t.value;
  else if(t.dataset.j)S.join[t.dataset.j]=t.type==='checkbox'?t.checked:t.value;
  else if(t.id==='sh-t')refreshShare();
  else if(t.dataset.imp)S.imp[t.dataset.imp]=t.value;
  else if(t.dataset.mi&&t.tagName==='INPUT'){S.mi[t.dataset.mi]=t.value}
});
document.addEventListener('change',e=>{const t=e.target;
  if(t.dataset.a==='cdex'){S.cd.ex=t.value;render(true)}
  else if(t.id==='cdh'){const c=curC(),h=parseInt(t.value);if(h>100&&h<250){c.height=h;render(true)}}
  else if(t.dataset.mi==='fname'){const ix=FOODS.findIndex(f=>f[0]===t.value.trim());if(ix<0){toast('בחר מזון מהרשימה או הוסף מזון חדש');return}S.mi.fid=String(ix);if(S.mi.t==null&&S.mi.ii!==undefined&&$('#i-n')){S.mi.g=S.mi.g||100;fillFromFood(S.mi);itemSheet()}else if($('#a-f')){S.mi.g='';altSheet()}}
  else if(t.dataset.mi==='fid'){S.mi.fid=t.value;if(S.mi.t==null&&S.mi.ii!==undefined&&$('#i-n')){S.mi.g=S.mi.g||100;fillFromFood(S.mi);itemSheet()}else if($('#a-f')){S.mi.g='';altSheet()}}
  else if(t.dataset.mi==='g'&&t.id==='i-g'){S.mi.g=t.value;fillFromFood(S.mi);itemSheet()}
  else if(t.dataset.mi==='g'&&t.id==='a-g'){S.mi.g=t.value;altSheet()}
  else if(t.id==='imp-f'){const f=t.files[0];if(!f)return;const done=txt=>{S.imp.text=txt;S.imp.res=parseMenu(txt);impSheet()};
    if(/\.xlsx?$/i.test(f.name)){const r=new FileReader();r.onload=()=>loadXLSX().then(X=>{const wb=X.read(r.result,{type:'array'});done(X.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]))}).catch(()=>toast('לא ניתן לקרוא קובץ Excel כאן. שמור כ-CSV או הדבק את הטבלה'));r.readAsArrayBuffer(f)}
    else{const r=new FileReader();r.onload=()=>done(String(r.result));r.readAsText(f)}}
});
if(/^#join=/.test(location.hash))S.join={code:decodeURIComponent(location.hash.slice(6)),email:''};

/* ---------- v5: food DB, status, summary image, broadcast ---------- */
const FOODS_TXT=`חזה עוף מבושל|165|31|0|3.6
חזה עוף נא|120|22.5|0|2.6
חזה עוף צלוי עם עור|197|30|0|8
ירך עוף ללא עור מבושל|177|25|0|8
פרגית מבושלת|190|27|0|9
כנפי עוף צלויות|290|27|0|20
שניצל עוף מטוגן|260|18|15|14
חזה הודו מבושל|135|30|0|1
הודו טחון מבושל|170|27|0|7
פסטרמה הודו|105|17|2|3
נקניקיית הודו|130|13|3|7
בקר טחון 5% מבושל|170|26|0|7
בקר טחון 15% מבושל|250|25|0|17
סינטה מבושלת|217|26|0|12
אנטריקוט מבושל|290|25|0|21
פילה בקר מבושל|230|27|0|13
צלי כתף מבושל|200|29|0|9
כבד עוף מבושל|167|24|1|6.5
טונה במים|116|26|0|1
טונה בשמן מסוננת|190|27|0|8
סלמון אפוי|206|22|0|12
סלמון נא|208|20|0|13
לברק אפוי|120|24|0|2.5
אמנון אפוי|128|26|0|2.7
בקלה אפויה|105|23|0|0.9
סרדינים בשמן מסוננים|208|25|0|11
שרימפס מבושל|99|24|0.2|0.3
ביצה שלמה|143|13|1.1|10|ביצה|50
ביצה קשה|155|13|1.1|11|ביצה|50
חלבון ביצה|52|11|0.7|0.2|חלבון|33
יוגורט יווני 0%|59|10|3.6|0.4
יוגורט יווני 2%|73|10|4|2
יוגורט טבעי 3%|61|3.5|4.7|3.3
קוטג׳ 5%|98|11|3.4|4.3
קוטג׳ 3%|85|12|3.5|2.7
קוטג׳ 1%|72|12|3.5|1
גבינה לבנה 5%|110|9|3.5|5
גבינה לבנה 9%|135|8|3.5|10
גבינה צהובה 28%|340|26|1.5|27
גבינה צהובה 9%|190|30|2|9
גבינת פטה|264|14|4|21
מוצרלה|280|28|3|17
גבינת שמנת|342|6|4|34
חלב 3%|61|3.2|4.8|3.3
חלב 1%|42|3.4|5|1
חלב סויה|45|3.3|3|2
חלב שקדים לא ממותק|15|0.6|0.3|1.2
שמנת מתוקה|340|2|3|36
אבקת חלבון|400|80|8|6|סקופ|30
חטיף חלבון|370|30|35|12|חטיף|60
אורז לבן מבושל|130|2.7|28|0.3|כוס|158
אורז מלא מבושל|123|2.7|26|1|כוס|195
אורז בסמטי מבושל|121|3.5|25|0.4|כוס|158
פסטה מבושלת|158|5.8|31|0.9
פסטה מלאה מבושלת|149|6|30|1.7
קינואה מבושלת|120|4.4|21|1.9
קוסקוס מבושל|112|3.8|23|0.2
בורגול מבושל|83|3|19|0.2
בטטה אפויה|90|2|21|0.1
תפוח אדמה מבושל|87|1.9|20|0.1
תפוח אדמה אפוי|93|2.5|21|0.1
תירס מבושל|96|3.4|21|1.5
שיבולת שועל יבשה|389|17|66|7|כף|10
קורנפלקס|357|7|84|0.4
גרנולה|450|10|65|17
לחם מלא|250|10|45|3.5|פרוסה|30
לחם לבן|265|9|49|3.2|פרוסה|30
לחם שיפון|259|8.5|48|3.3|פרוסה|30
פיתה מלאה|275|9|55|3|פיתה|60
פיתה לבנה|275|9|56|1.2|פיתה|60
טורטייה קמח|312|8|52|8|טורטייה|50
פריכיות אורז|387|8|82|2.8|פריכית|9
בייגלה|380|10|80|3
עדשים מבושלות|116|9|20|0.4
חומוס גרגירים מבושל|164|8.9|27|2.6
שעועית שחורה מבושלת|132|8.9|24|0.5
אפונה|81|5|14|0.4
טופו קשה|144|17|3|9
טמפה|192|20|8|11
סייטן|370|75|14|2
שמן זית|884|0|0|100|כף|14
חמאה|717|0.9|0.1|81|כפית|5
אבוקדו|160|2|9|15
טחינה גולמית|595|17|21|54|כף|15
חומוס מוכן|166|8|14|10|כף|25
חמאת בוטנים|588|25|20|50|כף|16
שקדים|579|21|22|50
אגוזי מלך|654|15|14|65
קשיו|553|18|30|44
בוטנים|567|26|16|49
פיסטוקים|560|20|28|45
גרעיני חמניות|584|21|20|51
זרעי צ׳יה|486|17|42|31|כף|12
זרעי פשתן|534|18|29|42
זיתים|115|0.8|6|11
מיונז|680|1|0.6|75
קטשופ|100|1|26|0.1
שוקולד מריר 70%|600|8|46|43
שוקולד חלב|535|8|59|30
גלידת וניל|207|3.5|24|11
דבש|304|0|82|0|כף|21
ריבה|250|0.4|65|0.1|כף|20
סוכר|387|0|100|0|כפית|4
ממרח שוקולד|540|6|58|31|כף|15
אבקת קקאו|228|20|58|14
פיצה|266|11|33|10
פלאפל|333|13|32|18
בננה|89|1.1|23|0.3|בננה|120
תפוח|52|0.3|14|0.2|תפוח|180
אגס|57|0.4|15|0.1
תפוז|47|0.9|12|0.1|תפוז|150
קלמנטינה|53|0.8|13|0.3
אשכולית|42|0.8|11|0.1
ענבים|69|0.7|18|0.2
תות|32|0.7|7.7|0.3
אוכמניות|57|0.7|14|0.3
פטל|52|1.2|12|0.7
אבטיח|30|0.6|7.6|0.2
מלון|34|0.8|8|0.2
מנגו|60|0.8|15|0.4
אננס|50|0.5|13|0.1
קיווי|61|1.1|15|0.5
שזיף|46|0.7|11|0.3
אפרסק|39|0.9|10|0.3
רימון|83|1.7|19|1.2
תאנה|74|0.8|19|0.3
תמר מג׳הול|277|1.8|75|0.2|תמר|24
צימוקים|299|3|79|0.5
משמש מיובש|241|3.4|63|0.5
ברוקולי|34|2.8|7|0.4
כרובית|25|1.9|5|0.3
מלפפון|15|0.7|3.6|0.1
עגבנייה|18|0.9|3.9|0.2
פלפל אדום|31|1|6|0.3
גזר|41|0.9|10|0.2
חסה|15|1.4|2.9|0.2
קישוא|17|1.2|3.1|0.3
חציל|25|1|6|0.2
בצל|40|1.1|9|0.1
תרד|23|2.9|3.6|0.4
כרוב|25|1.3|6|0.1
פטריות|22|3.1|3.3|0.3
סלק מבושל|44|1.7|10|0.2
שעועית ירוקה|31|1.8|7|0.2
אספרגוס|20|2.2|3.9|0.1
דלעת|26|1|6.5|0.1
מיץ תפוזים|45|0.7|10|0.2
קפה שחור|2|0.1|0|0`;
FOODS.length=0;FOODS_TXT.trim().split('\n').forEach(l=>{const a=l.split('|');FOODS.push([a[0],+a[1],+a[2],+a[3],+a[4],a[5]||'',+a[6]||0])});
function foodInput(fid,id){const f=fid!==''&&fid!=null?FOODS[+fid]:null;return `<input id="${id}" list="foodlist" data-mi="fname" placeholder="הקלד לחיפוש מזון (${FOODS.length} במאגר)" value="${f?esc(f[0]):''}"><datalist id="foodlist">${FOODS.map(x=>`<option value="${esc(x[0])}">`).join('')}</datalist>${f&&f[5]?`<div class="small muted">${f[5]} אחת = ${f[6]} גרם</div>`:''}<button class="lnk small" data-a="newfood" type="button">+ מזון חדש במאגר</button>`}
function foodSheet(){const n=S.nf;sheet(`<h3>מזון חדש במאגר</h3><div class="small muted">ערכים ל-100 גרם, כפי שמופיע על האריזה.</div><div class="field"><label for="nf-n">שם</label><input id="nf-n" data-nf="n" value="${esc(n.n)}"></div><div class="grid2" style="grid-template-columns:repeat(4,1fr)"><div class="field"><label for="nf-k">קק״ל</label><input id="nf-k" data-nf="k" inputmode="decimal" dir="ltr" value="${n.k}"></div><div class="field"><label for="nf-p">חלבון</label><input id="nf-p" data-nf="p" inputmode="decimal" dir="ltr" value="${n.p}"></div><div class="field"><label for="nf-c">פחמימה</label><input id="nf-c" data-nf="c" inputmode="decimal" dir="ltr" value="${n.c}"></div><div class="field"><label for="nf-f">שומן</label><input id="nf-f" data-nf="f" inputmode="decimal" dir="ltr" value="${n.f}"></div></div><button class="btn" data-a="savefood">שמירה</button><button class="btn ghost" data-a="foodback">ביטול</button>`)}
/* membership status */
function mstat(c){if(c.invited)return{k:'mute',l:'הוזמן',active:false};const pl=cplan(c),dl=daysLeft(pl.until);
  if(pl.frozen)return{k:'mute',l:'מוקפא',active:false};
  if(dl<0)return{k:'bad',l:'פג תוקף',active:false};
  if(pl.kind==='card'&&(pl.entries||0)<=0)return{k:'bad',l:'נגמרו כניסות',active:false};
  if(dl<=14||(pl.kind==='card'&&pl.entries<=2))return{k:'warn',l:'לסיום',active:true};
  return{k:'good',l:'פעיל',active:true}}
const memPill=()=>{const m=mstat(CL[0]);return `<span class="pill ${m.k}">${m.l}</span>`};
function cstat(c){
  if(c.invited)return{d:{...c,target:{k:0,p:0,c:0,f:0},kcal:[],steps:[],work:{done:0,plan:0},inv:[]},pl:{n:'ממתין להצטרפות',kind:'',entries:0,until:'',frozen:false},avgK:0,overDays:0,overWeek:false,stepsAvg:0,dl:999,expired:false,exp:false,st:mstat(c),active:false};
  const d=live(c),pl=cplan(c),over=d.kcal.filter(k=>k>d.target.k*1.1).length,dl=daysLeft(pl.until),st=mstat(c);
  return{d,pl,avgK:avgA(d.kcal),overDays:over,overWeek:over>=2,stepsAvg:avgA(d.steps),dl,expired:st.k==='bad',exp:st.k==='warn',st,active:st.active}}
function clRows(){const q=S.cq.trim(),f=S.cf,tag=S.cftag||'';return CL.map(c=>({c,s:cstat(c)})).filter(({c,s})=>(!q||c.n.includes(q))&&(!tag||(c.tags||[]).includes(tag))&&(f==='הכל'||(f==='לא פעילים'&&!s.active)||(!c.invited&&((f==='חרגו'&&s.overWeek)||(f==='לא התאמנו'&&s.d.work.done===0)||(f==='מנוי'&&(s.exp||s.expired))))))}
function clListHTML(list){
  if(!list.length)return '<div class="card muted" style="text-align:center">לא נמצאו לקוחות</div>';
  return list.map(({c,s})=>{
    const bd=`border-inline-start:5px solid var(--${s.st.k==='mute'?'line':s.st.k})`;
    const tags=(c.tags||[]).map(t=>`<span class="pill mute" style="font-size:11px">${esc(t)}</span>`).join('');
    const checked=!!(S.bcSel&&S.bcSel[c.id]);
    const statusPills=`${tags}<span class="pill ${s.st.k}">${s.st.l}</span>${s.overWeek?'<span class="pill bad">חריגה</span>':''}${c.noNutritionLog?'<span class="pill warn">בלי תזונה</span>':''}${s.d.work.done===0&&s.active?'<span class="pill warn">לא התאמן</span>':''}`;
    if(c.invited)return `<button class="card clc" style="${bd}" data-a="cdopen" data-v="${c.id}"><div class="row between"><div class="row" style="gap:10px;min-width:0;flex:1"><span class="av">${ini(c.n)}</span><div style="text-align:start;min-width:0;flex:1"><b style="display:block">${esc(c.n)}</b><div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.email||c.phone||'')}</div></div></div><span class="pill warn">הוזמן</span></div><div class="small muted">ממתין שהלקוח יצטרף לאפליקציה</div></button>`;
    return `<div class="card clc" style="${bd}">
      <div class="row" style="gap:10px;align-items:flex-start">
        <label class="row" style="gap:8px;flex-shrink:0;margin-top:2px" onclick="event.stopPropagation()"><input type="checkbox" data-a="bcsel" data-v="${c.id}" ${checked?'checked':''} style="width:20px;height:20px" aria-label="בחירה לסיכום"></label>
        <button data-a="cdopen" data-v="${c.id}" style="display:flex;gap:10px;align-items:flex-start;background:none;border:0;color:inherit;font:inherit;padding:0;text-align:start;min-width:0;flex:1">
          <span class="av" style="flex-shrink:0">${ini(c.n)}</span>
          <span style="text-align:start;min-width:0;flex:1;overflow:hidden">
            <b style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(c.n)}</b>
            <span class="small muted" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.pl.n||'')}${s.pl.until?' · עד '+s.pl.until.slice(0,5):''}</span>
          </span>
        </button>
      </div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">${statusPills}</div>
      <button data-a="cdopen" data-v="${c.id}" style="display:block;width:100%;background:none;border:0;color:inherit;font:inherit;padding:0;text-align:start;margin-top:8px"><div class="clst"><div><b class="num">${fmt(s.avgK)}</b><span>ממוצע קק״ל · יעד ${fmt(s.d.target.k)}</span></div><div><b class="num">${fmt(s.stepsAvg)}</b><span>צעדים ביום</span></div><div><b class="num">${s.d.work.done}/${s.d.work.plan}</b><span>אימונים</span></div></div></button>
    </div>`;
  }).join('')}

/* message template */
const TPL_VARS=['שם','תאריכים','קלוריות','יעד','חריגות','צעדים','אימונים','משקל','שינוי','הערה'];
S.settings.tpl=`שלום {שם}, הסיכום השבועי שלך ({תאריכים}):

🍽️ קלוריות: ממוצע {קלוריות} מתוך יעד {יעד}, {חריגות}
👟 צעדים: ממוצע {צעדים} ביום
🏋️ אימונים: {אימונים}
⚖️ משקל: {משקל} ({שינוי})
{הערה}

המשך שבוע מעולה! אביב`;
S.bc={sent:{}};
function tplVars(c){const s=cstat(c),d=s.d,w=d.wt||[],chg=w.length?w.at(-1)-w[0]:0;
  return{'שם':first(c.n),'תאריכים':'2 עד 8 בדצמבר','קלוריות':fmt(s.avgK),'יעד':fmt(d.target.k),'חריגות':s.overDays?`${s.overDays} ימי חריגה`:'בלי חריגות','צעדים':fmt(s.stepsAvg),'אימונים':`${d.work.done} מתוך ${d.work.plan}`,'משקל':w.length?r1(w.at(-1))+' ק״ג':'—','שינוי':w.length?`${chg<=0?'ירידה':'עלייה'} של ${r1(Math.abs(chg))} ק״ג מההתחלה`:'—','הערה':c.notes?'📝 '+c.notes:''}}
const fillTpl=(t,c)=>{const v=tplVars(c);return t.replace(/\{([^}]+)\}/g,(m,k)=>v[k]!==undefined?v[k]:m).replace(/\n{3,}/g,'\n\n').trim()};
function summaryText(c){return fillTpl(S.settings.tpl,c)}
const waLink=c=>`https://wa.me/${intl(c.phone)}?text=${encodeURIComponent(fillTpl(S.settings.tpl,c))}`;
const activeCl=()=>CL.filter(c=>!c.invited&&cstat(c).active);
function bcSheet(){const act=activeCl(),sent=S.bc.sent,n=act.filter(c=>c.phone&&!sent[c.id]).length,off=CL.filter(c=>!c.invited).length-act.length;
  const apiSums=(S.weeklySummaries||[]);
  sheet(`<h3>סיכום שבועי לכל הפעילים</h3><div class="small muted">${act.length} לקוחות פעילים${off?` · ${off} לא פעילים לא נכללים`:''}. יצירה ושליחה ללא הקלדה.</div>
  <div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" data-a="sumgen">יצירת סיכומים</button><button class="btn soft" data-a="bcsendall">שליחה לכולם בוואטסאפ</button></div>
  ${apiSums.length?`<div class="note">נוצרו ${apiSums.length} סיכומים בשרת. שליחה פותחת קישורי WhatsApp מוכנים.</div>`+apiSums.slice(0,6).map(s=>`<div class="item"><div class="nm"><b>${esc(s.client_name||s.name||'')}</b><div class="small muted">${esc((s.send_text||'').slice(0,80))}</div></div>${s.imageUrl?`<img src="${s.imageUrl}" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:10px">`:''}</div>`).join(''):''}
  <div class="field"><label for="bc-t">תבנית (אופציונלי)</label><textarea id="bc-t" class="search" style="min-height:120px" data-bc="tpl">${esc(S.settings.tpl)}</textarea></div>
  <div class="chips">${TPL_VARS.map(v=>`<button class="chip" data-a="bcvar" data-v="${v}">{${v}}</button>`).join('')}</div>
  <div class="small muted">תצוגה מקדימה ל${esc(act[0]?act[0].n:'')}:</div><div class="note" id="bc-pv" style="white-space:pre-wrap">${esc(act[0]?fillTpl(S.settings.tpl,act[0]):'')}</div>
  <button class="btn" data-a="bcnext" ${n?'':'disabled'}>${n?`שלח ללקוח הבא (${n} נותרו)`:'כולם קיבלו'}</button>
  <div class="note">וואטסאפ דורש לאשר כל שליחה בלחיצה. שליחה אוטומטית לכולם בבת אחת אפשרית בגרסה האמיתית, דרך WhatsApp Business API.</div>
  ${act.map(c=>`<div class="item"><div class="nm"><b>${esc(c.n)}</b><div class="small muted" dir="ltr" style="text-align:start">${esc(c.phone||'אין טלפון')}</div></div>${sent[c.id]?'<span class="pill good">נשלח</span>':c.phone?`<a class="btn sm" target="_blank" rel="noopener" data-a="bcone" data-v="${c.id}" href="${waLink(c)}">וואטסאפ</a>`:'<span class="pill warn">חסר טלפון</span>'}<button class="btn sm ghost" data-a="bcimg" data-v="${c.id}">תמונה</button></div>`).join('')}
  <button class="btn ghost" data-a="closesheet">סגירה</button>`)}
function refreshBc(){const act=activeCl();$$('[data-a=bcone]').forEach(a=>{const c=CL.find(x=>x.id===a.dataset.v);a.href=waLink(c)});const pv=$('#bc-pv');if(pv&&act[0])pv.textContent=fillTpl(S.settings.tpl,act[0])}
/* summary image */
const loadImg=src=>new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.onerror=()=>r(null);i.src=src});
async function drawSummary(c){const s=cstat(c),d=s.d,tk=d.target.k,gk=Object.keys(d.girth||{}),W=1080,rowH=72,H=330+7*rowH+110+(1+gk.length)*70+120;
  const cv=document.createElement('canvas');cv.width=W;cv.height=H;const x=cv.getContext('2d');
  const F=(w,px)=>`${w} ${px}px Heebo,Arial,sans-serif`,rr=(a,b,w,h,r,fill)=>{x.beginPath();x.roundRect(a,b,w,h,r);x.fillStyle=fill;x.fill()};
  x.fillStyle='#0f1416';x.fillRect(0,0,W,H);x.direction='rtl';
  const g=x.createLinearGradient(0,0,W,230);g.addColorStop(0,'#0e3a3a');g.addColorStop(1,'#12201f');x.fillStyle=g;x.fillRect(0,0,W,230);
  const lg=await loadImg(LOGO_SRC);if(lg){rr(50,40,250,150,22,'#fff');const k=Math.min(220/lg.width,125/lg.height);x.drawImage(lg,175-lg.width*k/2,115-lg.height*k/2,lg.width*k,lg.height*k)}
  x.textAlign='right';x.fillStyle='#eef2f3';x.font=F(700,52);x.fillText('סיכום שבועי',W-50,95);x.fillStyle='#7be0cf';x.font=F(600,38);x.fillText(c.n,W-50,150);x.fillStyle='#8b979c';x.font=F(400,28);x.fillText('2 עד 8 בדצמבר 2026',W-50,198);
  let y=262;rr(40,y,W-80,64,16,'#1a2124');x.fillStyle='#8b979c';x.font=F(600,27);
  x.textAlign='right';x.fillText('יום',W-70,y+42);x.textAlign='center';x.fillText('קלוריות (יעד '+fmt(tk)+')',560,y+42);x.fillText('צעדים',235,y+42);
  y+=64+8;
  for(let i=0;i<7;i++){const k=d.kcal[i],st=d.steps[i],dv=k-tk,col=k>tk*1.1?'#e5594f':k<tk*.85?'#e3a93b':'#2fcb6e';
    if(i%2===0)rr(40,y,W-80,rowH-6,14,'#151b1d');
    x.textAlign='right';x.fillStyle='#eef2f3';x.font=F(600,31);x.fillText(`${WDAY[i]}  ${WDATE[i]}/12`,W-70,y+46);
    x.textAlign='center';x.fillStyle=col;x.font=F(700,31);x.fillText(`${fmt(k)}  (${dv>=0?'+':'−'}${fmt(Math.abs(dv))})`,560,y+46);
    x.fillStyle=st>=10000?'#2fcb6e':'#eef2f3';x.fillText(fmt(st),235,y+46);y+=rowH}
  y+=14;rr(40,y,W-80,76,16,'#12302d');x.textAlign='center';x.fillStyle='#7be0cf';x.font=F(700,30);x.fillText(`ממוצע: ${fmt(s.avgK)} קק״ל`,560,y+49);x.fillText(`${fmt(s.stepsAvg)} צעדים`,235,y+49);y+=76+34;
  x.textAlign='right';x.fillStyle='#eef2f3';x.font=F(700,34);x.fillText('משקל והיקפים',W-50,y+30);y+=52;
  const line=(lab,arr,u)=>{if(!arr||!arr.length)return;const a=arr[0],z=arr.at(-1),ch=z-a;rr(40,y,W-80,62,14,'#1a2124');x.textAlign='right';x.fillStyle='#eef2f3';x.font=F(600,29);x.fillText(lab,W-70,y+41);
    x.textAlign='center';x.font=F(600,29);x.fillText(`${r1(a)} ← ${r1(z)} ${u}`,520,y+41);x.fillStyle=ch<=0?'#2fcb6e':'#e3a93b';x.font=F(700,29);x.fillText(`${ch>0?'+':'−'}${r1(Math.abs(ch))}`,150,y+41);y+=70};
  line('משקל',d.wt,'ק״ג');gk.forEach(k=>line('היקף '+k,d.girth[k],'ס״מ'));
  x.textAlign='center';x.fillStyle='#8b979c';x.font=F(400,26);x.fillText('AVIVFIT · כושר | תזונה | תוצאה',W/2,H-50);
  return cv}
function sumSheet(c){const text=summaryText(c);S.shr={c:c.id,subject:'הסיכום השבועי שלך מ-AVIVFIT'};
  sheet(`<h3>סיכום שבועי ל${esc(c.n)}</h3><div id="sum-img" class="small muted" style="text-align:center;min-height:60px">מכין תמונה…</div><div class="row" style="flex-wrap:wrap"><button class="btn" data-a="imgdl">הורדת תמונה</button><button class="btn soft" data-a="imgshare">שיתוף תמונה</button></div><div class="small muted">וואטסאפ לא מקבל תמונה מקישור. הורד או שתף את התמונה, ושלח אותה עם הטקסט.</div><textarea id="sh-t" class="search" style="min-height:170px">${esc(text)}</textarea>${shareButtons(c,text,'הסיכום השבועי שלך מ-AVIVFIT')}<button class="btn ghost" data-a="closesheet">סגירה</button>`);
  drawSummary(c).then(cv=>{S.sumCv=cv;const h=$('#sum-img');if(h){h.innerHTML='';const im=new Image();im.src=cv.toDataURL('image/png');im.style.cssText='width:100%;border-radius:14px';im.alt='תמונת סיכום שבועי';h.appendChild(im)}})}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b||b.tagName==='SELECT'||b.tagName==='INPUT')return;const a=b.dataset.a,v=b.dataset.v;
  if(a==='newfood'){S.nf={n:'',k:'',p:'',c:'',f:'',back:$('#a-f')?'alt':'item'};foodSheet()}
  else if(a==='savefood'){const n=S.nf;if(!n.n.trim()||!(parseFloat(n.k)>=0)||n.k===''){toast('כתוב שם והזן קלוריות ל-100 גרם');return}FOODS.push([n.n.trim(),+n.k,+n.p||0,+n.c||0,+n.f||0,'',0]);S.mi.fid=String(FOODS.length-1);S.mi.g=S.mi.g||100;if(n.back==='alt')altSheet();else{fillFromFood(S.mi);itemSheet()}toast('המזון נוסף למאגר')}
  else if(a==='foodback'){if(S.nf.back==='alt')altSheet();else itemSheet()}
  else if(a==='cdsum'||a==='bcimg'){e.stopImmediatePropagation();const c=a==='bcimg'?CL.find(x=>x.id===v):curC();if(a==='cdsum'&&window.__AVIVFIT_API__&&window.__AVIVFIT_API__.clientWeeklySummary){window.__AVIVFIT_API__.clientWeeklySummary(c);return}closeSheet();sumSheet(c)}
  else if(a==='bcopen'){bcSheet()}
  else if(a==='bcvar'){const t=$('#bc-t'),i=t.selectionStart??t.value.length;t.value=t.value.slice(0,i)+'{'+v+'}'+t.value.slice(t.selectionEnd??i);S.settings.tpl=t.value;t.focus();refreshBc()}
  else if(a==='bcone'){S.bc.sent[v]=true;setTimeout(bcSheet,400)}
  else if(a==='bcnext'){const c=activeCl().find(x=>c0ok(x));if(!c)return;S.bc.sent[c.id]=true;window.open(waLink(c),'_blank','noopener');bcSheet()}
  else if(a==='imgdl'){if(!S.sumCv)return;S.sumCv.toBlob(bl=>saveFile(bl,'weekly-summary.png'))}
  else if(a==='imgshare'){if(!S.sumCv)return;S.sumCv.toBlob(bl=>{const f=new File([bl],'weekly-summary.png',{type:'image/png'});if(navigator.canShare&&navigator.canShare({files:[f]}))navigator.share({files:[f]}).catch(()=>{});else{saveFile(bl,'weekly-summary.png')}})}
},true);
async function saveFile(bl,name){try{const d=window.claude&&await claude.use('downloads');if(d){await d.save({filename:name,data:bl});toast('התמונה נשמרה');return}}catch(err){if(err&&err.code==='declined')return}
  const l=document.createElement('a');l.href=URL.createObjectURL(bl);l.download=name;l.click()}
const c0ok=c=>c.phone&&!S.bc.sent[c.id];
document.addEventListener('input',e=>{const t=e.target;if(t.dataset.nf)S.nf[t.dataset.nf]=t.value;else if(t.dataset.bc){S.settings.tpl=t.value;refreshBc()}});

document.addEventListener('change',e=>{const t=e.target;if(t&&t.dataset&&t.dataset.a==='bcsel'){S.bcSel=S.bcSel||{};S.bcSel[t.dataset.v]=!!t.checked;const list=$('#cllist');if(list)list.innerHTML=clListHTML(clRows());return}if(t&&t.dataset&&t.dataset.bizpref){S.settings.bizPrefs=S.settings.bizPrefs||{};const k=t.dataset.bizpref;if(k==='min_logged_days'){S.settings.bizPrefs.min_logged_days=+t.value||4;S.settings.minLoggedDays=S.settings.bizPrefs.min_logged_days}else{S.settings.bizPrefs[k]=!!t.checked}toast('העדפה נשמרה');return}if(t.id!=='ef-media')return;const f=t.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{S.exm={src:r.result,type:f.type.startsWith('video')?'video':'image'};toast('הקובץ נבחר. לחץ שמירה')};r.readAsDataURL(f)});

/* ---------- v6: daily log (+), meal text parser, library import ---------- */
const NUMW={'חצי':.5,'רבע':.25,'אחד':1,'אחת':1,'שני':2,'שתי':2,'שניים':2,'שתיים':2,'שלוש':3,'שלושה':3,'ארבע':4,'ארבעה':4,'חמש':5,'חמישה':5};
const STOPW=new Set(['גרם','גרמים','גר׳','של','עם','כוס','כוסות','כף','כפות','כפית','כפיות','פרוסה','פרוסות','פרוסת','יחידה','יחידות','מנה','קצת','בערך','אכלתי','לפני','אחרי']);
const UNITG={'כוס':150,'כף':15,'כפית':5,'פרוסה':30};
const UNITN={'כוס':'כוס','כוסות':'כוס','כף':'כף','כפות':'כף','כפית':'כפית','כפיות':'כפית','פרוסה':'פרוסה','פרוסות':'פרוסה','פרוסת':'פרוסה'};
const stem=w=>w.replace(/^ו(?=\S{3})/,'').replace(/(ים|ות|יות)$/,'').replace(/ה$/,'');
function parseMealText(t){
  const segs=t.split(/[,\n+;]+|\s(?=ו\S)/).map(s=>s.trim()).filter(Boolean),items=[],miss=[];
  segs.forEach(seg=>{
    const s=seg.replace(/^ו(?=\S)/,''),m=s.match(/(\d+(?:[.,]\d+)?)\s*(גרם|גרמים|גר׳)?/);let qty=1,grams=null;
    if(m){qty=parseFloat(m[1].replace(',','.'));if(m[2])grams=qty}
    const words=s.replace(/[\d.,]+/g,' ').split(/\s+/).filter(Boolean);
    if(!m)for(const w of words)if(NUMW[w]!==undefined){qty=NUMW[w];break}
    const uw=words.find(w=>UNITN[w]),un=uw?UNITN[uw]:null;
    const keys=words.filter(w=>!STOPW.has(w)&&NUMW[w]===undefined).map(stem).filter(w=>w.length>=2);
    let best=-1,bs=0;
    FOODS.forEach((f,i)=>{let sc=0;keys.forEach(k=>{if(f[0].includes(k))sc+=k.length});if(sc>bs||(sc===bs&&sc>0&&FOODS[best]&&f[0].length<FOODS[best][0].length)){bs=sc;best=i}});
    if(best<0||bs<2){miss.push(seg);return}
    const f=FOODS[best];let g,guess=false;
    if(grams)g=grams;
    else if(un&&f[5]===un)g=qty*f[6];
    else if(un)g=qty*UNITG[un];
    else if(f[5])g=qty*f[6];
    else{g=qty*100;guess=true}
    g=Math.round(g);items.push({fid:best,g,guess});
  });
  return{items,miss}}
const lgItem=o=>{const f=FOODS[o.fid],x=foodM(f,o.g);return{n:`${f[0]} ${o.g} גרם`,...x}};
S.lg=null;
function logMenu(){const opt=(a,t,ic,bg)=>`<button class="lgopt" data-a="${a}"><span class="lgic" style="background:${bg}">${ic}</span><b>${t}</b></button>`;
  sheet(`<h3>הוספה ליומן</h3>${opt('lgtext','הוספת ארוחה באמצעות טקסט','💬','#e8dfae')}${opt('lgphoto','הוספת ארוחה באמצעות תמונה','📷','#d8cdf2')}${opt('lgweigh','הוספת שקילה חדשה','⚖️','#c9e3b8')}${opt('lgmeas','הוספת מדידה חדשה','📏','#f0c4c4')}${opt('lgbody','הוספת תמונת גוף','🖼️','#bcdcf0')}`)}
function lgSheet(){const L=S.lg,tot=sumItems(L.items.map(lgItem));
  sheet(`<h3>הוספת ארוחה ${L.mode==='text'?'בטקסט':'בתמונה'}</h3>
  <div class="note">הדגמה: הטקסט מותאם למאגר המזונות של האפליקציה. בגרסה האמיתית AI יזהה גם ארוחות מורכבות וצילומים. אפשר לתקן כל כמות.</div>
  <div class="field"><label for="lg-m">לאיזו ארוחה</label><select id="lg-m" data-lg="mi"><option value="-1" ${L.mi==-1?'selected':''}>ארוחה חופשית</option>${MEALS.map((m,i)=>`<option value="${i}" ${L.mi==i?'selected':''}>${esc(m.n)} · ${esc(m.t)}</option>`).join('')}</select></div>
  ${L.mode==='text'?`<div class="field"><label for="lg-t">מה אכלת</label><textarea id="lg-t" data-lg="text" class="search" style="min-height:90px" placeholder="למשל: 2 ביצים, פרוסת לחם מלא, 150 גרם קוטג׳">${esc(L.text||'')}</textarea></div><button class="btn soft" data-a="lgcalc">חשב</button>`:
  `<div class="field"><label for="lg-f">תמונת הארוחה</label><input type="file" id="lg-f" accept="image/*" class="search"></div>${L.img?`<img class="pimg" src="${L.img}" alt="">`:''}${L.img?'<div class="small muted">בגרסה האמיתית AI יזהה את המרכיבים מהתמונה. כאן הוסף את המרכיבים ידנית.</div>':''}`}
  ${L.miss&&L.miss.length?`<div class="pill warn" style="align-self:flex-start">לא זוהה: ${esc(L.miss.join(', '))}</div>`:''}
  ${L.items.map((o,i)=>`<div class="item"><div class="nm"><div>${esc(FOODS[o.fid][0])}${o.guess?' <span class="small muted">(הערכה)</span>':''}</div><div class="small muted num">${fmt(lgItem(o).k)} קק״ל · ח ${lgItem(o).p} · פ ${lgItem(o).c} · ש ${lgItem(o).f}</div></div><input data-lgg="${i}" inputmode="numeric" dir="ltr" value="${o.g}" aria-label="גרם" style="width:72px;min-height:40px;text-align:center"><button class="mini" data-a="lgdel" data-v="${i}" aria-label="הסרה">✕</button></div>`).join('')}
  <div class="row"><div class="field" style="flex:1"><label for="lg-food">הוספת מזון ידנית</label><input id="lg-food" list="foodlist2" data-lg="food" placeholder="חיפוש במאגר"><datalist id="foodlist2">${FOODS.map(x=>`<option value="${esc(x[0])}">`).join('')}</datalist></div><div class="field" style="width:84px"><label for="lg-g">גרם</label><input id="lg-g" inputmode="numeric" dir="ltr" value="100"></div><button class="btn sm soft" data-a="lgadd" style="align-self:flex-end">הוסף</button></div>
  ${L.items.length?`<div class="note"><b class="num">${fmt(tot.k)}</b> קק״ל · חלבון ${gUnit(tot.p)} · פחמימה ${gUnit(tot.c)} · שומן ${gUnit(tot.f)}</div><button class="btn" data-a="lgsave">הוספה ליומן</button>`:''}
  <button class="btn ghost" data-a="closesheet">ביטול</button>`)}
function wgSheet(){sheet(`<h3>שקילה חדשה</h3><div class="field"><label for="wg-v">משקל (ק״ג)</label><input id="wg-v" inputmode="decimal" dir="ltr" placeholder="${r1(PROG.weight.vals.at(-1))}"></div><div class="field"><label for="wg-bf">שומן גוף % <span class="muted">(אופציונלי)</span></label><input id="wg-bf" inputmode="decimal" dir="ltr" placeholder="18.5"></div><button class="btn" data-a="wgsave">שמירה</button><button class="btn ghost" data-a="closesheet">ביטול</button>`)}
function msSheet(){const ks=[...GIRTH_PREFERRED,...Object.keys(PROG.girth.measures).filter(k=>!GIRTH_PREFERRED.includes(k))];sheet(`<h3>מדידה חדשה</h3><div class="field"><label for="ms-k">איזור</label><select id="ms-k">${ks.map(k=>`<option>${esc(k)}</option>`).join('')}</select></div><div class="field"><label for="ms-v">היקף (ס״מ)</label><input id="ms-v" inputmode="decimal" dir="ltr"></div><button class="btn" data-a="mssave">שמירה</button><button class="btn ghost" data-a="closesheet">ביטול</button>`)}
const FABSVG='<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const fab=document.createElement('button');fab.id='fab';fab.className='fab';fab.dataset.a='logmenu';fab.setAttribute('aria-label','הוספה ליומן');fab.innerHTML=FABSVG;$('#app').appendChild(fab);
function fabSync(){
  const on=S.role==='client'&&!S.join&&!S.detail&&!S.run&&['home','nut','prog'].includes(S.tab);
  fab.style.display=on?'grid':'none';
  fab.hidden=!on;
  const app=$('#app'),main=$('#main');
  if(app)app.classList.toggle('has-fab',on);
  if(main)main.classList.toggle('has-fab',on);
}
{const _r=render;render=function(k){_r(k);fabSync()}}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b||b.tagName==='SELECT'||b.tagName==='INPUT')return;const a=b.dataset.a,v=b.dataset.v;
  if(a==='logmenu')logMenu();
  else if(a==='lgtext'){S.lg={mode:'text',mi:-1,text:'',items:[],miss:[],img:null};lgSheet()}
  else if(a==='lgphoto'){S.lg={mode:'photo',mi:-1,text:'',items:[],miss:[],img:null};lgSheet()}
  else if(a==='lgcalc'){const r=parseMealText(S.lg.text||'');S.lg.items=S.lg.items.concat(r.items);S.lg.miss=r.miss;S.lg.text='';lgSheet();if(!r.items.length&&!r.miss.length)toast('כתוב מה אכלת')}
  else if(a==='lgadd'){const ix=FOODS.findIndex(f=>f[0]===($('#lg-food').value||'').trim()),g=parseFloat($('#lg-g').value);if(ix<0||!(g>0)){toast('בחר מזון מהרשימה והזן גרם');return}S.lg.items.push({fid:ix,g:Math.round(g)});lgSheet()}
  else if(a==='lgdel'){S.lg.items.splice(+v,1);lgSheet()}
  else if(a==='lgsave'){const L=S.lg,its=L.items.map(lgItem).map(i=>({...i,eaten:true}));
    if(L.mi>=0)MEALS[L.mi].items.push(...its);else EXTRA.push(...its);
    const t=sumItems(its);notify('meal',`תיעד ${its.length} פריטים · ${fmt(t.k)} קק״ל${L.mi>=0?' ב'+MEALS[L.mi].n:''}`);
    const tot=eatenTot();if(!S.excNotified&&tot.k>TARGET.k){S.excNotified=true;notify('alert',`חרג מיעד הקלוריות היומי ב-${fmt(tot.k-TARGET.k)} קלוריות`)}
    S.lg=null;closeSheet();toast('נוסף ליומן. המאמן קיבל התראה');render(true)}
  else if(a==='lgweigh')wgSheet();
  else if(a==='wgsave'){const x=parseFloat(($('#wg-v').value||'').replace(',','.'));if(!(x>20&&x<400)){toast('הזן משקל תקין');return}PROG.weight.vals.push(x);PROG.weight.labs.push('היום');const bf=parseFloat(($('#wg-bf')?.value||'').replace(',','.'));if(bf>0&&bf<70){S.bfVals=S.bfVals||[];S.bfLabs=S.bfLabs||[];S.bfVals.push(bf);S.bfLabs.push('היום')}notify('weight',`עדכן משקל: ${x} ק״ג`);closeSheet();toast('השקילה נשמרה');render(true)}
  else if(a==='lgmeas')msSheet();
  else if(a==='mssave'){const k=$('#ms-k').value,x=parseFloat(($('#ms-v').value||'').replace(',','.'));if(!(x>0&&x<300)){toast('הזן מידה תקינה');return}PROG.girth.measures[k]=PROG.girth.measures[k]||[];PROG.girth.measures[k].push(x);PROG.girth.labs.push('היום');PROG.girth.cur=k;notify('weight',`עדכן היקף ${k}: ${x} ס״מ`);closeSheet();toast('המדידה נשמרה');render(true)}
  else if(a==='lgbody'){closeSheet();pickImage(u=>{CL[0].photos.unshift({d:'08/12',u});notify('ok','העלה תמונת גוף');toast('התמונה נשלחה למאמן');render(true)})}
  else if(a==='libimp')libImpSheet();
  else if(a==='liimport')libImport();
});
document.addEventListener('input',e=>{const t=e.target;if(t.dataset.lg==='text')S.lg.text=t.value;else if(t.dataset.lgg!==undefined){const o=S.lg.items[+t.dataset.lgg],g=parseFloat(t.value);if(o&&g>0){o.g=Math.round(g);o.guess=false}}});
document.addEventListener('change',e=>{const t=e.target;
  if(t.dataset.lg==='mi'){S.lg.mi=+t.value}
  else if(t.dataset.lgg!==undefined){lgSheet()}
  else if(t.id==='lg-f'){const f=t.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const k=Math.min(1,700/Math.max(im.width,im.height)),cv=document.createElement('canvas');cv.width=im.width*k;cv.height=im.height*k;cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);S.lg.img=cv.toDataURL('image/jpeg',.8);lgSheet()};im.src=r.result};r.readAsDataURL(f)}});
/* library import (RepDB / free-exercise-db formats) */
const MAPM=[[/chest|pec/i,'חזה'],[/lat|back|trap|rhomb/i,'גב'],[/shoulder|delt/i,'כתפיים'],[/bicep|brachialis/i,'יד קדמית'],[/tricep/i,'יד אחורית'],[/glute/i,'ישבן'],[/calf|calves|soleus|gastroc/i,'שוקיים'],[/quad|hamstring|thigh|leg|adductor|abductor/i,'רגליים'],[/abs|abdom|core|oblique|waist/i,'בטן']];
const MAPE=[[/barbell|ez.?bar|smith/i,'מוט'],[/dumbbell|kettlebell/i,'משקולות'],[/cable|band/i,'כבל'],[/machine|lever|sled|plate loaded|selector/i,'מכונה'],[/body|none|weight/i,'משקל גוף']];
const pick=(map,txt,def)=>{for(const[r,l]of map)if(r.test(txt))return l;return def};
function libImpSheet(){sheet(`<h3>ייבוא ספרייה חינמית</h3><div class="small muted">הורד במחשב את מאגר RepDB החינמי (701 תרגילים, ‎exercise-dataset.com‎), פתח את הזיפ, ובחר כאן את קובץ ‎exercises.json‎ ואת תיקיית התמונות. גם מאגר free-exercise-db נתמך באותו אופן.</div><div class="field"><label for="li-j">קובץ exercises.json</label><input type="file" id="li-j" accept=".json,application/json" class="search"></div><div class="field"><label for="li-i">תיקיית תמונות</label><input type="file" id="li-i" accept="image/*" multiple webkitdirectory class="search"></div><div class="note">הנתונים נשארים עד סגירת הדף. השמות והוראות הביצוע באנגלית, וניתן לערוך כל תרגיל. נדרש קרדיט: Exercise data by RepDB (repdb.co), והוא יוצג במאגר.</div><button class="btn" data-a="liimport">ייבוא</button><button class="btn ghost" data-a="closesheet">ביטול</button>`)}
async function libImport(){const jf=$('#li-j').files[0],imgs=[...$('#li-i').files];if(!jf||!imgs.length){toast('בחר קובץ JSON ותיקיית תמונות');return}
  let data;try{data=JSON.parse(await jf.text())}catch(e){toast('קובץ ה-JSON לא תקין');return}
  const arr=Array.isArray(data)?data:(data.exercises||[]),rel=f=>f.webkitRelativePath||f.name,byBase=new Map();imgs.forEach(f=>byBase.set(f.name,f));
  const find=p=>{if(!p)return null;const q=String(p).replace(/^\.?\//,'');return imgs.find(f=>rel(f).endsWith('/'+q)||rel(f)===q)||byBase.get(q.split('/').pop())||null};
  let n=0;
  arr.forEach((ex,ix)=>{let im=ex.images;let ps=[];
    if(im&&!Array.isArray(im)){const g=im.flat||im[Object.keys(im)[0]]||{};ps=[g.start||g.main,g.peak||g.end]}else if(Array.isArray(im))ps=[im[0],im[1]];
    const a=find(ps[0]);if(!a)return;const b=find(ps[1])||a,id='r'+(ex.id!==undefined?ex.id:ix);
    const name=ex.name_he||ex.name_en||ex.name||id,mtxt=[ex.body_part,ex.primary_muscles,ex.primaryMuscles,ex.target,ex.name_en||ex.name].flat().filter(Boolean).join(' '),etxt=[ex.equipment].flat().filter(Boolean).join(' ');
    let how=ex.instructions_en||ex.instructions||[];if(typeof how==='string')how=how.split(/\n|(?<=\.)\s+/).map(s=>s.trim()).filter(Boolean);
    const bw=ex.is_bodyweight||/body only|bodyweight|body weight|none/i.test(etxt),eq=pick(MAPE,etxt,'משקל גוף'),m=pick(MAPM,mtxt,'בטן');
    const rec={id,n:name,en:ex.name_en||ex.name||'',m,eq,an:'m:'+id,w:bw?0:20,sets:3,reps:'10-12',rest:60,how,...(bw?{bw:1}:{})};rec.hist=bw?BWHIST(rec.reps):WHIST(rec.w);
    const ui=LIB.ex.findIndex(e=>e.id===id);if(ui>=0)LIB.ex[ui]=rec;else LIB.ex.push(rec);
    MEDIA['m:'+id]=a===b?{type:'image',src:URL.createObjectURL(a)}:{type:'flip',srcs:[URL.createObjectURL(a),URL.createObjectURL(b)]};n++});
  if(!n){toast('לא נמצאו תמונות שתואמות לתרגילים בקובץ');return}
  S.credit=true;closeSheet();toast(`יובאו ${n} תרגילים`);render(true)}
{const _l=libView;libView=function(){return _l().replace('<button class="btn" data-a="newex">תרגיל חדש</button>','<div class="row" style="gap:8px"><button class="btn soft" data-a="libimp">ייבוא ספרייה</button><button class="btn" data-a="newex">תרגיל חדש</button></div>')+(S.credit?'<div class="small muted" style="margin-top:6px">Exercise data by RepDB (repdb.co)</div>':'')}}


document.addEventListener('change',e=>{const t=e.target;if(t.id==='cmp-a'){S.cmpA=+t.value;photoCmpSheet()}else if(t.id==='cmp-b'){S.cmpB=+t.value;photoCmpSheet()}});
window.__AVIVFIT__ = {
  get S(){ return S; },
  get MEALS(){ return MEALS; },
  get EXTRA(){ return EXTRA; },
  get PROG(){ return PROG; },
  get CL(){ return CL; },
  get LIB(){ return LIB; },
  get FOODS(){ return FOODS; },
  set FOODS(v){ FOODS.length=0; (v||[]).forEach(x=>FOODS.push(x)); },
  get TARGET(){ return TARGET; },
  refreshTargets,
  setTargets(t){ Object.assign(TARGET,t||{}); },
  render,
  toast,
  notify,
  makeInst,
  EXO: typeof EXO==="function"?EXO:null,
  sumItems,
  eatenTot,
  live,
  closeSheet: typeof closeSheet==="function"?closeSheet:null,
  sheet: typeof sheet==="function"?sheet:null,
  bcSheet: typeof bcSheet==="function"?bcSheet:null,
  photoCmpSheet: typeof photoCmpSheet==="function"?photoCmpSheet:null,
  showBanner(msg,retry){
    let b=document.getElementById('aviv-banner');
    if(!b){b=document.createElement('div');b.id='aviv-banner';b.className='aviv-banner';$('#app').prepend(b)}
    b.innerHTML=`<span>${msg}</span>`+(retry?`<button type="button" class="btn sm soft" data-a="retryhydrate">נסה שוב</button>`:'');
    b.hidden=!msg;
  },
  showSkeleton(on){
    let sk=document.getElementById('aviv-skel');
    if(on){
      if(!sk){sk=document.createElement('div');sk.id='aviv-skel';sk.className='aviv-skel';sk.setAttribute('aria-live','polite');sk.innerHTML='<div class="sk-card"></div><div class="sk-card"></div><div class="sk-card"></div><p class="muted small" style="text-align:center">טוען…</p>';$('#main').prepend(sk)}
    } else if(sk) sk.remove();
  },
};
// boot deferred to main.ts
