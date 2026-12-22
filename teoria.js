/* Skore · teoría, cifrados y dibujos de acordes compartidos por aprender.html y cargar.html.
   Salió de index.html: si se corrige algo allá (parse, chordInfo, diagramas), pasarlo también acá. */
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={get(k,d){try{const v=localStorage.getItem('skore.'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem('skore.'+k,JSON.stringify(v))}catch(e){}}};
const int=v=>{const n=Math.trunc(Number(v));return Number.isFinite(n)?n:0};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,int(v)));
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
/* ---------- teoría ---------- */
const INST=[['guitarra','Guitarra'],['ukelele','Ukelele'],['bajo','Bajo'],['piano','Piano'],['voz','Voz'],
  ['trompeta','Trompeta'],['trombon','Trombón'],['saxsop','Saxo soprano'],['saxalto','Saxo alto'],['saxtenor','Saxo tenor'],['saxbar','Saxo barítono']];
/* vientos: t = semitonos que se suben para escribir (Bb +2, Eb +9), clave de sol o de fa */
const HORN={trompeta:{t:2,k:'Si♭',clef:'G'},trombon:{t:0,k:'Do',clef:'F'},saxsop:{t:2,k:'Si♭',clef:'G'},saxalto:{t:9,k:'Mi♭',clef:'G'},saxtenor:{t:2,k:'Si♭',clef:'G'},saxbar:{t:9,k:'Mi♭',clef:'G'}};
const INAME=Object.assign(Object.fromEntries(INST),{todos:'Todos',vientos:'Vientos'});
const SH=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],FL=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const PCS={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const pcOf=n=>(PCS[n[0]]+(n[1]==='#'?1:n[1]==='b'?-1:0)+12)%12;
const CH=/^[A-G][#b]?(?:maj|min|m|M|dim|aug|sus|add|°|ø|\+|-|\d|\(|\)|[#b]|Δ)*(?:\/[A-G][#b]?)?$/;
const FILL=/^(\||x\d+|\(x\d+\)|-+|N\.?C\.?|%|\.+)$/i;
const DUR=/\*(\d+(?:[.,]\d+)?)$/;
const isChord=t=>!!t&&CH.test(String(t).replace(DUR,''));
const isChordLine=l=>{const t=l.trim().split(/\s+/).filter(Boolean);return t.length>0&&t.some(isChord)&&t.every(x=>isChord(x)||FILL.test(x))};
const NOTE_RE=/^(guitarra|bajo|piano|teclados?|bater[ií]a|voz|ukelele|todos|vientos|metales|trompeta|tromb[oó]n|saxo?\s*(?:soprano|alto|tenor|bar[ií]tono)|saxo?)\s*:\s*(.+)$/i;
const isHead=l=>{const m=l.trim().match(/^\[([^\]]+)\]$/);return !!m&&!isChord(m[1].trim())};
const normInst=s=>{s=s.toLowerCase().replace(/\s+/g,' ');if(s.startsWith('tecl'))return 'piano';if(s.startsWith('bat'))return 'bateria';if(s.startsWith('tromb'))return 'trombon';if(s==='metales')return 'vientos';
  if(s.startsWith('sax')){const m=s.match(/(sop|alto|tenor|bar)/);return m?{sop:'saxsop',alto:'saxalto',tenor:'saxtenor',bar:'saxbar'}[m[1]]:'vientos'}return s};
const noteFor=(i,x)=>x===i||x==='todos'||(i==='ukelele'&&x==='guitarra')||(HORN[i]&&x==='vientos');

function chordInfo(name){
  const m=String(name).match(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/);if(!m||!isChord(name))return null;
  const r=pcOf(m[1]),q=m[2],b=m[3]?pcOf(m[3]):r;
  let third=4,fifth=7;const ext=[];const half=/ø|m7b5/.test(q);let dim7=false;
  if(/^(m(?!aj)|min|-)/.test(q))third=3;
  if(/sus2/.test(q))third=2;else if(/sus/.test(q))third=5;
  if(/dim|°/.test(q)){third=3;fifth=6;if(/(dim|°)7/.test(q)){ext.push(9);dim7=true}}
  if(half){third=3;fifth=6;ext.push(10)}
  if(/aug|\+|#5/.test(q))fifth=8;
  if(/b5/.test(q))fifth=6;
  if(!dim7&&!half){
    const maj7=/maj|M7|Δ/.test(q),num=(q.match(/13|11|9|7|6/)||[])[0];
    if(/add(9|2)/.test(q))ext.push(14);
    else if(maj7){ext.push(11);if(/9|11|13/.test(q))ext.push(14)}
    else if(num==='6'){ext.push(9);if(/6\/?9/.test(q))ext.push(14)}
    else if(num==='7')ext.push(10);
    else if(num==='9')ext.push(10,14);
    else if(num==='11')ext.push(10,17);
    else if(num==='13')ext.push(10,21);
    if(/add(11|4)/.test(q))ext.push(17);
  }
  if(/b9/.test(q))ext.push(13);
  const iv=[...new Set([0,third,fifth,...ext])].sort((a,c)=>a-c);
  const req=[...new Set([0,third,...ext.filter(e=>e!==17&&e!==21)].map(x=>(r+x)%12))];
  const tones=[...new Set([...iv.map(x=>(r+x)%12),b])];
  return {r,b,iv,req,tones,minor:third===3};
}

const TUN={guitarra:[40,45,50,55,59,64],ukelele:[67,60,64,69]};
const QUAL={'0,4,7':'maj','0,3,7':'m','0,4,7,10':'7','0,3,7,10':'m7','0,4,7,11':'maj7','0,5,7':'sus4','0,2,7':'sus2','0,5,7,10':'7sus4'};
const OPEN={'0:maj':'x32010','9:maj':'x02220','7:maj':'320003','4:maj':'022100','2:maj':'xx0232','9:m':'x02210','4:m':'022000','2:m':'xx0231',
  '0:7':'x32310','9:7':'x02020','7:7':'320001','4:7':'020100','2:7':'xx0212','11:7':'x21202','9:m7':'x02010','4:m7':'020000','2:m7':'xx0211',
  '0:maj7':'x32000','9:maj7':'x02120','2:maj7':'xx0222','5:maj7':'xx3210','7:maj7':'320002','9:sus4':'x02230','2:sus4':'xx0233','4:sus4':'022200',
  '9:sus2':'x02200','2:sus2':'xx0230','2:7sus4':'xx0213','9:7sus4':'x02030','4:7sus4':'020200'};
const ESH={maj:'022100',m:'022000','7':'020100',m7:'020000',maj7:'021100',sus4:'022200','7sus4':'020200'};
const ASH={maj:'x02220',m:'x02210','7':'x02020',m7:'x02010',maj7:'x02120',sus4:'x02230',sus2:'x02200','7sus4':'x02030'};
const shp=(s,f)=>[...s].map(c=>c==='x'?-1:+c+f);
function shapeFor(ci){
  if(ci.b!==ci.r)return null;const q=QUAL[ci.iv.join(',')];if(!q)return null;
  if(OPEN[ci.r+':'+q])return shp(OPEN[ci.r+':'+q],0);
  const fe=(ci.r-4+12)%12,fa=(ci.r-9+12)%12,c=[];
  if(ESH[q])c.push([fe,ESH[q]]);if(ASH[q])c.push([fa,ASH[q]]);
  c.sort((a,b)=>a[0]-b[0]);return c.length?shp(c[0][1],c[0][0]):null;
}
const vcache={};
function voicing(inst,name){
  const key=inst+'|'+name;if(key in vcache)return vcache[key];
  const ci=chordInfo(name);if(!ci)return vcache[key]=null;
  if(inst==='guitarra'){const sh=shapeFor(ci);if(sh)return vcache[key]=sh}
  const tun=TUN[inst],g=inst==='guitarra',n=tun.length;let best=null,bs=1e9;
  const score=fr=>{
    let k=0;while(k<n&&fr[k]<0)k++;
    for(let j=k;j<n;j++)if(fr[j]<0)return 1e9;
    if(g?n-k<4:k>0)return 1e9;
    const pcs=new Set();for(let j=k;j<n;j++)pcs.add((tun[j]+fr[j])%12);
    for(const q of ci.req)if(!pcs.has(q))return 1e9;
    if(g&&(tun[k]+fr[k])%12!==ci.b)return 1e9;
    const fd=fr.filter(f=>f>0),mn=fd.length?Math.min(...fd):0,mx=fd.length?Math.max(...fd):0;
    if(mx-mn>3)return 1e9;
    if(fd.length>4&&fd.filter(f=>f>mn).length>3)return 1e9;
    if(fr.some(f=>f===0)&&mn>5)return 1e9;
    return mn*.7+k*.9+(mx-mn)*.6-pcs.size*.8+(fd.length>4?1.2:0);
  };
  const fr=new Array(n);
  for(let base=0;base<=9;base++){
    const opts=tun.map((o,si)=>{const a=[];if(g&&si<3)a.push(-1);if(base<=4&&ci.tones.includes(o%12))a.push(0);
      for(let f=Math.max(1,base);f<=base+3;f++)if(ci.tones.includes((o+f)%12))a.push(f);return a});
    const rec=si=>{if(si===n){const s=score(fr);if(s<bs){bs=s;best=fr.slice()}return}for(const f of opts[si]){fr[si]=f;rec(si+1)}};
    rec(0);
  }
  return vcache[key]=best;
}

function fretSVG(fr,n){
  if(!fr)return '<svg width="60" height="90" aria-hidden="true"><text x="30" y="50" text-anchor="middle" font-size="13" fill="currentColor">?</text></svg>';
  const fd=fr.filter(f=>f>0),mx=fd.length?Math.max(...fd):0,mn=fd.length?Math.min(...fd):0;
  const st=mx<=4?1:mn,W=n===6?66:46,gap=W/(n-1),top=18,fh=14,H=top+fh*5+4,x=i=>7+i*gap;
  let s=`<svg width="${W+26}" height="${H}" viewBox="0 0 ${W+26} ${H}" aria-hidden="true">`;
  for(let r=0;r<=5;r++)s+=`<line x1="${x(0)}" x2="${x(n-1)}" y1="${top+r*fh}" y2="${top+r*fh}" stroke="currentColor" stroke-opacity=".3"/>`;
  for(let i=0;i<n;i++)s+=`<line x1="${x(i)}" x2="${x(i)}" y1="${top}" y2="${top+fh*5}" stroke="currentColor" stroke-opacity=".5"/>`;
  if(st===1)s+=`<rect x="${x(0)-1}" y="${top-3}" width="${x(n-1)-x(0)+2}" height="3.5" fill="currentColor"/>`;
  else s+=`<text x="${x(n-1)+6}" y="${top+fh*.75}" font-size="11" fill="currentColor">${st}</text>`;
  if(fd.length>4){const idx=fr.map((f,i)=>f===mn?i:-1).filter(i=>i>=0);if(idx.length>1)s+=`<rect x="${x(idx[0])-5}" y="${top+(mn-st+.5)*fh-5}" width="${x(idx[idx.length-1])-x(idx[0])+10}" height="10" rx="5" fill="var(--ch)"/>`}
  fr.forEach((f,i)=>{const cx=x(i);
    if(f<0)s+=`<text x="${cx}" y="${top-6}" text-anchor="middle" font-size="11" fill="currentColor">×</text>`;
    else if(f===0)s+=`<circle cx="${cx}" cy="${top-9}" r="3.3" fill="none" stroke="currentColor"/>`;
    else s+=`<circle cx="${cx}" cy="${top+(f-st+.5)*fh}" r="5" fill="var(--ch)"/>`});
  return s+'</svg>';
}
function pianoSVG(ci){
  const wk=[0,2,4,5,7,9,11],ww=12,H=52,N=14;
  const on=new Set(ci.iv.map(v=>{let a=ci.r+v;while(a>=24)a-=12;return a}));
  let s=`<svg width="${N*ww+2}" height="${H+2}" viewBox="0 0 ${N*ww+2} ${H+2}" aria-hidden="true">`;
  for(let i=0;i<N;i++){const semi=Math.floor(i/7)*12+wk[i%7];s+=`<rect x="${i*ww+1}" y="1" width="${ww}" height="${H}" rx="2" fill="${on.has(semi)?'var(--ch)':'var(--panel)'}" stroke="currentColor" stroke-opacity=".45"/>`}
  for(let o=0;o<2;o++)for(const[k,w]of[[1,0],[3,1],[6,3],[8,4],[10,5]]){const semi=o*12+k;s+=`<rect x="${(o*7+w+1)*ww+1-4}" y="1" width="8" height="${H*.6}" rx="1.5" fill="${on.has(semi)?'var(--ch)':'var(--ink)'}"/>`}
  return s+'</svg>';
}
/* ---------- vientos: nombre escrito, tríada deletreada y pentagrama ---------- */
let wflats=false;
// la fundamental escrita se elige entre sus dos nombres (F# o Gb) según el tono; solo cambia si la tríada pediría doble sostenido o doble bemol (D# mayor → Eb, Dbdim → C#dim)
const wName=c=>{const m=String(c).match(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/);if(!m||!isChord(c))return c;const h=HORN[inst],N=wflats?FL:SH,pc=p=>(pcOf(p)+S.tr+h.t+120)%12;
  const cost=n=>{const t=triad(n+m[2]);return t?t.filter(x=>Math.abs(x.a)>1).length:0};
  const r=pc(m[1]),c1=N[r],c2=(wflats?SH:FL)[r],root=c1===c2||cost(c1)<=cost(c2)?c1:c2;
  return root+m[2]+(m[3]?'/'+N[pc(m[3])]:'')};
const LET='CDEFGAB',ACC={'-2':'𝄫','-1':'♭','0':'','1':'♯','2':'𝄪'};
function triad(name){
  const ci=chordInfo(name);if(!ci)return null;
  const m=String(name).match(/^([A-G])([#b]?)/),li=LET.indexOf(m[1]),rpc=pcOf(m[1]+m[2]);
  const th=ci.iv.find(x=>x>=2&&x<=5)??4,fi=ci.iv.find(x=>x>=6&&x<=8)??7;
  return [[0,0],[th,th===2?1:th===5?3:2],[fi,4]].map(([semi,st])=>{const L=(li+st)%7,a=((rpc+semi-PCS[LET[L]])%12+18)%12-6;return {L,a,st,nm:LET[L]+ACC[a]}});
}
function staffSVG(tr,clef){
  if(!tr)return '';
  const bot=clef==='F'?18:30,lo=clef==='F'?17:29,li=tr[0].L;let r=Math.floor(lo/7)*7+li;if(r<lo)r+=7;
  const W=112,H=84,sp=8,yb=58,y=st=>yb-(st-bot)*sp/2,X=72;
  let s=`<svg class="stf" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  for(let k=0;k<5;k++)s+=`<line x1="2" x2="${W-2}" y1="${yb-k*sp}" y2="${yb-k*sp}" stroke="currentColor" stroke-opacity=".55"/>`;
  s+=clef==='F'?`<text x="4" y="${yb-sp*2.1}" font-size="36" fill="currentColor" font-family="'Noto Music','Bravura','Segoe UI Symbol','Apple Symbols',serif">𝄢</text>`
    :`<text x="2" y="${yb+sp*.9}" font-size="44" fill="currentColor" font-family="'Noto Music','Bravura','Segoe UI Symbol','Apple Symbols',serif">𝄞</text>`;
  const ns=tr.map(n=>({...n,step:r+n.st}));
  const top=bot+8,led=new Set();
  ns.forEach(n=>{for(let k=bot-2;k>=n.step;k-=2)led.add(k);for(let k=top+2;k<=n.step;k+=2)led.add(k)});
  led.forEach(k=>{s+=`<line x1="${X-10}" x2="${X+10}" y1="${y(k)}" y2="${y(k)}" stroke="currentColor" stroke-opacity=".7"/>`});
  let prev=null;
  ns.forEach(n=>{n.x=prev&&n.step-prev.step===1&&prev.x===X?X+11:X;prev=n;
    s+=`<ellipse cx="${n.x}" cy="${y(n.step)}" rx="5.6" ry="4" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-20 ${n.x} ${y(n.step)})"/>`});
  let col=0;[...ns].reverse().forEach(n=>{if(!n.a){col=0;return}
    s+=`<text x="${X-13-col*10}" y="${y(n.step)+5}" font-size="15" text-anchor="middle" fill="currentColor">${ACC[n.a]}</text>`;col=col?0:1});
  return s+'</svg>';
}
function hornDiag(c){const w=wName(c),tr=triad(w),snd=tName(c,S.tr);if(!tr)return '';
  return staffSVG(tr,HORN[inst].clef)+`<small class="tri">${tr.map(n=>n.nm).join(' · ')}</small>`+(w!==snd?`<small>suena ${esc(snd)}</small>`:'')}
const bassPos=pc=>{const e=(pc-4+12)%12,a=(pc-9+12)%12;return e<=a?`cuerda Mi, traste ${e}`:`cuerda La, traste ${a}`};

/* ---------- parser ---------- */
function merge(cl,ly){
  const toks=[];cl.replace(/\S+/g,(c,p)=>{toks.push([p,c]);return c});
  const segs=[],p0=toks[0][0],pre=ly.slice(0,p0);
  if(pre.trim())segs.push({c:'',w:pre});
  toks.forEach(([p,c],k)=>{const start=k===0&&!pre.trim()?0:p,end=k+1<toks.length?toks[k+1][0]:undefined;let w=ly.slice(start,end);if(k===0&&!pre.trim())w=w.replace(/^\s+/,'');segs.push({c,w})});
  return {segs};
}
function inline(s){
  const segs=[],re=/\[([^\]]+)\]/g;let last=0,c='',m;
  while((m=re.exec(s))){if(m.index>last||c)segs.push({c,w:s.slice(last,m.index)});c=m[1];last=re.lastIndex}
  segs.push({c,w:s.slice(last)});return {segs:segs.filter(x=>x.c||x.w)};
}
function parse(text){
  const L=String(text||'').replace(/\r/g,'').split('\n'),secs=[],meta={};let cur=null;
  const sec=n=>{cur={name:n,lines:[],notes:[]};secs.push(cur)};
  for(let i=0;i<L.length;i++){
    const raw=L[i].replace(/\t/g,'    '),t=raw.trim();if(!t)continue;let m;
    if((m=t.match(/^\{\s*(title|t|artist|key|tempo|time|sync)\s*:\s*(.*?)\s*\}$/i))){meta[m[1].toLowerCase()]=m[2];continue}
    if((m=t.match(/^\{\s*(?:c|comment|section|start_of_\w+|so[cvb])\s*:?\s*(.*?)\s*\}$/i))){sec(m[1]||'');continue}
    if(/^\{.*\}$/.test(t))continue;
    if(isHead(t)){sec(t.slice(1,-1).trim());continue}
    if((m=t.match(NOTE_RE))){if(!cur)sec('');cur.notes.push({i:normInst(m[1]),t:m[2]});continue}
    if(!cur)sec('');
    if(isChordLine(raw)){
      const nx=L[i+1],nt=nx==null?'':nx.trim();
      if(nt&&!isChordLine(nx)&&!isHead(nt)&&!NOTE_RE.test(nt)&&!/^\{/.test(nt)&&!/\[[A-G][^\]]*\]/.test(nx)){cur.lines.push(merge(raw,nx.replace(/\t/g,'    ')));i++}
      else cur.lines.push({co:1,segs:t.split(/\s+/).map(c=>({c,w:''}))});
    }else if(/\[[^\]]+\]/.test(raw))cur.lines.push(inline(t));
    else cur.lines.push({segs:[{c:'',w:t}]});
  }
  secs.forEach(s=>s.lines.forEach(l=>l.segs.forEach(g=>{const m=g.c&&g.c.match(DUR);if(m){g.c=g.c.replace(DUR,'');g.d=Math.max(.25,parseFloat(m[1].replace(',','.')))}})));
  return {meta,secs:secs.filter(s=>s.lines.length||s.notes.length)};
}


const S={tr:0},capo=0;let inst=store.get('inst','guitarra');if(!INST.some(x=>x[0]===inst))inst='guitarra';
let flats=false;
const tName=(name,n)=>{const m=String(name).match(/^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/);if(!m||!isChord(name))return name;const N=flats?FL:SH,f=p=>N[(pcOf(p)+n+120)%12];return f(m[1])+m[2]+(m[3]?'/'+f(m[3]):'')};
function disp(c){if(!isChord(c))return c;const snd=tName(c,S.tr);
  if(inst==='guitarra'&&capo)return tName(c,S.tr-capo);
  if(inst==='bajo'){const ci=chordInfo(snd);return (flats?FL:SH)[ci.b]}
  if(HORN[inst])return wName(c);return snd}
function bigDiag(c){
  if(!isChord(c))return '';const snd=tName(c,S.tr),N=flats?FL:SH;
  if(inst==='guitarra'){const sh=capo?tName(c,S.tr-capo):snd;return fretSVG(voicing('guitarra',sh),6)+(capo?`<small>suena ${esc(snd)}</small>`:'')}
  if(inst==='ukelele')return fretSVG(voicing('ukelele',snd),4);
  if(HORN[inst])return hornDiag(c);
  if(inst==='piano'){const ci=chordInfo(snd);return pianoSVG(ci)+(ci.b!==ci.r?`<small>bajo en ${N[ci.b]}</small>`:'')}
  if(inst==='bajo'){const ci=chordInfo(snd);return `<small>${esc(snd)} · ${bassPos(ci.b)}</small><small>arpegio: ${ci.iv.slice(0,4).map(v=>N[(ci.r+v)%12]).join(' ')}</small>`}
  return '';
}
// la primera tanda con video (22/12) se escuchó con pedazos perdidos: esos tiempos no valen hasta volver a escucharlos (yt.r marca la captura buena)
const ytMal=new Set(['5wlvw21o','6uexmujy','c6857d5d','ci8p5iyz','dh46aewy','gq73v74c','gte9875j','mlahzdfz','rja0l3f1','tcbidwne','ucuf2zhk','x6rp428l']);
const ytOk=x=>!!(x&&x.yt&&x.yt.v&&(x.yt.r||!ytMal.has(x.k)));
/* acordes en orden con su pulso de inicio, y las partes del tema */
function evsOf(doc,beats){
  let t=0,last='';const ev=[],secs=[];
  doc.secs.forEach((s,si)=>{const t0=t;s.lines.forEach((ln,li)=>{let pre='';const k0=ev.length;
      ln.segs.forEach(g=>{let c=g.c==='%'?last:g.c;if(!c||!isChord(c)){pre+=g.w||'';return}
        const b=(g.d||1)*beats;ev.push({si,li,c,w:pre+(g.w||''),t,b});pre='';t+=b;last=c});
      if(pre&&ev.length>k0)ev[ev.length-1].w+=pre;
      const tx=ev.slice(k0).map(v=>v.w).join('').replace(/\s+/g,' ').trim();for(let k=k0;k<ev.length;k++)ev[k].tx=tx});
    if(t>t0)secs.push({name:s.name||'Tema',t:t0,e:t,si})});
  return {ev,secs,total:t};
}
const FBCFG={
  apiKey:"AIzaSyAZDT-HQphVbe7l5QjiV_wdiB-eH5kOEIM",
  authDomain:"skore-1d458.firebaseapp.com",
  projectId:"skore-1d458",
  storageBucket:"skore-1d458.firebasestorage.app",
  messagingSenderId:"18960030327",
  appId:"1:18960030327:web:cf5af2fae73e29a086c472"
};
/* Firestore: la misma sesión anónima que la app */
async function openDb(){
  const V='https://www.gstatic.com/firebasejs/10.12.2/firebase-';
  const [A,B,C]=await Promise.all(['app','auth','firestore'].map(x=>import(V+x+'.js')));
  const app=A.initializeApp(FBCFG),auth=B.getAuth(app);await auth.authStateReady();if(!auth.currentUser)await B.signInAnonymously(auth);
  const db=C.getFirestore(app),ref=k=>C.doc(db,'songs',k);
  return {uid:auth.currentUser.uid,
    // ¿este navegador está habilitado con la clave de Pedro? (lo mismo que miran las reglas de la base)
    admin:async()=>(await C.getDoc(C.doc(db,'admins',auth.currentUser.uid))).exists(),
    get:async k=>{const d=await C.getDoc(ref(k));return d.exists()?{...d.data(),k}:null},
    lists:[], // listas guardadas de la sala (se llenan al pedir todo)
    async all(){const l=(await C.getDocs(C.collection(db,'songs'))).docs.map(d=>({...d.data(),k:d.id}));
      this.lists=l.filter(x=>x.k.startsWith('lista-')&&Array.isArray(x.items)).map(x=>({k:x.k,u:x.u,title:String(x.title||'Sin nombre'),items:x.items.filter(i=>i&&i.s).map(i=>({k:String(i.s).replace(/^db-/,''),t:String(i.t||''),a:String(i.a||'')}))}));
      return l.filter(x=>typeof x.text==='string'&&!x.k.startsWith('lista-')).sort((a,b)=>String(a.title).localeCompare(String(b.title),'es'))},
    merge:(k,o)=>C.setDoc(ref(k),o,{merge:true})};
}
