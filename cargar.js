/* Skore · carga con el video: el video suena adentro de esta página, Skore escucha esta misma pestaña
   y saca acordes, letra y en qué segundo del video cae cada compás. Todo en una pasada. */
{
const DET=SkoreDetector,E=encodeURIComponent;
const nrm=x=>String(x||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
const fmt=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const say=h=>{$('#msg').hidden=!h;$('#msg').innerHTML=h||''};
const vidOf=u=>{const m=String(u).trim().match(/(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live)\/)([\w-]{11})/)||String(u).trim().match(/^([\w-]{11})$/);return m?m[1]:''};
// video de cada tema que ya estaba en la biblioteca (misma grabación, mismo largo)
const VID={'5wlvw21o':'AHWFee9n0es','6uexmujy':'DArMVXIPMK4',c6857d5d:'C7jpvGaKVo8',ci8p5iyz:'WHF_PdQ6zIE',dh46aewy:'KvsC0FXhAwU',gq73v74c:'TX2vFXhFtNY',gte9875j:'EBOxcqE3l_4',mlahzdfz:'gSf-RRnuuYs',rja0l3f1:'34D7YSyKSDc',tcbidwne:'MVJl2xDrvsk',ucuf2zhk:'zQFkpx2EnD8',x6rp428l:'MlKFvEqXLxY'};
const REDO=new Set(['ci8p5iyz','ucuf2zhk','c6857d5d']); // cifrado que salió mal (Ojos Así, Octavo Día, Sombra de Ti): se rehace con lo que se escuche
const listOf=u=>{const m=String(u).match(/[?&]list=([\w-]{12,})/);return m?m[1]:''};
let db=null,adm=false,lib=[],mode='new',items=[],busy=false,cancel=false,last=null;

/* ---------- video ---------- */
let P=null,pr=null,api=null,ended=false,verr=0,state=-1;
function player(id){
  if(!id)return window.YT&&YT.Player?Promise.resolve():(api=api||new Promise((ok,ko)=>{window.onYouTubeIframeAPIReady=()=>ok();const s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';s.onerror=()=>{api=null;ko(new Error('No pude cargar el reproductor de YouTube.'))};document.head.appendChild(s)}));
  $('#vid').hidden=false;
  if(!pr){pr=player('').then(()=>new Promise(ok=>{P=new YT.Player('yt',{videoId:id,playerVars:{playsinline:1,rel:0,origin:location.origin},events:{onReady:()=>ok(P),
      onStateChange:e=>{state=e.data;if(e.data===0)ended=true;if(e.data===5||e.data===1||e.data===-1)meta()},onError:e=>{verr=e.data;meta()}}})}));pr.catch(()=>{pr=null})}
  else if(cur!==id)pr=pr.then(()=>{verr=0;P.cueVideoById(id);return P});
  cur=id;return pr;
}
let cur='',filled='';
// título y artista salen del propio video
function meta(){
  if(mode!=='new'||busy||!P||!P.getVideoData)return;const d=P.getVideoData()||{};
  if(verr)say(verr===101||verr===150?'El dueño de ese video no deja usarlo fuera de YouTube. Probá con otro: el del canal «Topic» del artista suele andar.':'No pude abrir ese video. Fijate si el link está bien.');
  if(!d.title||filled===d.video_id)return;filled=d.video_id;
  fillIn(d.title,d.author);
  // antes de darle play el reproductor no dice de quién es: se le pregunta a YouTube por el link
  if(!d.author)fetch('https://www.youtube.com/oembed?format=json&url='+E('https://www.youtube.com/watch?v='+d.video_id)).then(r=>r.json()).then(j=>{if(filled===d.video_id&&!busy&&!$('#ar').value)fillIn(j.title||d.title,j.author_name)}).catch(()=>{});
}
function clean(title,author){
  const cl=x=>x.normalize('NFC').replace(/[\(\[][^)\]]*(official|oficial|video|audio|lyric|letra|hd|4k|remaster|visualizer)[^)\]]*[\)\]]/ig,'').replace(/\s*[|│].*$/,'').replace(/^\d{1,2}(?:[.)]\s*|\s*-\s+)(?=\D)/,'').replace(/\s+/g,' ').trim();
  let t=cl(title),a=String(author||'').normalize('NFC').replace(/\s*-\s*Topic$/i,'').replace(/VEVO$/,'').trim();const m=t.match(/^(.+?)\s+[-–—]\s+(.+)$/);if(m){a=m[1].trim();t=m[2].trim()}
  if(/^release$/i.test(a))a='';return {t,a};
}
function fillIn(title,author){const {t,a}=clean(title,author);$('#ti').value=t;$('#ar').value=a;ready()}

// en las listas los títulos suelen venir como «01 Tema (Nombre del disco)»: el número y el paréntesis que se repiten no son del tema
function deslistar(L){
  L=L.map(t=>String(t).normalize('NFC')); // YouTube a veces manda la tilde separada de la letra, y así LRCLIB no encuentra nada
  const N=/^\d{1,2}(?:\s*[.)–-]\s*|\s+)(?=\S)/,G=/\s*[\(\[]([^()\[\]]+)[\)\]]/g,q={},min=Math.max(3,L.length*.5);
  const num=L.filter(t=>N.test(t)).length>=Math.max(3,L.length*.6);
  L.forEach(t=>new Set([...t.matchAll(G)].map(m=>nrm(m[1]))).forEach(k=>q[k]=(q[k]||0)+1));
  return L.map(t=>{const o=(num?t.replace(N,''):t).replace(G,(m,k)=>q[nrm(k)]>=min?'':m).replace(/\s+[-–]\s*(?=[-–]|$)/g,' ').replace(/\s+/g,' ').trim();return o||t});
}

