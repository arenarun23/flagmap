/* 3D 지구본 (구글어스 프로 느낌): 끌어서 돌리고, 손가락으로 벌려 확대하고, 나라를 누르면 알려 줘요.
 * 바탕은 NASA 위성사진 + 높이 음영(earth/, WebGL2). 못 쓰는 기기는 색칠 지도로 보인다.
 * 정적 파일만 사용(외부 호출 없음). index.html 의 LAND·GEO·C·show 를 가져다 쓴다. */
(function(){
'use strict';
const D2R = Math.PI/180, TAU = Math.PI*2;
let built = false, ov, cv, g, W = 0, H = 0, dpr = 1, base = 200;
let countries = [], byCode = {}, noShape = [];
let lon0 = 128*D2R, lat0 = 30*D2R, hd = 0, zoom = 1;
let sel = null, hov = null, hoverPt = null;
let selCity = null, hovCity = null, marks = [], labs = [];   // labs = 화면에 그린 이름 [네모, 나라, 도시]. 도시·섬·산: cities.js 의 CITY[코드]=[[이름,위도,경도,종류,그림,설명],…]. marks = 지금 화면에 보이는 도시 [x,y,나라,도시]
let auto = true, showNames = true, showGrid = false;
let open = false, dirty = true, raf = 0, lastT = 0;
let fly = null, vLon = 0, vLat = 0;
let sat = true, gl = null, glc = null, sky = null, U = null, texH = 0;   // 위성사진 보기(texH>0 이면 준비됨)
const MAXZ = 18;
let tilt = 0, HT = null;               // 기울기(라디안), 땅 높이표(2048×1024)
const FOV = 1.6, RELIEF = .027;         // 카메라 화각, 산을 부풀리는 정도(지구 반지름=1)
const maxTilt = z=>clamp(35+(z-1)*16,20,66)*D2R;   // 멀리서는 조금만, 가까이서는 많이
const stars = Array.from({length:150}, (_,i)=>{ const r = (n)=>{ const x = Math.sin(i*127.1+n*311.7)*43758.5453; return x-Math.floor(x); }; return [r(1),r(2),r(3)*1.4+.4,r(4)*.6+.35]; });
const PAL = ['#ffe08a','#ffc59a','#b9ec9a','#d9c8ff','#ffc2dc','#a8ebd4','#f6ee8c','#ffb7a8'];
const NAMES = [
  ['아시아',45,90,'c'],['유럽',52,15,'c'],['아프리카',6,21,'c'],['북아메리카',46,-100,'c'],['남아메리카',-14,-60,'c'],['오세아니아',-9,168,'c'],['남극',-80,40,'c'],
  ['태평양',5,-150,'o'],['대서양',12,-35,'o'],['인도양',-14,80,'o'],['북극해',84,10,'o'],['남극해',-66,-110,'o']];

// 땅 모양 이름(위성사진에서만)
const LANDFORMS = [['히말라야산맥',29.5,83],['사하라 사막',23.5,12],['아마존 열대우림',-5,-63],['안데스산맥',-24,-68],['로키산맥',46,-114],['알프스산맥',46.6,9.5],['고비 사막',42.5,106],['티베트고원',33.5,88],['우랄산맥',61,60],['그레이트빅토리아 사막',-28.5,128],['시베리아',64,105],['마리아나 해구',13,145],['대서양 가운데 바다 산맥',28,-43],['그랜드 캐니언',36.2,-112.5],['백두산',42,128.05],['한라산',33.36,126.53],['킬리만자로산',-3.07,37.35],['후지산',35.36,138.73],['에베레스트산',27.99,86.92],['울릉도',37.5,130.87],['독도',37.241,131.866]];

/* ───── 데이터 준비 ───── */
function makePoly(lonlat){   // [경도, 위도, …](도)
  const mk = a=>{
    const n = a.length/2, q = {n, lo:new Float32Array(n), la:new Float32Array(n), sLo:new Float32Array(n), cLo:new Float32Array(n), sLa:new Float32Array(n), cLa:new Float32Array(n), cut:new Uint8Array(n)};
    for(let i=0;i<n;i++){ const l = a[2*i]*D2R, p = a[2*i+1]*D2R; q.lo[i]=l; q.la[i]=p; q.sLo[i]=Math.sin(l); q.cLo[i]=Math.cos(l); q.sLa[i]=Math.sin(p); q.cLa[i]=Math.cos(p); q.cut[i] = Math.abs(a[2*i])>179.95 || a[2*i+1]<-89.5 ? 1 : 0; }
    return q;
  };
  const q = mk(lonlat), n = q.n;
  let vx=0,vy=0,vz=0,x0=1e9,x1=-1e9,y0=1e9,y1=-1e9,rad=0;
  for(let i=0;i<n;i++){ vx+=q.cLa[i]*q.cLo[i]; vy+=q.cLa[i]*q.sLo[i]; vz+=q.sLa[i]; x0=Math.min(x0,q.lo[i]); x1=Math.max(x1,q.lo[i]); y0=Math.min(y0,q.la[i]); y1=Math.max(y1,q.la[i]); }
  const m = Math.hypot(vx,vy,vz)||1; vx/=m; vy/=m; vz/=m;
  for(let i=0;i<n;i++) rad = Math.max(rad, Math.acos(clamp(vx*q.cLa[i]*q.cLo[i]+vy*q.cLa[i]*q.sLo[i]+vz*q.sLa[i],-1,1)));
  Object.assign(q,{vx,vy,vz,rad,x0,x1,y0,y1});
  // 멀리서 볼 때 쓰는 성긴 모양(0.35도 간격)
  if(n>12){ const c = [lonlat[0],lonlat[1]]; for(let i=1;i<n;i++){ const k = c.length; if(q.cut[i] || Math.hypot((lonlat[2*i]-c[k-2])*q.cLa[i], lonlat[2*i+1]-c[k-1])>.35) c.push(lonlat[2*i],lonlat[2*i+1]); } if(c.length>=6) q.far = mk(c); }
  return q;
}
// 정밀한 국경선(Natural Earth 1:50m)으로 바꿔 끼운다. 못 받으면 원래 모양 그대로.
function loadBorders(){
  fetch('earth/borders.json').then(r=>{ if(!r.ok) throw 0; return r.json(); }).then(j=>{
    const by = {}; countries.forEach(o=>by[o.a3]=o); const byA3 = {}; C.forEach(c=>{ if(GEO[c[0]]) byA3[GEO[c[0]][3]] = c; });
    Object.keys(j.p).forEach(a3=>{
      const polys = j.p[a3].map(f=>{ const a = new Array(f.length); let x=0,y=0; for(let i=0;i<f.length;i+=2){ x+=f[i]; y+=f[i+1]; a[i]=x/j.q; a[i+1]=y/j.q; } return makePoly(a); });
      let o = by[a3]; if(o){ o.polys = polys; return; }
      const c = byA3[a3]||null; o = {a3,c,polys,color:PAL[(a3.charCodeAt(0)*7+a3.charCodeAt(2))%PAL.length],range:8};
      if(c){ o.code = c[0]; byCode['__'+c[0]] = o; } countries.push(o);
    });
    dirty = true; kick();
  }).catch(()=>{});
}
function build(){
  const byA3 = {};
  C.forEach(c=>{ const gg = GEO[c[0]]; if(gg) byA3[gg[3]] = c; byCode[c[0]] = c; });
  Object.keys(LAND).forEach((a3,idx)=>{
    const polys = [];
    LAND[a3].split('M').forEach(seg=>{
      if(!seg) return;
      const pts = seg.replace('Z','').split('L').map(p=>p.split(' ').map(Number));
      if(pts.length<3) return;
      polys.push(makePoly(pts.flatMap(([x,y])=>[x-180,90-y])));
    });
    const c = byA3[a3] || null;
    let h = 0; for(let i=0;i<a3.length;i++) h = (h*31 + a3.charCodeAt(i))|0;
    const o = {a3, c, polys, color: PAL[Math.abs(h)%PAL.length], range: c && GEO[c[0]] ? GEO[c[0]][2] : 8};
    countries.push(o); if(c) byCode[c[0]] = c, o.code = c[0];
  });
  const have = new Set(countries.map(o=>o.code));
  C.forEach(c=>{ if(GEO[c[0]] && !have.has(c[0])) noShape.push(c); });
  countries.forEach(o=>{ if(o.code) byCode['__'+o.code] = o; });
}
const shapeOf = code => byCode['__'+code] || null;

/* ───── 화면 구성 ───── */
function el(tag, cls, html){ const e = document.createElement(tag); if(cls) e.className = cls; if(html!=null) e.innerHTML = html; return e; }
function ui(){
  const st = el('style'); st.textContent = `
.g3{position:fixed;inset:0;z-index:20;background:#050b24;display:none;overflow:hidden;font-family:'Jua','Gowun Dodum',sans-serif;color:#fff;touch-action:none;user-select:none;-webkit-user-select:none}
.g3.open{display:block}
.g3 canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab}
.g3 canvas.drag{cursor:grabbing}.g3 canvas.hand{cursor:pointer}
.g3 button{font-family:inherit;cursor:pointer;border:none;-webkit-tap-highlight-color:transparent}
.g3-title{position:absolute;left:64px;top:10px;padding:0 16px;height:40px;display:flex;align-items:center;border-radius:20px;background:rgba(20,30,80,.55);font-size:20px;backdrop-filter:blur(4px)}
.g3-b{width:46px;height:46px;border-radius:50%;background:rgba(255,255,255,.92);color:#4a3b6b;font-size:22px;line-height:1;box-shadow:0 3px 0 #b9a8e6,0 4px 10px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;padding:0;transition:transform .1s}
.g3-b:active{transform:translateY(3px);box-shadow:0 0 0 #b9a8e6}
.g3-b.on{background:#b9a8ff;color:#fff;box-shadow:0 3px 0 #7d71d9,0 4px 10px rgba(0,0,0,.35)}
.g3-col{position:absolute;display:flex;flex-direction:column;gap:7px}
.g3-l{left:8px;top:62px}.g3-r{right:8px;top:62px}
.g3-x{position:absolute;right:8px;top:8px;background:#ff9cc0;color:#fff;box-shadow:0 3px 0 #d9709a,0 4px 10px rgba(0,0,0,.35)}
.g3-compass svg{width:34px;height:34px;transition:transform .08s linear}
.g3-hint{position:absolute;left:50%;top:14px;transform:translateX(-50%);padding:6px 16px;border-radius:20px;background:rgba(20,30,80,.55);font-size:15px;white-space:nowrap;pointer-events:none;transition:opacity .6s;max-width:calc(100% - 300px);overflow:hidden;text-overflow:ellipsis}
.g3-src{position:absolute;right:8px;bottom:3px;font-size:10px;opacity:.6;pointer-events:none;font-family:sans-serif}
.g3-card{position:absolute;left:64px;right:64px;bottom:10px;max-width:640px;margin:0 auto;display:none;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 12px;border-radius:22px;background:rgba(255,255,255,.96);color:#4a3b6b;box-shadow:0 6px 20px rgba(0,0,0,.45)}
.g3-card.show{display:flex}
.g3-card img{height:50px;width:auto;max-width:76px;border-radius:8px;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3);object-fit:contain;background:#fff}
.g3-nm{flex:1;min-width:110px;line-height:1.15}
.g3-nm b{display:block;font-size:24px;color:#3f8f6c;font-weight:400}
.g3-nm span{font-size:14px;opacity:.7}
.g3-em{display:flex;gap:6px}
.g3-em button{width:46px;height:46px;border-radius:14px;background:#f1ebff;font-size:26px;box-shadow:0 3px 0 #cdbff0;padding:0}
.g3-em button:active{transform:translateY(3px);box-shadow:none}
.g3-go{min-height:46px;padding:0 18px;border-radius:23px;background:linear-gradient(145deg,#b9a8ff,#8fb4ff);color:#fff;font-size:18px;box-shadow:0 3px 0 #7d71d9}
.g3-go:active{transform:translateY(3px);box-shadow:none}
.g3-find{position:absolute;inset:0;background:rgba(255,244,230,.98);color:#4a3b6b;display:none;flex-direction:column;padding:12px}
.g3-find.show{display:flex}
.g3-fh{display:flex;gap:10px;align-items:center;margin-bottom:10px;padding-left:52px}
.g3-fh input{flex:1;min-width:0;height:44px;border-radius:22px;border:3px solid #cdbff0;padding:0 16px;font:inherit;font-size:20px;color:#4a3b6b;outline:none;user-select:text;-webkit-user-select:text}
.g3-fg{flex:1;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:10px;align-content:start;padding:4px}
.g3-fg button{background:#fff;border-radius:14px;padding:8px 6px;font-size:15px;color:#4a3b6b;box-shadow:0 3px 0 #d6c2e6}
.g3-fg button img{width:100%;aspect-ratio:3/2;object-fit:contain;display:block;margin-bottom:4px;background:#f3eefc;border-radius:6px}
.g3-fg button:active{transform:translateY(3px);box-shadow:none}
#g3em:empty{display:none}
.g3-row{flex-basis:100%;display:flex;gap:7px;align-items:center;overflow-x:auto;scrollbar-width:none;touch-action:pan-x}
.g3-row::-webkit-scrollbar{display:none}.g3-row:empty{display:none}
.g3-row button{flex:none;height:42px;padding:0 13px;border-radius:21px;background:#fff3d6;color:#6b4a1e;font-size:17px;white-space:nowrap;box-shadow:0 2px 0 #ecd29a}
.g3-row button.g{background:#e6f3ee;color:#2f7a54;box-shadow:0 2px 0 #b4d8c8;padding:0 11px}.g3-row button.g.on{background:#3f8f6c;color:#fff;box-shadow:0 2px 0 #2b6a4e}
.g3-row button:active{transform:translateY(2px);box-shadow:none}
.g3-row i{flex:none;font-style:normal;font-size:44px;line-height:1.1}
.g3-row p{margin:0;font-size:19px;line-height:1.35;word-break:keep-all;overflow-wrap:anywhere;min-width:0;user-select:none}
@media (max-width:620px){.g3-row button.g span{display:none}.g3-row button.g{padding:0;width:42px}.g3-row p{font-size:17px}.g3-row i{font-size:36px}}
@media (max-height:430px){.g3-card{gap:6px;padding:7px 12px}.g3-row p{font-size:16px}.g3-row i{font-size:34px}.g3-b{width:42px;height:42px;font-size:20px}.g3-col{gap:5px}.g3-l,.g3-r{top:58px}.g3-card img{height:40px}.g3-nm b{font-size:20px}.g3-em button{width:40px;height:40px;font-size:22px}.g3-go{min-height:40px;font-size:16px}.g3-hint{display:none}}
@media (max-width:620px){.g3-hint{display:none}.g3-card{left:58px;right:58px}}`;
  document.head.appendChild(st);
  ov = el('div','g3'); ov.id = 'g3'; ov.setAttribute('role','dialog'); ov.setAttribute('aria-label','3D 지구본');
  ov.innerHTML = `<canvas id="g3sky"></canvas><canvas id="g3gl"></canvas><canvas id="g3c"></canvas>
<div class="g3-title">🌍 우리 지구</div>
<button class="g3-b g3-x" id="g3x" title="닫기" aria-label="닫기">✖</button>
<div class="g3-hint" id="g3hint">👆 끌어서 돌려요 · 벌리면 커져요 · 두 손가락을 위로 밀면 기울어져요</div>
<div class="g3-col g3-l">
  <button class="g3-b on" id="g3sat" title="위성사진 / 색칠 지도" aria-label="위성사진과 색칠 지도 바꾸기">🛰️</button>
  <button class="g3-b" id="g3find" title="나라·도시 찾기" aria-label="나라·도시 찾기">🔍</button>
  <button class="g3-b" id="g3rand" title="아무 나라" aria-label="아무 나라">🎲</button>
  <button class="g3-b on" id="g3names" title="이름·도시 보기" aria-label="이름·도시 보기">🏷️</button>
  <button class="g3-b" id="g3grid" title="가로세로 선" aria-label="가로세로 선">🌐</button>
  <button class="g3-b on" id="g3auto" title="저절로 돌기" aria-label="저절로 돌기">🔄</button>
</div>
<div class="g3-src">위성사진 NASA · 높이 NOAA · 국경 Natural Earth</div>
<div class="g3-col g3-r" style="top:62px">
  <button class="g3-b g3-compass" id="g3north" title="북쪽이 위로" aria-label="북쪽이 위로"><svg viewBox="0 0 40 40" id="g3needle"><circle cx="20" cy="20" r="17" fill="#fff" stroke="#b9a8e6" stroke-width="2"/><path d="M20 5 L25 21 L20 18 L15 21Z" fill="#ff5f9a"/><path d="M20 35 L25 21 L20 24 L15 21Z" fill="#9aa5c4"/><text x="20" y="15.5" font-size="7" text-anchor="middle" fill="#fff" font-weight="700">N</text></svg></button>
  <button class="g3-b" id="g3in" title="크게" aria-label="크게">➕</button>
  <button class="g3-b" id="g3out" title="작게" aria-label="작게">➖</button>
  <button class="g3-b" id="g3tilt" title="기울여 보기" aria-label="기울여 보기">⛰️</button>
</div>
<div class="g3-card" id="g3card"><img id="g3flag" alt=""><div class="g3-nm"><b id="g3ko"></b><span id="g3en"></span></div><div class="g3-em" id="g3em"></div><button class="g3-b" id="g3say" title="이름 듣기" aria-label="이름 듣기" style="border-radius:50%">🔊</button><button class="g3-go" id="g3go">📖 자세히</button><div class="g3-row" id="g3row"></div></div>
<div class="g3-find" id="g3fp"><div class="g3-fh"><input id="g3q" placeholder="나라·도시·섬·산 이름을 써 보세요" autocomplete="off"><button class="g3-b" id="g3fx" aria-label="닫기">✖</button></div><div class="g3-fg" id="g3fg"></div></div>`;
  document.body.appendChild(ov);
  cv = ov.querySelector('#g3c'); g = cv.getContext('2d'); glc = ov.querySelector('#g3gl'); sky = ov.querySelector('#g3sky');
  initGL(); loadBorders(); if(!gl) ['g3sat','g3tilt'].forEach(i=>ov.querySelector('#'+i).style.display = 'none');
  const $$ = id => ov.querySelector('#'+id);
  $$('g3row').addEventListener('wheel', e=>{ if(!e.deltaX){ e.currentTarget.scrollLeft += e.deltaY; e.preventDefault(); } }, {passive:false});   // 마우스 휠로도 옆으로

  $$('g3x').onclick = close;
  $$('g3in').onclick = ()=>zoomTo(zoom*1.6);
  $$('g3out').onclick = ()=>zoomTo(zoom/1.6);
  $$('g3north').onclick = ()=>flyTo(lat0, lon0, zoom, 0, 500, 0);
  $$('g3tilt').onclick = ()=>{ if(tilt>.1 && !(fly && fly.dt<0)) flyTo(lat0, lon0, zoom, hd, 700, 0); else flyTo(lat0, lon0, Math.max(zoom,3.2), hd, 1100, 58*D2R); };
  const tog = (id, get, set)=>{ $$(id).onclick = e=>{ set(!get()); e.currentTarget.classList.toggle('on', get()); dirty = true; }; };
  tog('g3sat', ()=>sat, v=>sat=v);
  tog('g3names', ()=>showNames, v=>showNames=v);
  tog('g3grid', ()=>showGrid, v=>showGrid=v);
  tog('g3auto', ()=>auto, v=>{ auto=v; });
  $$('g3rand').onclick = ()=>{ const list = C.filter(c=>GEO[c[0]]); pick(list[Math.floor(Math.random()*list.length)], true); };
  $$('g3find').onclick = ()=>{ $$('g3fp').classList.add('show'); fillFind(''); const q=$$('g3q'); q.value=''; setTimeout(()=>q.focus(),50); };
  $$('g3fx').onclick = ()=>$$('g3fp').classList.remove('show');
  $$('g3q').oninput = e=>fillFind(e.target.value.trim());
  $$('g3say').onclick = ()=>{ if(sel){ stopSpeak(); speak(selCity ? citySay(sel,selCity) : sel[1],'ko-KR'); } };
  $$('g3go').onclick = ()=>{ if(!sel) return; if(selCity){ cardFor(sel); dirty = true; return; } const c = sel; close(); show(c); };

  /* 손가락·마우스 */
  const ptr = new Map(); let down = null, lastTap = {t:0,x:0,y:0}, pinch = null;
  cv.addEventListener('pointerdown', e=>{
    cv.setPointerCapture(e.pointerId); ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});
    stopAuto(); fly = null; vLon = vLat = 0;
    if(ptr.size===1){ down = {x:e.clientX,y:e.clientY,t:performance.now(),moved:0,lx:e.clientX,ly:e.clientY,lt:performance.now(), orbit:e.button===2||e.shiftKey||e.ctrlKey}; cv.classList.add('drag'); }
    else if(ptr.size===2){ const [a,b] = [...ptr.values()]; pinch = {d:Math.hypot(a.x-b.x,a.y-b.y), a:Math.atan2(b.y-a.y,b.x-a.x), y:(a.y+b.y)/2, mode:''}; pinch.d0 = pinch.d; pinch.a0 = pinch.a; pinch.y0 = pinch.y; if(down) down.moved = 99; }
  });
  cv.addEventListener('pointermove', e=>{
    const p = ptr.get(e.pointerId);
    if(!p){ if(e.pointerType==='mouse'){ hoverPt = {x:e.clientX,y:e.clientY}; hovCity = cityAt(e.clientX,e.clientY); const h = hit(e.clientX,e.clientY); if(h!==hov){ hov = h; } cv.classList.toggle('hand', !!(h||hovCity)); dirty = true; } return; }
    p.x = e.clientX; p.y = e.clientY;
    if(ptr.size===2 && pinch){
      const [a,b] = [...ptr.values()]; const d = Math.hypot(a.x-b.x,a.y-b.y), an = Math.atan2(b.y-a.y,b.x-a.x);
      const y = (a.y+b.y)/2, turn = x=>((x+Math.PI)%TAU+TAU)%TAU-Math.PI;
      // 두 손가락: 같이 위아래로 밀면 기울이기, 벌리거나 비틀면 확대·방향(먼저 뚜렷해진 쪽으로 정한다)
      if(!pinch.mode){ if(Math.abs(d-pinch.d0)>16 || Math.abs(turn(an-pinch.a0))*d/2>22) pinch.mode = 'zoom'; else if(gl && Math.abs(y-pinch.y0)>16) pinch.mode = 'tilt'; }
      if(pinch.mode==='zoom'){ if(pinch.d>0) zoom = clamp(zoom*d/pinch.d, .8, MAXZ); hd -= turn(an-pinch.a); }
      else if(pinch.mode==='tilt') tilt = clamp(Math.min(tilt,maxTilt(zoom)) - (y-pinch.y)*.007, 0, maxTilt(zoom));
      pinch.d = d; pinch.a = an; pinch.y = y; dirty = true; return;
    }
    if(!down) return;
    const dx = e.clientX-down.lx, dy = e.clientY-down.ly, now = performance.now(), dt = Math.max(1, now-down.lt);
    down.moved += Math.abs(dx)+Math.abs(dy);
    if(down.moved>8 && down.orbit){   // 마우스 오른쪽 단추(또는 Shift): 방향·기울기
      hd += dx*.006; if(gl) tilt = clamp(Math.min(tilt,maxTilt(zoom)) - dy*.007, 0, maxTilt(zoom)); down.lx = e.clientX; down.ly = e.clientY; dirty = true;
    } else if(down.moved>8){
      const R = base*zoom, sx = dx, sy = -dy/Math.max(.4,Math.cos(Math.min(tilt,maxTilt(zoom)))), ch = Math.cos(hd), sh = Math.sin(hd);
      const ux = sx*ch + sy*sh, uy = -sx*sh + sy*ch;
      const dl = -ux/R/Math.max(.25,Math.cos(lat0)), dp = -uy/R;
      lon0 += dl; lat0 = clamp(lat0+dp, -1.48, 1.48);
      vLon = dl/dt; vLat = dp/dt; down.lx = e.clientX; down.ly = e.clientY; down.lt = now; dirty = true;
    }
  });
  const up = e=>{
    if(!ptr.has(e.pointerId)) return; ptr.delete(e.pointerId); cv.classList.remove('drag');
    if(ptr.size<2) pinch = null;
    if(ptr.size===0 && down){
      const now = performance.now(), tap = down.moved<=8 && now-down.t<600;
      if(tap){
        if(now-lastTap.t<350 && Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<30){ const ll = unproject(e.clientX,e.clientY); lastTap.t = 0; if(ll) flyTo(ll[0],ll[1],clamp(zoom*2,.8,MAXZ),hd,500); else zoomTo(zoom*2); }
        else { lastTap = {t:now,x:e.clientX,y:e.clientY}; tapAt(e.clientX,e.clientY); }
        vLon = vLat = 0;
      } else if(now-down.lt>90){ vLon = vLat = 0; }
      down = null;
    } else if(ptr.size===1){ const r = [...ptr.values()][0]; down = {x:r.x,y:r.y,t:performance.now(),moved:99,lx:r.x,ly:r.y,lt:performance.now()}; }
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('contextmenu', e=>e.preventDefault());
  cv.addEventListener('pointerleave', e=>{ if(e.pointerType==='mouse'){ hov = null; hoverPt = null; cv.classList.remove('hand'); dirty = true; } });
  cv.addEventListener('wheel', e=>{ e.preventDefault(); stopAuto(); zoom = clamp(zoom*Math.exp(-e.deltaY*(e.deltaMode?0.05:0.0016)), .8, MAXZ); dirty = true; }, {passive:false});
  addEventListener('keydown', e=>{
    if(!open || ov.querySelector('#g3fp').classList.contains('show') && e.key!=='Escape') return;
    const k = e.key, R = base*zoom, st = 0.12/Math.max(1,zoom);
    if(k==='Escape'){ if(ov.querySelector('#g3fp').classList.contains('show')) ov.querySelector('#g3fp').classList.remove('show'); else close(); }
    else if(k==='ArrowLeft'){ lon0 -= st; stopAuto(); dirty = true; } else if(k==='ArrowRight'){ lon0 += st; stopAuto(); dirty = true; }
    else if(k==='ArrowUp'){ lat0 = clamp(lat0+st,-1.48,1.48); stopAuto(); dirty = true; } else if(k==='ArrowDown'){ lat0 = clamp(lat0-st,-1.48,1.48); stopAuto(); dirty = true; }
    else if(k==='+'||k==='='){ zoomTo(zoom*1.4); } else if(k==='-'){ zoomTo(zoom/1.4); }
  });
  new ResizeObserver(resize).observe(ov);
}
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
function stopAuto(){ if(auto){ auto = false; ov.querySelector('#g3auto').classList.remove('on'); } const h = ov.querySelector('#g3hint'); if(h) setTimeout(()=>{ h.style.opacity = 0; }, 4000); }
function resize(){
  if(!open) return;
  dpr = Math.min(2, window.devicePixelRatio||1);
  W = ov.clientWidth; H = ov.clientHeight; if(!W||!H) return;
  cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr);
  base = Math.min(W,H)*0.54; dirty = true;
  glc.width = sky.width = cv.width; glc.height = sky.height = cv.height;
  g.setTransform(dpr,0,0,dpr,0,0); const k = sky.getContext('2d'); k.setTransform(dpr,0,0,dpr,0,0); drawSky(k); kick();
}

