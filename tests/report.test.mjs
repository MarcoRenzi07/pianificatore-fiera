import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultScenario } from '../js/core/scenario.js';
import { evaluateLayout } from '../js/core/evaluate.js';
import { searchLayouts } from '../js/core/search.js';
import { buildReportSnapshot, reportBody, standaloneReport } from '../js/ui/report.js';

test('il report riconcilia punteggio, prezzi e copertura di tutti gli espositori', async () => {
  const scn = defaultScenario();
  const { initial, best, evaluated } = await searchLayouts(scn);
  const report = buildReportSnapshot(scn, initial, best, { evaluated: evaluated.length });
  assert.ok(Math.abs(report.metrics.reduce((s, m) => s + m.contribution, 0) - (report.afterTotal - report.beforeTotal)) < 1e-9);
  assert.equal(report.rows.length, scn.stands.length);
  assert.equal(Object.values(report.counts).reduce((a, b) => a + b, 0), scn.stands.length);
  assert.equal(report.economics.after, report.rows.reduce((s, r) => s + r.price.after, 0));
  assert.equal(report.moved, report.rows.filter(r => r.before.slot !== r.after.slot).length);
});

test('un report generato resta immutato dopo modifiche a scenario e risultati', () => {
  const scn = defaultScenario(), initial = evaluateLayout(scn, scn.layouts.iniziale);
  const report = buildReportSnapshot(scn, initial, initial);
  const saved = JSON.stringify(report);
  scn.params.seed++; scn.slots[0].x++; scn.pricing.baseRate *= 2; scn.params.weights.flow = 0;
  initial.perStand.s1.passes = 99999; initial.assignment.s1 = 'nuovo';
  assert.equal(JSON.stringify(report), saved);
});

test('il prezzo deciso a mano resta distinto dalla proposta e dal cambio di superficie', () => {
  const scn = defaultScenario(), initial = evaluateLayout(scn, scn.layouts.iniziale);
  const asg = { ...scn.layouts.iniziale, s1: 'C1' };
  const after = evaluateLayout(scn, asg);
  scn.pricing.overrides.s1 = 15000;
  const report = buildReportSnapshot(scn, initial, after);
  const row = report.rows.find(r => r.id === 's1');
  assert.equal(row.price.finalAfter, 15000);
  assert.equal(row.price.finalBefore, 15000);
  assert.equal(row.price.areaEffect, (49 - 64) * scn.pricing.baseRate);
  assert.notEqual(row.price.after, row.price.finalAfter);
});

test('nomi importati sono testo e non codice nel report condivisibile', () => {
  const scn = defaultScenario(); scn.name = '<script>alert(1)</script>'; scn.stands[0].name = '<img src=x onerror=alert(1)>';
  const ev = evaluateLayout(scn, scn.layouts.iniziale), report = buildReportSnapshot(scn, ev, ev);
  const html = standaloneReport(report);
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('<img src=x'));
  assert.equal((reportBody(report).match(/class="report-map-pair"/g) || []).length, 1);
});
