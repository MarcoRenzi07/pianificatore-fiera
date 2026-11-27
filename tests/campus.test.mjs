// Test del quartiere di esempio e del generatore dei padiglioni (senza browser).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMPUS, generateHall } from '../js/ui/campus.js';
import { validateScenario } from '../js/core/scenario.js';
import { evaluateLayout } from '../js/core/evaluate.js';
import { searchLayouts } from '../js/core/search.js';

test('ogni padiglione genera uno scenario valido per il motore', () => {
  for (const h of CAMPUS.halls) {
    const s = generateHall(h.id);
    assert.equal(validateScenario(JSON.parse(JSON.stringify(s))).ok, true, h.id);
    assert.equal(s.hall.w, Math.round(h.w)); assert.equal(s.hall.h, Math.round(h.h));
    assert.ok(s.slots.length > s.stands.length, `${h.id}: servono lotti liberi`);
    assert.ok(s.stands.length >= 8, `${h.id}: pochi espositori`);
  }
});

test('la porta principale è sul lato del viale', () => {
  for (const h of CAMPUS.halls) {
    const s = generateHall(h.id); const e1 = s.doors.find((d) => d.id === 'E1');
    assert.equal(e1.x, h.side === 'e' ? s.hall.w - 1 : 0, h.id);
  }
});

test('generazione deterministica', () => {
  assert.deepEqual(generateHall('8'), generateHall('8'));
});

test('in ogni padiglione tutte le mete sono raggiungibili e quasi tutti escono', () => {
  for (const h of CAMPUS.halls) {
    const s = generateHall(h.id);
    const ev = evaluateLayout(s, s.layouts.iniziale);
    assert.equal(ev.raw.unreachable, 0, h.id);
    assert.ok(ev.raw.finished / ev.raw.agents > 0.9, `${h.id}: ${ev.raw.finished}/${ev.raw.agents}`);
    for (const v of Object.values(ev.scores)) assert.ok(v >= 0 && v <= 100);
  }
});

test('la ricerca funziona anche in un padiglione grande', async () => {
  const s = generateHall('12');
  const r = await searchLayouts(s, { yieldEvery: 0 });
  assert.ok(r.best.total >= r.initial.total);
  assert.equal(r.best.raw.misfits.length, 0);
});