/* ───── 나라 찾기 ───── */
function fillFind(q){
  const box = ov.querySelector('#g3fg'); box.textContent = '';
  const list = C.filter(c=>GEO[c[0]]).filter(c=> !q || c[1].includes(q) || c[2].toLowerCase().includes(q.toLowerCase()) || (c[3]||[]).some(a=>a.includes(q))).sort((a,b)=>a[1].localeCompare(b[1],'ko'));
  list.forEach(c=>{
    const b = el('button'); const im = new Image(); im.alt = ''; im.loading = 'lazy'; im.src = flagURL(c[0]);
    b.appendChild(im); b.appendChild(document.createTextNode(c[1]));
    b.onclick = ()=>{ ov.querySelector('#g3fp').classList.remove('show'); pick(c,true); };
    box.appendChild(b);
  });
  let n = list.length;
  if(q) C.forEach(c=>citiesOf(c).forEach(t=>{ if(!t[0].includes(q)) return; n++;
    const b = el('button'), e = el('div'); e.textContent = t[4]; e.style.cssText = 'font-size:44px;line-height:1.35'; b.appendChild(e); b.appendChild(document.createTextNode(t[0])); const k = el('div'); k.textContent = c[1]; k.style.cssText = 'font-size:12px;opacity:.7'; b.appendChild(k);
    b.onclick = ()=>{ ov.querySelector('#g3fp').classList.remove('show'); pickCity(c,t,true); }; box.appendChild(b); }));
  if(!n) box.appendChild(el('div','', '찾는 이름이 없어요')).style.cssText = 'grid-column:1/-1;padding:20px;font-size:20px';
}

