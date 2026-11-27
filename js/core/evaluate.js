// Valutazione di una disposizione: simulazione completa senza grafica + rumore + visibilità.
// Tutti i punteggi sono su scala 0-100 (100 = meglio) con definizioni fisse, quindi confrontabili
// tra configurazioni valutate con lo stesso seme e gli stessi parametri.

import { buildGrid, buildFields, lineOfSight, doorViewpoint } from './grid.js';
import { generateAgents, Simulation } from './visitors.js';
import { computeNoise } from './acoustics.js';

export const OBJECTIVES = {
  flow: { label: 'Passaggi', short: 'Passaggi' },
  congestion: { label: 'Fluidità (bassa congestione)', short: 'Fluidità' },
  noise: { label: 'Compatibilità sonora', short: 'Acustica' },
  visibility: { label: 'Visibilità', short: 'Visibilità' },
};

export const SCORE_DEFINITIONS = {
  flow: 'Quota di agenti che passa nella fascia di 2 m davanti a ogni stand. Punteggio = 100 · min(1, media/0,5) · (0,5 + 0,5 · minimo/media): premia passaggi alti e distribuiti.',
  congestion: 'Quota dei secondi di cammino in cui un agente ha più di 5 persone nelle 3×3 celle attorno (velocità sotto il 75%). Punteggio = 100 · (1 − quota/0,25), minimo 0.',
  noise: 'Per ogni stand: sensibilità × esposizione al rumore degli altri stand (indice 0-100). Punteggio = 100 · (1 − media/60), minimo 0 (60 corrisponde a un’attività molto sensibile in una zona molto rumorosa).',
  visibility: 'Per ogni stand: 35% lati liberi, 35% ingressi da cui è visibile senza ostacoli entro 45 m, 30% passaggi. Punteggio = media sugli stand.',
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function prepareAgents(scn) { return generateAgents(scn, scn.params); }

export function evaluateLayout(scn, assignment, agents = prepareAgents(scn)) {
  const p = scn.params;
  const g = buildGrid(scn, assignment);
  const fields = buildFields(scn, g);
  const sim = new Simulation(scn, g, fields, agents, p).run(p.duration);
  const noise = computeNoise(scn, g, p.noiseGain);
  const passes = sim.passes();
  const N = agents.length || 1;

  const entries = scn.doors.filter((d) => d.kind !== 'uscita');
  const perStand = {};
  const shares = [];
  scn.stands.forEach((st, si) => {
    const r = g.standRects[st.id];
    const share = passes[si] / N;
    shares.push(share);
    // linea di vista dagli ingressi verso almeno una cella della fascia frontale
    let seenFrom = 0;
    for (const d of entries) {
      const [vx, vy] = doorViewpoint(g, d);
      const ok = g.access[st.id].some((c) => {
        const cx = c % g.W, cy = (c / g.W) | 0;
        return Math.hypot(cx - vx, cy - vy) <= 45 && lineOfSight(g, vx, vy, cx, cy);
      });
      if (ok) seenFrom++;
    }
    const los = entries.length ? seenFrom / entries.length : 0;
    const sides = g.openSides[st.id];
    const vis = 0.35 * clamp01((sides - 1) / 3) + 0.35 * los + 0.3 * clamp01(share / 0.6);
    const exposure = noise.exposure[st.id] ?? 0;
    const conflict = st.sensitivity * exposure;
    const zoneCongestion = sim.zoneTicks[si] ? sim.zoneCongested[si] / sim.zoneTicks[si] : 0;
    perStand[st.id] = {
      slot: r.slot, area: r.w * r.h, fits: r.w * r.h >= st.minArea,
      passes: passes[si], share, visits: sim.visits[si],
      openSides: sides, los, losCount: seenFrom, visibility: 100 * vis,
      exposure, conflict, dominant: noise.dominant[st.id] || null, zoneCongestion,
    };
  });

  const mean = shares.reduce((a, b) => a + b, 0) / shares.length;
  const min = Math.min(...shares);
  const congFrac = sim.movingTicks ? sim.congestedTicks / sim.movingTicks : 0;
  const meanConflict = scn.stands.reduce((a, s) => a + perStand[s.id].conflict, 0) / scn.stands.length;
  const meanVis = scn.stands.reduce((a, s) => a + perStand[s.id].visibility, 0) / scn.stands.length;
  const scores = {
    flow: 100 * clamp01(mean / 0.5) * (mean > 0 ? 0.5 + 0.5 * min / mean : 0),
    congestion: 100 * (1 - clamp01(congFrac / 0.25)),
    noise: 100 * (1 - clamp01(meanConflict / 60)),
    visibility: meanVis,
  };
  return {
    assignment: { ...assignment },
    scores,
    perStand,
    raw: {
      agents: N, meanShare: mean, minShare: min, congestedFraction: congFrac, meanConflict,
      finished: sim.finished, unreachable: sim.unreachable,
      meanTrip: sim.finished ? sim.tripTimeSum / sim.finished : 0,
      misfits: scn.stands.filter((s) => !perStand[s.id].fits).map((s) => s.id),
    },
    density: sim.density, flowX: sim.flowX, flowY: sim.flowY, noiseField: noise.field,
  };
}

export function totalScore(scores, weights) {
  let s = 0, w = 0;
  for (const k of Object.keys(OBJECTIVES)) { const wk = Math.max(0, Number(weights[k]) || 0); s += wk * scores[k]; w += wk; }
  return w ? s / w : 0;
}
