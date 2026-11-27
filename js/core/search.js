// Modulo "ricerca delle disposizioni": ricerca locale con seme (scambi tra stand e spostamenti
// in lotti liberi), valutando ogni candidata con la stessa simulazione completa.
// Restituisce la migliore TRA QUELLE VALUTATE: non garantisce l'ottimo globale.

import { createRng } from './rng.js';
import { evaluateLayout, totalScore, prepareAgents } from './evaluate.js';
import { slotArea } from './scenario.js';

const key = (asg) => Object.keys(asg).sort().map((k) => `${k}:${asg[k]}`).join('|');

export function fits(scn, standId, slotId) {
  const st = scn.stands.find((s) => s.id === standId);
  const sl = scn.slots.find((s) => s.id === slotId);
  return !!(st && sl && slotArea(sl) >= st.minArea);
}

function randomMove(scn, asg, rng) {
  const stands = scn.stands.map((s) => s.id);
  const used = new Set(Object.values(asg));
  const free = scn.slots.map((s) => s.id).filter((id) => !used.has(id));
  for (let attempt = 0; attempt < 40; attempt++) {
    const a = stands[Math.floor(rng.next() * stands.length)];
    const next = { ...asg };
    if (free.length && rng.next() < 0.35) {
      const sl = free[Math.floor(rng.next() * free.length)];
      if (!fits(scn, a, sl)) continue;
      next[a] = sl;
      return { asg: next, move: { type: 'sposta', stand: a, from: asg[a], to: sl } };
    }
    const b = stands[Math.floor(rng.next() * stands.length)];
    if (a === b || !fits(scn, a, asg[b]) || !fits(scn, b, asg[a])) continue;
    next[a] = asg[b]; next[b] = asg[a];
    return { asg: next, move: { type: 'scambia', stand: a, other: b } };
  }
  return null;
}

// onProgress(i, total, best) viene chiamato dopo ogni valutazione; shouldStop() interrompe.
export async function searchLayouts(scn, { iterations = scn.params.searchIterations, onProgress, shouldStop, yieldEvery = 1 } = {}) {
  const weights = scn.params.weights;
  const agents = prepareAgents(scn);
  const rng = createRng((scn.params.seed * 7919 + 13) >>> 0);
  const seen = new Map();
  const evalOnce = (asg) => {
    const k = key(asg);
    if (!seen.has(k)) {
      const ev = evaluateLayout(scn, asg, agents);
      ev.total = totalScore(ev.scores, weights);
      seen.set(k, ev);
    }
    return seen.get(k);
  };
  const initial = evalOnce(scn.layouts.iniziale);
  let current = initial;
  let best = initial;
  let stall = 0;
  for (let i = 0; i < iterations; i++) {
    if (shouldStop && shouldStop()) break;
    // ogni tanto riparte dalla migliore con una perturbazione doppia (evita di bloccarsi)
    let base = current.assignment;
    let mv = randomMove(scn, base, rng);
    if (mv && stall >= 6) { const mv2 = randomMove(scn, mv.asg, rng); if (mv2) mv = { asg: mv2.asg, move: mv.move }; stall = 0; }
    if (!mv) break;
    const ev = evalOnce(mv.asg);
    if (ev.total > current.total) { current = ev; stall = 0; } else stall++;
    if (ev.total > best.total) best = ev;
    if (onProgress) onProgress(i + 1, iterations, best);
    if (yieldEvery && (i + 1) % yieldEvery === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return { initial, best, evaluated: [...seen.values()], agents };
}

// Riordina le candidate già valutate con nuovi pesi (senza risimulare).
export function rerank(evaluated, weights) {
  for (const ev of evaluated) ev.total = totalScore(ev.scores, weights);
  return evaluated.slice().sort((a, b) => b.total - a.total);
}