/* ───── 움직임 ───── */
function zoomTo(z){ stopAuto(); flyTo(lat0, lon0, clamp(z,.8,MAXZ), hd, 260); }
function flyTo(lat, lon, z, h, ms, t){
  const t1 = t===undefined ? tilt : t;
  stopAuto();
  let dl = lon-lon0; dl = ((dl+Math.PI)%TAU+TAU)%TAU-Math.PI;
  let dh = h-hd; dh = ((dh+Math.PI)%TAU+TAU)%TAU-Math.PI;
  fly = {t0:performance.now(), ms, lon:lon0, dl, lat:lat0, dp:clamp(lat,-1.48,1.48)-lat0, lz:Math.log(zoom), dz:Math.log(z)-Math.log(zoom), h:hd, dh, t:tilt, dt:t1-tilt};
  dirty = true; kick();
}
function targetZoom(c){
  let half = GEO[c[0]][2]*D2R/2; const o = shapeOf(c[0]);   // 나라 반지름(각도): 큰 땅들을 다 담는 크기
  if(o && o.polys.length){
    const m = o.polys.reduce((a,x)=>x.rad>a.rad?x:a); let e = m.rad;
    o.polys.forEach(q=>{ if(q.rad>m.rad*.25) e = Math.max(e, Math.acos(clamp(q.vx*m.vx+q.vy*m.vy+q.vz*m.vz,-1,1))+q.rad); });
    half = Math.min(half, e);
  }
  const R = .24*Math.min(W,H)/Math.max(half,.01);
  return clamp(R/base, 1.3, 12);
}
function pick(c, fl){
  sel = c;
  const gg = GEO[c[0]];
  cardFor(c);
  if(fl){ const z = targetZoom(c)*(c[0]==='kr' && W>H ? 1.15 : 1); flyTo(gg[0]*D2R-underCard(z), gg[1]*D2R, z, 0, 1100); }
  else if(zoom<1.3) flyTo(lat0, lon0, 1.3, hd, 500);
  dirty = true;
  window.aieduLog && aieduLog('use','globe');   // 횟수만(나라 이름은 보내지 않음)
  stopSpeak(); speak(c[1],'ko-KR');
}
/* 도시·섬·산 (종류: 0 도시, 1 수도, 2 섬, 3 산) */
const KIND = ['도시','수도','섬','산'], ICON = ['','⭐ ','🏝️ ','⛰️ '], groupOf = t=>t[3]>1 ? t[3] : 0;
let grp = 0;   // 나라 카드에서 고른 묶음: 0 도시, 2 섬, 3 산
const citiesOf = c=>(window.CITY && CITY[c[0]]) || [];
const cityKind = (c,t)=>(c[1]===t[0] ? '' : c[1]+'의 ')+KIND[t[3]];
const citySay = (c,t)=>t[0]+'. '+cityKind(c,t)+'. '+t[5];
// 카드에 가려지지 않게 위로 올릴 각도(카드 높이의 절반)
const underCard = z=>ov.querySelector('#g3card').offsetHeight/2/(base*z);
function pickCity(c, t, fl){
  sel = c; cardFor(c, t);
  if(fl){ const z = t[3]===2 ? 14 : clamp(Math.max(targetZoom(c)*1.2, 5), 1.3, MAXZ); flyTo(t[1]*D2R-underCard(z), t[2]*D2R, z, 0, 1000); }
  dirty = true;
  window.aieduLog && aieduLog('use','globe');   // 횟수만(도시 이름은 보내지 않음)
  stopSpeak(); speak(citySay(c,t),'ko-KR');
}
function cityAt(x,y){   // 손가락 크기 안에서 가장 가까운 도시
  let best = null, bd = 17; for(const m of marks){ const d = Math.hypot(m[0]-x,m[1]-y); if(d<bd){ bd = d; best = m; } }
  if(best && (bd<9 || !(labs.some(l=>!l[2] && inBox(l[0],x,y)) || dotAt(x,y)))) return best;   // 나라 이름·표시점을 정확히 눌렀으면 나라가 먼저
  if(dotAt(x,y)) return null;
  const l = labs.find(l=>l[2] && inBox(l[0],x,y)); return l ? [x,y,l[1],l[2]] : null;   // 도시 이름을 눌러도 된다
}
const inBox = (r,x,y)=>x>r[0] && x<r[0]+r[2] && y>r[1]-3 && y<r[1]+r[3]+3;
function cardFor(c, t){
  const card = ov.querySelector('#g3card'), row = ov.querySelector('#g3row'), go = ov.querySelector('#g3go');
  if(t) grp = groupOf(t); else if(c && card.dataset.code!==c[0]) grp = 0;
  selCity = t||null; row.textContent = ''; row.scrollLeft = 0; card.dataset.code = c ? c[0] : ''; go.textContent = t ? '🗺️ 나라 보기' : '📖 자세히';
  if(!c){ card.classList.remove('show'); return; }
  const im = ov.querySelector('#g3flag'); im.src = flagURL(c[0]); im.alt = c[1]+' 국기';
  ov.querySelector('#g3ko').textContent = c[1]; ov.querySelector('#g3en').textContent = c[2];
  const em = ov.querySelector('#g3em'); em.textContent = '';
  if(t){
    ov.querySelector('#g3ko').textContent = t[0]; ov.querySelector('#g3en').textContent = ICON[t[3]]+cityKind(c,t);
    const i = el('i'), d = el('p'); i.textContent = t[4]; d.textContent = t[5]; row.append(i,d);
  } else {
    const all = citiesOf(c), has = g=>all.some(q=>groupOf(q)===g); if(!has(grp)) grp = 0;
    if(has(2) || has(3)) [[0,'🏙️','도시'],[2,'🏝️','섬'],[3,'⛰️','산']].forEach(([k,e,n])=>{ if(!has(k)) return; const b = el('button', 'g'+(k===grp?' on':'')); b.textContent = e; b.appendChild(el('span','',' '+n)); b.title = n; b.setAttribute('aria-label', n); b.setAttribute('aria-pressed', k===grp); b.onclick = ()=>{ grp = k; cardFor(c); dirty = true; }; row.appendChild(b); });
    const chip = (cc,q)=>{ const b = el('button'); b.textContent = (q[3]===1?'⭐ ':'')+q[0]; b.setAttribute('aria-label', q[0]+' '+cityKind(cc,q)); b.onclick = ()=>pickCity(cc,q,true); row.appendChild(b); };
    all.forEach(q=>groupOf(q)===grp && chip(c,q));
    if(c[0]==='kr' && grp===3) citiesOf(byCode.kp).forEach(q=>q[3]===3 && chip(byCode.kp,q));   // 백두산·금강산도 함께
  }
  const cu = !t && window.CULT && CULT[c[0]];
  ['전통 문화','전통 음식','전통 옷'].forEach((nm,i)=>{
    if(!cu || !cu[i]) return;
    const b = el('button'); b.textContent = Array.from(cu[i][0])[0]; b.title = c[1]+' '+nm; b.setAttribute('aria-label', c[1]+' '+nm);
    b.onclick = ()=>{ const cc = c; close(); show(cc,false); const t = document.querySelector('#tabs .tab[data-t="'+(i+1)+'"]'); if(t) t.click(); };
    em.appendChild(b);
  });
  card.classList.add('show');
}
function tapAt(x,y){
  const m = cityAt(x,y); if(m){ pickCity(m[2],m[3],false); return; }
  const c = hit(x,y);
  if(c) pick(c,false); else { sel = null; cardFor(null); dirty = true; }
}

