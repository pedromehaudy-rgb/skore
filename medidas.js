/* Skore · mediciones del detector guardadas en esta compu (IndexedDB 'skore-medidas'), para volver a analizar cuando mejora.
   No se guarda audio: solo energía por nota, ataques y volumen, que no alcanzan para reconstruir la canción. Nunca se suben.
   Valor: {k, t, a, v: video, at, h, b}, con {h, b} de SkoreDetector.pack(). Se guardan solo en los navegadores que afinan el detector. */
window.SkoreMedidas = (() => {
  let p = null;
  const db = () => p || (p = new Promise((ok, ko) => { const r = indexedDB.open('skore-medidas', 1); r.onupgradeneeded = () => r.result.createObjectStore('m'); r.onsuccess = () => ok(r.result); r.onerror = () => { p = null; ko(r.error); }; }));
  const tx = async (mode, f) => { const d = await db(); return new Promise((ok, ko) => { const t = d.transaction('m', mode), r = f(t.objectStore('m')); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => ko(t.error); }); };
  const put = (k, M, meta) => tx('readwrite', s => s.put({ ...meta, k, at: Date.now(), ...SkoreDetector.pack(M) }, k));
  const all = () => tx('readonly', s => s.getAll());
  const count = () => tx('readonly', s => s.count());
  // archivo: largo del índice (uint32), índice en JSON con {k,t,a,v,at,h,n: bytes} y las mediciones seguidas
  async function file() {
    const l = await all(), idx = new TextEncoder().encode(JSON.stringify(l.map(({ b, ...x }) => ({ ...x, n: b.byteLength }))));
    return new Blob([new Uint32Array([idx.length]), idx, ...l.map(x => x.b)], { type: 'application/octet-stream' });
  }
  async function download() {
    const a = document.createElement('a'); a.href = URL.createObjectURL(await file()); a.download = 'skore-mediciones.bin'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  return { put, all, count, file, download };
})();