/* ---------- un disco o una lista: un solo link y sale la tanda armada ---------- */
// el reproductor de YouTube dice qué videos tiene la lista. Va en un reproductor propio que después se saca: reusarlo puede devolver la lista anterior
async function videosDe(list){
  $('#vid').hidden=false;const box=$('#vid').appendChild(document.createElement('div'));let y=null,bad=0;
  try{
    await player('');y=await new Promise((ok,ko)=>{const q=new YT.Player(box,{playerVars:{playsinline:1,rel:0,origin:location.origin},events:{onReady:()=>ok(q),onError:()=>{bad=1}}});setTimeout(()=>ko(new Error('YouTube no contestó. Probá de nuevo.')),15000)});
    y.cuePlaylist({listType:'playlist',list});
    for(let i=0;i<75&&!bad;i++){await wait(200);const g=y.getPlaylist&&y.getPlaylist();if(g&&g.length)return [...g]}
    throw new Error('No pude leer esa lista. Fijate que sea pública, o pegá los links de los temas, uno por renglón.');
  }finally{try{y&&y.destroy()}catch(e){}[...$('#vid').children].forEach(x=>{if(x.id!=='yt')x.remove()});$('#vid').hidden=true}
}
const datos=v=>fetch('https://www.youtube.com/oembed?format=json&url='+E('https://www.youtube.com/watch?v='+v)).then(r=>{if(!r.ok)throw r.status;return r.json()});
const igual=(t,a)=>lib.find(x=>nrm(x.title)===nrm(t)&&(!a||!x.artist||nrm(x.artist)===nrm(a)));
// un tema que ya está con su video no se vuelve a pasar; si está sin video, solo se le suma
function ubicar(it){if(it.cls==='ok')return;const s=it.v&&lib.find(x=>ytOk(x)&&x.yt.v===it.v)||it.t&&igual(it.t,it.a),ya=s&&ytOk(s);it.k=s?s.k:undefined;const no=!!(ya||s&&s.yt&&!puede(s));if(no&&!it.ya)it.on=false;else if(!no&&it.ya&&it.v)it.on=true;it.ya=no;it.st=no?'ya está en la biblioteca':it.v?s?'ya está cargado: se le suma el video':'':it.st}
let leyendo=false;
async function traer(){
  if(leyendo||busy)return;const tx=$('#lks').value,L=listOf(tx),vs=[...new Set(tx.split(/\s+/).map(vidOf).filter(Boolean))];say();
  if(!L&&!vs.length){say('Ahí no hay ningún link de YouTube. Pegá el de la lista, o los de los temas, uno por renglón.');return}
  leyendo=true;$('#trae').disabled=true;$('#trae').textContent='Buscando los temas…';
  try{
    const ids=vs.length>1||!L?vs:await videosDe(L);
    items=await Promise.all(ids.map(async v=>{try{const j=await datos(v);return {v,j,on:true}}
      catch(e){return {v:'',t:'Video '+v,a:'',on:false,cls:'bad',st:e===401||e===403?'el dueño no deja usarlo fuera de YouTube: poné otro link':'no pude abrir ese video: poné otro link'}}}));
    const con=items.filter(x=>x.j),tl=deslistar(con.map(x=>x.j.title));con.forEach((x,i)=>{Object.assign(x,clean(tl[i],x.j.author_name));delete x.j});
    const n={};items.forEach(x=>{if(x.a)n[x.a]=(n[x.a]||0)+1});const top=Object.entries(n).sort((p,q)=>q[1]-p[1])[0];$('#arl').value=top&&top[1]>items.length*.6?top[0]:'';
    items.forEach(ubicar);$('#arw').hidden=false;$('#q').hidden=false;$('#res').innerHTML='';
    if(L&&vs.length<2)history.replaceState(null,'','?lista='+E(L));
    $('#go').hidden=false;$('#perm').hidden=false;
  }catch(e){say(esc(e.message||e))}
  leyendo=false;$('#trae').disabled=false;$('#trae').textContent='Traer los temas';paint();
}

