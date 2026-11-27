// Test del nucleo di calcolo (senza browser).  Uso: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultScenario, validateScenario, serializeScenario } from '../js/core/scenario.js';
import { evaluateLayout, totalScore, prepareAgents } from '../js/core/evaluate.js';
import { searchLayouts, rerank } from '../js/core/search.js';
import { priceStand } from '../js/core/pricing.js';
import { explainComparison, explainStand } from '../js/core/explain.js';
import { buildGrid, buildFields } from '../js/core/grid.js';
import { Simulation } from '../js/core/visitors.js';

const scn0 = () => defaultScenario();

test('lo scenario dimostrativo è valido', () => {
  const r = validateScenario(scn0());
  assert.equal(r.ok, true, r.errors.join(' '));
});

test('stesso seme, stessi risultati', () => {
  const s = scn0();
  const a = evaluateLayout(s, s.layouts.iniziale);
  const b = evaluateLayout(s, s.layouts.iniziale);
  assert.deepEqual(a.scores, b.scores);
  assert.deepEqual(a.perStand, b.perStand);
});

test('gli agenti non dipendono dalla disposizione', () => {
  const s = scn0();
  const ag1 = prepareAgents(s);
  s.layouts.iniziale = { ...s.layouts.iniziale, s1: 'A6', s7: 'B3' };
  const ag2 = prepareAgents(s);
  assert.deepEqual(ag1, ag2);
});

test('seme diverso, agenti diversi', () => {
  const s = scn0();
  const a = prepareAgents(s);
  s.params.seed = 7;
  assert.notDeepEqual(a, prepareAgents(s));
});

test('cambiare disposizione cambia percorsi e risultati', () => {
  const s = scn0();
  const a = evaluateLayout(s, s.layouts.iniziale);
  const moved = { ...s.layouts.iniziale, s1: 'A6', s6: 'C1' };
  const b = evaluateLayout(s, moved);
  assert.notDeepEqual(a.scores, b.scores);
  let diff = 0;
  for (let i = 0; i < a.density.length; i++) diff += Math.abs(a.density[i] - b.density[i]);
  assert.ok(diff > 100, 'la densità deve cambiare');
});

test('la velocità di riproduzione non cambia i risultati', () => {
  const s = scn0();
  const ag = prepareAgents(s);
  const run = () => {
    const g = buildGrid(s, s.layouts.iniziale);
    return new Simulation(s, g, buildFields(s, g), ag, s.params);
  };
  const one = run(); for (let i = 0; i < 600; i++) one.step();
  const chunked = run(); for (let i = 0; i < 100; i++) for (let k = 0; k < 6; k++) chunked.step();
  assert.deepEqual(Array.from(one.cell), Array.from(chunked.cell));
});

test('tutti gli agenti escono e nessuna meta è irraggiungibile', () => {
  const s = scn0();
  const ev = evaluateLayout(s, s.layouts.iniziale);
  assert.equal(ev.raw.unreachable, 0);
  assert.equal(ev.raw.finished, s.params.agents);
});

test('punteggi nell’intervallo 0-100', () => {
  const s = scn0();
  const ev = evaluateLayout(s, s.layouts.iniziale);
  for (const v of Object.values(ev.scores)) assert.ok(v >= 0 && v <= 100, String(v));
});

test('più rumore globale abbassa la compatibilità sonora', () => {
  const s = scn0();
  const a = evaluateLayout(s, s.layouts.iniziale);
  s.params.noiseGain = 2;
  const b = evaluateLayout(s, s.layouts.iniziale);
  assert.ok(b.scores.noise < a.scores.noise);
});

test('più agenti aumentano la congestione', () => {
  const s = scn0();
  const a = evaluateLayout(s, s.layouts.iniziale);
  s.params.agents = 600;
  const b = evaluateLayout(s, s.layouts.iniziale);
  assert.ok(b.raw.congestedFraction > a.raw.congestedFraction);
});

test('la ricerca non peggiora la iniziale e rispetta le superfici minime', async () => {
  const s = scn0();
  const r = await searchLayouts(s, { yieldEvery: 0 });
  assert.ok(r.best.total >= r.initial.total);
  assert.equal(r.best.raw.misfits.length, 0);
  assert.ok(r.evaluated.length > 10);
});

