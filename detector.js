/* Skore · detector de acordes (sin dependencias). Funciona en el navegador y en Node.
   analyze(samples, sampleRate, opts) -> {bpm, key, beats, bars, segments, text} */
(function (root) {
'use strict';
const EB = 64; // muestras por bloque de volumen
const NOTES = ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
const QUAL = [ // nombre, intervalos, peso de cada intervalo, penalización
  ['',     [0,4,7],    [1,1,1],      0],
  ['m',    [0,3,7],    [1,1,1],      0],
  ['7',    [0,4,7,10], [1,1,1,.8],   .045],
  ['m7',   [0,3,7,10], [1,1,1,.8],   .07],
  ['maj7', [0,4,7,11], [1,1,1,.8],   .07],
  ['sus4', [0,5,7],    [1,1,1],      .06],
  ['dim',  [0,3,6],    [1,1,1],      .07],
];

function fft(re, im) { // radix-2 in place
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

function downsample(x, sr, target) {
  const f = Math.max(1, Math.round(sr / target));
  if (f === 1) return { y: Float32Array.from(x), sr };
  // filtro pasabajos simple (media móvil doble) y decimación
  const n = Math.floor(x.length / f), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < f; k++) s += x[i * f + k]; y[i] = s / f; }
  return { y, sr: sr / f };
}

/* espectrograma -> cromagramas (agudos y bajos) + envolvente de ataques */
const SEM = 63;
function features(x, sr) {
  const N = 4096, H = 512, win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const nF = Math.max(0, Math.floor((x.length - N) / H) + 1);
  const kMin = Math.ceil(55 * N / sr), kMax = Math.min(N / 2 - 1, Math.floor(2000 * N / sr));
  const midiOf = new Float32Array(kMax + 1);
  for (let k = kMin; k <= kMax; k++) midiOf[k] = 69 + 12 * Math.log2(k * sr / N / 440);
  const logm = [], re = new Float32Array(N), im = new Float32Array(N);
  let tunS = 0, tunC = 0, tunW = 0;
  for (let f = 0; f < nF; f++) {
    for (let i = 0; i < N; i++) { re[i] = x[f * H + i] * win[i]; im[i] = 0; }
    fft(re, im);
    const m = new Float32Array(kMax + 1);
    for (let k = kMin; k <= kMax; k++) m[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
    logm.push(m);
    // afinación: picos locales
    for (let k = kMin + 1; k < kMax; k++) if (m[k] > m[k - 1] && m[k] > m[k + 1] && m[k] > 2 && k * sr / N > 150) {
      const a = m[k - 1], b = m[k], c = m[k + 1], p = 0.5 * (a - c) / (a - 2 * b + c);
      const midi = 69 + 12 * Math.log2((k + p) * sr / N / 440), d = midi - Math.round(midi);
      tunS += b * Math.sin(2 * Math.PI * d); tunC += b * Math.cos(2 * Math.PI * d); tunW += b;
    }
  }
  const tuning = tunW ? Math.atan2(tunS, tunC) / (2 * Math.PI) : 0; // en semitonos (-0.5..0.5)
  // sem: energía por semitono (La1 a Si6) sin juntar octavas, para afinar la calidad de los acordes
  const sem = new Uint8Array(nF * SEM);
  const treb = [], bass = [], onset = new Float32Array(nF), low = new Float32Array(nF);
  const kLo0 = Math.ceil(40 * N / sr), kLo1 = Math.floor(150 * N / sr);
  for (let f = 0; f < nF; f++) {
    const m = logm[f], t = new Float32Array(12), b = new Float32Array(12), row = new Float32Array(SEM);
    // blanqueo: restar la media local para quedarnos con los picos
    for (let k = kMin; k <= kMax; k++) {
      let s = 0, c = 0; for (let j = Math.max(kMin, k - 8); j <= Math.min(kMax, k + 8); j++) { s += m[j]; c++; }
      const v = m[k] - s / c; if (v <= 0) continue;
      const midi = midiOf[k] - tuning, r = Math.round(midi), d = Math.abs(midi - r);
      if (d > 0.42) continue;
      const w = v * Math.cos(d * Math.PI / 0.84), pc = ((r % 12) + 12) % 12, fr = k * sr / N;
      const q = r - 33; if (q >= 0 && q < SEM) row[q] += w;
      if (fr < 250) b[pc] += w * (fr < 70 ? 0.5 : 1);
      if (fr >= 110) t[pc] += w * (fr > 1200 ? 0.5 : 1);
    }
    { let s = 0; for (let k = Math.max(kMin, kLo0); k <= kLo1; k++) s += m[k]; low[f] = s / Math.max(1, kLo1 - Math.max(kMin, kLo0) + 1); }
    for (let q = 0; q < SEM; q++) sem[f * SEM + q] = Math.min(255, Math.round(row[q] * 16));
    treb.push(t); bass.push(b);
    if (f > 0) { let s = 0; const p = logm[f - 1]; for (let k = kMin; k <= kMax; k++) { const d = m[k] - p[k]; if (d > 0) s += d; } onset[f] = s; }
  }
  return { sem, treb, bass, low, onset, fps: sr / H, hop: H, N, tuning, nF };
}

/* envolvente de ataques fina (pasos de ~12 ms) para medir bien el tempo */
function onsetFine(x, sr) {
  const N = 1024, H = 128, win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const nF = Math.max(0, Math.floor((x.length - N) / H) + 1), K = N / 2, o = new Float32Array(nF);
  const re = new Float32Array(N), im = new Float32Array(N); let prev = null;
  for (let f = 0; f < nF; f++) {
    for (let i = 0; i < N; i++) { re[i] = x[f * H + i] * win[i]; im[i] = 0; }
    fft(re, im);
    const m = new Float32Array(K);
    for (let k = 1; k < K; k++) m[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
    if (prev) { let sm = 0; for (let k = 1; k < K; k++) { const d = m[k] - prev[k]; if (d > 0) sm += d; } o[f] = sm; }
    prev = m;
  }
  return { o, fps: sr / H, N, H };
}
/* tempo + pulsos (programación dinámica tipo Ellis) */
function beatTrack(onset, fps, bpmHint) {
  const n = onset.length;
  // normalizar y restar media local
  const o = new Float32Array(n), W = Math.round(fps * 0.9);
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) { s += onset[j]; c++; } o[i] = Math.max(0, onset[i] - s / c); }
  let sd = 0; for (let i = 0; i < n; i++) sd += o[i] * o[i]; sd = Math.sqrt(sd / Math.max(1, n)) || 1;
  for (let i = 0; i < n; i++) o[i] /= sd;
  let period;
  if (bpmHint) period = 60 * fps / bpmHint;
  else {
    const lo = Math.floor(60 * fps / 200), hi = Math.ceil(60 * fps / 55);
    const ac = new Float32Array(hi + 2);
    for (let l = lo - 1; l <= hi + 1; l++) { let s = 0; for (let i = l; i < n; i++) s += o[i] * o[i - l]; ac[l] = s / (n - l); }
    let best = -1, bl = lo;
    for (let l = lo; l <= hi; l++) {
      const bpm = 60 * fps / l, w = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 115) / 0.9, 2));
      const sc = w * (ac[l] + 0.5 * (ac[2 * l] || 0) + 0.25 * (ac[Math.round(l / 2)] || 0));
      if (sc > best) { best = sc; bl = l; }
    }
    // refinar con interpolación
    const a = ac[bl - 1], b = ac[bl], c = ac[bl + 1], den = a - 2 * b + c;
    period = bl + (den ? 0.5 * (a - c) / den : 0);
  }
  const score = new Float32Array(n), back = new Int32Array(n).fill(-1), alpha = 400; // pulso firme: en tropical la güira y los contratiempos lo tironean
  for (let i = 0; i < n; i++) {
    let best = 0, bi = -1;
    const a = Math.round(i - 2 * period), b = Math.round(i - period / 2);
    for (let j = Math.max(0, a); j <= b; j++) {
      const s = score[j] - alpha * Math.pow(Math.log((i - j) / period), 2);
      if (bi < 0 || s > best) { best = s; bi = j; }
    }
    score[i] = o[i] + (bi >= 0 ? Math.max(0, best) : 0); back[i] = bi >= 0 && best > 0 ? bi : -1;
  }
  let i = 0, mx = -1e9; for (let k = Math.max(0, n - Math.round(period)); k < n; k++) if (score[k] > mx) { mx = score[k]; i = k; }
  const beats = []; while (i >= 0) { beats.push(i); i = back[i]; }
  beats.reverse();
  // completar huecos al principio con el período
  while (beats.length && beats[0] - period > 0) beats.unshift(Math.round(beats[0] - period));
  return { beats, bpm: 60 * fps / period, period };
}