/* ---------- escuchar esta pestaña ---------- */
const WK=`class R extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(4096);this.n=0}
process(i){const c=i[0];const L=c&&c.length?c[0].length:128;for(let j=0;j<L;j++){let v=0;if(c)for(let k=0;k<c.length;k++)v+=c[k][j];this.b[this.n++]=c&&c.length?v/c.length:0;
if(this.n===4096){this.port.postMessage(this.b,[this.b.buffer]);this.b=new Float32Array(4096);this.n=0}}return true}}registerProcessor('skcap',R)`;
const CP={ctx:null,stream:null,buf:[],n:0,sr:44100,rd:null,p1:0};
// cada pedazo trae la hora en que sonó. Con el nodo de audio la hora es la cuenta de muestras: si la compu se atraganta pierde pedazos sin avisar, por eso es el plan B
function piece(d,t){if(!CP.n)CP.p1=performance.now();CP.buf.push({d,t:t==null?CP.n/CP.sr:t});CP.n+=d.length}
async function reader(track){
  const rd=CP.rd=new MediaStreamTrackProcessor({track,maxBufferSize:1000}).readable.getReader();
  for(;;){const {value:f,done}=await rd.read();if(done)return;
    const n=f.numberOfFrames,c=f.numberOfChannels,d=new Float32Array(n),q=new Float32Array(n);
    for(let i=0;i<c;i++){f.copyTo(q,{planeIndex:i,format:'f32-planar'});for(let k=0;k<n;k++)d[k]+=q[k]/c}
    CP.sr=f.sampleRate;piece(d,f.timestamp/1e6);f.close()}
}
// segundos de audio que faltan entre lo que pasó de reloj y lo que llegó
const lost=()=>CP.n?Math.max(0,(performance.now()-CP.p1)/1000-CP.n/CP.sr):0;
async function listen(){
  if(!navigator.mediaDevices||!navigator.mediaDevices.getDisplayMedia)throw new Error('Esto anda en la compu, con Chrome o Edge.');
  let st;try{st=await navigator.mediaDevices.getDisplayMedia({video:true,audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},preferCurrentTab:true,selfBrowserSurface:'include',surfaceSwitching:'exclude',systemAudio:'include'})}
  catch(e){throw new Error(e&&e.name==='NotAllowedError'?'No se dio el permiso. Tocá de nuevo y aceptá compartir esta pestaña.':'El navegador no dejó escuchar la pestaña ('+(e.message||e)+').')}
  st.getVideoTracks().forEach(t=>t.stop());
  if(!st.getAudioTracks().length)throw new Error('La pestaña se compartió sin audio. Tocá de nuevo y dejá prendido «Compartir también el audio de la pestaña».');
  const ctx=new AudioContext({latencyHint:'playback'});await ctx.resume();const tr=st.getAudioTracks()[0];
  Object.assign(CP,{ctx,stream:st,buf:[],n:0,sr:ctx.sampleRate});tr.addEventListener('ended',()=>{if(busy)cancel=true});
  if(window.MediaStreamTrackProcessor&&!/[?&]nodo/.test(location.search)){reader(tr).catch(e=>console.error(e));return}
  await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WK],{type:'text/javascript'})));
  const node=new AudioWorkletNode(ctx,'skcap');node.port.onmessage=e=>piece(e.data);
  const z=ctx.createGain();z.gain.value=0;ctx.createMediaStreamSource(st).connect(node);node.connect(z).connect(ctx.destination);
}
function hush(){if(CP.rd)CP.rd.cancel().catch(()=>{});CP.rd=null;if(CP.stream)CP.stream.getTracks().forEach(t=>t.stop());if(CP.ctx)CP.ctx.close().catch(()=>{});CP.ctx=CP.stream=null;CP.buf=[];CP.n=0}
// arma lo grabado en su lugar: los pedazos van seguidos y, si falta alguno, queda el hueco en vez de correrse todo
function flat(){
  const sr=CP.sr,B=CP.buf;if(!B.length)return {x:new Float32Array(0),t0:0,sr};
  const t0=B[0].t,z=B[B.length-1],x=new Float32Array(Math.max(CP.n,Math.ceil((z.t-t0)*sr)+z.d.length)+sr);let at=0,hole=0;
  for(const p of B){const w=Math.round((p.t-t0)*sr);if(Math.abs(w-at)>sr*.015){if(w>at)hole+=w-at;at=Math.max(0,w)}if(at+p.d.length<=x.length)x.set(p.d,at);at+=p.d.length}
  return {x:x.subarray(0,Math.min(at,x.length)),t0,sr,hole:hole/sr};
}
// tres clics propios antes del tema: dicen en qué muestra de lo grabado cae cada instante de la página (y que se compartió esta pestaña)
async function clicks(){
  CP.buf=[];CP.n=0;const c=CP.ctx,G=[0,.21,.35],t0=c.currentTime+.35;
  G.forEach(g=>{const o=c.createOscillator(),a=c.createGain();o.frequency.value=3000;a.gain.setValueAtTime(0,t0+g);a.gain.setValueAtTime(.3,t0+g+.0005);a.gain.setValueAtTime(0,t0+g+.02);o.connect(a).connect(c.destination);o.start(t0+g);o.stop(t0+g+.03)});
  await wait(200);const ts=c.getOutputTimestamp&&c.getOutputTimestamp();
  const p0=ts&&ts.performanceTime>0?ts.performanceTime+(t0-ts.contextTime)*1000:performance.now()+(t0-c.currentTime)*1000;
  await wait(1100);
  const {x,t0:tA,sr}=flat(),h=Math.round(sr*.002),n=Math.floor(x.length/h),e=new Float32Array(n),w=2*Math.PI*3000/sr;
  for(let i=0;i<n;i++){let a=0,b=0;for(let k=0;k<h;k++){const q=i*h+k;a+=x[q]*Math.cos(w*q);b+=x[q]*Math.sin(w*q)}e[i]=Math.hypot(a,b)/h}
  const L=10,E_=i=>{let s=0;for(let k=0;k<L;k++)s+=e[i+k]||0;return s/L},of=G.map(g=>Math.round(g*sr/h));let bi=-1,bv=0;
  for(let i=0;i+of[2]+L<n;i++){const v=Math.min(...of.map(o=>E_(i+o)));if(v>bv){bv=v;bi=i}}
  if(bi<0||bv<.01)return null;
  return {p0,tc:tA+bi*h/sr};
}