/* ───── 투영 ───── */
// 화면 가운데 땅(P)을 바라보는 카메라. 축: X 오른쪽, Y 화면 위쪽(북), Z 하늘. d = P 까지 거리, t = 기울기
function view(){
  const R = base*zoom, f = FOV*Math.min(W,H), d = f/R, ok = glOk(), t = ok ? Math.min(tilt,maxTilt(zoom)) : 0, st = Math.sin(t), ct = Math.cos(t);
  const Cy = -d*st, Cz = 1+d*ct, D = Math.hypot(Cy,Cz), x = clamp(t/.3,0,1);
  return {R, f, d, t, st, ct, Cy, Cz, D, near:d*.04, rel:HT && ok && satOn() ? RELIEF*x*x*(3-2*x) : 0, disc:f/Math.sqrt(D*D-1),
    cx:W/2, cy:H/2, s0:Math.sin(lon0), c0:Math.cos(lon0), sp0:Math.sin(lat0), cp0:Math.cos(lat0), sh:Math.sin(hd), ch:Math.cos(hd)};
}
let NX=0,NY=0,NZ=0, VX=0,VU=0,VD=0, FRONT=0;   // put() 결과: 구 위 방향, 카메라 기준 좌표(오른쪽·위·깊이), 앞면이면 양수
function cam(v,x,y,z,k){ const Y = y*k, q = z*k-1; VX = x*k; VU = Y*v.ct + q*v.st; VD = v.d + Y*v.st - q*v.ct; }
function put(v,sLo,cLo,sLa,cLa,h){
  const sd = sLo*v.c0 - cLo*v.s0, cd = cLo*v.c0 + sLo*v.s0, x = cLa*sd, y = v.cp0*sLa - v.sp0*cLa*cd;
  NZ = v.sp0*sLa + v.cp0*cLa*cd; NX = x*v.ch - y*v.sh; NY = x*v.sh + y*v.ch;
  FRONT = NY*v.Cy + NZ*v.Cz - 1; cam(v,NX,NY,NZ,1+h);
}
function hAt(lat, lon){   // 땅 높이 0~1
  if(!HT) return 0;
  const x = ((lon/TAU+.5)%1+1)%1*2048-.5, y = clamp((.5-lat/Math.PI)*1024-.5,0,1022.99), i = Math.floor(x), j = Math.floor(y), u = x-i, w = y-j, a = i&2047, b = (i+1)&2047, o = j*2048;
  return ((HT[o+a]*(1-u)+HT[o+b]*u)*(1-w) + (HT[o+2048+a]*(1-u)+HT[o+2048+b]*u)*w)/255;
}
function heights(q){ if(!q.h && HT){ q.h = new Float32Array(q.n); for(let i=0;i<q.n;i++) q.h[i] = hAt(q.la[i],q.lo[i]); } return q.h; }
function projPt(v, lat, lon){   // → [화면x, 화면y, 앞쪽이면 양수(가운데 1, 가장자리 0)]
  put(v, Math.sin(lon), Math.cos(lon), Math.sin(lat), Math.cos(lat), v.rel ? v.rel*hAt(lat,lon) : 0);
  if(VD<v.near) return [0,0,-1,0];
  return [v.cx + v.f*VX/VD, v.cy - v.f*VU/VD, FRONT/(v.D-1), v.d/VD];   // 마지막은 가운데와 견준 크기(멀면 작다)
}
function unproject(px,py){
  const v = view(), a = (px-v.cx)/v.f, b = (v.cy-py)/v.f, dx = a, dy = b*v.ct+v.st, dz = b*v.st-v.ct;
  const A = dx*dx+dy*dy+dz*dz, B = v.Cy*dy+v.Cz*dz;
  const enter = r=>{ const q = B*B - A*(v.D*v.D-r*r); return q<0 || B>0 ? -1 : (-B-Math.sqrt(q))/A; };   // 반지름 r 인 구에 닿는 거리
  const at = t=>{ const Y0 = v.Cy+dy*t, Z0 = v.Cz+dz*t, X0 = dx*t, r = Math.hypot(X0,Y0,Z0), X = X0/r, Y = Y0/r, z = Z0/r, x = X*v.ch+Y*v.sh, y = -X*v.sh+Y*v.ch;
    return [Math.asin(clamp(y*v.cp0 + z*v.sp0, -1, 1)), lon0 + Math.atan2(x, z*v.cp0 - y*v.sp0), r-1]; };
  const t1 = enter(1);
  if(!v.rel) return t1<0 ? null : at(t1).slice(0,2);
  // 솟은 땅: 시선을 따라가며 처음 땅속으로 들어가는 곳을 찾는다
  let lo = enter(1+v.rel), hi = t1<0 ? -B/A : t1; if(lo<0) return null;
  const under = t=>{ const p = at(t); return p[2] <= v.rel*hAt(p[0],p[1]); };
  const n = 48, step = (hi-lo)/n; let found = false;
  for(let i=1;i<=n;i++){ const t = lo+step; if(under(t)){ hi = t; found = true; break; } lo = t; }
  if(!found){ if(t1<0) return null; return at(t1).slice(0,2); }
  for(let i=0;i<8;i++){ const m = (lo+hi)/2; if(under(m)) hi = m; else lo = m; }
  return at(hi).slice(0,2);
}
function inPoly(q, lon, lat){
  if(lon<q.x0||lon>q.x1||lat<q.y0||lat>q.y1) return false;
  let ins = false; const {lo,la,n} = q;
  for(let i=0,j=n-1;i<n;j=i++){
    if((la[i]>lat)!==(la[j]>lat) && lon < (lo[j]-lo[i])*(lat-la[i])/(la[j]-la[i])+lo[i]) ins = !ins;
  }
  return ins;
}
function dotAt(px,py){   // 작은 나라 표시점을 바로 눌렀으면 그 나라
  if(zoom<1.6) return null; const v = view(); let best = null, bd = 9;
  C.forEach(c=>{ const gg = GEO[c[0]]; if(!gg || gg[2]>7) return; const p = projPt(v,gg[0]*D2R,gg[1]*D2R); if(p[2]<=.05) return; const d = Math.hypot(p[0]-px,p[1]-py); if(d<bd){ bd = d; best = c; } });
  return best;
}
function hit(px,py){
  const dot = dotAt(px,py); if(dot) return dot;
  const lb = labs.find(l=>!l[2] && inBox(l[0],px,py)); if(lb) return lb[1];   // 나라 이름을 눌러도 된다
  const ll = unproject(px,py); if(!ll) return null;
  let [lat,lon] = ll; lon = ((lon+Math.PI)%TAU+TAU)%TAU-Math.PI;
  for(const o of countries){ if(!o.c) continue; for(const q of o.polys) if(inPoly(q,lon,lat)) return o.c; }
  // 작은 나라·섬나라: 눌린 곳에서 가장 가까운 나라(손가락 크기 안에서)
  const v = view(); let best = null, bd = Math.max(26, 18);
  C.forEach(c=>{ const gg = GEO[c[0]]; if(!gg) return; const p = projPt(v, gg[0]*D2R, gg[1]*D2R); if(p[2]<=0) return; const d = Math.hypot(p[0]-px,p[1]-py); if(d<bd){ bd = d; best = c; } });
  return best;
}

