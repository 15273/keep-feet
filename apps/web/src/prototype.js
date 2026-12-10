
/* ---------- helpers ---------- */
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const fmt=n=>Math.round(n).toLocaleString('he-IL');
const r1=n=>Math.round(n*10)/10;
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
const EQUIP=['מוט','משקולות','כבל','מכונה','משקל גוף'];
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
  run:null,justDone:null,flash:null,restLeft:0,detail:null,q:'',mf:'הכל',te:null,
  notifs:[],cd:null,cq:'',cf:'הכל',ps:null,pr:null,sl:null,att:{},orders:[],excNotified:false,sold:{p1:14,p2:9,p3:21,p4:6}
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
  return{txt:m.limit?`${weekUsed()} / ${m.limit} שיעורים השבוע`:`${weekUsed()} שיעורים השבוע · ללא הגבלה`,frac:m.limit?weekUsed()/m.limit:0,sub:`בתוקף עד ${m.until}`}}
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
let TARGET=sumItems(MEALS.flatMap(m=>(m.items||[]).map(i=>i&&i.alts?i.alts[0]:i)).filter(Boolean));
function refreshTargets(){TARGET=sumItems(MEALS.flatMap(m=>(m.items||[]).map(i=>i&&i.alts?i.alts[0]:i)).filter(Boolean));}
const eatenTot=()=>sumItems([...MEALS.flatMap(m=>(m.items||[]).filter(i=>i&&i.eaten)),...EXTRA]);

/* progress */
const PROG={
 weight:{label:'משקל',unit:'ק״ג',vals:[86.8,86.1,85.6,85.0,84.4,83.9,83.4,83.0,82.7,82.5],labs:['מרץ','אפר׳','מאי','יוני','יולי','אוג׳','ספט׳','אוק׳','נוב׳','דצמ׳']},
 steps:{label:'צעדים',unit:'',vals:[8800,5400,4800,3700,1900,7200,7013],labs:['1','2','3','4','5','6','7'],goal:10000,hint:'בדצמבר. בגרסה המותקנת הצעדים יתעדכנו אוטומטית מ-Apple Health או Health Connect.'},
 water:{label:'מים',unit:'ליטר',vals:[2.1,1.8,2.4,1.5,2.0,2.6,1.9],labs:['2','3','4','5','6','7','8'],goal:2.5},
 girth:{label:'היקפים',unit:'ס״מ',measures:{'טבור':[86,87.5,87.4,88.6,90.1,88.6,86.4],'ירך':[58,58.5,58.2,59,59.4,59,58.6],'זרוע':[34,34.2,34.1,34.8,35,35.2,35.4]},labs:['מרץ','אפר׳','מאי','פבר׳','אפר׳','מאי','נוב׳'],cur:'טבור'}
};