/* ---------- un tema: suena, se escucha, se arma ---------- */
async function record(id,onp){
  await player(id);verr=0;P.unMute();P.setVolume(100);P.setPlaybackRate(1);
  const ck=await clicks();if(!ck)throw Object.assign(new Error('No escucho esta pestaña. Tocá de nuevo y compartí <b>esta misma pestaña</b>, con el audio prendido.'),{stop:1});
  // con el video anterior todavía puesto, el reloj y el largo son los del otro: esperar al que corresponde
  P.seekTo(0,true);P.playVideo();for(let i=0;i<100&&!cancel;i++){const d=P.getVideoData&&P.getVideoData();if(verr||d&&d.video_id===id&&(P.getCurrentTime()||0)<8&&P.getDuration()>0&&state===1)break;if(i%8===7)P.playVideo();await wait(100)}
  if(!verr&&(P.getVideoData()||{}).video_id!==id)throw new Error('el video no arrancó');
  if(P.getDuration()>900)throw new Error('dura más de 15 minutos: tiene que ser un video por tema');
  ended=false;
  const log=[],t0=performance.now();let lastV=0,lastMove=t0,q=0;
  while(!ended){
    await wait(100);const p=performance.now(),v=P.getCurrentTime()||0,d=P.getDuration()||0;
    if(verr)throw new Error(verr===101||verr===150?'el dueño del video no deja usarlo fuera de YouTube':'no se pudo abrir el video');
    if(cancel)throw Object.assign(new Error('Cancelado.'),{stop:1});
    log.push([p,v]);if(v!==lastV){lastV=v;lastMove=p}
    if(d&&v>=d-.25)break;
    if(p-lastMove>4000&&state!==1&&state!==3&&log.length%20===0)P.playVideo();
    if(p-lastMove>90000)throw new Error('el video se quedó parado');
    if(++q%8===0){const k=[];for(let i=CP.buf.length-1,c=0;i>=0&&c<CP.sr;i--){k.unshift(CP.buf[i].d);c+=CP.buf[i].d.length}const x=new Float32Array(k.reduce((a,c)=>a+c.length,0));let o=0;k.forEach(c=>{x.set(c,o);o+=c.length});onp(v,d,x.length?DET.quick(x,CP.sr):'')
      if(lost()>1+.03*(p-t0)/1000)throw Object.assign(new Error('Tu compu está perdiendo pedazos del audio, así que corté para no guardar mal el tema. Cerrá otras pestañas o programas pesados y probá de nuevo.'),{stop:1})}
  }
  await wait(400);const dur=P.getDuration();try{P.pauseVideo()}catch(e){}
  // tramos en que el video avanzó parejo (sin publicidad ni cortes de conexión) → cada muestra a su segundo del video
  // getCurrentTime puede venir de a escalones o con demora, siempre para atrás: vale el borde de arriba de (video − reloj)
  const {x,t0:tA,sr,hole}=flat(),y=new Float32Array(Math.ceil(dur*sr)),all=[];let r=null,off=0;
  for(const [p,v] of log){const o=v-p/1000;
    if(r&&o>r.m-.35&&o<r.m+.35){r.b=v;r.o.push(o);if(o>r.m)r.m=o;off=0}
    else if(!r||++off>=3||o>=r.m+.35){r={a:v,b:v,m:o,o:[o]};all.push(r);off=0}}
  const runs=all.filter(R=>R.b-R.a>2);
  CP.dbg={log,runs:all.map(R=>[R.a,R.b,R.m,R.o.length]),ck,sr,n:x.length,hole,lost:lost(),mstp:!!CP.rd,y};
  let cov=0;runs.forEach((R,i)=>{const o=[...R.o].sort((a,b)=>a-b)[Math.floor(R.o.length*.9)],a=Math.max(i?runs[i-1].b:0,R.a-(R.a<1?1:.2)),b=i===runs.length-1?dur:R.b;cov+=R.b-R.a;
    const base=(ck.tc-tA-ck.p0/1000-o)*sr,n0=(ck.tc-tA)*sr;for(let k=Math.round(a*sr),z=Math.min(y.length,Math.round(b*sr));k<z;k++){const s=Math.round(base+k);if(s>n0+sr*.5&&s<x.length)y[k]=x[s]}});
  CP.buf=[];CP.n=0;
  if(hole>dur*.02)throw new Error(`se perdieron ${Math.round(hole)} segundos de audio en el camino; no lo guardé`);
  if(cov<dur*.85)throw new Error(`escuché solo ${fmt(cov)} de ${fmt(dur)}`);
  return {y,sr,dur};
}
async function lyrics(t,a){
  t=t.normalize('NFC');a=a.normalize('NFC');
  const U='https://lrclib.net/api/search?',tries=[U+'track_name='+E(t)+(a?'&artist_name='+E(a):'')];if(a)tries.push(U+'q='+E(t+' '+a));if(/s$/i.test(t))tries.push(U+'track_name='+E(t.slice(0,-1))+(a?'&artist_name='+E(a):''));
  let l=[],fallo=false;for(const u of tries){try{let j=null;for(const w of [0,2000,5000,10000]){if(w)await wait(w);const q=await fetch(u).catch(()=>null);if(q&&q.ok){j=await q.json();break}}
    if(!j){fallo=true;break}l=(Array.isArray(j)?j:[]).filter(y=>(y.syncedLyrics||y.plainLyrics)&&y.duration>30);
    if(a)l=l.filter(y=>nrm(y.artistName).includes(nrm(a))||nrm(a).includes(nrm(y.artistName)));if(l.length)break}catch(e){}}
  const seen={};l=l.filter(y=>{const k=y.syncedLyrics?DET.parseLRC(y.syncedLyrics).slice(0,8).map(z=>z.t.toFixed(1)).join(','):'p'+Math.round(y.duration);if(seen[k])return false;seen[k]=1;return true});l.fallo=fallo;return l;
}
// Con el video se sabe la hora exacta de todo: si la letra es de una grabación que dura lo mismo, sus tiempos valen tal cual.
// Correrla para que cierre con los compases (lo que hace falta al escuchar por micrófono) la dejaba hasta 4 s fuera de lugar.
function misma(res,lrc,dur){return lrc.map(y=>{const L=y.syncedLyrics?DET.parseLRC(y.syncedLyrics):[],dd=Math.abs(y.duration-dur);return L.length>=6&&dd<=4&&L[L.length-1].t<=res.musicEnd+3?{y,sc:DET.lrcFit(res,y.syncedLyrics)-.05*dd}:null}).filter(Boolean).sort((p,q)=>q.sc-p.sc).map(p=>p.y)[0]}
function compose(res,lrc,t,a,dur){ // sin una letra de la misma grabación, igual que la carga en tanda de la app
  const d=res.musicEnd-res.musicStart,list=lrc.map(y=>({...y,fit:y.syncedLyrics?DET.lrcFit(res,y.syncedLyrics):0}));
  list.forEach(y=>{y.ok=y.fit>=.45&&y.duration>=d-8&&y.duration<=d+30;y.sc=y.fit-.008*Math.abs(y.duration-d)});
  list.sort((p,q)=>(q.ok-p.ok)||(p.ok?q.sc-p.sc:Math.abs(p.duration-d)-Math.abs(q.duration-d)));
  const m={title:t,artist:a},mi=misma(res,lrc,dur),pick=mi||(list[0]&&list[0].ok?list[0]:null);let b;
  if(mi)b=DET.buildSong(res,mi.syncedLyrics,{...m,offset:0});
  else if(pick)b=DET.buildSong(res,pick.syncedLyrics,m);
  else if(list.length){const src=list.find(y=>y.plainLyrics)||list[0],L=DET.parseLRC(src.syncedLyrics);m.introBars=L.length?Math.round(L[0].t/(240/res.bpm)):4;b=DET.buildLoose(res,src.plainLyrics||src.syncedLyrics,m)}
  else b=DET.buildSong(res,'',m);
  const text=b.text.split('\n').filter(l=>!/^\{\s*(title|artist|tempo|key)\s*:/i.test(l)).join('\n').replace(/^\n+/,'').slice(0,40000);
  return {text,bpm:clamp(Math.round(res.bpm),30,260),key:String(res.key||'').slice(0,8),mode:pick?'letra sincronizada':list.length?'letra repartida por partes: revisala':lrc.fallo?'sin letra (el buscador de letras no contestó)':'sin letra (no la encontré)'};
}
const fit=(text,beats,yt,bpm)=>{const o=evsOf(parse(text),beats||4);return o.ev.length?SkoreSync.align(o.ev,o.total,yt,bpm):null};
async function finish(it,rec,bpm){
  await wait(30);const M=rec.M||(rec.M=DET.measure(rec.y,rec.sr));rec.y=null;
  const res=DET.decide(M,bpm?{bpm}:{});if(it.k||!res)await medir(it,M);if(!res||!res.grid)throw new Error('no encontré el pulso del tema');
  const g=res.grid,yt={v:it.v,r:2,s:[],c:[]};g.s.forEach((s,i)=>{if(s>=-1&&s<=rec.dur+1){yt.s.push(Math.round(s*1000)/1000);yt.c.push(g.c[i])}});
  const old=it.k&&lib.find(x=>x.k===it.k);it.bpm=res.bpm;
  if(old&&!it.redo&&!it.nuevo){ // ya tiene cifrado: no se toca, solo se le suma el video
    const r=fit(old.text,old.beats,yt,+old.bpm);if(!r||r.q<.55)throw new Error('el cifrado guardado no coincide con este video (¿es otra versión?). No cambié nada');
    await db.merge(it.k,{yt});old.yt=yt;it.st='video sumado'+(r.q<.75?' · revisalo, coincide a medias':'')}
  else{
    const ly=await lyrics(it.t,it.a);if(it.letra&&ly.fallo)throw new Error('el buscador de letras no contestó: probá en un rato. No cambié nada');
    const c=compose(res,ly,it.t,it.a,rec.dur),r=fit(c.text,4,yt,c.bpm);if(!r)throw new Error('no pude armar el cifrado');
    const o={title:it.t.slice(0,120),artist:it.a.slice(0,120),bpm:c.bpm,beats:4,key:c.key,text:c.text,at:Date.now(),yt};
    if(old)o.ant=old.ant||{text:old.text,bpm:old.bpm||0,key:old.key||''};else{o.u=db.uid;if(!it.k)it.k=rid()}
    await db.merge(it.k,{...o,k:it.k});if(old)Object.assign(old,o);else lib.push({...o,k:it.k});
    await medir(it,M,{txt:o.text,...(bpm?{bpm}:{})}); // txt: con qué cifrado quedó, para no pisar después una corrección a mano
    it.nuevo=true;it.st=`${old&&it.hecho==null?'rehecho':'guardado'} · ${c.bpm} bpm · ${c.key} · ${c.mode}`;it.hecho=1}
  it.cls='ok';
}
// en los navegadores de Pedro quedan las mediciones de cada tema (sin audio), aunque la carga haya fallado: sirven para mejorar el detector
const afina=()=>adm||!!store.get('afinar',0);
async function medir(it,M,mas){if(afina())try{await SkoreMedidas.put(it.k||'v-'+it.v,M,{t:it.t,a:it.a,v:it.v,...mas});medBtn()}catch(e){console.error(e)}}
// si este navegador ya escuchó bien ese video, el cifrado se rehace con las mediciones guardadas, sin volver a pasarlo
const BUENA=Date.UTC(2026,11,22,15,10); // desde acá la escucha no pierde audio
async function yaMedido(){try{for(const x of await SkoreMedidas.all()){const it=items.find(i=>i.redo&&i.k===x.k&&i.v===x.v&&x.at>BUENA);if(it&&it.letra&&x.txt&&x.txt!==lib.find(y=>y.k===x.k).text){it.lock=true;it.on=false;it.st='lo corregiste a mano: no lo toco'}else if(it){it.fijo=x.bpm;const M=DET.unpack(x);it.rec={M,dur:M.n/M.sr}}}}catch(e){console.error(e)}}
async function medBtn(){const n=afina()?await SkoreMedidas.count().catch(()=>0):0;$('#med').hidden=!n;$('#medN').textContent=n}
// las reglas dejan sumarle video a un tema que no tiene, pero cambiar lo demás solo a su dueño o a un dispositivo habilitado
const puede=x=>adm||!!db&&x.u===db.uid;
// temas cuya letra había quedado corrida o repartida a ojo (22/12, antes de usar los tiempos tal cual): se vuelven a armar una vez
const CORR=new Set(['zt1jv8z0','ndj82tv6','gpogbo7q','8elyqyl4','vnqg2ggu','uvo5wa9l','kfd7twv1','c6857d5d','6uexmujy','dh46aewy']),CORR_AT=1797973878064;
const sinLetra=x=>{const h=String(x.text||'').match(/^\s*\[[^\]]*\]\s*$/gm)||[];return h.length<2&&/\[Acordes\]/.test(x.text)};
const rid=()=>Math.random().toString(36).slice(2,10);