test('pesi diversi cambiano classifica e motivazioni', async () => {
  const s = scn0();
  const r = await searchLayouts(s, { yieldEvery: 0 });
  const byNoise = rerank(r.evaluated, { flow: 0, congestion: 0, noise: 100, visibility: 0 })[0];
  const byFlow = rerank(r.evaluated, { flow: 100, congestion: 0, noise: 0, visibility: 0 })[0];
  assert.notDeepEqual(byNoise.assignment, byFlow.assignment);
  const w1 = { flow: 0, congestion: 0, noise: 100, visibility: 0 };
  const w2 = { flow: 100, congestion: 0, noise: 0, visibility: 0 };
  r.initial.total = totalScore(r.initial.scores, w1); byNoise.total = totalScore(byNoise.scores, w1);
  const e1 = explainComparison(s, r.initial, byNoise, w1).summary.join(' ');
  r.initial.total = totalScore(r.initial.scores, w2); byFlow.total = totalScore(byFlow.scores, w2);
  const e2 = explainComparison(s, r.initial, byFlow, w2).summary.join(' ');
  assert.notEqual(e1, e2);
});

test('prezzo: superficie × tariffa × aggiustamenti, con sostituzione', () => {
  const s = scn0();
  const ev = evaluateLayout(s, s.layouts.iniziale);
  const p = priceStand(s, ev, 's1');
  assert.equal(p.base, ev.perStand.s1.area * s.pricing.baseRate);
  const sum = p.factors.reduce((a, f) => a + f.pct, 0);
  assert.ok(Math.abs(p.proposal - Math.round((p.base * (1 + sum)) / 50) * 50) < 1e-6);
  s.pricing.baseRate *= 2;
  assert.ok(priceStand(s, ev, 's1').proposal > p.proposal);
  s.pricing.overrides.s1 = 1234;
  assert.equal(priceStand(s, ev, 's1').final, 1234);
});

test('le spiegazioni citano numeri effettivi', () => {
  const s = scn0();
  const ev = evaluateLayout(s, s.layouts.iniziale);
  const lines = explainStand(s, ev, 's2').join(' ');
  assert.ok(lines.includes(String(ev.perStand.s2.passes)));
});

test('esportazione e importazione JSON tornano uguali', () => {
  const s = scn0();
  s.params.seed = 99; s.pricing.overrides.s3 = 4000; s.layouts.personale = { ...s.layouts.iniziale, s1: 'A6' };
  const back = validateScenario(JSON.parse(serializeScenario(s)));
  assert.equal(back.ok, true);
  const a = evaluateLayout(s, s.layouts.personale), b = evaluateLayout(back.scenario, back.scenario.layouts.personale);
  assert.deepEqual(a.scores, b.scores);
  assert.equal(back.scenario.pricing.overrides.s3, 4000);
});

test('importazione: file non validi vengono rifiutati con motivi', () => {
  assert.equal(validateScenario(null).ok, false);
  assert.equal(validateScenario({ schema: 'altro' }).ok, false);
  const s = scn0(); s.layouts.iniziale.s2 = s.layouts.iniziale.s1;
  const r = validateScenario(JSON.parse(JSON.stringify(s)));
  assert.equal(r.ok, false);
  assert.match(r.errors.join(' '), /usato due volte/);
});

test('importazione: personale, parametri e geometria fuori regola vengono rifiutati', () => {
  const bad = (mut) => { const s = scn0(); mut(s); return validateScenario(JSON.parse(JSON.stringify(s))); };
  assert.equal(bad((s) => { s.layouts.personale = { ...s.layouts.iniziale, s2: s.layouts.iniziale.s1 }; }).ok, false);
  assert.equal(bad((s) => { s.layouts.personale = { ...s.layouts.iniziale, s2: 'Z9' }; }).ok, false);
  assert.equal(bad((s) => { s.params.agents = 1e9; }).ok, false);
  assert.equal(bad((s) => { s.params.duration = -5; }).ok, false);
  assert.equal(bad((s) => { s.params.weights.flow = 'molto'; }).ok, false);
  assert.equal(bad((s) => { s.slots[0].x = 200; }).ok, false);
  assert.equal(bad((s) => { s.doors[0].y = 20; }).ok, false);
  assert.equal(bad((s) => { s.stands[1].id = s.stands[0].id; }).ok, false);
  assert.equal(bad(() => {}).ok, true);
});

test('la spiegazione di una sorgente forte nomina gli stand sensibili dello scenario', () => {
  const s = scn0();
  const ev = evaluateLayout(s, s.layouts.iniziale);
  const txt = explainStand(s, ev, 's1').join(' ');
  assert.match(txt, /Sala talk/);
  s.stands.find((x) => x.id === 's2').name = 'Auditorium';
  assert.match(explainStand(s, evaluateLayout(s, s.layouts.iniziale), 's1').join(' '), /Auditorium/);
});
