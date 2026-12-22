/* Skore · une el cifrado de un tema con los compases detectados en su video.
   yt = {v: id del video, s: [segundo de cada medio compás], c: [acorde en cada uno]} (se guarda en el tema)
   align(acordes, total, yt) -> {pts: [[pulso del cifrado, segundo], …], q: 0..1}
   Se calcula al abrir, así el cifrado se puede corregir después sin perder el video. */
(function (root) {
'use strict';
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const id = c => { const m = String(c || '').match(/^([A-G])([#b]?)(.*)$/); if (!m) return null; return { r: (PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? 11 : 0)) % 12, m: /^(m(?!aj)|min|-|dim)/.test(m[3]) }; };
const sim = (a, b) => !a || !b ? -0.3 : a.r === b.r ? (a.m === b.m ? 1 : 0.4) : (a.m !== b.m && (a.m ? (a.r + 3) % 12 === b.r : (b.r + 3) % 12 === a.r)) ? -0.2 : -0.7; // la relativa molesta menos
function run(T, G) { // alineación global; lo que sobra del video al principio o al final no cuesta
  const n = T.length, m = G.length, W = m + 1, GAP = 0.9, S = new Float64Array((n + 1) * W), B = new Uint8Array((n + 1) * W);
  for (let i = 1; i <= n; i++) { S[i * W] = -GAP * i; B[i * W] = 1; }
  for (let j = 1; j <= m; j++) B[j] = 2;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const d = S[(i - 1) * W + j - 1] + sim(T[i - 1], G[j - 1]), u = S[(i - 1) * W + j] - GAP, l = S[i * W + j - 1] - (i === n ? 0 : GAP);
    const k = i * W + j; if (d >= u && d >= l) { S[k] = d; B[k] = 0; } else if (u >= l) { S[k] = u; B[k] = 1; } else { S[k] = l; B[k] = 2; }
  }
  const P = []; let i = n, j = m, ok = 0;
  while (i > 0) { const b = B[i * W + j]; if (b === 0 && j > 0) { i--; j--; P.push([i, j]); if (sim(T[i], G[j]) === 1) ok++; } else if (b === 1 || j === 0) i--; else j--; }
  return { P: P.reverse(), sc: S[n * W + m] / n, q: ok / n };
}
function align(ev, total, yt) {
  const G = yt.c.map(id); let best = null;
  for (const step of [2, 1, 4]) { // el cifrado puede estar escrito al doble o a la mitad del tempo detectado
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