/* ───── 위성사진(WebGL2): 화면 점마다 위도·경도를 거꾸로 계산해 사진에서 색을 읽는다 ───── */
const GLSL = `#version 300 es
precision highp float; precision highp int;
uniform vec2 uC, uLat, uHd, uTilt, uVP; uniform float uD, uF, uLon, uH, uSat;
const float PI = 3.14159265359;
vec3 camPos(){ return vec3(0., -uD*uTilt.x, 1.+uD*uTilt.y); }
vec3 rayAt(vec2 px){ vec2 p = (px-uC)/uF; return vec3(p.x, p.y*uTilt.y+uTilt.x, p.y*uTilt.x-uTilt.y); }
vec2 uvOf(vec3 n){
  vec2 q = vec2(n.x*uHd.x + n.y*uHd.y, -n.x*uHd.y + n.y*uHd.x);
  return vec2((uLon + atan(q.x, n.z*uLat.x - q.y*uLat.y))/(2.*PI)+.5, .5-asin(clamp(q.y*uLat.x + n.z*uLat.y, -1., 1.))/PI);
}
`;
const SHADE = `
uniform sampler2D uT; out vec4 o;
vec3 tex(vec2 uv, float lod){
  if(lod > 0.) return textureLod(uT, uv, lod).rgb;
  vec2 sz = vec2(uH*2., uH), st = uv*sz - .5, i = floor(st), f = st - i;   // 크게 볼 때 네모 칸이 안 보이게 부드럽게(bicubic)
  vec2 w0 = (1.-f)*(1.-f)*(1.-f)/6., w1 = (4.-6.*f*f+3.*f*f*f)/6., w3 = f*f*f/6., w2 = 1.-w0-w1-w3;
  vec2 g0 = w0+w1, g1 = w2+w3, h0 = (i-.5+w1/g0)/sz, h1 = (i+1.5+w3/g1)/sz;
  vec3 soft = g0.y*(g0.x*textureLod(uT,h0,0.).rgb + g1.x*textureLod(uT,vec2(h1.x,h0.y),0.).rgb)
            + g1.y*(g0.x*textureLod(uT,vec2(h0.x,h1.y),0.).rgb + g1.x*textureLod(uT,h1,0.).rgb);
  return mix(textureLod(uT,uv,0.).rgb, soft, clamp(-lod,0.,1.));
}
vec3 shade(vec3 n, vec3 dir, float depth){   // dir: 카메라에서 땅으로
  float z = max(dot(n, -normalize(dir)), 0.);
  vec3 vn = vec3(n.x, n.y*uTilt.y + n.z*uTilt.x, -n.y*uTilt.x + n.z*uTilt.y);
  float sun = dot(vn, normalize(vec3(-.45,.5,.95)));
  if(uSat < .5) return mix(vec3(.11,.34,.74), vec3(.5,.8,1.), smoothstep(.2,1.,sun)*.85);   // 색칠 지도의 바다
  vec3 c = tex(uvOf(n), log2(uH*depth/(PI*uF)) - .35*log2(max(z,.05)) - .3);
  c *= mix(.42, 1.12, smoothstep(-.1, .85, sun));
  c = mix(c, vec3(.5,.78,1.), .7*pow(1.-z, 3.));
  return mix(min(c,1.), vec3(.62,.82,.98), (1.-exp(-max(depth/uD-1.2,0.)*.14))*smoothstep(0.,.5,uTilt.x));   // 먼 곳은 뿌옇게
}`;
const FS = GLSL + SHADE + `
void main(){
  vec3 v = rayAt(gl_FragCoord.xy), cp = camPos();
  float a = dot(v,v), b = dot(cp,v), c0 = 2.*uD*uTilt.y + uD*uD, disc = b*b - a*c0;
  float e = b < 0. ? -disc/a : c0, w = max(fwidth(e), 1e-7);           // e = (땅에서 떨어진 정도), 0보다 작으면 지구
  float thick = .13*clamp(uD*.5, .3, 1.), k = max(sqrt(1.+max(e,0.))-1., 0.)/thick, glow = k < 1. ? .75*(1.-k)*(1.-k) : 0.;
  vec4 air = vec4(vec3(.42,.74,1.)*glow, glow);
  if(e >= 0. || b >= 0.){ o = air; return; }
  float t = (-b - sqrt(max(disc,0.)))/a;
  o = mix(air, vec4(shade(normalize(cp+t*v), v, t),1.), smoothstep(0., 1.5*w, -e));
}`;
const MX = 240, MY = 160;   // 솟은 땅 그물(화면 기준이라 가까운 곳이 촘촘)
const VM = GLSL + `
uniform sampler2D uHt; uniform float uRel; out vec3 vN; out vec3 vR; out float vD;
void main(){
  // 세로줄마다 지평선 높이를 구해 거기서부터 아래로 그물을 친다(지평선 쪽을 더 촘촘히)
  float x = mix(-1.1, 1.1, float(gl_VertexID>>1)/${MX}.)*uVP.x*.5/uF, r = float(gl_InstanceID+(gl_VertexID&1))/${MY}.;
  float m = uD+uTilt.y, k = 2.*uD*uTilt.y + uD*uD, A = uTilt.x*uTilt.x - k, B = uTilt.x*m, K = m*m - k*(1.+x*x);
  float unit = uVP.y*.5/uF, top = min(1.05*unit, K/(B + sqrt(max(B*B-A*K,0.)))), y = mix(top, -1.4*unit, pow(r,1.5));
  vec3 v = rayAt(vec2(x,y)*uF+uC), cp = camPos();
  float a = dot(v,v), b = dot(cp,v), c0 = 2.*uD*uTilt.y + uD*uD, disc = b*b - a*c0;
  float t = (-b - sqrt(max(disc,0.)))/a; vec3 n = normalize(cp+t*v); float h = 0.;
  if(B*B >= A*K){ float foot = uVP.y*1.2/${MY}.*(.25+1.5*sqrt(r))*t/uF, z = max(dot(n,-normalize(v)), .04); h = textureLod(uHt, uvOf(n), max(0., log2(foot*2048./PI/sqrt(z)))).r; }
  vec3 p = n*(1.+h*uRel); float q = p.z-1.;
  vD = uD + p.y*uTilt.x - q*uTilt.y; vN = n; vR = p-cp;
  float n0 = .04*uD, f0 = uD+2.5;
  gl_Position = vec4(p.x*2.*uF/uVP.x, (p.y*uTilt.y+q*uTilt.x)*2.*uF/uVP.y, (f0+n0)/(f0-n0)*vD - 2.*f0*n0/(f0-n0), vD);
}`;
const FM = GLSL + SHADE + `
in vec3 vN; in vec3 vR; in float vD;
void main(){ o = vec4(shade(normalize(vN), vR, vD), 1.); }`;
let prS = null, prM = null, hTex = null;
function initGL(){
  try{
    gl = glc.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false}); if(!gl) return;
    const sh = (t,src)=>{ const x = gl.createShader(t); gl.shaderSource(x,src); gl.compileShader(x); if(!gl.getShaderParameter(x,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const make = (vs,fs)=>{ const p = gl.createProgram(); gl.attachShader(p,sh(gl.VERTEX_SHADER,vs)); gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs)); gl.linkProgram(p); if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}; ['uC','uLat','uHd','uTilt','uVP','uD','uF','uLon','uH','uSat','uT','uHt','uRel'].forEach(n=>u[n]=gl.getUniformLocation(p,n)); gl.useProgram(p); gl.uniform1i(u.uT,0); gl.uniform1i(u.uHt,1); return {p,u}; };
    prS = make('#version 300 es\nvoid main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(p*2.-1.,0.,1.); }', FS);
    prM = make(VM, FM); hTex = null;
    gl.bindVertexArray(gl.createVertexArray());
  }catch(e){ console.warn('globe3d', e); gl = null; return; }
  if(!glc.dataset.w){ glc.dataset.w = 1;
    glc.addEventListener('webglcontextlost', e=>{ e.preventDefault(); texH = 0; dirty = true; });   // 그동안 색칠 지도로
    glc.addEventListener('webglcontextrestored', ()=>{ lowMem = true; initGL(); dirty = true; });
  }
  // 작은 사진을 먼저 보여 주고, 큰 사진은 기기 메모리에 맞는 크기로 바꾼다
  const mem = navigator.deviceMemory || 8, max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const want = Math.min(max, lowMem || mem<=2 ? 4096 : mem<=4 ? 6144 : 8192);
  photo('earth/earth-2k.webp',2048).catch(()=>{}).then(()=>loadHeight(Math.min(max,4096))).catch(()=>{}).then(()=>photo('earth/earth-8k.webp',want)).catch(()=>{});   // 하나를 못 받아도 나머지로
}
const glOk = ()=>!!gl && !gl.isContextLost();
// 땅 높이(기울였을 때 산이 솟아 보이게). 못 받으면 평평한 채로 기울어진다.
async function loadHeight(w){
  const r = await fetch('earth/height-4k.webp'); if(!r.ok) throw new Error('height');
  const im = await createImageBitmap(await r.blob()), k = document.createElement('canvas'); k.width = 2048; k.height = 1024;
  const x = k.getContext('2d',{willReadFrequently:true}); x.drawImage(im,0,0,2048,1024); const px = x.getImageData(0,0,2048,1024).data, a = new Uint8Array(2048*1024);
  for(let i=0;i<a.length;i++) a[i] = px[i*4];
  if(gl.isContextLost()) return;
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,t);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,gl.RED,gl.UNSIGNED_BYTE,w<im.width?k:im); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0); im.close(); hTex = t; HT = a; dirty = true; kick();
}
let lowMem = false;
async function photo(url, w){
  const r = await fetch(url); if(!r.ok) throw new Error('photo');
  const blob = await r.blob(), h = w/2; let im;
  try{ im = await createImageBitmap(blob,{resizeWidth:w,resizeHeight:h,resizeQuality:'high'}); }
  catch(e){ im = await createImageBitmap(blob); if(im.width>w){ const k = document.createElement('canvas'); k.width = w; k.height = h; k.getContext('2d').drawImage(im,0,0,w,h); im.close(); im = k; } }
  if(gl.isContextLost()) return;
  const old = gl.getParameter(gl.TEXTURE_BINDING_2D);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  if(old) gl.deleteTexture(old);
  texH = im.height; if(im.close) im.close(); dirty = true; kick();
}
const satOn = ()=>sat && glOk() && texH>0;
function drawPhoto(v){
  const w = glc.width, h = glc.height; gl.viewport(0,0,w,h); gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  const S = satOn(), use = ({p,u})=>{ gl.useProgram(p);
    gl.uniform2f(u.uC,w/2,h/2); gl.uniform2f(u.uVP,w,h); gl.uniform1f(u.uD,v.d); gl.uniform1f(u.uF,v.f*w/W); gl.uniform2f(u.uTilt,v.st,v.ct);
    gl.uniform1f(u.uLon, ((lon0+Math.PI)%TAU+TAU)%TAU-Math.PI); gl.uniform1f(u.uH, texH||1); gl.uniform1f(u.uSat,S?1:0);
    gl.uniform2f(u.uLat,v.cp0,v.sp0); gl.uniform2f(u.uHd,v.ch,v.sh); };
  use(prS); gl.disable(gl.DEPTH_TEST); gl.drawArrays(gl.TRIANGLES,0,3);
  if(v.rel>0 && hTex){   // 솟은 땅
    use(prM); gl.uniform1f(prM.u.uRel,v.rel);
    gl.enable(gl.DEPTH_TEST); gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,2*(MX+1),MY);
  }
}
function drawSky(k){
  const bg = k.createLinearGradient(0,0,0,H); bg.addColorStop(0,'#02040f'); bg.addColorStop(1,'#0a1333');
  k.fillStyle = bg; k.fillRect(0,0,W,H);
  for(const s of stars){ k.globalAlpha = s[3]; k.fillStyle = '#fff'; k.beginPath(); k.arc(s[0]*W, s[1]*H, s[2]*.8, 0, TAU); k.fill(); }
  k.globalAlpha = 1;
}