/* ---------- ui bits ---------- */
function toast(msg){const o=$('.toast');if(o)o.remove();const t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.textContent=msg;$('#app').appendChild(t);setTimeout(()=>t.remove(),2600)}
function sheet(html){const ae=document.activeElement;if(ae&&ae!==document.body&&$('#ov')&&$('#ov').contains(ae))ae.blur();const old=$('.sheet'),sc=old?old.scrollTop:0;closeSheet();const o=document.createElement('div');o.className='ov';o.id='ov';o.innerHTML=`<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;o.addEventListener('click',e=>{if(e.target===o)closeSheet()});$('#app').appendChild(o);o.firstChild.scrollTop=sc;mountAll(o)}
function closeSheet(){const o=$('#ov');if(o&&o.parentNode)o.parentNode.removeChild(o)}
const seg=(opts,cur,act)=>`<div class="seg" role="group">${opts.map(([k,l])=>`<button data-a="${act}" data-v="${k}" aria-pressed="${String(k)===String(cur)}">${l}</button>`).join('')}</div>`;
const ring=(frac,size,label,sub)=>{const R=size/2-8,C=2*Math.PI*R,f=Math.max(0,Math.min(1,frac));return `<div style="position:relative;width:${size}px;height:${size}px;flex:none"><svg width="${size}" height="${size}" style="transform:rotate(-90deg)" aria-hidden="true"><circle cx="${size/2}" cy="${size/2}" r="${R}" fill="none" stroke="var(--surface2)" stroke-width="9"/><circle cx="${size/2}" cy="${size/2}" r="${R}" fill="none" stroke="var(--accent)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C*(1-f)}"/></svg><div style="position:absolute;inset:0;display:grid;place-content:center;text-align:center"><div class="big" style="font-size:${size>110?26:20}px">${label}</div><div class="small muted">${sub}</div></div></div>`};
const macroBar=(n,v,t,u)=>`<div><div class="row between small"><span>${n}</span><span class="num muted">${fmt(v)} / ${fmt(t)}${u}</span></div><div class="bar"><i style="width:${Math.min(100,t?v/t*100:0)}%"></i></div></div>`;
const MEDIA={};
const mediaEl=(m,cls)=>m.type==='video'?`<video class="anim mediael ${cls}" src="${esc(m.src)}" autoplay loop muted playsinline></video>`:m.type==='flip'?`<div class="anim mediael flipbox ${cls}"><img src="${esc(m.srcs[0])}" alt=""><img class="b" src="${esc(m.srcs[1])}" alt=""></div>`:`<img class="anim mediael ${cls}" src="${esc(m.src)}" alt="">`;
const anim=(key,cls='')=>MEDIA[key]?mediaEl(MEDIA[key],cls):`<svg class="anim ${cls}" data-anim="${key}" viewBox="0 0 200 150"></svg>`;

function chart(vals,labs,o={}){
  const W=340,H=170,L=38,R=12,T=16,B=24;
  let lo=Math.min(...vals,o.goal??Infinity),hi=Math.max(...vals,o.goal??-Infinity);
  const pad=(hi-lo)*.14||1;lo-=pad;hi+=pad;
  const X=i=>L+(vals.length===1?(W-L-R)/2:i*(W-L-R)/(vals.length-1)),Y=v=>T+(hi-v)*(H-T-B)/(hi-lo),dec=hi-lo<10?1:0;
  let g='';for(let i=0;i<4;i++){const v=lo+(hi-lo)*i/3,y=Y(v);g+=`<line class="grid" x1="${L}" x2="${W-R}" y1="${y}" y2="${y}"/><text x="${L-5}" y="${y+3}" text-anchor="end">${dec?r1(v):fmt(v)}</text>`}
  const pts=vals.map((v,i)=>[X(i),Y(v)]);
  let line='M'+pts[0][0].toFixed(1)+' '+pts[0][1].toFixed(1);
  for(let i=0;i<pts.length-1;i++){const p0=pts[i-1]||pts[i],p1=pts[i],p2=pts[i+1],p3=pts[i+2]||p2;
    const c1=[p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6],c2=[p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6];
    line+=`C${c1[0].toFixed(1)} ${Math.max(T,Math.min(H-B,c1[1])).toFixed(1)} ${c2[0].toFixed(1)} ${Math.max(T,Math.min(H-B,c2[1])).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`}
  const area=line+`L${pts.at(-1)[0]} ${H-B}L${pts[0][0]} ${H-B}Z`;
  const gl=o.goal!=null?`<line class="gl" x1="${L}" x2="${W-R}" y1="${Y(o.goal)}" y2="${Y(o.goal)}"/><text x="${W-R}" y="${Y(o.goal)-4}" text-anchor="end" style="fill:var(--good)">יעד ${fmt(o.goal)}</text>`:'';
  const xl=labs.map((l,i)=>(vals.length<=8||i%2===0||i===vals.length-1)?`<text x="${X(i)}" y="${H-7}" text-anchor="middle">${esc(l)}</text>`:'').join('');
  const last=pts.at(-1),lv=vals.at(-1);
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
  const mine=[...S.booked].map(k=>{const i=k.lastIndexOf('-');return [k.slice(0,i),k.slice(i+1)]}).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))||a[1].localeCompare(b[1]));
  const nxt=Array.isArray(lh.nextClass)?lh.nextClass:mine[0];
  const nxtLabel=nxt?(String(nxt[0]).includes('-')?(()=>{const d=new Date(nxt[0]+'T12:00:00');return 'יום '+DAYN[d.getDay()]+', '+d.getDate()+'/'+(d.getMonth()+1)+' · '+nxt[1]})():('יום '+DAYN[+nxt[0]-6]+', '+nxt[0]+'/12 · '+nxt[1])):"";
  const nxtMeta=lh.nextClassMeta||'פונקציונלי / כוח · אביב חכמון';
  const memExpired=!!mem.expired||mstat(CL[0]).k==='bad';
  return `${heroHTML()}
  <section class="card"><div class="row between"><div style="min-width:0"><div class="small muted">האימון הבא</div>${nw?`<h2 style="margin:2px 0 0">${esc(nw.name)}</h2><div class="small muted">${(nw.exs&&nw.exs.length)||nw.exCount||0} תרגילים · כ-${nw.estMin||estMin(nw)} דקות · ${esc(nw.day||'')}</div>`:`<h2 style="margin:2px 0 0">כל האימונים השבוע בוצעו</h2>`}</div><button class="btn" data-a="tab" data-v="work">${nw?(nw.status==='active'?'המשך':'התחל'):'לתוכנית'}</button></div></section>
  <div class="grid2">
    <section class="card"><div class="small muted">אימונים השבוע</div><div class="big" style="margin:6px 0">${weekDone}<span class="muted" style="font-size:16px">/${weekPlan||n||1}</span></div><div class="bar good"><i style="width:${(weekPlan?weekDone/weekPlan:0)*100}%"></i></div></section>
    <section class="card"><div class="small muted">צעדים אתמול</div><div class="big" style="margin:6px 0">${fmt(stepsY)}</div><div class="bar"><i style="width:${Math.min(100,stepsY/100)}%"></i></div></section>
  </div>
  <section class="card"><h2>קלוריות להיום</h2><div class="row" style="gap:16px">${ring(T.k?left/T.k:0,112,fmt(left),'נותרו')}<div style="flex:1;display:flex;flex-direction:column;gap:9px">${macroBar('חלבון',e.p,T.p,'g')}${macroBar('פחמימות',e.c,T.c,'g')}${macroBar('שומן',e.f,T.f,'g')}</div></div></section>
  <section class="card"><div class="row between"><div><div class="small muted">השיעור הקרוב</div>${nxt?`<h2 style="margin:2px 0 0"><span class="num">${esc(nxtLabel)}</span></h2><div class="small muted">${esc(nxtMeta)}</div>`:`<h2 style="margin:2px 0 0">אין שיעור קרוב</h2>`}</div><button class="btn ${nxt?'ghost':''}" data-a="tab" data-v="sched">${nxt?'ליומן':'הזמן שיעור'}</button></div></section>
  <section class="card" style="${memExpired?'border:2px solid var(--bad)':''}"><div class="row between"><h2 style="margin:0">${esc(mem.plan)}</h2>${memPill()}</div><div class="small muted" style="margin:6px 0 8px">בתוקף עד ${mem.until}</div><div class="row between small"><span>${mem.kind==='card'?'כניסות':'שיעורים השבוע'}</span><span class="num">${mem.kind==='card'?mem.entries+' נותרו':weekUsed()+' / '+(mem.limit||'∞')}</span></div><div class="bar" style="margin:6px 0 10px"><i style="width:${memLine().frac*100}%"></i></div><button class="lnk" data-a="tab" data-v="sched" data-s="member">לניהול המנוי</button></section>
  ${S.health.done?'':`<section class="card" style="border-color:var(--warn)"><div class="row between"><div><h2 style="margin:0">הצהרת בריאות</h2><div class="small muted">נדרשת לפני האימון הראשון</div></div><button class="btn sm" data-a="health">למילוי</button></div></section>`}
  <p class="small muted" style="text-align:center;margin:4px 0">AVIVFIT · נתונים מהשרת. הזמנות בחנות נרשמות ללא חיוב באפליקציה.</p>`;
}

function apiDayKey(iso){return iso} // YYYY-MM-DD when using live schedule
function schedView(){
  const sub=S.sub.sched,m=S.member,ml=memLine();
  let h=seg([['classes','שיעורים'],['member','המנוי שלי'],['shop','חנות']],sub,'sub-sched');
  if(sub==='classes'){
    if(S.apiSchedule&&S.apiSchedule.days&&S.apiSchedule.days.length){
      const days=S.apiSchedule.days;
      if(!days.includes(S.day))S.day=days[0];
      h+=`<div class="week">${days.map(iso=>{const d=new Date(iso+'T12:00:00');const dn=d.getDay();const dom=d.getDate();
        return `<button data-a="day" data-v="${iso}" aria-pressed="${S.day===iso}" class="${[...S.booked].some(k=>k.startsWith(iso+'-'))?'has':''}"><span>${SHORT[dn]}</span><b>${dom}</b><i class="dot"></i></button>`;}).join('')}</div>`;
      const list=(S.apiSchedule.byDate[S.day]||[]);
      const dlabel=(()=>{const d=new Date(S.day+'T12:00:00');return `יום ${DAYN[d.getDay()]}, ${d.getDate()}/${d.getMonth()+1}`})();
      h+=`<div class="row between small muted"><span>${dlabel}</span><span>${m.kind==='card'?ml.txt:weekUsed()+' מתוך '+(m.limit||'∞')+' שיעורים בשבוע'}</span></div>`;
      if(!list.length)h+=`<div class="card muted" style="text-align:center">אין שיעורים ביום זה</div>`;
      h+=list.map(s=>{
        const t=s.time,k=S.day+'-'+t,c=s.confirmed+(S.booked.has(k)&&s.myStatus!=='confirmed'?1:0),cap=s.capacity;
        const mine=S.booked.has(k)||s.myStatus==='confirmed',wl=S.waitlist.has(k)||s.myStatus==='waitlist',full=s.free<=0&&!mine;
        const btn=mine?`<button class="btn danger sm" data-a="cancel" data-v="${k}">ביטול</button>`:wl?`<button class="btn ghost sm" data-a="unwait" data-v="${k}">ברשימת המתנה</button>`:full?`<button class="btn soft sm" data-a="wait" data-v="${k}">להמתנה</button>`:`<button class="btn sm" data-a="book" data-v="${k}">הרשמה</button>`;
        return `<div class="card cls ${mine?'mine':''}"><div class="t">${t}</div><div><div style="font-weight:700">${esc(s.type)}</div><div class="small muted">${esc(s.coach)} · <span class="num">${c}/${cap}</span> ${mine?'· <span class="pill good">רשום</span>':full?'· <span class="pill bad">מלא</span>':''}</div><div class="bar" style="margin-top:6px"><i style="width:${Math.min(100,c/cap*100)}%"></i></div></div>${btn}</div>`;
      }).join('');
    }else{
    h+=`<div class="week">${[6,7,8,9,10,11,12].map(d=>`<button data-a="day" data-v="${d}" aria-pressed="${S.day===d}" class="${[...S.booked].some(k=>k.startsWith(d+'-'))?'has':''}"><span>${SHORT[d-6]}</span><b>${d}</b><i class="dot"></i></button>`).join('')}</div>`;
    const list=classesOn(S.day);
    h+=`<div class="row between small muted"><span>יום ${DAYN[S.day-6]}, ${S.day} בדצמבר</span><span>${m.kind==='card'?ml.txt:weekUsed()+' מתוך '+(m.limit||'∞')+' שיעורים בשבוע'}</span></div>`;
    if(!list.length)h+=`<div class="card muted" style="text-align:center">אין שיעורים ביום זה</div>`;
    h+=list.map(s=>{
      const t=s.time,k=classKey(S.day,t),c=count(S.day,t),cap=s.cap,mine=S.booked.has(k),wl=S.waitlist.has(k),full=c>=cap&&!mine;
      const btn=mine?`<button class="btn danger sm" data-a="cancel" data-v="${k}">ביטול</button>`:wl?`<button class="btn ghost sm" data-a="unwait" data-v="${k}">ברשימת המתנה</button>`:full?`<button class="btn soft sm" data-a="wait" data-v="${k}">להמתנה</button>`:`<button class="btn sm" data-a="book" data-v="${k}">הרשמה</button>`;
      return `<div class="card cls ${mine?'mine':''}"><div class="t">${t}</div><div><div style="font-weight:700">${esc(s.type)}</div><div class="small muted">${esc(s.coach)} · <span class="num">${c}/${cap}</span> ${mine?'· <span class="pill good">רשום</span>':full?'· <span class="pill bad">מלא</span>':''}</div><div class="bar" style="margin-top:6px"><i style="width:${c/cap*100}%"></i></div></div>${btn}</div>`}).join('');
    }
  }else if(sub==='member'){
    h+=`<section class="card"><div class="row between"><h2 style="margin:0">${esc(m.plan)}</h2>${memPill()}</div><div class="tiles" style="margin-top:12px"><div class="tile"><b>${m.kind==='card'?m.entries:weekUsed()+'/'+(m.limit||'∞')}</b><span>${m.kind==='card'?'כניסות נותרו':'שיעורים השבוע'}</span></div><div class="tile"><b>${m.until.slice(0,5)}</b><span>תוקף עד</span></div><div class="tile"><b>${m.perDay||1}</b><span>שיעורים ביום</span></div></div><button class="btn ghost full" style="margin-top:12px" data-a="sub-sched" data-v="shop">חידוש או שדרוג</button></section>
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
    <section class="card"><h2>מה בוצע</h2>${w.exs.map(e=>{const x=EXO(e.exId);return `<div class="item"><button class="thumb" data-a="exdetail" data-v="${x.id}" aria-label="${esc(x.n)}" style="width:64px">${anim(x.an)}</button><div class="nm"><div>${esc(x.n)}</div><div class="small muted num">${e.rows.filter(r=>r.done).map(r=>r.w+'×'+r.r).join(' · ')||'לא בוצע'}</div></div></div>`}).join('')}</section>
    <button class="btn ghost full" data-a="redo" data-v="${w.id}">בצע שוב</button>`;
  }
  let h=`<div class="runbar">${back}<h2>${esc(w.name)}</h2>${w.status==='active'?'<button class="btn green sm" data-a="finish">סיים אימון</button>':'<button class="btn green sm" data-a="start">התחל אימון</button>'}</div>
  <section class="card"><div class="row between"><div class="row" style="gap:10px"><span class="big" id="elapsed">${w.status==='active'?rt(Math.floor((Date.now()-w.startAt)/1000)):'--:--'}</span><span class="small muted">${done}/${total} סטים</span></div><span class="small muted">${esc(w.day)}</span></div><div class="bar" style="margin-top:10px"><i style="width:${done/total*100}%"></i></div></section>`;
  h+=w.exs.map((e,ei)=>{const x=EXO(e.exId);return `<section class="card"><div class="exh"><button class="thumb" data-a="exdetail" data-v="${x.id}" aria-label="פרטי תרגיל">${anim(x.an)}</button><div style="min-width:0"><button class="lnk" style="font-size:15px;font-weight:700" data-a="exdetail" data-v="${x.id}">${esc(x.n)}</button><div class="small muted">${esc(x.m)} · ${esc(x.eq)}</div></div></div>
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
    body=`${anim(x.an)}<div><h2 style="margin:0;font-size:18px">${esc(x.n)}</h2><div class="muted num" dir="ltr" style="text-align:start">${esc(x.en)}</div><div class="small muted">${esc(x.m)} · ${esc(x.eq)}</div></div>
    <section class="card"><h2>התקדמות בתרגיל <span class="muted small" style="font-weight:400">${x.bw?(x.unit||'חזרות'):'ק״ג'}</span></h2>${chart(hist,labs,{name:x.n})}</section>
    <div class="tiles"><div class="tile"><b>${Math.max(...hist)}</b><span>שיא אישי</span></div><div class="tile"><b>${hist.at(-1)}</b><span>אחרון</span></div><div class="tile"><b>${hist.length}</b><span>אימונים</span></div></div>`;
  }else if(tab==='his'){
    body=hist.map((v,i)=>{const p=i?Math.round((v-hist[i-1])/hist[i-1]*100):null;return {v,i,p}}).reverse().map(({v,i,p})=>`<div class="card row between"><div><div class="num" style="font-size:18px;font-weight:700">${v} ${x.bw?(x.unit==='שניות'?'שנ׳':'חז׳'):'ק״ג'}</div><div class="small muted">לפני ${hist.length-1-i} שבועות</div></div>${p===null?'<span class="pill mute">התחלה</span>':`<span class="pill ${p>=0?'good':'bad'} num" dir="ltr">${p>=0?'▲':'▼'} ${Math.abs(p)}%</span>`}</div>`).join('');
  }else{
    body=`${anim(x.an)}<div><h2 style="margin:0;font-size:18px">דגשים לביצוע</h2></div><ol class="how">${x.how.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>`;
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
  let h=`<div class="nday"><span>היום</span><span class="num">${fmt(e.k)} / ${fmt(TARGET.k)} קק״ל</span></div><section class="card nsum"><div class="row" style="gap:18px">${ring(Math.max(0,left)/TARGET.k,116,fmt(Math.max(0,left)),left<0?'חריגה':'נותרו')}<div style="flex:1;display:flex;flex-direction:column;gap:10px">${macroBar('חלבון',e.p,TARGET.p,'g')}${macroBar('פחמימות',e.c,TARGET.c,'g')}${macroBar('שומן',e.f,TARGET.f,'g')}</div></div>${left<0?`<div class="pill bad" style="margin-top:12px">חרגת מהיעד ב-${fmt(-left)} קלוריות</div>`:''}</section>`;
  h+=MEALS.map((m,mi)=>{const t=sumItems(m.items),n=m.items.filter(i=>i.eaten).length,[bg,ic]=mealIc(m.t),all=n===m.items.length;
   return `<section class="card nm4"><div class="hd4"><span class="ic4" style="background:${bg}">${ic}</span><div class="tt4"><div><b>${esc(m.n)}</b><span class="tm4" style="color:var(--accent)">${esc(m.t)}</span></div><div class="sm4"><span><b class="num">${fmt(t.k)}</b> קק״ל</span><span>ח <b class="num">${r1(t.p)}</b></span><span>פ <b class="num">${r1(t.c)}</b></span><span>ש <b class="num">${r1(t.f)}</b></span></div></div></div><div class="pg4"><i style="width:${n/m.items.length*100}%"></i></div>
   ${m.items.map((i,ii)=>{const key=mi+'-'+ii,open=S.altOpen===key;return `<div class="it4"><div class="r4"><button class="ck4" data-a="eat" data-v="${key}" aria-pressed="${i.eaten}" aria-label="סמן כנאכל">${svgI('check')}</button><div class="nmx ${i.eaten?'done':''}"><div class="t">${esc(i.n)}</div><div class="mc"><span class="k">${fmt(i.k)} קק״ל</span><span class="p">חלבון ${r1(i.p)}g</span><span class="c">פחמימה ${r1(i.c)}g</span><span class="f">שומן ${r1(i.f)}g</span></div>
    ${i.alts&&i.alts.length>1?`<button class="altb" data-a="altopen" data-v="${key}" aria-expanded="${open}">${i.alts.length-1} חלופות ${open?'▴':'▾'}</button>${open?`<div class="altl">${i.alts.map((a,x)=>a.n===i.n?'':`<button class="alt4" data-a="altpick" data-v="${key}-${x}"><span>${esc(a.n)}</span><small>${fmt(a.k)} קק״ל</small></button>`).join('')}</div>`:''}`:''}</div></div></div>`}).join('')}
   <div class="ft4"><button class="btn soft" data-a="eatmeal" data-v="${mi}">${all?'בטל סימון ארוחה':'סמן ארוחה כנאכלת'}</button><button class="btn ghost" data-a="addfood" data-v="${mi}">הוספת מוצר</button></div></section>`}).join('');
  h+=`<section class="card"><div class="row between"><h2 style="margin:0">תוספות</h2><button class="btn sm soft" data-a="addfood">הוספת מוצר</button></div>${EXTRA.length?EXTRA.map(i=>`<div class="item"><div class="nm">${esc(i.n)}<div class="small muted num">${fmt(i.k)} קק״ל · חלבון ${r1(i.p)}g</div></div></div>`).join(''):'<div class="small muted" style="margin-top:6px">מה שאכלת מחוץ לתפריט יירשם כאן.</div>'}</section>`;
  return h;
}
function progView(){
  if(S.sub.prog==='photos')return photosView();
  const k=S.sub.prog,P=PROG[k],vals=k==='girth'?P.measures[P.cur]:P.vals,name=P.label;
  const cur=vals.at(-1),avg=vals.reduce((a,b)=>a+b,0)/vals.length,chg=cur-vals[0],f=v=>k==='steps'?fmt(v):r1(v);
  let h=seg([['weight','משקל'],['steps','צעדים'],['water','מים'],['girth','היקפים'],['photos','תמונות']],k,'sub-prog');
  if(k==='girth')h+=`<div class="field"><label for="meas">מדידה</label><select id="meas" data-a="meas">${Object.keys(P.measures).map(m=>`<option ${m===P.cur?'selected':''}>${m}</option>`).join('')}</select></div>`;
  h+=`<div class="tiles"><div class="tile"><b>${f(cur)}</b><span>נוכחי</span></div><div class="tile"><b>${f(avg)}</b><span>ממוצע</span></div><div class="tile"><b dir="ltr" style="color:${chg<=0?'var(--good)':'var(--warn)'}">${chg>0?'+':chg<0?'−':''}${f(Math.abs(chg))}</b><span>שינוי</span></div></div>`;
  h+=`<section class="card"><h2>${name}${k==='girth'?' · '+P.cur:''} <span class="muted small" style="font-weight:400">${P.unit}</span></h2>${chart(vals,P.labs,{goal:P.goal,name})}${P.hint?`<div class="small muted" style="margin-top:6px">${P.hint}</div>`:''}</section>`;
  h+=`<section class="card"><h2>עדכון חדש</h2><div class="row"><div class="field" style="flex:1"><label for="newval">${name} ${P.unit?'('+P.unit+')':''}</label><input id="newval" inputmode="decimal" dir="ltr" placeholder="${f(cur)}"></div><button class="btn" data-a="addval" style="align-self:flex-end">שמירה</button></div></section>`;
  return h;
}

/* ---------- coach screens ---------- */
function libListHTML(){
  const q=S.q.trim(),L=LIB.ex.filter(x=>(S.mf==='הכל'||x.m===S.mf)&&(!q||x.n.includes(q)||x.en.toLowerCase().includes(q.toLowerCase())));
  if(!L.length)return '<div class="card muted" style="text-align:center">לא נמצאו תרגילים</div>';
  return L.map(x=>`<div class="card libitem"><div class="thumb" style="width:84px">${anim(x.an)}</div><div style="min-width:0"><div style="font-weight:700">${esc(x.n)}</div><div class="small muted">${esc(x.m)} · ${esc(x.eq)} · <span class="num">${x.sets}×${x.reps}</span></div></div><button class="btn sm soft" data-a="editex" data-v="${x.id}">עריכה</button></div>`).join('');
}
function libView(){
  return `<div class="row between"><div><h2 style="margin:0;font-size:18px">מאגר תרגילים</h2><div class="small muted">${LIB.ex.length} תרגילים</div></div><button class="btn" data-a="newex">תרגיל חדש</button></div>
  <input id="q" class="search" placeholder="חיפוש תרגיל" value="${esc(S.q)}" aria-label="חיפוש תרגיל">
  <div class="chips">${['הכל',...MUSCLES].map(m=>`<button class="chip" data-a="mf" data-v="${m}" aria-pressed="${S.mf===m}">${m}</button>`).join('')}</div>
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
  const W=340,H=150,L=8,R=8,T=18,B=22,n=vals.length,mx=Math.max(...vals,o.line||0)*1.15||1,bw=(W-L-R)/n*.6,X=i=>L+(i+.5)*(W-L-R)/n,Y=v=>T+(1-v/mx)*(H-T-B);
  const b=vals.map((v,i)=>`<rect x="${(X(i)-bw/2).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1,H-B-Y(v)).toFixed(1)}" rx="5" fill="${o.color?o.color(v,i):'var(--accent)'}"/><text x="${X(i).toFixed(1)}" y="${(Y(v)-4).toFixed(1)}" text-anchor="middle">${o.f?o.f(v):fmt(v)}</text><text x="${X(i).toFixed(1)}" y="${H-7}" text-anchor="middle">${labs[i]}</text>`).join('');
  const ln=o.line?`<line class="gl" x1="${L}" x2="${W-R}" y1="${Y(o.line)}" y2="${Y(o.line)}"/>`:'';
  return `<svg class="chart" dir="ltr" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(o.name||'גרף')}">${ln}${b}</svg>`}

function clientsView(){
  const rows=CL.filter(c=>!c.invited).map(c=>({c,s:cstat(c)})),list=clRows();
  const T=[['פעילים',rows.filter(r=>r.s.active).length],['חרגו מהיעד',rows.filter(r=>r.s.overWeek).length],['לא התאמנו',rows.filter(r=>r.s.d.work.done===0).length],['מנוי לסיום',rows.filter(r=>r.s.exp).length]];
  return `<div class="row between"><div><h2 style="margin:0;font-size:18px">לקוחות</h2><div class="small muted">מעקב שבועי · 7 הימים האחרונים</div></div><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn soft" data-a="bcopen">סיכום שבועי לכל הפעילים</button><button class="btn soft" data-a="exportcsv">ייצוא CSV</button><button class="btn" data-a="newclient">לקוח חדש</button></div></div>
  <div class="tiles four">${T.map(([l,v])=>`<div class="tile"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
  <input id="cq" class="search" placeholder="חיפוש לקוח" value="${esc(S.cq)}" aria-label="חיפוש לקוח">
  <div class="chips">${['הכל','חרגו','לא התאמנו','מנוי','לא פעילים'].map(m=>`<button class="chip" data-a="cf" data-v="${m}" aria-pressed="${S.cf===m}">${m==='מנוי'?'מנוי לסיום/פג':m==='חרגו'?'חרגו מהיעד':m}</button>`).join('')}</div>
  <div class="cg" id="cllist">${clListHTML(list)}</div>`}
function clListHTML(list){
  if(!list.length)return '<div class="card muted" style="text-align:center">לא נמצאו לקוחות</div>';
  return list.map(({c,s})=>`<button class="card clc" data-a="cdopen" data-v="${c.id}"><div class="row between"><div class="row" style="gap:10px"><span class="av">${ini(c.n)}</span><div style="text-align:start"><b>${esc(c.n)}</b><div class="small muted">${esc(s.pl.n||'')}</div></div></div><div class="row" style="gap:4px;flex-wrap:wrap;justify-content:flex-end">${s.overWeek?'<span class="pill bad">חריגה</span>':''}${s.d.work.done===0?'<span class="pill warn">לא התאמן</span>':''}${s.expired?'<span class="pill bad">מנוי פג</span>':s.exp?'<span class="pill warn">מנוי לסיום</span>':''}</div></div>
   <div class="clst"><div><b class="num">${fmt(s.avgK)}</b><span>ממוצע קק״ל · יעד ${fmt(s.d.target.k)}</span></div><div><b class="num">${fmt(s.stepsAvg)}</b><span>צעדים ביום</span></div><div><b class="num">${s.d.work.done}/${s.d.work.plan}</b><span>אימונים</span></div></div></button>`).join('')}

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
    h+=`<div class="tiles"><div class="tile"><b>₪${fmt(income)}</b><span>חיובים החודש</span></div><div class="tile"><b>${rows.filter(r=>!r.s.expired).length}</b><span>מנויים פעילים</span></div><div class="tile"><b>${rows.filter(r=>r.s.exp).length}</b><span>לסיום בקרוב</span></div></div>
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
const CLIENT_TABS=[['home','בית','home'],['sched','תורים','cal'],['work','אימונים','dumb'],['nut','תזונה','food'],['prog','התקדמות','chart']];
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
  $('#layer').innerHTML=S.join?joinLayer():coach?(S.cd?cdLayer():''):(S.detail?detailLayer():'');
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
  else if(a==='role'){S.role=v;S.tab=v==='coach'?'clients':'home';S.cd=null;S.run=null;S.justDone=null;S.detail=null;closeSheet();render();}
  else if(a==='sub-sched'){S.sub.sched=v;render();}
  else if(a==='sub-prog'){S.sub.prog=v;render();}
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
  else if(a==='closedetail'){S.detail=null;render(true);}
  else if(a==='dtab'){S.detail.tab=v;render(true);}
  /* nutrition & progress */
  else if(a==='eat'){const[mi,ii]=v.split('-').map(Number),i=MEALS[mi].items[ii];i.eaten=!i.eaten;if(i.eaten){const m=MEALS[mi];if(m.items.every(x=>x.eaten)){const t=sumItems(m.items);notify('meal',`סימן את ${m.n} · ${fmt(t.k)} קק״ל`);toast('נשלחה התראה למאמן')}const tot=eatenTot();if(!S.excNotified&&tot.k>TARGET.k){S.excNotified=true;notify('alert',`חרג מיעד הקלוריות היומי ב-${fmt(tot.k-TARGET.k)} קלוריות`)}}render(true);}
  else if(a==='addfood'){sheet(`<h3>הוספת מוצר</h3><div class="field"><label for="fn">שם המוצר</label><input id="fn" placeholder="למשל: חטיף חלבון"></div><div class="grid2"><div class="field"><label for="fk">קלוריות</label><input id="fk" inputmode="numeric" dir="ltr"></div><div class="field"><label for="fp">חלבון (גרם)</label><input id="fp" inputmode="decimal" dir="ltr"></div></div><button class="btn" data-a="savefood">הוספה</button><button class="btn ghost" data-a="closesheet">ביטול</button>`);}
  else if(a==='savefood'){const n=$('#fn').value.trim(),k=+$('#fk').value;if(!n||!(k>0)){toast('כתוב שם והזן קלוריות');return}EXTRA.push({n,k,p:+$('#fp').value||0,c:0,f:0,eaten:true});closeSheet();render(true);}
  else if(a==='addval'){const raw=$('#newval').value,x=parseFloat(raw.replace(',','.'));if(raw===''||!(x>=0)){toast('הזן ערך מספרי');return}const P=PROG[S.sub.prog],arr=S.sub.prog==='girth'?P.measures[P.cur]:P.vals;arr.push(x);P.labs.push('היום');notify('weight',`עדכן ${P.label}${S.sub.prog==='girth'?' '+P.cur:''}: ${x} ${P.unit}`);render(true);toast('העדכון נשמר');}
  /* coach: exercises */
  else if(a==='mf'){S.mf=v;render(true);}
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
  else if(t.id==='meas'){PROG.girth.cur=t.value;render(true);}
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
  else if(a==='cf'){S.cf=v;render(true)}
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
  else if(a==='cdaddw'){const raw=$('#cdw').value,x=parseFloat(raw.replace(',','.'));if(raw===''||!(x>0)){toast('הזן משקל');return}const d=live(curC());d.wt.push(x);d.wl.push('היום');render(true);toast('השקילה נשמרה')}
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
const LOGO_SRC='data:image/png;base64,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';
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
function heroHTML(){const m=S.media;return `<section class="hero" style="${m.home?`background-image:linear-gradient(180deg,rgba(0,0,0,.08),rgba(0,0,0,.7)),url(${m.home})`:''}"><div><div class="small" style="opacity:.85">ברוך הבא</div><h2 style="margin:0;font-size:21px">נועם</h2></div><img src="${LOGO_SRC}" alt="AVIVFIT"></section>${m.gallery.length?`<div class="gal">${m.gallery.map((u,i)=>`<button data-a="galopen" data-v="${i}" aria-label="תמונה ${i+1}"><img src="${u}" alt=""></button>`).join('')}</div>`:''}`}
function mediaView(){const m=S.media;
  return `<div class="note">בהדגמה התמונות נשמרות רק עד סגירת הדף. בגרסה האמיתית הן יישמרו בשרת.</div>
  <section class="card"><h2>תמונת רקע לדף הבית</h2>${m.home?imgTag(m.home):'<div class="muted small">לא נבחרה תמונה. מוצג רקע ברירת מחדל.</div>'}<div class="row" style="margin-top:10px"><button class="btn" data-a="imgpick" data-v="home">${m.home?'החלפת תמונה':'העלאת תמונה'}</button>${m.home?'<button class="btn danger" data-a="imgdel" data-v="home">הסרה</button>':''}</div></section>
  <section class="card"><h2>גלריה</h2>${m.gallery.length?`<div class="galg">${m.gallery.map((u,i)=>`<div class="gi"><img src="${u}" alt=""><button class="mini" data-a="imgdel" data-v="gal:${i}" aria-label="הסרת תמונה">${svgI('x').replace('<svg','<svg style="width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:2.4"')}</button></div>`).join('')}</div>`:'<div class="muted small">אין תמונות בגלריה</div>'}<button class="btn" style="margin-top:10px" data-a="imgpick" data-v="gal">הוספת תמונה לגלריה</button></section>`+
  `<section class="card"><h2>מיתוג והרשאות</h2><div class="small muted">העלאת לוגו / תמונת גיבור והרשאות מאמנים (אדמין).</div><div class="row" style="margin-top:10px;flex-wrap:wrap;gap:8px"><button class="btn soft" data-a="brandup">העלאת מיתוג</button><button class="btn soft" data-a="permsui">הרשאות מאמנים</button></div></section>
  <div class="note">תמונה לכל סוג מנוי ולכל מוצר מוגדרת בעריכת המנוי או המוצר.</div>`}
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
  <div class="row" style="flex-wrap:wrap"><button class="btn" data-a="invsend" data-v="${c.id}">שליחת הזמנה</button><button class="btn ghost" data-a="joindemo" data-v="${c.id}">פתיחת מסך ההצטרפות (הדגמה)</button><button class="btn danger" data-a="delclient" data-v="${c.id}">מחיקת לקוח</button></div></section></div></div>`}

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
  return `<section class="card"><h2>יעדי תזונה יומיים</h2><div class="grid2"><div class="field"><label for="tk">קלוריות</label><input id="tk" inputmode="numeric" dir="ltr" value="${Math.round(t.k)}"></div><div class="field"><label for="tp">חלבון (גרם)</label><input id="tp" inputmode="numeric" dir="ltr" value="${Math.round(t.p)}"></div><div class="field"><label for="tc">פחמימות (גרם)</label><input id="tc" inputmode="numeric" dir="ltr" value="${Math.round(t.c)}"></div><div class="field"><label for="tf">שומן (גרם)</label><input id="tf" inputmode="numeric" dir="ltr" value="${Math.round(t.f)}"></div></div><div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn" data-a="cdtarget">שמירת יעדים</button><button class="btn soft" data-a="cdtfrommenu">חישוב יעדים מהתפריט</button></div></section>
  <section class="card"><div class="row between"><h2 style="margin:0">התפריט</h2><span class="pill ${Math.abs(diff)<=t.k*.05?'good':'warn'} num">${fmt(tot.k)} / ${fmt(t.k)} קק״ל</span></div>
  <div class="small muted" style="margin:4px 0 10px">חלבון ${r1(tot.p)}g · פחמימות ${r1(tot.c)}g · שומן ${r1(tot.f)}g${Math.abs(diff)>t.k*.05?` · הפער מהיעד: ${diff>0?'+':'−'}${fmt(Math.abs(diff))}`:''}</div>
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
  sheet(`<h3>חלופה ל${esc(x.n)}</h3>${e.rows.some(r=>r.done)?'<div class="note">כבר סימנת סטים בתרגיל הזה, ולכן אי אפשר להחליף אותו.</div>':ids.length?ids.map(id=>{const y=EXO(id);return `<div class="item"><div class="thumb" style="width:84px">${anim(y.an)}</div><div class="nm"><b>${esc(y.n)}</b><div class="small muted">${esc(y.m)} · ${esc(y.eq)}</div></div><button class="btn sm" data-a="swap" data-v="${ei}|${id}">החלף</button></div>`}).join(''):'<div class="muted">אין חלופות מוגדרות לתרגיל הזה.</div>'}<button class="btn ghost" data-a="closesheet">סגירה</button>`)}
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
  const vals=d.wt,labs=d.wl,m=S.cd.m||'טבור',gv=d.girth[m],h=(c.height||170)/100,rows=vals.map((v,i)=>({v,l:labs[i]})).reverse().slice(0,8);
  const st=v=>v>=10000?['good','הגיע ליעד']:v>=9000?['warn','קרוב ליעד']:v>=5000?['warn','חצי יעד']:['bad','מתחת ליעד'];
  return `<div class="tiles"><div class="tile"><b>${r1(vals.at(-1))}</b><span>משקל נוכחי</span></div><div class="tile"><b dir="ltr" style="color:${vals.at(-1)<=vals[0]?'var(--good)':'var(--warn)'}">${vals.at(-1)>vals[0]?'+':'−'}${r1(Math.abs(vals.at(-1)-vals[0]))}</b><span>שינוי מההתחלה</span></div><div class="tile"><b>${(vals.at(-1)/(h*h)).toFixed(1)}</b><span>BMI</span></div></div>
  <section class="card"><h2>שקילות <span class="muted small" style="font-weight:400">ק״ג</span></h2>${chart(vals,labs,{name:'משקל'})}<div class="row" style="margin-top:10px"><div class="field" style="flex:1"><label for="cdw">הוספת שקילה</label><input id="cdw" inputmode="decimal" dir="ltr" placeholder="${r1(vals.at(-1))}"></div><button class="btn" data-a="cdaddw" style="align-self:flex-end">שמירה</button><div class="field" style="width:92px"><label for="cdh">גובה (ס״מ)</label><input id="cdh" inputmode="numeric" dir="ltr" value="${c.height}"></div></div>
  <div class="trow hd" style="grid-template-columns:1fr 1fr 1fr;border:0;margin-top:8px"><span>תאריך</span><span style="text-align:center">משקל</span><span style="text-align:center">BMI</span></div>${rows.map(r=>`<div class="trow" style="grid-template-columns:1fr 1fr 1fr"><span class="small">${esc(r.l)}</span><b class="num" style="text-align:center">${r1(r.v)}</b><span class="num" style="text-align:center">${(r.v/(h*h)).toFixed(2)}</span></div>`).join('')}</section>
  <section class="card"><div class="row between"><h2 style="margin:0">היקפים <span class="muted small" style="font-weight:400">ס״מ</span></h2><select id="cdm" data-a="cdm" aria-label="מדידה" class="search" style="width:auto;min-height:36px;padding:4px 8px">${Object.keys(d.girth).map(k=>`<option ${k===m?'selected':''}>${k}</option>`).join('')}</select></div>${chart(gv,PROG.girth.labs,{name:'היקף '+m})}</section>
  <section class="card"><h2>צעדים <span class="muted small" style="font-weight:400">יעד 10,000</span></h2>${bars(d.steps,WDAY,{line:10000,color:v=>v>=10000?'var(--good)':'var(--accent)',name:'צעדים',f:v=>(v/1000).toFixed(1)+'K'})}
  <div class="tiles" style="margin:10px 0"><div class="tile"><b>${fmt(avgA(d.steps))}</b><span>ממוצע צעדים</span></div><div class="tile"><b>${(avgA(d.steps)*.000704).toFixed(2)}</b><span>ק״מ ביום</span></div><div class="tile"><b>${Math.round(avgA(d.steps)/100)}%</b><span>מהיעד</span></div></div>
  <div class="trow hd" style="grid-template-columns:1fr 1fr 1fr 1fr;border:0"><span>תאריך</span><span style="text-align:center">צעדים</span><span style="text-align:center">סטטוס</span><span style="text-align:center">ק״מ</span></div>${d.steps.map((v,i)=>({v,i})).reverse().map(({v,i})=>{const s=st(v);return `<div class="trow" style="grid-template-columns:1fr 1fr 1fr 1fr"><span class="small">${WDATE[i]}/12</span><b class="num" style="text-align:center">${fmt(v)}</b><span class="pill ${s[0]}" style="justify-content:center">${s[1]}</span><span class="num" style="text-align:center">${(v*.000704).toFixed(2)}</span></div>`}).join('')}</section>
  <section class="card"><h2>צריכת מים <span class="muted small" style="font-weight:400">יעד 2.5 ליטר</span></h2>${bars(d.water,WDAY,{line:2.5,color:v=>v>=2.5?'var(--good)':'var(--accent)',name:'מים',f:v=>r1(v)})}</section>`}
