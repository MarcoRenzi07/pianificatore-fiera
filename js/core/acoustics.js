// Modulo "calcolo acustico" SEMPLIFICATO. Non è una simulazione acustica professionale.
// Non produce decibel: in assenza di misure e calibrazione usa un indice relativo 0-100.
//
//   contributo della sorgente s nella cella p:  c_s(p) = e_s · G / (1 + (d / R0)²)
//   d   = distanza (m) dalla cella al bordo dello stand sorgente (0 se adiacente)
//   e_s = intensità relativa della sorgente (0-1), G = moltiplicatore globale, R0 = 5 m
//   indice(p) = 100 · (1 − exp(−Σ_s c_s(p)))          (satura verso 100 con più sorgenti)
//
// Ignora pareti, riflessioni, assorbimento, direttività e frequenze.

export const R0 = 5;
export const FORMULA = 'indice = 100 · (1 − e^(−Σ e·G / (1 + (d/5 m)²)))';

function rectDistance(px, py, r) {
  const dx = Math.max(r.x - px, 0, px - (r.x + r.w));
  const dy = Math.max(r.y - py, 0, py - (r.y + r.h));
  return Math.hypot(dx, dy);
}

export function computeNoise(scn, g, gain = 1) {
  const sources = scn.stands.filter((s) => g.standRects[s.id] && s.emission > 0);
  const raw = {}; // contributo grezzo per sorgente
  for (const s of sources) {
    const r = g.standRects[s.id];
    const f = new Float32Array(g.N);
    for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) {
      const d = rectDistance(x + 0.5, y + 0.5, r);
      f[y * g.W + x] = (s.emission * gain) / (1 + (d / R0) ** 2);
    }
    raw[s.id] = f;
  }
  const total = new Float32Array(g.N);
  const sum = new Float32Array(g.N);
  for (const f of Object.values(raw)) for (let i = 0; i < g.N; i++) sum[i] += f[i];
  for (let i = 0; i < g.N; i++) total[i] = 100 * (1 - Math.exp(-sum[i]));

  // Esposizione di ogni stand: media dell'indice sulla sua fascia frontale, escludendo la propria sorgente.
  const exposure = {}, dominant = {};
  for (const st of scn.stands) {
    const fr = g.frontage[st.id];
    if (!fr || !fr.length) continue;
    let acc = 0;
    const per = {};
    for (const c of fr) {
      let s = 0;
      for (const [sid, f] of Object.entries(raw)) { if (sid === st.id) continue; s += f[c]; per[sid] = (per[sid] || 0) + f[c]; }
      acc += 100 * (1 - Math.exp(-s));
    }
    exposure[st.id] = acc / fr.length;
    let best = null, bv = 0;
    for (const [sid, v] of Object.entries(per)) if (v > bv) { bv = v; best = sid; }
    if (best) {
      const a = g.standRects[st.id], b = g.standRects[best];
      const d = Math.max(0, Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), 0) ** 2 + Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h), 0) ** 2) ** 0.5;
      dominant[st.id] = { id: best, distance: d, share: bv / Object.values(per).reduce((x, y) => x + y, 0) };
    }
  }
  return { field: total, exposure, dominant };
}