/* ───── 그리기 ───── */
// (x,y,z) 방향의 지평선 위 점을 카메라 좌표로. 화면 좌표를 돌려준다(카메라 뒤면 null)
function horizon(v,x,y,z){
  const cy = v.Cy/v.D, cz = v.Cz/v.D, k = y*cy+(z||0)*cz; let uy = y-k*cy, uz = (z||0)-k*cz; const m = Math.hypot(x,uy,uz)||1, r = Math.sqrt(1-1/(v.D*v.D));
  cam(v, x/m*r, cy/v.D+uy/m*r, cz/v.D+uz/m*r, 1);
  return VD>v.near ? [v.cx+v.f*VX/VD, v.cy-v.f*VU/VD] : null;
}
// 화면에 보일 수 있는 땅 조각인지
function seen(v, q){
  if(v.nx===undefined){   // 카메라 바로 아래 땅과, 거기서 보이는 가장 먼 곳까지의 각도
    const y = v.Cy/v.D, z = v.Cz/v.D, ex = y*v.sh, ny = y*v.ch, a = z*v.cp0 - ny*v.sp0;   // 동·북·위 → 지구 좌표
    v.nx = a*v.c0 - ex*v.s0; v.ny = a*v.s0 + ex*v.c0; v.nz = z*v.sp0 + ny*v.cp0;
    const b = Math.atan(Math.hypot(W,H)/2/v.f), k = v.D*Math.sin(b); v.far = v.t>.01 || k>=1 ? Math.acos(1/v.D) : Math.asin(k)-b;
  }
  return Math.acos(clamp(q.vx*v.nx+q.vy*v.ny+q.vz*v.nz,-1,1)) < q.rad + v.far + .01;
}
const lod = (v,q)=>q.far && v.R*D2R<16 ? q.far : q;
function drawBorders(v, list){   // 선만: 뒤쪽·날짜변경선 자른 자리는 긋지 않는다
  g.beginPath();
  for(const o of list) for(const q0 of o.polys){
    if(!seen(v,q0) || q0.rad*v.R<1.2) continue;
    const q = lod(v,q0), n = q.n, h = v.rel ? heights(q) : null; let pen = false, pc = 0;
    for(let k=0;k<=n;k++){ const i = k===n?0:k;
      put(v,q.sLo[i],q.cLo[i],q.sLa[i],q.cLa[i],h?h[i]*v.rel:0);
      if(FRONT<0 || VD<v.near){ pen = false; pc = 0; continue; }
      const X = v.cx + v.f*VX/VD, Y = v.cy - v.f*VU/VD;
      if(pen && !(pc && q.cut[i])) g.lineTo(X,Y); else g.moveTo(X,Y);
      pen = true; pc = q.cut[i];
    }
  }
}
function drawCountry(v, o, fill, stroke, lw){
  g.beginPath(); let any = false; const near = v.near;
  for(const q0 of o.polys){
    if(!seen(v,q0)) continue;
    const q = lod(v,q0), n = q.n, h = v.rel ? heights(q) : null; let first = true, front = false, px=0,pu=0,pd=0;
    const to = (x,u,d)=>{ const X = v.cx+v.f*x/d, Y = v.cy-v.f*u/d; if(first){ g.moveTo(X,Y); first = false; } else g.lineTo(X,Y); };
    for(let k=0;k<=n;k++){ const i = k===n?0:k;
      put(v,q.sLo[i],q.cLo[i],q.sLa[i],q.cLa[i],h?h[i]*v.rel:0);
      if(FRONT>=0) front = true; else horizon(v,NX,NY,NZ);          // 뒤로 넘어간 점은 지평선에 붙인다
      const x = VX, u = VU, d = VD;
      if(k && (pd<near)!==(d<near)){ const t = (near-pd)/(d-pd); to(px+(x-px)*t, pu+(u-pu)*t, near); }   // 카메라 뒤쪽은 잘라 낸다
      if(d>=near && k<n) to(x,u,d);
      px = x; pu = u; pd = d;
    }
    if(front && !first){ g.closePath(); any = true; }
  }
  if(!any) return;
  if(fill){ g.fillStyle = fill; g.fill(); }
  if(stroke){ g.lineWidth = lw; g.strokeStyle = stroke; g.lineJoin = 'round'; g.stroke(); }
}
function draw(){
  const v = view(), {cx,cy} = v, R = v.disc, G = glOk();   // R = 화면에 보이는 지구 반지름
  g.setTransform(dpr,0,0,dpr,0,0);
  findMarks(v);
  if(hoverPt){ const mv = fly||vLon||vLat; hov = mv ? null : hit(hoverPt.x,hoverPt.y); hovCity = mv ? null : cityAt(hoverPt.x,hoverPt.y); }   // 지구가 움직이면 마우스 아래 나라도 바뀐다
  const S = satOn(); glc.style.visibility = G?'visible':'hidden'; g.clearRect(0,0,W,H);
  if(G) drawPhoto(v); else {
  // 대기(푸른 빛)
  const at = g.createRadialGradient(cx,cy,R*.97,cx,cy,R*1.13); at.addColorStop(0,'rgba(120,200,255,.65)'); at.addColorStop(1,'rgba(120,200,255,0)');
  g.fillStyle = at; g.beginPath(); g.arc(cx,cy,R*1.13,0,TAU); g.fill();
  // 바다
  const sea = g.createRadialGradient(cx-R*.35,cy-R*.4,R*.1,cx,cy,R); sea.addColorStop(0,'#8fd3ff'); sea.addColorStop(.55,'#3f95e8'); sea.addColorStop(1,'#1d58bd');
  g.fillStyle = sea; g.beginPath(); g.arc(cx,cy,R,0,TAU); g.fill();
  }
  g.save(); if(!G){ g.beginPath(); g.arc(cx,cy,R,0,TAU); g.clip(); }
  if(showGrid) drawGrid(v);
  // 나라
  if(S){ drawBorders(v,countries); g.lineJoin = 'round'; g.lineWidth = 2.4; g.strokeStyle = 'rgba(0,0,0,.28)'; g.stroke(); g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,.75)'; g.stroke(); }
  else for(const o of countries) drawCountry(v, o, (o===shapeOf(sel&&sel[0]))?null:o.color, 'rgba(255,255,255,.9)', zoom>3?1.6:1);
  if(hov && (!sel || hov!==sel)){ const o = shapeOf(hov[0]); if(o) drawCountry(v,o,S?'rgba(255,255,255,.28)':'rgba(255,255,255,.55)',null,0); }
  if(sel){ const o = shapeOf(sel[0]); if(o && S){ drawCountry(v,o,'rgba(255,255,255,.16)',null,0); drawBorders(v,[o]); g.lineWidth = 5; g.strokeStyle = '#ff5f9a'; g.stroke(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); } else if(o) drawCountry(v,o,'#ff8fb8','#fff',3); }
  // 작은 나라 표시점
  const dots = [];
  C.forEach(c=>{ const gg = GEO[c[0]]; if(!gg || gg[2]>7) return; const p = projPt(v,gg[0]*D2R,gg[1]*D2R); if(p[2]>.05) dots.push([p,c]); });
  if(zoom>=1.6) dots.forEach(([p,c])=>{ const on = c===sel; g.beginPath(); g.arc(p[0],p[1],on?7:4.5,0,TAU); g.fillStyle = on?'#ff5f9a':'#ff9c3a'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); });
  // 빛과 그림자(색칠 지도)
  if(!S && v.t<.2){
  g.globalAlpha = 1-v.t/.2; g.beginPath(); g.arc(cx,cy,R,0,TAU); g.clip();
  const shade = g.createRadialGradient(cx-R*.3,cy-R*.35,R*.5,cx,cy,R); shade.addColorStop(0,'rgba(20,30,110,0)'); shade.addColorStop(1,'rgba(20,30,110,.5)');
  g.fillStyle = shade; g.fillRect(cx-R,cy-R,2*R,2*R);
  const hi = g.createRadialGradient(cx-R*.4,cy-R*.45,0,cx-R*.4,cy-R*.45,R*.4); hi.addColorStop(0,'rgba(255,255,255,.35)'); hi.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle = hi; g.fillRect(cx-R,cy-R,2*R,2*R);
  }
  g.restore();
  drawMarks(); if(showNames) drawLabels(v);
  if(hovCity && hoverPt){ if(hovCity[3]!==selCity) tip(ICON[hovCity[3][3]]+hovCity[3][0], hoverPt.x+14, hoverPt.y+18); }
  else if(hov && hov!==sel && hoverPt) tip(hov[1], hoverPt.x+14, hoverPt.y+18);
  // 나침반·기울기 단추
  ov.querySelector('#g3tilt').classList.toggle('on', tilt>.05);
  const nd = ov.querySelector('#g3needle'); if(nd) nd.style.transform = 'rotate('+(-hd)+'rad)';
}
function drawGrid(v){
  g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,.35)';
  const line = (pts)=>{ g.beginPath(); let pen = false; for(const [la,lo] of pts){ const p = projPt(v,la,lo); if(p[2]<0){ pen = false; continue; } if(!pen){ g.moveTo(p[0],p[1]); pen = true; } else g.lineTo(p[0],p[1]); } g.stroke(); };
  for(let lo=-180; lo<180; lo+=30){ const a=[]; for(let la=-90; la<=90; la+=3) a.push([la*D2R,lo*D2R]); line(a); }
  for(let la=-60; la<=60; la+=30){ const a=[]; for(let lo=-180; lo<=180; lo+=3) a.push([la*D2R,lo*D2R]); g.strokeStyle = la===0?'rgba(255,230,120,.8)':'rgba(255,255,255,.35)'; g.lineWidth = la===0?2:1; line(a); }
}
function label(txt, x, y, fs, fill, stroke){
  g.font = '400 '+fs+'px Jua, "Gowun Dodum", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = Math.max(3,fs*.28); g.lineJoin = 'round'; g.strokeStyle = stroke; g.strokeText(txt,x,y); g.fillStyle = fill; g.fillText(txt,x,y);
}
// 그 자리가 땅인지(이름이 남의 나라 위에 놓이지 않게)
function landAt(x,y){
  const ll = unproject(x,y); if(!ll) return false; const lon = ((ll[1]+Math.PI)%TAU+TAU)%TAU-Math.PI;
  return countries.some(o=>o.polys.some(q=>inPoly(q,lon,ll[0])));
}
// 고른 나라에서 가장 큰 땅의 화면 네모(이름을 바로 옆에 붙이려고)
function selBox(v,c){
  const o = shapeOf(c[0]); if(!o || !o.polys.length) return null;
  const q = o.polys.reduce((m,x)=>x.rad>m.rad?x:m); let b = [1e9,1e9,-1e9,-1e9];
  for(let i=0;i<q.n;i+=q.n>400?4:1){ const p = projPt(v,q.la[i],q.lo[i]); if(p[2]<0) continue; b = [Math.min(b[0],p[0]),Math.min(b[1],p[1]),Math.max(b[2],p[0]),Math.max(b[3],p[1])]; }
  return b[0]<1e9 ? b : null;
}
// 지금 보여 줄 도시 고르기: 고른 나라의 도시 → 다른 나라 수도 → (가까이서) 다른 도시. 서로 붙으면 뒤의 것은 뺀다
const PLACE = new Set(['kr','kp'].flatMap(k=>((window.CITY&&CITY[k])||[]).map(t=>t[0])));
function findMarks(v){
  marks = []; if(!showNames) labs = []; if(!showNames || zoom<1.6) return;
  const add = (c,t,gap)=>{
    const p = projPt(v,t[1]*D2R,t[2]*D2R); if(p[2]<.06 || p[0]<-10 || p[0]>W+10 || p[1]<-10 || p[1]>H+10) return;
    if(marks.some(m=>Math.hypot(m[0]-p[0],m[1]-p[1])<gap)) return;
    const gg = GEO[c[0]];   // 작은 나라: 표시점과 겹치면 나라가 먼저. 나라를 고른 다음에 도시가 나온다
    if(c!==sel && gg && gg[2]<=7){ const q = projPt(v,gg[0]*D2R,gg[1]*D2R); if(Math.hypot(q[0]-p[0],q[1]-p[1])<20) return; }
    marks.push([p[0],p[1],c,t]);
  };
  if(selCity) add(sel,selCity,0);
  if(sel) for(const now of [true,false]) citiesOf(sel).forEach(t=>{ if(t!==selCity && (groupOf(t)===grp)===now) add(sel,t,now?11:20); });   // 카드에서 고른 묶음(도시·섬·산)이 먼저
  if(zoom>=3.2 && sel!==byCode.kp) citiesOf(byCode.kp).forEach(t=>t[0]==='백두산' && add(byCode.kp,t,20));
  if(zoom>=2.4) C.forEach(c=>{ if(c!==sel && GEO[c[0]]) citiesOf(c).forEach(t=>t[3]===1 && add(c,t,26)); });
  if(zoom>=4.5) C.forEach(c=>{ if(c!==sel && GEO[c[0]]) citiesOf(c).forEach(t=>t[3]===1 || add(c,t,34)); });
}
function drawMarks(){
  for(const [x,y,c,t] of marks){
    const on = t===selCity, k = c===sel ? 1 : .8;
    if(on){ g.beginPath(); g.arc(x,y,15,0,TAU); g.fillStyle = 'rgba(255,95,154,.45)'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke(); }
    g.beginPath();
    if(t[3]===3){ g.moveTo(x,y-8*k); g.lineTo(x+8*k,y+6*k); g.lineTo(x-8*k,y+6*k); g.closePath(); }
    else if(t[3]===1){ for(let i=0;i<10;i++){ const r = (i&1?4.2:9.5)*k, a = -Math.PI/2+i*Math.PI/5; g[i?'lineTo':'moveTo'](x+r*Math.cos(a),y+r*Math.sin(a)); } g.closePath(); }
    else g.arc(x,y,5*k,0,TAU);
    g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = 'rgba(60,25,0,.85)'; g.stroke(); g.fillStyle = ['#fff','#ffd23f','#5fe3c8','#ffa95c'][t[3]]; g.fill();
  }
}
const NUDGE = [[0,0],[0,-18],[0,18],[0,-32],[0,32]].concat([0,-14,14,-28,28,-42,42,-56,56].flatMap(y=>[[-22,y],[22,y],[-44,y],[44,y]])).concat([[0,-48],[0,48],[0,-64],[0,64]]);
function drawLabels(v){
  labs = [];
  const bump = r=>marks.some(m=>m[0]>r[0]-8&&m[0]<r[0]+r[2]+8&&m[1]>r[1]-7&&m[1]<r[1]+r[3]+7);
  const S = satOn(), dark = 'rgba(8,16,40,.85)';
  // 대륙·바다 이름(멀리서 볼 때)
  const boxes = [], a = clamp((1.9-zoom)/0.6, 0, 1);
  if(a>0){ g.globalAlpha = a; for(const [t,la,lo,k] of NAMES){ const p = projPt(v,la*D2R,lo*D2R); if(p[2]<.2) continue; if(a>.3){ const f = clamp(base*zoom*.085,15,30); boxes.push([p[0]-t.length*f*.55,p[1]-f*.65,t.length*f*1.1,f*1.3]); } if(k==='c') label(t,p[0],p[1],clamp(base*zoom*.085,15,30),S?'#ffe9a8':'#2f7a54',S?dark:'rgba(255,255,255,.95)'); else label(t,p[0],p[1],clamp(base*zoom*.07,13,24),'#e6f4ff','rgba(20,70,150,.85)'); } g.globalAlpha = 1; }
  // 나라 이름(크기에 맞춰 겹치지 않게)
  const list = [];
  C.forEach(c=>{ const gg = GEO[c[0]]; if(!gg) return; const p = projPt(v,gg[0]*D2R,gg[1]*D2R); if(p[2]<.12) return; list.push([c,gg,p]); });
  list.sort((x,y)=>(y[0]===sel)-(x[0]===sel) || (y[0][0]==='kr')-(x[0][0]==='kr') ||   // 우리나라 이름은 늘 먼저
    y[1][2]-x[1][2]);
  for(const [c,gg,p] of list){
    const apparent = Math.max(gg[2],5)*D2R*v.R*.9*Math.min(1.2,p[3]), isSel = c===sel;
    if(!isSel && c[0]!=='kr' && apparent<40) continue;
    if(p[0]<-40||p[0]>W+40||p[1]<-20||p[1]>H+20) continue;
    const fs = clamp(apparent/ (c[1].length+1.5), 12, 22)+(isSel?3:0), w = c[1].length*fs*1.05+8, h = fs*1.3;
    let lx = p[0], ly = p[1];
    if(isSel){ let b = selBox(v,c); if(!b || b[2]<0 || b[0]>W || b[3]<0 || b[1]>H) b = [p[0]-8,p[1]-8,p[0]+8,p[1]+8]; { lx = (b[0]+b[2])/2; ly = (b[1]+b[3])/2; if(b[3]-b[1]<(v.t>.1?60:110) || b[2]-b[0]<w){ const rx = b[2]+w/2+6, lf = b[0]-w/2-6; const okR = rx+w/2<W-60, okL = lf-w/2>60; if(okR || okL) lx = !okR || (okL && landAt(rx,ly) && !landAt(lf,ly)) ? lf : rx; } } }   // 작은 나라는 이름을 바로 옆에
    for(const [dx,dy] of isSel ? NUDGE : NUDGE.slice(0,5)) if(!bump([lx+dx-w/2,ly+dy-h/2,w,h])){ lx += dx; ly += dy; break; }   // 도시 표시를 가리지 않게
    const r = [lx-w/2,ly-h/2,w,h];
    if(!isSel && boxes.some(b=>r[0]<b[0]+b[2]&&r[0]+r[2]>b[0]&&r[1]<b[1]+b[3]&&r[1]+r[3]>b[1])) continue;
    boxes.push(r); labs.push([r,c]);
    label(c[1],lx,ly,fs,S?(isSel?'#ffe45c':'#fff'):(isSel?'#d6246e':'#3b2a5c'),S?dark:'rgba(255,255,255,.95)');
  }
  // 도시 이름: 표시의 오른쪽·왼쪽·아래·위 가운데 빈 곳에
  for(const m of marks) boxes.push([m[0]-6,m[1]-6,12,12]);
  for(const [x,y,c,t] of marks){
    if(t[0]===c[1] && c===sel) continue;   // 싱가포르처럼 나라 이름과 같으면 한 번만
    const on = t===selCity, fs = on?18:c===sel?16:13, w = t[0].length*fs*.95+6, h = fs*1.25;
    const at = [[x+13+w/2,y],[x-13-w/2,y],[x,y+12+h/2],[x,y-12-h/2]].find(([a,b])=>a-w/2>0 && a+w/2<W && !boxes.some(q=>a-w/2<q[0]+q[2]&&a+w/2>q[0]&&b-h/2<q[1]+q[3]&&b+h/2>q[1])) || (on ? [x,y-14-h/2] : null);
    if(!at) continue; { const r = [at[0]-w/2,at[1]-h/2,w,h]; boxes.push(r); labs.push([r,c,t]); }
    label(t[0],at[0],at[1],fs,S?['#fff','#ffe9a0','#b5fff0','#ffd2a3'][t[3]]:['#3b2a5c','#9a5a00','#00705c','#a8480a'][t[3]],S?dark:'rgba(255,255,255,.95)');
  }
  if(S && zoom>=1.3) for(const [t,la,lo] of LANDFORMS){
    if(PLACE.has(t)) continue;   // cities.js 에 설명이 있는 섬·산은 위에서 그렸다
    const p = projPt(v,la*D2R,lo*D2R); if(p[2]<.35) continue;
    const peak = /[가-힣]산$/.test(t); const isle = /도$/.test(t); if(peak && zoom<3.2 || isle && zoom<6) continue;
    const fs = 13, w = (t.length+1.5)*fs, y = t==='독도'?p[1]+13:peak||isle?p[1]-12:p[1], r = [p[0]-w/2,y-9,w,18];
    if(boxes.some(b=>r[0]<b[0]+b[2]&&r[0]+r[2]>b[0]&&r[1]<b[1]+b[3]&&r[1]+r[3]>b[1])) continue;
    boxes.push(r); if(peak){ g.fillStyle = '#ffd9a0'; g.strokeStyle = dark; g.lineWidth = 2; g.beginPath(); g.moveTo(p[0],p[1]-4); g.lineTo(p[0]+5,p[1]+4); g.lineTo(p[0]-5,p[1]+4); g.closePath(); g.stroke(); g.fill(); }
    if(isle){ g.fillStyle = '#fff'; g.beginPath(); g.arc(p[0],p[1],2.5,0,TAU); g.fill(); }
    label(t,p[0],y,fs,'#ffd9a0',dark);
  }
}
function tip(txt,x,y){
  g.font = '400 18px Jua, "Gowun Dodum", sans-serif'; const w = g.measureText(txt).width+20;
  x = Math.min(x, W-w-6); y = Math.min(y, H-34);
  g.fillStyle = 'rgba(255,255,255,.96)'; g.beginPath(); g.roundRect ? g.roundRect(x,y,w,30,15) : g.rect(x,y,w,30); g.fill();
  g.fillStyle = '#4a3b6b'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(txt,x+10,y+16);
}

