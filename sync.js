/* Skore · une el cifrado de un tema con los compases detectados en su video.
   yt = {v: id del video, s: [segundo de cada medio compás], c: [acorde en cada uno]} (se guarda en el tema)
   align(acordes, total, yt) -> {pts: [[pulso del cifrado, segundo], …], q: 0..1}
   Se calcula al abrir, así el cifrado se puede corregir después sin perder el video. */
(function (root) {
'use strict';
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const id = c => { const m = String(c || '').match(/^([A-G])([#b]?)(.*)$/); if (!m) return null; return { r: (PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? 11 : 0)) % 12, m: /^(m(?!aj)|min|-|dim)/.test(m[3]) }; };
const sim = (a, b) => !a || !b ? -0.3 : a.r === b.r ? (a.m === b.m ? 1 : 0.4) : (a.m !== b.m && (a.m ? (a.r + 3) % 12 === b.r : (b.r + 3) % 12 === a.r)) ? -0.2 : -0.7; // la relativa molesta menos
// alineación global con saltos caros de abrir y baratos de seguir: lo normal es que el cifrado y el video vayan parejos,
// y si falta o sobra una parte, que falte entera y no de a pedacitos. Lo que sobra del video en las puntas casi no cuesta.
const OPEN = 4, EXT = 0.3, TAIL = 0.02;
function run(T, G) {
  const n = T.length, m = G.length, W = m + 1, Z = (n + 1) * W, M = new Float32Array(Z).fill(-1e9), U = new Float32Array(Z).fill(-1e9), L = new Float32Array(Z).fill(-1e9);
  const bM = new Uint8Array(Z), bU = new Uint8Array(Z), bL = new Uint8Array(Z); // de qué estado viene: 0 M, 1 U (sobra cifrado), 2 L (sobra video)
  M[0] = 0;
  for (let j = 1; j <= m; j++) { L[j] = -TAIL * j; bL[j] = j > 1 ? 2 : 0; }
  for (let i = 1; i <= n; i++) { U[i * W] = -OPEN - EXT * i; bU[i * W] = i > 1 ? 1 : 0; }
  const top = (a, b, c) => a >= b && a >= c ? 0 : b >= c ? 1 : 2;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const k = i * W + j, d = k - W - 1, u = k - W, l = k - 1, op = i === n ? 0 : OPEN, ex = i === n ? TAIL : EXT;
    let w = top(M[d], U[d], L[d]); bM[k] = w; M[k] = (w === 0 ? M[d] : w === 1 ? U[d] : L[d]) + sim(T[i - 1], G[j - 1]);
    const ou = M[u] - OPEN, ol = L[u] - OPEN; w = top(ou, U[u], ol); bU[k] = w; U[k] = (w === 0 ? ou : w === 1 ? U[u] : ol) - EXT;
    const pm = M[l] - op, pu = U[l] - op; w = top(pm, pu, L[l]); bL[k] = w; L[k] = (w === 0 ? pm : w === 1 ? pu : L[l]) - ex;
  }
  const e = n * W + m; let st = top(M[e], U[e], L[e]); const sc = Math.max(M[e], U[e], L[e]) / n, P = []; let i = n, j = m, ok = 0;
  while (i > 0) { const k = i * W + j; if (st === 0) { st = bM[k]; i--; j--; P.push([i, j]); if (sim(T[i], G[j]) === 1) ok++; } else if (st === 1) { st = bU[k]; i--; } else { st = bL[k]; j--; } }
  return { P: P.reverse(), sc, q: ok / n };
}
function align(ev, total, yt, bpm) {
  const G = yt.c.map(id); let best = null;
  // con el tempo del cifrado se sabe cuántos pulsos suyos entran en medio compás del video
  const hs = yt.s.slice(1).map((s, i) => s - yt.s[i]).sort((a, b) => a - b), e = bpm > 0 && hs.length ? hs[hs.length >> 1] * bpm / 60 : 0;
  const steps = e ? [1, 2, 4].filter(k => Math.abs(Math.log2(e / k)) < 0.25) : []; if (!steps.length) steps.push(2, 1, 4);
  for (const step of steps) { // el cifrado puede estar escrito al doble o a la mitad del tempo detectado
    const n = Math.round(total / step); if (n < 4 || n > 1500) continue;
    const T = []; let k = 0; for (let i = 0; i < n; i++) { while (k + 1 < ev.length && ev[k + 1].t <= i * step + 0.01) k++; T.push(id(ev[k].c)); }
    const r = run(T, G); r.step = step; r.sc -= step === 2 ? 0 : 0.1; if (!best || r.sc > best.sc) best = r;
  }
  if (!best || best.P.length < 4) return null;
  const pts = best.P.map(([i, j]) => [i * best.step, yt.s[j]]);
  // tempo típico, para prolongar el principio y el final
  const df = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0])).sort((a, b) => a - b), sl = df[df.length >> 1];
  if (pts[0][0] > 0) pts.unshift([0, pts[0][1] - pts[0][0] * sl]);
  const z = pts[pts.length - 1]; pts.push([Math.max(total, z[0] + best.step), z[1] + (Math.max(total, z[0] + best.step) - z[0]) * sl]);
  return { pts, q: best.q, step: best.step, spb: sl };
}
const api = { align };
if (typeof module !== 'undefined') module.exports = api; else root.SkoreSync = api;
})(typeof self !== 'undefined' ? self : this);
