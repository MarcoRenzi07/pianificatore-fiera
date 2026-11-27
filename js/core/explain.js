// Modulo "spiegazione": testi generati da regole locali a partire dai numeri calcolati.
// Nessun modello AI è collegato. Le frasi cambiano solo se cambiano i risultati.

import { OBJECTIVES } from './evaluate.js';

const pct = (v) => `${Math.round(v * 100)}%`;
const n0 = (v) => Math.round(v);
const it1 = (v) => v.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signed = (v) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(Math.round(v));

export function suitability(scn, ev, standId) {
  const st = scn.stands.find((s) => s.id === standId);
  const ps = ev.perStand[standId];
  const reasons = [];
  let level = 2;
  if (!ps.fits) { level = 0; reasons.push(`il lotto misura ${ps.area}\u00a0m², sotto i ${st.minArea}\u00a0m² richiesti`); }
  if (ps.conflict >= 30) { level = Math.min(level, 0); reasons.push('il rumore degli stand vicini è molto alto per questa attività'); }
  else if (ps.conflict >= 18) { level = Math.min(level, 1); reasons.push('il rumore degli stand vicini disturba in parte l’attività'); }
  if (ps.share < 0.2) { level = Math.min(level, 1); reasons.push('pochi agenti passano davanti allo stand'); }
  if (ps.zoneCongestion > 0.35) { level = Math.min(level, 1); reasons.push('davanti allo stand la folla rallenta spesso'); }
  const label = ['Poco idoneo', 'Idoneo con riserve', 'Idoneo'][level];
  return { level, label, reasons };
}

export function explainStand(scn, ev, standId, reference) {
  const st = scn.stands.find((s) => s.id === standId);
  const ps = ev.perStand[standId];
  const lines = [];
  lines.push(`Nel lotto ${ps.slot} passano davanti allo stand ${ps.passes} agenti su ${ev.raw.agents} (${pct(ps.share)}); ${ps.visits} si fermano.`);
  const vis = [];
  vis.push(`${ps.openSides} ${ps.openSides === 1 ? 'lato aperto' : 'lati aperti'}`);
  vis.push(ps.losCount ? `visibile da ${ps.losCount} ingress${ps.losCount === 1 ? 'o' : 'i'}` : 'nascosto dagli ingressi');
  lines.push(`Visibilità ${n0(ps.visibility)}/100: ${vis.join(', ')}.`);
  if (ps.dominant && st.sensitivity >= 0.5) {
    const src = scn.stands.find((s) => s.id === ps.dominant.id);
    lines.push(`Rumore ${n0(ps.exposure)}/100 davanti allo stand, soprattutto da “${src.name}” a ${n0(ps.dominant.distance)}\u00a0m: pesa molto perché l’attività è sensibile (${pct(st.sensitivity)}).`);
  } else if (ps.dominant) {
    lines.push(`Rumore ${n0(ps.exposure)}/100 davanti allo stand; l’attività lo tollera (sensibilità ${pct(st.sensitivity)}).`);
  }
  if (st.emission >= 0.6) {
    const sensitive = scn.stands.filter((s) => s.id !== st.id && s.sensitivity >= 0.6).sort((a, b) => b.sensitivity - a.sensitivity).slice(0, 3).map((s) => `“${s.name}”`);
    lines.push(`È una sorgente forte (intensità ${pct(st.emission)})${sensitive.length ? `: conviene lontano dagli stand più sensibili al rumore, cioè ${sensitive.join(', ')}` : ''}.`);
  }
  if (reference && reference.perStand[standId] && reference.assignment[standId] !== ev.assignment[standId]) {
    const r = reference.perStand[standId];
    lines.push(`Rispetto alla disposizione iniziale (lotto ${r.slot}): passaggi ${signed(ps.passes - r.passes)}, rumore ${signed(ps.exposure - r.exposure)}, visibilità ${signed(ps.visibility - r.visibility)}.`);
  }
  return lines;
}

// Confronto tra due configurazioni con i pesi correnti.
export function explainComparison(scn, a, b, weights, labels = ['iniziale', 'proposta']) {
  const lines = [];
  const deltas = Object.keys(OBJECTIVES).map((k) => ({ k, d: b.scores[k] - a.scores[k], w: weights[k] }));
  const gains = deltas.filter((x) => x.d >= 1).sort((x, y) => y.d * y.w - x.d * x.w);
  const losses = deltas.filter((x) => x.d <= -1).sort((x, y) => x.d * x.w - y.d * y.w);
  const tot = b.total - a.total;
  if (Math.abs(tot) < 0.5) lines.push(`Con i pesi attuali le due configurazioni si equivalgono (differenza ${it1(tot)} punti).`);
  else lines.push(`Con i pesi attuali la configurazione ${labels[1]} ottiene ${it1(b.total)} punti contro ${it1(a.total)} della ${labels[0]} (${tot > 0 ? '+' : '−'}${it1(Math.abs(tot))}).`);
  if (gains.length) lines.push(`Migliora: ${gains.map((g) => `${OBJECTIVES[g.k].short.toLowerCase()} ${signed(g.d)}`).join(', ')}.`);
  if (losses.length) lines.push(`Peggiora: ${losses.map((g) => `${OBJECTIVES[g.k].short.toLowerCase()} ${signed(g.d)}`).join(', ')}. È il compromesso accettato con questi pesi.`);
  // spostamenti con l'effetto più grande
  const moved = scn.stands.filter((s) => a.assignment[s.id] !== b.assignment[s.id]);
  const effects = moved.map((s) => {
    const pa = a.perStand[s.id], pb = b.perStand[s.id];
    const dConf = pb.conflict - pa.conflict, dShare = pb.share - pa.share, dVis = pb.visibility - pa.visibility;
    const parts = [];
    if (Math.abs(dConf) >= 3) parts.push(`disturbo acustico ${signed(dConf)}`);
    if (Math.abs(dShare) >= 0.05) parts.push(`quota di passaggi ${signed(dShare * 100)} punti`);
    if (Math.abs(dVis) >= 5) parts.push(`visibilità ${signed(dVis)}`);
    return { s, pa, pb, parts, mag: Math.abs(dConf) + Math.abs(dShare) * 60 + Math.abs(dVis) * 0.5 };
  }).sort((x, y) => y.mag - x.mag);
  if (moved.length) lines.push(`${moved.length} stand cambiano lotto. Effetti principali:`);
  const detail = effects.slice(0, 4).map((e) => `${e.s.name}: ${e.pa.slot} → ${e.pb.slot}${e.parts.length ? ` (${e.parts.join(', ')})` : ''}.`);
  return { summary: lines, detail };
}