/* ---------- pantalla ---------- */
function ready(){const n=leyendo?0:mode==='new'?(vidOf($('#lk').value)&&$('#ti').value.trim()?1:0):items.filter(x=>x.on&&x.v&&x.t&&x.cls!=='ok').length;$('#go').disabled=busy||!n||!db;return n}
function paint(){
  $('#q').innerHTML=items.map((x,i)=>`<li class="${x.cls||''}${x.now?' on':''}">${mode!=='new'&&x.cls!=='ok'&&!busy&&!x.lock&&!x.ya?`<input type="checkbox" data-i="${i}" aria-label="Incluir ${esc(x.t)}"${x.on?' checked':''}>`:''}<span>${(mode==='lista'||mode==='letras')&&!x.lock&&x.cls!=='ok'&&!busy&&!x.ya?`<input class="tt" data-t="${i}" aria-label="Título" value="${esc(x.t)}">`:`<b>${esc(x.t)}</b> `}<small>${mode!=='set'&&mode!=='new'&&x.a&&!$('#arl').value?esc(x.a)+' · ':''}${esc(x.st||(x.lock?'falta habilitar este navegador':x.corr?'la letra quedó corrida: la acomodo':x.letra?'le busco la letra y armo las partes':x.rec?'ya se escuchó: se rehace el cifrado en un momento':x.v?x.redo?'se rehace el cifrado y se le suma el video':'listo para escuchar':'falta el link'))}</small></span>${x.cls==='ok'||x.ya?`<a class="lk" href="aprender.html?s=${E(x.k)}#tocar">Aprender</a>`:busy||x.lock||x.letra?'':`<button class="ed" data-link="${i}">${x.v?'Cambiar video':'Poner link'}</button>`}</li>`).join('');
  const n=ready();$('#go').textContent=mode==='new'?'Cargar todo':mode==='letras'?n===1?'Acomodar la letra':`Acomodar la letra de los ${n}`:mode==='lista'?n===1?'Cargar 1 tema':`Cargar ${n} temas`:n===1?(items.some(x=>x.on&&x.rec)?'Rehacer el cifrado':'Ponerle el video'):`Empezar (${n} temas)`;
}
async function run(){
  if(busy)return;say();$('#res').innerHTML='';
  if(mode==='new'){const v=vidOf($('#lk').value),t=$('#ti').value.trim(),a=$('#ar').value.trim();
    const same=lib.find(x=>nrm(x.title)===nrm(t)&&(!a||!x.artist||nrm(x.artist)===nrm(a)));
    if(same&&ytOk(same)&&!puede(same)){say(`«${esc(same.title)}» ya está en la biblioteca con su video. <a href="aprender.html?s=${E(same.k)}#tocar">Abrirlo</a>. Si es otra versión, cambiale el título (por ejemplo, «en vivo») y cargala.`);return}
    items=[{v,t,a,k:same&&same.k,on:true}]}
  busy=true;cancel=false;$('#go').hidden=true;$('#stop').hidden=false;$('#form').hidden=$('#formL').hidden=true;$('#perm').hidden=true;
  let err='';
  try{
    const L=items.filter(x=>x.on&&x.v&&x.t&&x.cls!=='ok');
    if(L.some(x=>!x.rec))await listen();$('#live').hidden=false;$('#q').hidden=false;
    for(let i=0;i<L.length;i++){const it=L[i];it.now=true;it.cls='';it.st=it.rec?'sacando los acordes…':'escuchando…';paint();$('#wh').textContent=it.letra?'Buscando la letra de «'+it.t+'».':it.rec?'Rehaciendo «'+it.t+'» con lo que ya se escuchó.':(L.length>1?`Tema ${i+1} de ${L.length} · `:'')+'Escuchando «'+it.t+'». Podés usar otras pestañas, pero no cierres esta ni la silencies.';
      try{
        const rec=it.rec||await record(it.v,(v,d,c)=>{$('#now').textContent=c||'—';$('#tm').textContent=fmt(v)+' / '+fmt(d);$('#pg').style.width=(d?v/d*100:0)+'%'});
        it.st='sacando los acordes…';$('#now').textContent='…';paint();await finish(it,rec,it.fijo);if(L.length===1)last={it,rec};
      }catch(e){if(e.stop)throw e;it.cls='bad';it.st=e.code==='permission-denied'?'la biblioteca no dejó guardarlo: este tema lo cargó otra persona':e.message}
      it.now=false;paint()}
  }catch(e){err=e.message;items.forEach(x=>{if(x.now){x.now=false;x.st=''}})}
  hush();try{P&&P.pauseVideo()}catch(e){}
  busy=false;$('#stop').hidden=true;$('#go').hidden=false;$('#live').hidden=true;$('#perm').hidden=mode==='letras';if(err)say(err);
  const ok=items.filter(x=>x.cls==='ok');
  if(mode==='new'){if(ok.length)done();else{$('#form').hidden=false;$('#q').hidden=!items.length||!!err}}
  if(mode==='lista'){$('#formL').hidden=false;const m=ok.length,f=items.filter(x=>x.cls==='bad').length;if(m)$('#res').innerHTML=`<h2>${m===1?'Entró 1 tema':`Entraron ${m} temas`}${f?`, ${f===1?'falló 1':`fallaron ${f}`}`:''}</h2><p class="sub">Ya están en la biblioteca con acordes, letra y video.</p>`;const sl=ok.filter(x=>sinLetra(lib.find(y=>y.k===x.k)||{})).length;if(sl&&afina())$('#res').innerHTML+=`<p class="sub">${sl===1?'Uno quedó':sl+' quedaron'} sin letra. <a class="lk" href="cargar.html?letras">Buscarla de nuevo</a></p>`}
  paint();if(mode!=='new'&&!items.some(x=>x.cls!=='ok'&&!x.ya)){$('#go').hidden=true;$('#perm').hidden=true}
}
function done(){
  const it=items[0];$('#go').hidden=true;$('#perm').hidden=true;$('#vid').hidden=true;
  $('#res').innerHTML=`<h2>${it.nuevo?'Listo, ya está en la biblioteca':'Listo, le sumé el video'}</h2><p class="sub">${it.nuevo?'Quedaron los acordes, la letra y el video.':'El tema ya estaba cargado: dejé el cifrado como estaba.'}</p><div class="row"><a class="abtn pri" href="aprender.html?s=${E(it.k)}#tocar">Tocarlo con el video</a><a class="abtn" href="cargar.html">Agregar otro</a></div>${it.nuevo?`<p class="sub">¿El tempo salió al doble o a la mitad? <button data-bpm=".5">÷2</button> <button data-bpm="2">×2</button></p>`:''}`;
}
$('#go').onclick=run;$('#stop').onclick=()=>{cancel=true};$('#form').onsubmit=e=>e.preventDefault();
$('#res').onclick=async e=>{const m=+(e.target.dataset||{}).bpm;if(!m||!last)return;e.target.disabled=true;e.target.textContent='Calculando…';try{await finish(last.it,last.rec,last.it.bpm*m);done();paint()}catch(x){say(esc(x.message))}};
$('#q').oninput=e=>{const i=(e.target.dataset||{}).t;if(i!=null){items[+i].t=e.target.value.trim();ready()}};
$('#q').onchange=e=>{const i=(e.target.dataset||{}).t;if(i!=null){if(mode==='lista')ubicar(items[+i]);setTimeout(paint,150)}}; // con demora, para no comerse el clic en el botón de al lado
$('#trae').onclick=traer;$('#formL').onsubmit=e=>e.preventDefault();$('#arl').onchange=e=>{const a=e.target.value.trim();if(a)items.forEach(x=>{if(x.cls!=='ok'){x.a=a;ubicar(x)}});setTimeout(paint,150)};
$('#q').onclick=e=>{const b=e.target.dataset||{};if(b.i!=null){items[+b.i].on=e.target.checked;paint()}else if(b.link!=null){const it=items[+b.link],li=e.target.closest('li');
  li.innerHTML=`<span><b>${esc(it.t)}</b><input aria-label="Link de YouTube de ${esc(it.t)}" placeholder="Pegá el link de YouTube"></span><button class="ed" type="button">Listo</button>`;const inp=li.querySelector('input');inp.focus();
  li.querySelector('button').onclick=ev=>{ev.stopPropagation();const v=vidOf(inp.value);if(v){if(v!==it.v)it.rec=null;it.v=v;it.on=true;it.cls='';it.st='';if(mode==='lista')datos(v).then(j=>{if(/^Video /.test(it.t))Object.assign(it,clean(j.title,j.author_name));ubicar(it);paint()}).catch(()=>{})}else if(inp.value.trim()){inp.value='';inp.placeholder='Ese link no es de un video de YouTube';return}paint()}}};