function photosCoach(c){return `<section class="card"><div class="row between"><h2 style="margin:0">תמונות התקדמות</h2><button class="btn sm" data-a="imgpick" data-v="cphoto">הוספת תמונה</button></div>${c.photos.length?`<div class="galg" style="margin-top:10px">${c.photos.map(p=>`<div class="gi"><img src="${p.u}" alt=""><span class="gd">${p.d}</span></div>`).join('')}</div>`:'<div class="muted small" style="margin-top:8px">הלקוח עדיין לא העלה תמונות.</div>'}</section>`}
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
  else if(a==='delclient'){CL.splice(CL.findIndex(x=>x.id===v),1);S.cd=null;toast('הלקוח נמחק');render(true)}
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
function clRows(){const q=S.cq.trim(),f=S.cf;return CL.map(c=>({c,s:cstat(c)})).filter(({c,s})=>(!q||c.n.includes(q))&&(f==='הכל'||(f==='לא פעילים'&&!s.active)||(!c.invited&&((f==='חרגו'&&s.overWeek)||(f==='לא התאמנו'&&s.d.work.done===0)||(f==='מנוי'&&(s.exp||s.expired))))))}
function clListHTML(list){
  if(!list.length)return '<div class="card muted" style="text-align:center">לא נמצאו לקוחות</div>';
  return list.map(({c,s})=>{const bd=`border-inline-start:5px solid var(--${s.st.k==='mute'?'line':s.st.k})`;
  return c.invited?`<button class="card clc" style="${bd}" data-a="cdopen" data-v="${c.id}"><div class="row between"><div class="row" style="gap:10px"><span class="av">${ini(c.n)}</span><div style="text-align:start"><b>${esc(c.n)}</b><div class="small muted">${esc(c.email||c.phone||'')}</div></div></div><span class="pill warn">הוזמן</span></div><div class="small muted">ממתין שהלקוח יצטרף לאפליקציה</div></button>`:
  `<button class="card clc" style="${bd}" data-a="cdopen" data-v="${c.id}"><div class="row between"><div class="row" style="gap:10px"><span class="av">${ini(c.n)}</span><div style="text-align:start"><b>${esc(c.n)}</b><div class="small muted">${esc(s.pl.n||'')}${s.pl.until?' · עד '+s.pl.until.slice(0,5):''}</div></div></div><div class="row" style="gap:4px;flex-wrap:wrap;justify-content:flex-end"><span class="pill ${s.st.k}">${s.st.l}</span>${s.overWeek?'<span class="pill bad">חריגה</span>':''}${s.d.work.done===0&&s.active?'<span class="pill warn">לא התאמן</span>':''}</div></div>
   <div class="clst"><div><b class="num">${fmt(s.avgK)}</b><span>ממוצע קק״ל · יעד ${fmt(s.d.target.k)}</span></div><div><b class="num">${fmt(s.stepsAvg)}</b><span>צעדים ביום</span></div><div><b class="num">${s.d.work.done}/${s.d.work.plan}</b><span>אימונים</span></div></div></button>`}).join('')}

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
  else if(a==='cdsum'||a==='bcimg'){e.stopImmediatePropagation();const c=a==='bcimg'?CL.find(x=>x.id===v):curC();closeSheet();sumSheet(c)}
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