const KMAJ = [6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88], KMIN = [6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
function corr(a, b) { const n = a.length; let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; let s = 0, sa = 0, sb = 0; for (let i = 0; i < n; i++) { s += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return s / Math.sqrt(sa * sb || 1); }
function keyOf(ch) {
  let best = -2, k = { root: 0, minor: false };
  for (let r = 0; r < 12; r++) for (const minor of [false, true]) {
    const p = (minor ? KMIN : KMAJ).map((_, i) => (minor ? KMIN : KMAJ)[(i - r + 12) % 12]);
    const c = corr(ch, p); if (c > best) { best = c; k = { root: r, minor }; }
  }
  return k;
}
function diatonic(key) { // acordes "esperables" en el tono, con su bonus
  const set = {}, R = key.minor ? (key.root + 3) % 12 : key.root; // relativa mayor
  const deg = [[0,''],[2,'m'],[4,'m'],[5,''],[7,''],[9,'m'],[11,'dim']];
  for (const [d, q] of deg) set[(R + d) % 12 + q] = 1;
  set[(R + 7) % 12 + '7'] = 1; set[(R + 2) % 12 + 'm7'] = .5; set[(R + 9) % 12 + 'm7'] = .5;
  set[(R + 4) % 12 + ''] = .7; set[(R + 4) % 12 + '7'] = .7; // V de la relativa menor (E/E7 en Am)
  set[(R + 2) % 12 + ''] = .4; set[(R + 2) % 12 + '7'] = .4; set[(R + 10) % 12 + ''] = .4; set[(R + 5) % 12 + 'm'] = .3;
  return set;
}

const HARM = [[0,1],[12,.6],[19,.45],[24,.3],[28,.2],[31,.15]]; // armónicos 1-6 en semitonos
function norm(v) { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return Array.from(v, x => x / s); }

function chordCands() {
  const c = [];
  for (let r = 0; r < 12; r++) QUAL.forEach(([q, iv, w, pen]) => {
    const t = new Array(12).fill(0);
    iv.forEach((x, i) => HARM.forEach(([st, hw]) => t[(r + x + st) % 12] += w[i] * hw));
    c.push({ r, q, name: NOTES[r] + q, key: r + q, t: norm(t), pen });
  });
  return c;
}

const LAG = 0.029; // el ataque se detecta antes del pulso real (medido)
/* analyze = measure + decide. measure escucha: saca mediciones del audio (energía por nota, ataques, golpe grave, volumen).
   decide elige tempo, acordes y compases solo con las mediciones: se puede repetir sin el audio, que no se guarda. */
function analyze(samples, sampleRate, opts = {}) { return decide(measure(samples, sampleRate), opts); }
function measure(samples, sampleRate) {
  const { y, sr } = downsample(samples, sampleRate, 11025);
  const nE = Math.ceil(y.length / EB), en = new Float32Array(nE);
  for (let i = 0; i < y.length; i++) en[(i / EB) | 0] += y[i] * y[i];
  return { v: 1, sr, n: y.length, F: features(y, sr), OF: onsetFine(y, sr), en, lo: lowOnset(y, sr) };
}
/* para guardar o mandar mediciones: un encabezado en JSON y todos los números seguidos */
function pack(M) {
  const { treb, bass, sem, low, onset, ...f } = M.F, { o, ...of } = M.OF;
  const fl = v => { const r = new Float32Array(v.length * 12); v.forEach((x, i) => r.set(x, i * 12)); return r; };
  const parts = [['treb', fl(treb)], ['bass', fl(bass)], ['low', low], ['onset', onset], ['o', o], ['en', M.en], ['lo', M.lo.o], ['sem', sem]];
  const buf = new Uint8Array(parts.reduce((s, p) => s + p[1].byteLength, 0)); let at = 0;
  const idx = parts.map(([n, a]) => { buf.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at); const r = [n, at, a.length]; at += a.byteLength; return r; });
  return { h: { v: M.v, sr: M.sr, n: M.n, f, of, lofps: M.lo.fps, idx }, b: buf.buffer };
}
function unpack({ h, b }) {
  const g = {}; h.idx.forEach(([n, at, l]) => { g[n] = n === 'sem' ? new Uint8Array(b, at, l) : new Float32Array(b, at, l); });
  const un = a => Array.from({ length: a.length / 12 }, (_, i) => a.subarray(i * 12, i * 12 + 12));
  return { v: h.v, sr: h.sr, n: h.n, F: { ...h.f, treb: un(g.treb), bass: un(g.bass), sem: g.sem, low: g.low, onset: g.onset }, OF: { ...h.of, o: g.o }, en: g.en, lo: { o: g.lo, fps: h.lofps } };
}
function decide(M, opts = {}) {
  const { F, OF, sr } = M;
  if (F.nF < 20) return null;
  const bt = beatTrack(OF.o, OF.fps, opts.bpm);
  // pulsos en segundos (centro de ventana + retardo medido) y en cuadros del cromagrama
  const beatSec = bt.beats.map(f => (f * OF.H + OF.N / 2) / sr + LAG);
  const toCF = t => Math.round((t * sr - F.N / 2) / F.hop);
  let beats = beatSec.map(toCF).filter(b => b >= 0 && b < F.nF);
  const beatFine = beatSec.filter(t => { const b = toCF(t); return b >= 0 && b < F.nF; });
  bt.period = bt.period * F.fps / OF.fps;
  if (beats.length < 8) return null;
  // energía para saber dónde hay música
  const en = F.treb.map(v => v.reduce((a, b) => a + b, 0));
  const enMax = Math.max(...en) || 1;
  // cromas sincronizados al pulso
  const B = beats.length, bc = [], bb = [], live = [], lowB = [];
  for (let i = 0; i < B; i++) {
    const a = beats[i], z = i + 1 < B ? beats[i + 1] : Math.min(F.nF, a + Math.round(bt.period));
    const t = new Float32Array(12), b = new Float32Array(12); let e = 0, c = 0;
    // descartar el primer 15% del pulso (ataques de batería)
    const sh = 0;
    for (let f = Math.min(F.nF - 1, a + sh + Math.floor((z - a) * 0.15)); f < Math.min(F.nF, z + sh); f++) { for (let k = 0; k < 12; k++) { t[k] += F.treb[f][k]; b[k] += F.bass[f][k]; } e += en[f]; c++; }
    { let l = 0, n = 0; for (let f = a; f < Math.min(F.nF, z); f++) { l += F.low[f]; n++; } lowB.push(n ? l / n : 0); }
    bc.push(t); bb.push(b); live.push(c ? e / c / enMax : 0);
  }
  const glob = new Float32Array(12); bc.forEach(v => v.forEach((x, k) => glob[k] += x));
  const C = chordCands();
  let key = opts.key || keyOf(glob), dia = {};
  // emisiones
  const S = C.length + 1;
  const emis = () => { const em = [];
  for (let i = 0; i < B; i++) {
    const t = norm(bc[i]), b = norm(bb[i]), row = new Float32Array(S);
    let bmax = 0, bpc = 0; for (let k = 0; k < 12; k++) if (b[k] > bmax) { bmax = b[k]; bpc = k; }
    C.forEach((c, j) => {
      let s = 0; for (let k = 0; k < 12; k++) s += t[k] * c.t[k];
      // bajo: la fundamental en el bajo suma mucho; tercera o quinta (inversión) suma poco
      const bs = b[c.r] * 0.12 + (c.t[(bpc - c.r + 12) % 12] > 0.3 ? 0.03 : -0.03);
      row[j] = s + bs - c.pen + (dia[c.key] ? dia[c.key] * 0.08 : (Object.keys(dia).length ? -0.03 : 0));
    });
    row[S - 1] = live[i] < 0.08 ? 1.2 : 0.2; // "sin acorde" cuando no suena nada
    em.push(row);
  } return em; };
  const K = 14, stay = 0, change = -0.9;
  let em = emis();
  if (!opts.key) { // tono: el que mejor explica los acordes detectados
    const p0 = viterbi(em, K, stay, change), cnt = {};
    p0.forEach(j => { if (j < S - 1) cnt[C[j].r + (C[j].q.startsWith('m') && C[j].q !== 'maj7' ? 'm' : C[j].q === 'dim' ? 'dim' : '')] = (cnt[C[j].r + (C[j].q.startsWith('m') && C[j].q !== 'maj7' ? 'm' : C[j].q === 'dim' ? 'dim' : '')] || 0) + 1; });
    let best = -1;
    for (let r = 0; r < 12; r++) for (const minor of [false, true]) {
      const k = { root: r, minor }, d = diatonic(k); let sc = 0;
      for (const c in cnt) sc += cnt[c] * (d[c] || 0);
      // tónica: primer y último acorde pesan
      const tonic = r + (minor ? 'm' : ''), first = p0.find(j => j < S - 1), last = [...p0].reverse().find(j => j < S - 1);
      const nm = j => j == null ? '' : C[j].r + (C[j].q.startsWith('m') && C[j].q !== 'maj7' ? 'm' : '');
      sc += (cnt[tonic] || 0) * 0.5 + (nm(first) === tonic ? B * 0.03 : 0) + (nm(last) === tonic ? B * 0.05 : 0);
      if (sc > best) { best = sc; key = k; }
    }
  }
  dia = diatonic(key); em = emis();
  const path = viterbi(em, K, stay, change);
  // dónde cae el "1": programación dinámica sobre los pulsos. Lo normal es un compás entero
  // (bpb pulsos); un compás corto (la mitad) se permite, pero cuesta: sirve para los 2/4 sueltos.
  const bpb = opts.beatsPerBar || 4, half = bpb % 2 ? 0 : bpb / 2;
  const chg = path.map((j, i) => i > 0 && j !== path[i - 1] ? 1 : 0);
  const ev = i => chg[i] + (i + half < B && chg[i + half] ? 0.25 : 0); // cambio en el 1, y algo en el 3
  const P2 = opts.shortBarCost != null ? opts.shortBarCost : 2.2;
  const best = new Float64Array(B).fill(-1e9), from = new Int32Array(B).fill(-1);
  for (let i = 0; i < B; i++) {
    if (i < bpb) best[i] = ev(i);
    if (i >= bpb && best[i - bpb] + ev(i) > best[i]) { best[i] = best[i - bpb] + ev(i); from[i] = i - bpb; }
    if (half && i >= half && best[i - half] + ev(i) - P2 > best[i]) { best[i] = best[i - half] + ev(i) - P2; from[i] = i - half; }
  }
  let last = B - 1; for (let i = Math.max(0, B - bpb); i < B; i++) if (best[i] > best[last]) last = i;
  let downs = []; for (let i = last; i >= 0; i = from[i]) downs.unshift(i);
  // anacrusa: si arranca la melodía y el bajo entra 2 tiempos después, el 1 es donde entra el bajo.
  // Si eso deja la cuenta medio compás corrida respecto de lo que dice la armonía, hay un 2/4 que la reacomoda:
  // va donde un acorde se sostiene un compás y medio o más (la costura entre la intro y lo que sigue).
  let anac = null; const shiftR = []; // tramos con la cuenta corrida por la anacrusa: ahí el acorde se escribe en el 1
  if (half && opts.anacrusis !== false) {
    // umbrales relativos al piso de ruido (la captura por micrófono o pestaña nunca es silencio total)
    const lv = live.slice(0, 200).sort((a, c) => a - c), typL = lv[Math.floor(lv.length * 0.6)] || 0, floorL = Math.min(...live.slice(0, 8));
    const first = live.findIndex(v => v > Math.max(0.15, floorL + 0.3 * (typL - floorL)));
    const lows = lowB.slice(first + bpb * 2, first + bpb * 10).sort((a, c) => a - c), lm = lows[Math.floor(lows.length / 2)] || 0;
    const floorB = Math.min(...lowB.slice(0, Math.max(1, first + 1)));
    const bassIn = lowB.findIndex((v, i) => i >= first && v > floorB + (lm - floorB) * 0.7);
    if (first >= 0 && bassIn - first >= 1 && bassIn - first <= half) {
      // fase de la armonía al principio, medida ahí mismo (no depende de cómo quedó la cuenta en el resto del tema)
      const ph = new Array(bpb).fill(0); for (let i = bassIn + 1; i < Math.min(B, bassIn + bpb * 10); i++) if (chg[i]) ph[(i - bassIn) % bpb]++;
      const hp = ph.indexOf(Math.max(...ph));
      if (hp === half && ph[hp] >= 4) {
        // primer acorde sostenido >= 1,5 compases después de que entra el bajo, con un 1 "armónico" adentro
        let cut = null;
        for (let i = bassIn; i < B && cut == null; ) { let j = i; while (j + 1 < B && path[j + 1] === path[i]) j++; const len = j - i + 1;
          if (len >= bpb + half) { for (let d = i + half; d <= j + 1 - half; d++) if ((d - bassIn - half) % bpb === 0 && d >= bassIn + bpb * 2) { cut = d; break; } }
          i = j + 1; }
        if (cut != null && cut - bassIn <= bpb * 24) {
          const pre = []; for (let b = bassIn; b + bpb <= cut - half; b += bpb) pre.push(b);
          const lead = []; for (let b = bassIn - bpb; b >= 0; b -= bpb) lead.unshift(b);
          downs = [...lead, ...pre, cut - half, ...downs.filter(d => d >= cut)];
          anac = { pickup: half, shortAt: [cut - half] }; shiftR.push([bassIn, cut - half]);
          // si la intro vuelve más adelante (mismos acordes, pulso a pulso, terminando igual), trae la misma costura:
          // un 2/4 al entrar (corta el compás anterior) y otro al salir
          const seq = path.slice(bassIn, Math.min(B, cut + bpb)), L = seq.length;
          for (let c2 = cut + bpb * 4; c2 + bpb <= B; c2 += bpb) {
            if (!downs.includes(c2)) continue;
            const e = c2 + bpb; let m = 0, miss = 0; // se toleran anticipaciones de un pulso
            for (let k = 0; k < L && e - 1 - k >= 0; k++) { if (path[e - 1 - k] === seq[L - 1 - k]) { miss = 0; m = k + 1; } else if (++miss > 1) break; }
            if (m < bpb * 3) continue;
            let b = c2 - half; while (b - bpb >= e - m) b -= bpb; // primer compás corrido de la vuelta de la intro
            if (b - half <= cut) continue;
            downs = [...downs.filter(d => d < b - half), b - half, ...(() => { const o = []; for (let k = b; k <= c2 - half; k += bpb) o.push(k); return o; })(), ...downs.filter(d => d >= c2)];
            anac.shortAt.push(b - half, c2 - half); shiftR.push([b, c2 - half, 1]);
            c2 += bpb * 4;
          }
        }
      }
    }
  }
  const isDown = new Uint8Array(B), barLen = new Int32Array(B).fill(bpb), posIn = new Int32Array(B);
  downs.forEach((d, k) => { isDown[d] = 1; const L = k + 1 < downs.length ? downs[k + 1] - d : bpb; for (let j = d; j < Math.min(B, d + L); j++) { barLen[j] = L; posIn[j] = j - d; } });
  for (let j = 0; j < (downs[0] || 0); j++) posIn[j] = bpb - downs[0] + j;
  // segundo pase: cambiar fuera del 1 o del 3 cuesta más
  const changeAt = i => { const p = posIn[i]; return p === 0 ? -0.6 : (barLen[i] === bpb && half && p === half) ? -1.3 : -2.0; };
  const path2 = viterbi(em, K, stay, changeAt);
  const name = j => j === S - 1 ? 'N' : C[j].name;
  const beatT = beats.map(f => (f * F.hop + F.N / 2) / sr);
  // compases
  const bars = [];
  // anticipación: un acorde que entra un pulso antes del 1 (típico en tropical) se escribe en el compás que viene
  const isDn = new Set(downs), pW = path2.slice();
  for (let i = 1; i + 1 < B; i++) if (isDn.has(i + 1) && path2[i] !== path2[i - 1] && path2[i + 1] === path2[i]) pW[i] = path2[i - 1];
  const maj = arr => { const c = {}; arr.forEach(k => c[pW[k]] = (c[pW[k]] || 0) + 1); let b = null, n = -1; for (const k in c) if (c[k] > n) { n = c[k]; b = +k; } return b; };
  const pushBar = idx => {
    if (!idx.length) return;
    const L = idx.length, len = L / bpb;
    const conf = idx.reduce((s, k) => s + margin(em[k], path2[k]), 0) / L;
    if (L >= bpb && half && shiftR.some(([a, z]) => idx[0] >= a && idx[0] < z)) { const bar = { t: beatT[idx[0]], i: idx[0], len: 1, chords: [name(path2[idx[0]])], conf }; if (shiftR.some(([a, , r]) => r && a === idx[0])) bar.intro = 1; bars.push(bar); return; } // el que suena en el 1
    if (L >= bpb && half) { const a = maj(idx.slice(0, half)), b = maj(idx.slice(half)); bars.push({ t: beatT[idx[0]], i: idx[0], len: 1, chords: a === b ? [name(a)] : [name(a), name(b)], conf }); }
    else bars.push({ t: beatT[idx[0]], i: idx[0], len, chords: [name(maj(idx))], conf });
  };
  if (downs[0] > 0) pushBar(Array.from({ length: downs[0] }, (_, k) => k));
  downs.forEach((d, k) => { const e = k + 1 < downs.length ? downs[k + 1] : Math.min(B, d + bpb); pushBar(Array.from({ length: e - d }, (_, j) => d + j)); });
  const segs = []; path2.forEach((j, i) => { const n = name(j); if (!segs.length || segs[segs.length - 1].c !== n) segs.push({ c: n, t: beatT[i], beat: i }); });
  // dónde empieza y termina la música: volumen por pulso contra el volumen típico del tema
  const rms = beatT.map((t, i) => { const a = Math.max(0, Math.floor((t) * sr)), z = Math.min(M.n, Math.floor((beatT[i + 1] || t + 60 / bt.bpm) * sr)); let e = 0; const p = Math.round(a / EB), q = Math.max(p + 1, Math.round(z / EB)); for (let k = p; k < q; k++) e += M.en[k] || 0; return Math.sqrt(e / ((q - p) * EB)); });
  const med = [...rms].sort((a, c) => a - c)[Math.floor(B * 0.6)] || 0;
  let fi = rms.findIndex(v => v > med * 0.3), la = B - 1; while (la > 0 && rms[la] <= med * 0.3) la--;
  // intro muy suave (una guitarra sola a -20 dB): si antes del arranque fuerte ya hay música sostenida
  // por encima del ruido de fondo durante más de 2 compases, el tema arranca ahí
  { const flo = Math.min(...rms.filter(v => v > 0).concat([med])), thr = Math.max(flo * 4, med * 0.06);
    const on = i => rms[i] > thr && rms.slice(i, i + 6).filter(v => v > thr).length >= 5;
    const si = rms.findIndex((v, i) => on(i));
    if (si >= 0 && fi >= 0 && fi - si > 2 * bpb && rms.slice(si, fi).filter(v => v > thr).length >= (fi - si) * 0.8) fi = si; }
  const musicStart = fi >= 0 ? beatT[fi] : 0, musicEnd = beatT[Math.min(B - 1, la + 1)] || beatT[B - 1];
  let grid = null; try { grid = fineGrid(M.lo, sr, F, beatFine, bars, bpb, 60 / bt.bpm, musicStart, musicEnd); } catch (e) {}
  return { grid, musicStart, musicEnd, bpb, bpm: bt.bpm, key: NOTES[key.root] + (key.minor ? 'm' : ''), tuning: F.tuning, beats: beatT, path: path2.map(name), bars, segments: segs, text: toText(bars), anacrusis: anac, ...(opts.debug ? { _em: em, _names: C.map(c => c.name), _bb: bb.map(v => Array.from(norm(v))), _bc: bc.map(v => Array.from(norm(v))), _downs: downs, _fb: F.bass.map(v => Array.from(v)), _ft: F.hop / sr } : {}) };
}
/* ataques graves (40-150 Hz) cada 5 ms */
function lowOnset(y, sr) {
  const h = Math.round(sr * 0.005), n = Math.max(0, Math.floor(y.length / h) - 1), fps = sr / h;
  const a = Math.exp(-2 * Math.PI * 150 / sr), c = Math.exp(-2 * Math.PI * 40 / sr), e = new Float32Array(n), o = new Float32Array(n);
  let l1 = 0, l2 = 0, h1 = 0, h2 = 0;
  for (let i = 0; i < n; i++) { let q = 0; for (let k = 0; k < h; k++) { const x = y[i * h + k]; l1 = l1 * a + x * (1 - a); l2 = l2 * a + l1 * (1 - a); h1 = h1 * c + l2 * (1 - c); h2 = h2 * c + h1 * (1 - c); const v = l2 - h2; q += v * v; } e[i] = Math.sqrt(q / h); }
  for (let i = 3; i < n; i++) o[i] = Math.max(0, e[i] - e[i - 3]);
  return { o, fps };
}
/* en qué segundo cae cada medio compás, afinado contra los ataques graves (para seguir un video).
   La cuenta a veces engancha la contra: si la armonía cambia bastante más medio pulso después (o antes)
   y ahí también pega el grave, la grilla se corre medio pulso. No toca los acordes. */
function fineGrid({ o, fps }, sr, F, bt, bars, bpb, P, ms, me) {
  const N = bt.length;
  const in_ = bt.filter(t => t > ms && t < me);
  const low = d => { let s = 0; for (const t of in_) { const q = Math.round((t + d * P) * fps); let m = 0; for (let k = -4; k <= 4; k++) m = Math.max(m, o[q + k] || 0); s += m; } return s / (in_.length || 1); };
  const ff = sr / F.hop, w = Math.max(2, Math.round(P * ff)), tc = t => Math.round((t * sr - F.N / 2) / F.hop);
  const mean = (p, q) => { const v = new Float32Array(12); for (let f = p; f < q; f++) for (let k = 0; k < 12; k++) v[k] += F.treb[f][k]; let m = 0, z = 0; for (const x of v) m += x / 12; for (let k = 0; k < 12; k++) { v[k] -= m; z += v[k] * v[k]; } z = Math.sqrt(z) || 1; return v.map(x => x / z); };
  const harm = d => { let s = 0, m = 0; for (const b of bars) { if (b.len !== 1 || b.t < ms || b.t > me - 3) continue; const q = tc(bt[b.i] + d * P); if (q - w < 0 || q + w >= F.nF) continue; const A = mean(q - w, q), B = mean(q, q + w); let x = 0; for (let k = 0; k < 12; k++) x += A[k] * B[k]; s += 1 - x; m++; } return m ? s / m : 0; };
  const h0 = harm(0), hp = harm(0.5), hm = harm(-0.5), l0 = low(0), lh = low(0.5);
  const sh = Math.max(hp, hm) > h0 * 1.25 && lh > l0 * 0.95 ? (hp >= hm ? 0.5 : -0.5) : 0;
  const raw = bt.map(t => t + sh * P);
  // cada pulso, por el ataque grave más cercano; después una recta por tramos de ±16 pulsos (no salta de a uno)
  const wd = Math.round(0.07 * fps), pk = raw.map(t => { const q = Math.round(t * fps); let b = 0, v = 0; for (let k = -wd; k <= wd; k++) if ((o[q + k] || 0) > v) { v = o[q + k]; b = k; } return [v ? (q + b) / fps : t, v]; });
  const med = pk.map(p => p[1]).sort((p, q) => p - q)[N >> 1] || 1;
  const out = raw.map((t, i) => {
    let A = t, B = P; const z0 = Math.max(0, i - 16), z1 = Math.min(N - 1, i + 16);
    for (let it = 0; it < 5; it++) { let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (let j = z0; j <= z1; j++) { const x = j - i, use = pk[j][1] > med * 0.2, yv = use ? pk[j][0] : raw[j]; let wt = use ? Math.min(1, pk[j][1] / med) : 0.05; if (it) { const r = (yv - A - B * x) / 0.02; wt /= 1 + r * r; }
        sw += wt; sx += wt * x; sy += wt * yv; sxx += wt * x * x; sxy += wt * x * yv; }
      const D = sw * sxx - sx * sx; if (Math.abs(D) < 1e-9) break; B = (sw * sxy - sx * sy) / D; A = (sy - B * sx) / sw; }
    return Math.abs(A - t) < 0.12 ? A : t; });
  const s = [], ch = [], half = bpb / 2;
  for (const b of bars) { const beatsIn = Math.round(b.len * bpb); for (let k = 0; k < beatsIn; k += half) { const j = Math.floor(b.i + k); if (j >= N) break; s.push(+out[j].toFixed(3)); ch.push(b.chords[k && b.chords[1] ? 1 : 0]); } }
  return { s, c: ch, shift: sh, q: { h0, hp, hm, l0, lh } };
}
function margin(row, j) { let s = -1e9; for (let k = 0; k < row.length; k++) if (k !== j && row[k] > s) s = row[k]; return row[j] - s; }
function viterbi(em, K, stay, change) {
  const B = em.length, S = em[0].length, bp = []; let prev = Float64Array.from(em[0], v => v * K);
  for (let i = 1; i < B; i++) {
    let bi = 0; for (let s = 1; s < S; s++) if (prev[s] > prev[bi]) bi = s;
    const ch = typeof change === 'function' ? change(i) : change, cur = new Float64Array(S), b = new Int32Array(S);
    for (let s = 0; s < S; s++) {
      const a = prev[s] + stay, c = prev[bi] + ch;
      if (a >= c) { cur[s] = a; b[s] = s; } else { cur[s] = c; b[s] = bi; }
      cur[s] += em[i][s] * K;
    }
    bp.push(b); prev = cur;
  }
  let s = 0; for (let k = 1; k < S; k++) if (prev[k] > prev[s]) s = k;
  const path = new Array(B); path[B - 1] = s;
  for (let i = B - 1; i > 0; i--) { s = bp[i - 1][s]; path[i - 1] = s; }
  return path;
}
/* formato Skore: 4 compases por renglón, C*2 para acordes que duran varios compases */
function toText(bars) {
  const tk = barTokens(bars); while (tk.length && tk[0].c === 'N') tk.shift(); // lo que hay antes de que arranque la música no va
  const toks = tk.flatMap(t => t.c === 'N' ? Array.from({ length: Math.max(1, Math.round(t.d)) }, () => 'N.C.') : [t.s]);
  const lines = []; let cur = [], bars4 = 0;
  for (const t of toks) { const m = t.match(/\*(\d+(?:\.\d+)?)$/); cur.push(t); bars4 += m ? +m[1] : 1; if (bars4 >= 4) { lines.push(cur.join('   ')); cur = []; bars4 = 0; } }
  if (cur.length) lines.push(cur.join('   '));
  return lines.join('\n');
}
function quick(samples, sampleRate) { // acorde aproximado de un fragmento corto (para mostrar en vivo)
  const { y, sr } = downsample(samples, sampleRate, 11025), F = features(y, sr);
  if (!F.nF) return '';
  const t = new Float32Array(12), b = new Float32Array(12); let e = 0;
  F.treb.forEach((v, f) => { for (let k = 0; k < 12; k++) { t[k] += v[k]; b[k] += F.bass[f][k]; e += v[k]; } });
  if (e / F.nF < 0.5) return '';
  const tn = norm(t), bn = norm(b); let best = -9, nm = '';
  for (const c of quickC || (quickC = chordCands())) { let s = 0; for (let k = 0; k < 12; k++) s += tn[k] * c.t[k]; s += bn[c.r] * 0.12 - c.pen; if (s > best) { best = s; nm = c.name; } }
  return nm;
}
let quickC = null;
/* ---------- letra sincronizada (LRC) + acordes -> canción en formato Skore ---------- */
function parseLRC(lrc) {
  const out = [];
  String(lrc || '').split('\n').forEach(l => { const m = l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/); if (m) { const t = +m[1] * 60 + +m[2], w = m[3].trim(); if (w) out.push({ t, w }); } });
  return out;
}
const normW = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]/g, '').replace(/\s+/g, ' ').trim();
function barTokens(bars) {
  const toks = []; let i = 0;
  while (i < bars.length) {
    const b = bars[i], len = b.len || 1;
    if (b.chords.length === 2) { toks.push({ c: b.chords[0], d: len / 2 }, { c: b.chords[1], d: len / 2 }); i++; continue; }
    if (len !== 1) { toks.push({ c: b.chords[0], d: len, sh: 1 }); i++; continue; }
    let n = 1; while (i + n < bars.length && (bars[i + n].len || 1) === 1 && bars[i + n].chords.length === 1 && bars[i + n].chords[0] === b.chords[0] && n < 8) n++;
    toks.push({ c: b.chords[0], d: n }); i += n;
  }
  // el mismo acorde que cruza la barra de compás (cambios en el 3, anacrusas) va en un solo símbolo
  const mg = []; toks.forEach(t => { const p = mg[mg.length - 1]; if (p && p.c === t.c && p.d === 0.5 && t.d === 0.5 && !p.sh && !t.sh) p.d += t.d; else mg.push({ ...t }); });
  return mg.map(t => ({ ...t, s: (t.c === 'N' ? 'N.C.' : t.c) + (t.d === 1 ? '' : '*' + t.d) }));
}
function chordOver(toks, w) { // acordes encima de la letra, en proporción a su duración
  const tot = toks.reduce((a, t) => a + t.d, 0); let line = '', acc = 0;
  const starts = [0]; w.replace(/\s\S/g, (m, p) => { starts.push(p + 1); return m; });
  toks.forEach(t => { const target = Math.round(acc / tot * w.length), min = line ? line.length + 1 : 0;
    let pos = starts.reduce((b, s) => Math.abs(s - target) < Math.abs(b - target) ? s : b, 0); if (pos < min) pos = min;
    line = line.padEnd(pos, ' ') + t.s; acc += t.d; });
  return line;
}
function buildSong(res, lrc, meta = {}) {
  const lines = parseLRC(lrc), bars = res.bars, bl = 60 / res.bpm * res.bpb;
  const out = [];
  if (meta.title) out.push('{title: ' + meta.title + '}');
  if (meta.artist) out.push('{artist: ' + meta.artist + '}');
  out.push('{tempo: ' + Math.round(res.bpm) + '}', '{key: ' + res.key + '}');
  // primer y último compás con música
  let b0 = bars.findIndex(b => b.t >= res.musicStart - bl * 0.3 && b.chords[b.chords.length - 1] !== 'N'); if (b0 < 0) b0 = 0;
  let b1 = bars.length - 1; while (b1 > b0 && ((bars[b1].chords.length === 1 && bars[b1].chords[0] === 'N') || (res.musicEnd && bars[b1].t >= res.musicEnd - bl * 0.25))) b1--;
  if (!lines.length) { out.push('', '[Acordes]', toText(bars.slice(b0, b1 + 1))); return { text: out.join('\n'), matched: 0 }; }
  let off = (meta.offset != null ? meta.offset : res.musicStart);
  // dónde arranca el tema lo estimamos por el volumen y puede errar un compás (intro suave, fade-in):
  // probamos correr la letra ±1-2 compases y nos quedamos con lo que mejor cierra con la armonía
  // (los versos suelen arrancar con cambio de acorde, y un verso que se repite lleva los mismos acordes)
  if (meta.offset == null && lines.length >= 6) {
    const bOf = t => { let k = 0; for (let i = 0; i < bars.length; i++) if (bars[i].t <= t + bl * 0.5) k = i; return k; };
    // las partes (el primer verso después de un hueco instrumental) arrancan al principio de una vuelta de 4 compases,
    // contando desde el principio del tema (un compás corto, 2/4, reacomoda la cuenta)
    const pos = []; { let c = 0; for (let i = 0; i < bars.length; i++) { if (i <= b0) c = 0; pos.push(c); c = bars[i].len && bars[i].len < 1 ? 0 : c + 1; } }
    const lg = lines.slice(1).map((x, i) => x.t - lines[i].t), lgm = [...lg].sort((a, c) => a - c)[Math.floor(lg.length / 2)] || 4;
    const head = lines.map((x, i) => i === 0 || lg[i - 1] > Math.max(lgm * 2, lgm + 4));
    const PW = meta._pw != null ? meta._pw : 3;
    const sc = o => { let v = 0; const grp = {};
      lines.forEach((x, i) => { if (!head[i]) return; const b = bOf(o + x.t); if (b <= b0 || b > b1) return; v += PW * (pos[b] % 4 === 0 ? 1 : pos[b] % 2 === 0 ? 0.4 : 0); });
      lines.forEach(x => { const b = bOf(o + x.t); if (b <= b0 || b > b1) return; const f = bars[b].chords[0], pv = bars[b - 1].chords[bars[b - 1].chords.length - 1];
        if (f !== pv) v++; const n = normW(x.w); (grp[n] = grp[n] || []).push(f + (bars[b + 1] ? '>' + bars[b + 1].chords[0] : '')); });
      for (const n in grp) { const a = grp[n]; if (a.length < 2) continue; const c = {}; a.forEach(z => c[z] = (c[z] || 0) + 1); v += Math.max(...Object.values(c)) - 1; }
      return v; };
    const sc1 = sc; // suavizado: un verso que cae justo en la mitad del compás no debe decidir solo
    const scS = o => sc1(o - bl / 8) + sc1(o) + sc1(o + bl / 8);
    const base = scS(off); let best = off, bs = base;
    for (const k of [-2, -1, 1, 2]) { const o = off + k * bl, v = scS(o); if (v > bs + Math.max(5, base * 0.1)) { bs = v; best = o; } }
    off = best;
  }
  // compás donde arranca cada verso
  const barOf = t => { let k = 0; for (let i = 0; i < bars.length; i++) if (bars[i].t <= t + bl * 0.5) k = i; return k; }; // si el verso arranca en la 2ª mitad del compás, es anacrusa del siguiente
  const L = lines.map(x => ({ ...x, b: Math.max(b0, Math.min(b1, barOf(off + x.t))) }));
  for (let i = 1; i < L.length; i++) if (L[i].b <= L[i - 1].b) L[i].b = L[i - 1].b; // nunca para atrás
  const spans = L.map((x, i) => (i + 1 < L.length ? L[i + 1].b : b1 + 1) - x.b).filter(n => n > 0).sort((a, c) => a - c);
  const typ = Math.max(1, spans[Math.floor(spans.length / 2)] || 2);
  const cnt = {}; L.forEach(x => { const n = normW(x.w); cnt[n] = (cnt[n] || 0) + 1; });
  // frases sueltas del cantante sobre la intro o el montuno final (pregones, "¡eh!", un estribillo repetido):
  // la letra "de verdad" empieza en el primer grupo de 3 versos distintos, seguidos y con varias palabras
  const gaps = L.slice(1).map((x, i) => x.t - L[i].t).sort((a, c) => a - c), mg = gaps[Math.floor(gaps.length / 2)] || 4;
  const words = x => x.w.split(/\s+/).filter(Boolean).length;
  const spt = i => (i + 1 < L.length ? L[i + 1].t : L[i].t + mg) - L[i].t; // lo mismo medido en tiempo (el redondeo a compás hace saltar 1-3)
  const sp = i => (i + 1 < L.length ? L[i + 1].b : b1 + 1) - L[i].b; // compases de cada verso: la letra de verdad va pareja, el pregón no
  const real = i => i >= 0 && i + 2 < L.length && new Set([0, 1, 2].map(k => normW(L[i + k].w))).size >= (normW(L[i].w) === normW(L[i + 2].w) && i + 3 < L.length && normW(L[i + 3].w) !== normW(L[i + 1].w) ? 2 : 3) &&
    L[i + 1].t - L[i].t <= mg * 1.6 && L[i + 2].t - L[i + 1].t <= mg * 1.6 && (words(L[i]) + words(L[i + 1]) + words(L[i + 2])) / 3 >= 4 &&
    Math.min(words(L[i]), words(L[i + 1]), words(L[i + 2])) >= 2 && Math.min(spt(i), spt(i + 1), spt(i + 2)) >= mg * 0.6 && Math.min(spt(i), spt(i + 1), spt(i + 2)) >= 0.5 * Math.max(spt(i), spt(i + 1), spt(i + 2)) && !(i > 0 && normW(L[i - 1].w) === normW(L[i].w)) && !(i + 3 < L.length && normW(L[i + 3].w) === normW(L[i + 2].w));
  let first = 0; while (first < L.length - 2 && !real(first)) first++; if (!real(first)) first = 0;
  let lastR = L.length - 1; { let g = L.length - 3; while (g > first && !real(g)) g--; if (real(g)) lastR = g + 2; }
  while (lastR + 1 < L.length && ((cnt[normW(L[lastR + 1].w)] > 1 && words(L[lastR + 1]) >= 2) || words(L[lastR + 1]) >= 3)) lastR++; // el último verso del coro (suele estirarse) no es montuno
  // estribillo por armonía: un verso que no se repite pero arranca con un acorde típico del coro (y no de la estrofa) también es coro
  const fc = i => (bars[L[i].b] && bars[L[i].b].chords[0]) || '';
  // coro = un par de versos seguidos que vuelve a aparecer (un verso suelto que se repite, como un gancho de la estrofa, no alcanza)
  const k2 = i => i >= 0 && i + 1 < L.length ? normW(L[i].w) + '|' + normW(L[i + 1].w) : null;
  const c2 = {}; L.forEach((x, i) => { const k = k2(i); if (k && normW(L[i].w) !== normW(L[i + 1].w)) c2[k] = (c2[k] || 0) + 1; });
  const rep = i => (c2[k2(i)] > 1) || (c2[k2(i - 1)] > 1);
  const cC = new Set(), cV = new Set();
  L.forEach((x, i) => { if (i < first || i > lastR) return; if (rep(i)) cC.add(fc(i)); });
  for (let i = first; i <= lastR && !rep(i); i++) cV.add(fc(i)); // los primeros versos de la primera estrofa
  const isCh = i => rep(i) || (cC.has(fc(i)) && !cV.has(fc(i)));
  let cur = '', nV = 0, nC = 0, nI = 0, pend = [];
  const head = name => { if (name !== cur) { out.push('', '[' + name + ']'); cur = name; } };
  const instr = (from, to, last) => { if (to <= from) return; const name = from <= b0 ? 'Intro' : last ? 'Final' : 'Interludio' + (++nI > 1 ? ' ' + nI : ''); out.push('', '[' + name + ']'); cur = name; const t = toText(bars.slice(from, to)); if (t) out.push(t); };
  instr(b0, L[0].b, false);
  L.forEach((x, i) => {
    let end = i + 1 < L.length ? L[i + 1].b : b1 + 1;
    if (i < first) head('Intro');
    else if (i > lastR) head('Montuno');
    else {
      const chorus = isCh(i) || (cur.startsWith('Coro') && !cV.has(fc(i)) && fc(i) !== '');
      const sec = chorus ? 'Coro' : 'Estrofa';
      if (!cur.startsWith(sec)) head(chorus ? 'Coro' + (++nC > 1 ? ' ' + nC : '') : 'Estrofa' + (++nV > 1 ? ' ' + nV : ''));
    }
    // un verso que dura mucho más de lo normal deja una parte instrumental atrás
    let tail = null; if (end - x.b > typ * 2 + 2) { tail = [x.b + typ, end]; end = x.b + typ; }
    { const k = bars.slice(x.b + 1, end).findIndex(b => b.intro); if (k >= 0) { tail = [x.b + 1 + k, tail ? tail[1] : end]; end = x.b + 1 + k; } } // vuelve la intro: el verso termina ahí
    if (end <= x.b) { pend.push(x.w); return; } // dos versos en el mismo compás: se juntan
    const w = pend.length ? pend.concat(x.w).join(' · ') : x.w; pend = [];
    out.push(chordOver(barTokens(bars.slice(x.b, end)), w), w);
    if (tail) instr(tail[0], tail[1], i === L.length - 1);
  });
  if (pend.length) out.push(pend.join(' · '));
  return { text: out.join('\n'), matched: lines.length };
}
/* sin tiempos: reparte la letra común por estrofas sobre los compases (para revisar; sin autoscroll) */
function buildLoose(res, plain, meta = {}) {
  const bars = res.bars, bl = 60 / res.bpm * res.bpb;
  let b0 = bars.findIndex(b => b.t >= res.musicStart - bl * 0.3 && b.chords[b.chords.length - 1] !== 'N'); if (b0 < 0) b0 = 0;
  let b1 = bars.length - 1; while (b1 > b0 && ((bars[b1].chords.length === 1 && bars[b1].chords[0] === 'N') || (res.musicEnd && bars[b1].t >= res.musicEnd - bl * 0.25))) b1--;
  const stanzas = []; let cur = [];
  String(plain || '').replace(/\r/g, '').split('\n').forEach(l => { const t = l.replace(/^\[[\d:.]+\]\s*/, '').trim(); if (!t) { if (cur.length) stanzas.push(cur); cur = []; } else cur.push(t); });
  if (cur.length) stanzas.push(cur);
  const out = [];
  if (meta.title) out.push('{title: ' + meta.title + '}');
  if (meta.artist) out.push('{artist: ' + meta.artist + '}');
  out.push('{tempo: ' + Math.round(res.bpm) + '}', '{key: ' + res.key + '}', '{sync: manual}');
  if (!stanzas.length) { out.push('', '[Acordes]', toText(bars.slice(b0, b1 + 1))); return { text: out.join('\n') }; }
  const cnt = {}; stanzas.flat().forEach(l => { const n = normW(l); cnt[n] = (cnt[n] || 0) + 1; });
  // estrofas "de pregón" (frases sueltas del cantante, una frase repetida): van sobre la intro o el montuno, no como verso
  const nw = l => l.split(/\s+/).filter(Boolean).length;
  const adlib = st => st.reduce((a, l) => a + nw(l), 0) / st.length < 3.5 || new Set(st.map(normW)).size <= Math.max(1, st.length / 2);
  let f0 = 0; while (f0 < stanzas.length - 1 && adlib(stanzas[f0])) f0++;
  let f1 = stanzas.length - 1; while (f1 > f0 && adlib(stanzas[f1])) f1--;
  const pre = stanzas.slice(0, f0).flat(), post = stanzas.slice(f1 + 1).flat(), body = stanzas.slice(f0, f1 + 1);
  const nLines = body.reduce((a, s) => a + s.length, 0);
  // la intro termina en un compás corto (2/4) si hay uno al principio
  let intro = Math.min(8, Math.max(0, meta.introBars != null ? meta.introBars : 4));
  for (let i = b0; i < Math.min(b1, b0 + 17); i++) if (bars[i].len && bars[i].len < 1) { intro = i + 1 - b0; break; }
  const outro = Math.min(8, 4);
  const avail = Math.max(nLines, b1 + 1 - b0 - intro - outro);
  let per = Math.max(1, Math.round(avail / nLines)); if (per > 2 && per % 2) per--; // compases por verso, par si se puede
  let b = b0;
  const sec = (name, n) => { if (n <= 0 || b > b1) return; out.push('', '[' + name + ']', toText(bars.slice(b, Math.min(b1 + 1, b + n)))); b += n; };
  // un bloque instrumental con frases del cantante encima (repartidas por los compases)
  const over = (name, n, ls) => { if (n <= 0 || b > b1) return; n = Math.min(n, b1 + 1 - b); out.push('', '[' + name + ']');
    if (!ls.length) { out.push(toText(bars.slice(b, b + n))); b += n; return; }
    const e = b + n; ls.forEach((w, i) => { const s0 = b + Math.floor(n * i / ls.length), s1 = b + Math.floor(n * (i + 1) / ls.length); if (s1 > s0) out.push(chordOver(barTokens(bars.slice(s0, s1)), w)); out.push(w); }); b = e; };
  over('Intro', intro, pre);
  let nV = 0, nC = 0;
  body.forEach(st => {
    const chorus = st.filter(l => cnt[normW(l)] > 1).length > st.length / 2;
    out.push('', '[' + (chorus ? 'Coro' + (++nC > 1 ? ' ' + nC : '') : 'Estrofa' + (++nV > 1 ? ' ' + nV : '')) + ']');
    st.forEach(w => { if (b > b1) { out.push(w); return; } const seg = bars.slice(b, Math.min(b1 + 1, b + per)); out.push(chordOver(barTokens(seg), w), w); b += per; });
  });
  if (b <= b1) over(post.length ? 'Montuno' : 'Final', b1 + 1 - b, post);
  else if (post.length) out.push('', '[Montuno]', ...post);
  return { text: out.join('\n'), loose: true };
}
// qué tan bien caen los versos de una letra sincronizada sobre la grilla de compases detectada (0 = nada, 1 = perfecto)
function lrcFit(res, lrc) {
  const L = parseLRC(lrc).map(x => x.t); if (L.length < 6) return 0;
  let best = 0;
  for (let k = 0.98; k <= 1.0201; k += 0.0025) {
    const bl = 60 / (res.bpm * k) * res.bpb; let c = 0, s = 0;
    for (const t of L) { const a = 2 * Math.PI * t / bl; c += Math.cos(a); s += Math.sin(a); }
    best = Math.max(best, Math.hypot(c, s) / L.length);
  }
  return best;
}
const api = { analyze, measure, decide, pack, unpack, quick, buildSong, buildLoose, parseLRC, lrcFit, NOTES };
if (typeof module !== 'undefined') module.exports = api; else root.SkoreDetector = api;
})(typeof self !== 'undefined' ? self : this);