/* ───── 반복 ───── */
function kick(){ if(!raf && open) raf = requestAnimationFrame(loop); }
function loop(t){
  raf = 0; if(!open) return;
  const dt = lastT ? Math.min(50,t-lastT) : 16; lastT = t;
  let busy = false;
  if(fly){
    const k = clamp((performance.now()-fly.t0)/fly.ms,0,1), e = k<.5 ? 2*k*k : 1-Math.pow(-2*k+2,2)/2;
    lon0 = fly.lon+fly.dl*e; lat0 = fly.lat+fly.dp*e; zoom = Math.exp(fly.lz+fly.dz*e); hd = fly.h+fly.dh*e; tilt = fly.t+fly.dt*e;
    if(k>=1){ fly = null; hd = ((hd+Math.PI)%TAU+TAU)%TAU-Math.PI; } busy = true; dirty = true;
  } else if(vLon||vLat){
    lon0 += vLon*dt; lat0 = clamp(lat0+vLat*dt,-1.48,1.48); const f = Math.pow(.992,dt); vLon *= f; vLat *= f;
    if(Math.abs(vLon)<2e-6/Math.max(1,zoom) && Math.abs(vLat)<2e-6/Math.max(1,zoom)) vLon = vLat = 0; busy = true; dirty = true;
  } else if(auto && !down()){ if(tilt>.3 && zoom>2) hd += dt*.00016; else lon0 += dt*0.00011/Math.max(1,zoom*.6);   // 기울였을 때는 그 자리를 빙 둘러본다
    busy = true; dirty = true; }
  if(dirty){ dirty = false; draw(); }
  if(open && (busy || dirty)) raf = requestAnimationFrame(loop); else raf = 0;
}
const down = ()=>false;
/* 입력이 있을 때 다시 그리도록: dirty 가 바뀌면 루프를 깨운다 */
const _dirtyWatch = setInterval(()=>{ if(open && (dirty||fly) && !raf) kick(); }, 40);