let lt=0;$('#lk').oninput=()=>{clearTimeout(lt);say();ready();lt=setTimeout(()=>{const v=vidOf($('#lk').value),l=listOf($('#lk').value);if(l&&!v){location.href='cargar.html?lista='+E(l);return}if(v)player(v).then(meta).catch(e=>say(e.message))},300)};
$('#ti').oninput=ready;$('#med').onclick=()=>SkoreMedidas.download();
addEventListener('beforeunload',e=>{if(busy)e.preventDefault()});
// el navegador guarda la página unos minutos: si ya hay una más nueva publicada, se recarga sola (una vez)
async function alDia(){
  try{const v=x=>(String(x).match(/cargar\.js\?v=(\d+)/)||[])[1],mia=v(document.documentElement.innerHTML),r=await fetch(location.href,{cache:'reload'}),n=r.ok&&v(await r.text());
    if(n&&mia&&+n>+mia&&!busy&&sessionStorage.getItem('skore.rec')!==n){sessionStorage.setItem('skore.rec',n);location.reload();return false}}catch(e){}
  return true}
(async()=>{
  if(!await alDia())return;
  const q=new URLSearchParams(location.search),k=q.get('k');mode=k||q.has('completar')?'set':q.has('lista')?'lista':q.has('letras')?'letras':'new';
  if(!(navigator.mediaDevices&&navigator.mediaDevices.getDisplayMedia))say('Para cargar temas con el video usá la compu, con Chrome o Edge.');
  if(mode==='new'){$('#form').hidden=false;$('#intro').textContent='Pegá el link y Musikero arma todo de una vez: los acordes, la letra y el video sincronizado.';
    $('#ti').value=q.get('t')||'';$('#ar').value=q.get('a')||'';if(q.get('v')){$('#lk').value=q.get('v');$('#lk').oninput()}}
  else if(mode==='letras'){$('#perm').hidden=true;$('#h1').textContent='Acomodar la letra';$('#intro').textContent='A estos temas les falta la letra o les quedó corrida. Musikero la busca y arma las partes con lo que ya escuchó: no hace falta que suenen de nuevo. Revisá los títulos antes de empezar, porque con eso se busca.'}
  else if(mode==='lista'){$('#formL').hidden=false;$('#go').hidden=true;$('#perm').hidden=true;$('#h1').textContent='Cargar un disco o una lista';$('#intro').textContent='Pegá el link de la lista de YouTube y salen todos los temas. Después suenan uno atrás del otro, enteros, y cada uno se guarda apenas termina: podés cortar y seguir otro día con el mismo link.';
    const l=q.get('lista');if(l)$('#lks').value='https://www.youtube.com/playlist?list='+l}
  else{$('#h1').textContent=k?'Ponerle el video':'Ponerles video a los temas cargados';$('#intro').textContent=k?'':'Suenan uno atrás del otro, enteros. Dejá la compu prendida: cada tema se guarda apenas termina, así que podés cortar y seguir después.'}
  try{db=await openDb();lib=await db.all();adm=await db.admin().catch(()=>false)}catch(e){console.error(e);say('No pude traer la biblioteca. Revisá la conexión y recargá la página.');return}
  if(mode==='set'){items=lib.filter(x=>k?x.k===k:!ytOk(x)).map(x=>({k:x.k,t:x.title,a:x.artist||'',v:VID[x.k]||'',on:!!VID[x.k],redo:REDO.has(x.k)&&!ytOk(x)})).map(x=>{const o=lib.find(y=>y.k===x.k);return (x.redo||o.yt)&&!puede(o)?{...x,on:false,lock:true}:x});
    const fuera=items.filter(x=>x.lock).map(x=>'«'+esc(x.t)+'»').join(' y ');if(fuera)say('Este navegador no está habilitado para corregir temas, así que por ahora queda sin pasar '+fuera+'. Abrí una vez acá el link «Habilitar este dispositivo» que te pasó Claude y recargá esta página. '+(items.some(x=>!x.lock)?'Los demás los podés pasar igual.':''));$('#q').hidden=false;if(!items.length)say('Ya están todos con su video.')}
  if(mode==='letras'){const L=lib.filter(x=>(sinLetra(x)||CORR.has(x.k)&&x.at<CORR_AT)&&ytOk(x)&&puede(x)).sort((a,b)=>(a.at||0)-(b.at||0)),tl=deslistar(L.map(x=>x.title));
    items=L.map((x,i)=>({k:x.k,t:tl[i],a:x.artist||'',v:x.yt.v,on:true,redo:true,letra:true,corr:!sinLetra(x)}));await yaMedido();
    items.forEach(x=>{if(!x.rec&&!x.lock){x.lock=true;x.on=false;x.st='en este navegador no está lo que se escuchó'}});$('#q').hidden=false;if(!items.length)say('No hay ningún tema tuyo sin letra ni con la letra corrida.')}
  if(mode==='lista'&&$('#lks').value)await traer();
  if(mode==='set'){await yaMedido();if(items.some(x=>x.on)&&items.every(x=>x.rec||!x.on)){$('#perm').hidden=true;$('#intro').textContent='No hace falta volver a escucharlo: alcanza con tocar el botón.'}}
  paint();medBtn();
})();
if(/[?&]sktest/.test(location.search))window.__ck={compose,deslistar,sinLetra,clean,traer,ubicar,finish,puede,get db(){return db},get adm(){return adm},get items(){return items},get last(){return last},CP};
}