document.addEventListener('change',e=>{const t=e.target;if(t.id!=='ef-media')return;const f=t.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{S.exm={src:r.result,type:f.type.startsWith('video')?'video':'image'};toast('הקובץ נבחר. לחץ שמירה')};r.readAsDataURL(f)});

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
  ${L.items.length?`<div class="note"><b class="num">${fmt(tot.k)}</b> קק״ל · חלבון ${r1(tot.p)}g · פחמימה ${r1(tot.c)}g · שומן ${r1(tot.f)}g</div><button class="btn" data-a="lgsave">הוספה ליומן</button>`:''}
  <button class="btn ghost" data-a="closesheet">ביטול</button>`)}
function wgSheet(){sheet(`<h3>שקילה חדשה</h3><div class="field"><label for="wg-v">משקל (ק״ג)</label><input id="wg-v" inputmode="decimal" dir="ltr" placeholder="${r1(PROG.weight.vals.at(-1))}"></div><button class="btn" data-a="wgsave">שמירה</button><button class="btn ghost" data-a="closesheet">ביטול</button>`)}
function msSheet(){const ks=Object.keys(PROG.girth.measures);sheet(`<h3>מדידה חדשה</h3><div class="field"><label for="ms-k">איזור</label><select id="ms-k">${ks.map(k=>`<option>${esc(k)}</option>`).join('')}</select></div><div class="field"><label for="ms-v">היקף (ס״מ)</label><input id="ms-v" inputmode="decimal" dir="ltr"></div><button class="btn" data-a="mssave">שמירה</button><button class="btn ghost" data-a="closesheet">ביטול</button>`)}
const FABSVG='<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const fab=document.createElement('button');fab.id='fab';fab.className='fab';fab.dataset.a='logmenu';fab.setAttribute('aria-label','הוספה ליומן');fab.innerHTML=FABSVG;$('#app').appendChild(fab);
function fabSync(){fab.style.display=(S.role==='client'&&!S.join&&!S.detail&&!S.run&&['home','nut','prog'].includes(S.tab))?'grid':'none'}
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
  else if(a==='wgsave'){const x=parseFloat(($('#wg-v').value||'').replace(',','.'));if(!(x>20&&x<400)){toast('הזן משקל תקין');return}PROG.weight.vals.push(x);PROG.weight.labs.push('היום');notify('weight',`עדכן משקל: ${x} ק״ג`);closeSheet();toast('השקילה נשמרה');render(true)}
  else if(a==='lgmeas')msSheet();
  else if(a==='mssave'){const k=$('#ms-k').value,x=parseFloat(($('#ms-v').value||'').replace(',','.'));if(!(x>0&&x<300)){toast('הזן מידה תקינה');return}PROG.girth.measures[k].push(x);PROG.girth.labs.push('היום');notify('weight',`עדכן היקף ${k}: ${x} ס״מ`);closeSheet();toast('המדידה נשמרה');render(true)}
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