/* ───── 열고 닫기 ───── */
function openGlobe(code){
  if(!built){ build(); ui(); built = true; }
  open = true; ov.classList.add('open'); document.body.style.overflow = 'hidden';
  resize(); lastT = 0; dirty = true;
  const hint = ov.querySelector('#g3hint'); hint.style.opacity = 1;
  window.aieduLog && aieduLog('use','globe3d');
  const c = code && byCode[code];
  if(c){ auto = false; ov.querySelector('#g3auto').classList.remove('on'); const gg = GEO[c[0]]; lon0 = gg[1]*D2R; lat0 = gg[0]*D2R; hd = 0; zoom = 1; pick(c,true); }
  else if(typeof current!=='undefined' && current){ const gg = GEO[current[0]]; if(gg){ lon0 = gg[1]*D2R; lat0 = gg[0]*D2R; } }
  kick();
}
function close(){
  open = false; if(ov){ ov.classList.remove('open'); } stopSpeak && stopSpeak();
  cancelAnimationFrame(raf); raf = 0;
}
window.openGlobe3D = openGlobe;
window.closeGlobe3D = close;
document.addEventListener('DOMContentLoaded', wire);
if(document.readyState!=='loading') wire();
function wire(){
  const b = document.getElementById('earth'); if(b && !b.dataset.w){ b.dataset.w = 1; b.onclick = ()=>openGlobe(); }
  const w = document.querySelector('.welcome'); if(w && !w.dataset.w){ w.dataset.w = 1; w.style.cursor = 'pointer'; w.addEventListener('click', ()=>openGlobe()); }
}
})();
