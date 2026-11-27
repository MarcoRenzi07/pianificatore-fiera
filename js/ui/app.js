// Pianificatore fiera, interfaccia v2. Il motore (js/core) è invariato rispetto alla versione verificata.
import { defaultScenario, validateScenario, serializeScenario, slotArea, SECTORS } from '../core/scenario.js';
import { buildGrid, buildFields } from '../core/grid.js';
import { Simulation, WALK, DWELL, CONGESTED_BELOW } from '../core/visitors.js';
import { evaluateLayout, totalScore, prepareAgents } from '../core/evaluate.js';
import { searchLayouts, rerank } from '../core/search.js';
import { priceStand, formatEuro } from '../core/pricing.js';
import { FORMULA } from '../core/acoustics.js';
import { aiProvider } from '../core/ai-adapter.js';
import { PlanView, layerImage } from './plan.js';
import { RAMPS, SECTOR_COLORS, rampGradient } from './palette.js';
import { motion, tweenObj, countUp, intro } from './motion.js';
import { stepPanel, standPanel, priceBox, strip, liveCounts, moveTools, budgetPanel, PRESETS, CONFIG_LABELS, esc } from './panels.js';
import { generateHall, hallById } from './campus.js';
import { buildReportSnapshot, reportBody, reportMap, standaloneReport, describeChange } from './report.js';

const STORAGE_KEY = 'pianificatore-fiera:scenario:v1';
const STEP_NAMES = { prepara: 'Prepara', obiettivi: 'Obiettivi', simula: 'Simula', confronta: 'Confronta', stand: 'Stand e prezzi' };
const LAYER_NAMES = { layout: 'disposizione', flow: 'flussi', density: 'affollamento', noise: 'rumore', price: 'prezzi' };
const $ = (s) => document.querySelector(s);

const state = {
  scn: null, agents: null,
  configs: { iniziale: null, consigliata: null, personale: null },
  evaluated: [], token: 0, searching: false, progress: [0, 0],
  active: 'iniziale', selected: null, step: 'simula', layer: 'layout', view: 'plan', showMoves: false, moved: new Set(),
  sim: null, playing: false, speed: 15, acc: 0, lastTs: 0, prevXY: null, curXY: null, kinds: null,
  anim: { rects: {}, ghosts: [], intro: {}, floor: [], flowAlpha: 0, ringAlpha: 0, phase: 0, ringBoost: 0 },
  bgImage: null, dirty: true, densityStamp: 0, campusSel: null,
  budgetOpen: false, budgets: {}, // anteprima budget: solo in memoria, mai nello scenario
  moveScope: 'selected', focusMove: null, split: false, resultsSignature: null, report: null,
};
window.__fiera = state;

const plan = new PlanView($('#pianta'));
let scene3d = null; // caricato su richiesta (js/ui/scene3d.js)
let campus3d = null; // vista del quartiere (js/ui/campus3d.js)

// ------------------------------------------------------------------ utilità
function toast(msg, tone = 'info') {
  const el = $('#toast'); el.textContent = msg; el.dataset.tone = tone;
  clearTimeout(toast.t); toast.t = setTimeout(() => { el.textContent = ''; }, tone === 'error' ? 9000 : 5000);
}
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const activeKey = () => (state.configs[state.active] ? state.active : 'iniziale');
const activeEv = () => state.configs[activeKey()];
const withTotal = (ev) => { if (ev) ev.total = totalScore(ev.scores, state.scn.params.weights); return ev; };
const fmtClock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const slotRect = (id) => { const s = state.scn.slots.find((x) => x.id === id); return s ? { x: s.x, y: s.y, w: s.w, h: s.h, slot: s.id } : null; };
function resultSignature() {
  const { hall, slots, doors, obstacles, corridors, stands, params, layouts } = state.scn;
  const { seed, agents, duration, spawnWindow, noiseGain, weights, searchIterations } = params;
  return JSON.stringify({ hall, slots, doors, obstacles, corridors, stands, initial: layouts.iniziale, seed, agents, duration, spawnWindow, noiseGain, weights, searchIterations });
}
const reportReady = () => !state.searching && !!state.configs.consigliata && state.resultsSignature === resultSignature();

// ------------------------------------------------------------------ calcolo (motore invariato)
const sameAssign = (a, b) => !!a && !!b && Object.keys(a).every((k) => a[k] === b[k]);

async function computeAll({ search = true, keepProposal = false } = {}) {
  const scn = state.scn, my = ++state.token;
  const signature = resultSignature();
  if (!keepProposal || !state.configs.iniziale) {
    // parametri cambiati: nuove persone, nuove valutazioni, simulazione da capo
    state.agents = prepareAgents(scn);
    state.configs.iniziale = withTotal(evaluateLayout(scn, scn.layouts.iniziale, state.agents));
    state.configs.personale = scn.layouts.personale ? withTotal(evaluateLayout(scn, scn.layouts.personale, state.agents)) : null;
    if (search) { state.configs.consigliata = null; state.evaluated = []; }
    resetSim();
    applyLayout(null); // la proposta vecchia non vale più: niente scivolamento verso un ripiego
    refreshFloor();
    renderAll();
  }
  // con soli pesi cambiati (keepProposal) non si toccano persone, iniziale e simulazione in corso
  if (!search) return;
  state.searching = true; state.progress = [0, scn.params.searchIterations];
  renderWorkspace();
  renderStrip();
  const res = await searchLayouts(scn, {
    shouldStop: () => my !== state.token, yieldEvery: 2,
    onProgress: (i, n) => { if (my === state.token) { state.progress = [i, n]; renderProgress(); } },
  });
  if (my !== state.token) return;
  state.searching = false;
  state.evaluated = res.evaluated;
  const before = activeEv() ? { ...activeEv().assignment } : null;
  state.configs.consigliata = withTotal(res.best);
  state.resultsSignature = signature;
  // si riparte solo se cambia davvero la disposizione mostrata
  if (state.active === 'consigliata' && !sameAssign(before, res.best.assignment)) {
    const wasPlaying = state.playing;
    resetSim(); applyLayout(before); refreshFloor();
    if (wasPlaying) { setPlaying(true); toast('La proposta è cambiata con le nuove priorità: la simulazione riparte con la nuova disposizione.'); }
  }
  if (state.selected || state.step !== 'simula' || !state.playing) renderAll(); else { renderStrip(); renderSteps(); }
}
const recomputeLater = debounce(() => computeAll({ search: true }), 350);
const recomputeSoon = () => { state.progress = [0, state.scn.params.searchIterations]; renderWorkspace(); recomputeLater(); };
const _research = debounce(() => computeAll({ search: true, keepProposal: true }), 900);
const researchSoon = () => { renderWorkspace(); _research(); };

function onWeightsChanged() {
  const w = state.scn.params.weights;
  const before = activeEv() ? { ...activeEv().assignment } : null;
  if (state.evaluated.length) state.configs.consigliata = rerank(state.evaluated, w)[0];
  for (const k of Object.keys(state.configs)) withTotal(state.configs[k]);
  if (state.active === 'consigliata' && !sameAssign(before, activeEv().assignment)) {
    const wasPlaying = state.playing;
    resetSim(); applyLayout(before); refreshFloor();
    if (wasPlaying) setPlaying(true);
  }
  renderAll();
  researchSoon();
}

// ------------------------------------------------------------------ disposizione animata
// Gli stand che cambiano lotto scivolano dalla vecchia alla nuova posizione. Solo resa: il calcolo
// e la selezione col clic usano sempre l'assegnazione vera.
function applyLayout(prevAssign) {
  const ev = activeEv(); if (!ev) return;
  const moved = [];
  for (const st of state.scn.stands) {
    const target = slotRect(ev.assignment[st.id]);
    const cur = state.anim.rects[st.id];
    if (!cur || !prevAssign || prevAssign[st.id] === ev.assignment[st.id]) {
      if (cur && motion.gsap) motion.gsap.killTweensOf(cur);
      state.anim.rects[st.id] = { ...target }; continue;
    }
    moved.push(st.id);
    cur.slot = target.slot;
    tweenObj(cur, { x: target.x, y: target.y, w: target.w, h: target.h }, { duration: 0.9, ease: 'power3.inOut', delay: moved.length * 0.05, onUpdate: () => { state.dirty = true; } });
  }
  updateGhosts(moved.length > 0);
  state.dirty = true;
  if (scene3d) scene3d.setLayout(state.anim.rects, ev.assignment, moved);
}

function updateGhosts(animate) {
  const ini = state.configs.iniziale, ev = activeEv();
  state.anim.ghosts = [];
  state.moved = new Set();
  if (!ini || !ev || activeKey() === 'iniziale' || !state.showMoves) { state.dirty = true; return; }
  const changed = state.scn.stands.filter(st => ini.assignment[st.id] !== ev.assignment[st.id]);
  const focus = focusStandId();
  for (const st of state.scn.stands) {
    if (ini.assignment[st.id] === ev.assignment[st.id]) continue;
    if (state.moveScope !== 'all' && st.id !== focus) continue;
    state.moved.add(st.id);
    const g = { id: st.id, from: slotRect(ini.assignment[st.id]), to: slotRect(ev.assignment[st.id]), progress: animate ? 0 : 1, alpha: 1 };
    state.anim.ghosts.push(g);
    if (animate) tweenObj(g, { progress: 1 }, { duration: 0.8, delay: 0.35 + state.anim.ghosts.length * 0.05, ease: 'power2.out', onUpdate: () => { state.dirty = true; } });
  }
  state.dirty = true;
}

// ------------------------------------------------------------------ simulazione visibile
// Passo fisso di 1 s simulato; la riproduzione usa il tempo reale con un accumulatore,
// quindi "15 s al secondo" vale su qualunque schermo. I risultati non cambiano.
function resetSim() {
  const ev = activeEv(); if (!ev) return;
  const g = buildGrid(state.scn, ev.assignment);
  state.sim = new Simulation(state.scn, g, buildFields(state.scn, g), state.agents, state.scn.params);
  const n = state.agents.length;
  state.curXY = new Float32Array(n * 2).fill(NaN);
  state.prevXY = new Float32Array(n * 2).fill(NaN);
  state.kinds = new Uint8Array(n);
  state.acc = 0;
  setPlaying(false);
  snapshot();
  state.prevXY.set(state.curXY);
  state.densityStamp = 0;
  state.dirty = true;
}

function snapshot() {
  const sim = state.sim, xy = state.curXY, k = state.kinds;
  for (let a = 0; a < sim.agents.length; a++) {
    const s = sim.state[a];
    if (s === WALK || s === DWELL) {
      const p = sim.position(a); xy[a * 2] = p[0]; xy[a * 2 + 1] = p[1];
      k[a] = s === DWELL ? 2 : sim.factor[a] < CONGESTED_BELOW ? 3 : 1;
    } else { xy[a * 2] = NaN; xy[a * 2 + 1] = NaN; k[a] = 0; }
  }
}

function stepSim() { state.prevXY.set(state.curXY); state.sim.step(); snapshot(); }

function seek(t) {
  const target = Math.max(0, Math.min(state.scn.params.duration, Math.round(t)));
  if (target < state.sim.t) resetSim();
  while (state.sim.t < target) state.sim.step();
  snapshot(); state.prevXY.set(state.curXY); state.acc = 0;
  state.densityStamp = 0; state.dirty = true;
  renderClock();
}

function setPlaying(on) {
  state.playing = !!on && !!state.sim && !state.sim.done;
  const b = $('#btn-play');
  b.setAttribute('aria-pressed', String(state.playing));
  b.setAttribute('aria-label', state.playing ? 'Metti in pausa la simulazione' : (state.sim && state.sim.t > 0 ? 'Riprendi la simulazione' : 'Avvia la simulazione'));
  b.disabled = !!(state.sim && state.sim.done);
  state.lastTs = 0;
}

function agentsForDraw() {
  const n = state.agents.length, a = state.acc;
  if (!agentsForDraw.buf || agentsForDraw.buf.length !== n * 2) agentsForDraw.buf = new Float32Array(n * 2);
  const out = agentsForDraw.buf, p = state.prevXY, c = state.curXY;
  for (let i = 0; i < n * 2; i++) out[i] = Number.isNaN(p[i]) ? c[i] : p[i] + (c[i] - p[i]) * a;
  return { count: n, xy: out, kind: state.kinds };
}

// ------------------------------------------------------------------ livelli
function floorImageFor(layer) {
  const ev = activeEv(); if (!ev) return null;
  if (layer === 'noise') {
    if (!ev._noiseImg) ev._noiseImg = layerImage(state.scn, ev.noiseField, RAMPS.noise, { max: 100 });
    return ev._noiseImg;
  }
  if (layer === 'density' || layer === 'flow') {
    const live = state.sim && state.sim.t > 0;
    const src = live ? state.sim.density : ev.density;
    let max = 0; for (const v of src) if (v > max) max = v;
    return layerImage(state.scn, src, RAMPS.density, { max, sqrt: true });
  }
  return null;
}
const floorAlpha = (layer) => (layer === 'flow' ? 0.45 : 1);

function setLayer(layer, animate = true) {
  const prev = state.layer;
  state.layer = layer;
  const img = floorImageFor(layer);
  const incoming = { key: layer, img, alpha: 0 };
  const old = state.anim.floor.filter((f) => f.key !== layer);
  state.anim.floor = [...old, incoming];
  const dur = { duration: animate ? 0.45 : 0, ease: 'power1.inOut', onUpdate: () => { state.dirty = true; } };
  if (!animate) { incoming.alpha = floorAlpha(layer); state.anim.floor = [incoming]; state.anim.flowAlpha = layer === 'flow' ? 1 : 0; state.anim.ringAlpha = layer === 'noise' ? 1 : 0; }
  else {
    tweenObj(incoming, { alpha: floorAlpha(layer) }, dur);
    for (const f of old) tweenObj(f, { alpha: 0 }, { ...dur, onComplete: () => { state.anim.floor = state.anim.floor.filter((x) => x !== f); } });
    tweenObj(state.anim, { flowAlpha: layer === 'flow' ? 1 : 0, ringAlpha: layer === 'noise' ? 1 : 0 }, dur);
  }
  if (layer === 'noise' && prev !== 'noise') state.anim.ringBoost = 3.2; // qualche secondo di anelli anche a simulazione ferma
  state.dirty = true;
  renderLegend();
  if (state.step === 'simula' && !state.selected) renderSide();
  if (scene3d) scene3d.setFloor(img, layer);
}

function refreshFloor() {
  const img = floorImageFor(state.layer);
  const cur = state.anim.floor.find((f) => f.key === state.layer);
  if (cur) cur.img = img; else state.anim.floor.push({ key: state.layer, img, alpha: floorAlpha(state.layer) });
  if (scene3d) scene3d.setFloor(img, state.layer);
  state.dirty = true;
}

function priceNorm(ev) {
  const pr = Object.fromEntries(state.scn.stands.map((s) => [s.id, priceStand(state.scn, ev, s.id).perSqm]));
  const v = Object.values(pr); const lo = Math.min(...v), hi = Math.max(...v);
  return { norm: Object.fromEntries(Object.entries(pr).map(([k, x]) => [k, hi > lo ? 0.12 + 0.8 * (x - lo) / (hi - lo) : 0.5])), raw: pr, lo, hi };
}

// ------------------------------------------------------------------ disegno
function frame(ts) {
  const dt = state.lastTs ? Math.min(0.1, (ts - state.lastTs) / 1000) : 0;
  state.lastTs = ts;
  if (state.playing && state.sim) {
    state.acc += dt * state.speed;
    let n = 0;
    while (state.acc >= 1 && !state.sim.done && n < 240) { stepSim(); state.acc -= 1; n++; }
    if (state.sim.done) { state.acc = 0; setPlaying(false); toast('Giornata simulata completa: i livelli mostrano il risultato finale.'); refreshFloor(); renderSide(); }
    if (n) {
      renderClock();
      if ((state.layer === 'density' || state.layer === 'flow') && ts - state.densityStamp > 250) { state.densityStamp = ts; refreshFloor(); }
      liveCountsTick();
    }
    state.dirty = true;
  }
  if (motion.ok && ((state.playing && (state.layer === 'flow' || state.layer === 'noise')) || state.anim.ringBoost > 0)) {
    state.anim.phase = (state.anim.phase + dt * 0.55) % 1000;
    state.anim.ringBoost = Math.max(0, state.anim.ringBoost - dt);
    state.dirty = true;
  }
  if (state.dirty) { draw(); state.dirty = false; }
  requestAnimationFrame(frame);
}

function sizePlan() {
  const vp = $('#viewport');
  plan.resize(Math.floor(vp.clientWidth), Math.floor(vp.clientHeight), state.scn.hall);
}

function viewModel() {
  const ev = activeEv();
  const pn = state.layer === 'price' ? priceNorm(ev) : null;
  const gain = state.scn.params.noiseGain;
  const live = state.sim && state.sim.t > 0;
  return {
    scn: state.scn, assignment: ev.assignment, rects: state.anim.rects, intro: state.anim.intro,
    layer: state.layer, selected: state.selected, bgImage: state.bgImage,
    showAisles: state.layer === 'layout',
    floorLayers: state.anim.floor,
    flow: state.anim.flowAlpha > 0.01 ? { fx: live ? state.sim.flowX : ev.flowX, fy: live ? state.sim.flowY : ev.flowY, alpha: state.anim.flowAlpha } : null,
    flowPhase: state.anim.phase,
    noiseRings: state.anim.ringAlpha > 0.01 ? { alpha: state.anim.ringAlpha, phase: state.anim.phase, sources: state.scn.stands.filter((s) => s.emission * gain >= 0.4).map((s) => ({ id: s.id, level: Math.min(1, s.emission * gain) })) } : null,
    agents: live && state.layer !== 'price' ? agentsForDraw() : null,
    prices: pn ? pn.norm : null,
    standLabel: (id) => {
      const ps = ev.perStand[id];
      if (state.layer === 'flow') return `${ps.passes} passaggi`;
      if (state.layer === 'density') return `${ps.visits} soste`;
      if (state.layer === 'noise') return `rumore ${Math.round(ps.exposure)}`;
      if (state.layer === 'price' && pn) return `${Math.round(pn.raw[id])} €/m²`;
      return `${ps.area} m²`;
    },
    ghosts: state.anim.ghosts, moved: state.moved,
    highlight: state.step === 'confronta' && state.showMoves ? focusStandId() : null,
  };
}

function draw() {
  const ev = activeEv(); if (!ev) return;
  sizePlan();
  const vm = viewModel();
  if (state.view === 'model' && scene3d) scene3d.frame(vm);
  else if (state.view !== 'campus') plan.draw(vm);
  const st = state.scn.stands.find((s) => s.id === state.selected);
  $('#pianta').setAttribute('aria-label', `Pianta del padiglione, disposizione ${CONFIG_LABELS[activeKey()].toLowerCase()}, livello ${LAYER_NAMES[state.layer]}.${st ? ` Selezionato: ${st.name}, lotto ${ev.perStand[st.id].slot}.` : ' Frecce sinistra e destra per scorrere gli stand.'}`);
}

// ------------------------------------------------------------------ pannelli
function panelCtx() {
  const c = state.sim ? state.sim.counts() : null;
  let slow = 0; if (state.kinds) for (const k of state.kinds) if (k === 3) slow++;
  return {
    scn: state.scn, configs: state.configs, active: state.active, activeKey: activeKey(), selected: state.selected,
    layer: state.layer, layerName: LAYER_NAMES[state.layer], progress: state.progress, searching: state.searching,
    counts: c ? { walk: c.walk - slow, dwell: c.dwell, slow, done: c.done } : null,
    stepName: STEP_NAMES[state.step], showMoves: state.showMoves, campusSel: state.campusSel, budgets: state.budgets,
    reportReady: reportReady(), moveScope: state.moveScope, focusId: focusStandId(), changedIds: changedIds(),
    searchNote: state.configs.consigliata ? `Proposta scelta tra le ${state.evaluated.length || ''} varianti valutate con ricerca locale (seme ${state.scn.params.seed}). Non è garantito che sia la migliore possibile.` : '',
  };
}

// stand messo in evidenza nel confronto: il selezionato, altrimenti lo spostamento scelto con ‹ ›,
// altrimenti il primo nell'ordine dello scenario (scelta neutra, non il più favorevole)
function changedIds() {
  const ini = state.configs.iniziale, ev = activeEv();
  if (!ini || !ev || activeKey() === 'iniziale') return [];
  return state.scn.stands.filter((st) => ini.assignment[st.id] !== ev.assignment[st.id]).map((st) => st.id);
}
function focusStandId() {
  const ids = changedIds(); if (!ids.length) return null;
  if (state.selected && ids.includes(state.selected)) return state.selected;
  if (state.selected) return state.selected;
  return ids.includes(state.focusMove) ? state.focusMove : ids[0];
}

// comandi della camera 3D: "Inquadra lo stand" serve uno stand selezionato o in evidenza
function renderCamTools() {
  const box = document.getElementById('cam-tools'); if (!box) return;
  const target = state.selected || (state.step === 'confronta' && state.showMoves ? focusStandId() : null);
  const b = document.getElementById('cam-stand');
  b.disabled = !target;
  b.title = target ? `Avvicina la camera a ${state.scn.stands.find((s) => s.id === target)?.name || 'lo stand'}` : 'Seleziona uno stand per inquadrarlo';
  const mode = scene3d ? scene3d.camMode : 'fit';
  document.getElementById('cam-all').setAttribute('aria-pressed', String(mode === 'fit'));
  document.getElementById('cam-top').setAttribute('aria-pressed', String(mode === 'top'));
  b.setAttribute('aria-pressed', String(mode === 'stand'));
}

function renderAll() { renderCamTools(); renderSteps(); renderStrip(); renderSide(); renderLegend(); renderClock(); renderBadge(); renderWorkspace(); state.dirty = true; }

function renderWorkspace() {
  const ready = reportReady();
  $('#context-hall').textContent = state.scn.name || 'La tua fiera';
  const preset = Object.values(PRESETS).find(p => Object.keys(p.w).every(k => p.w[k] === state.scn.params.weights[k]));
  $('#context-detail').textContent = `${CONFIG_LABELS[activeKey()]} · Obiettivo: ${preset?.label || 'Personalizzato'}`;
  const status = $('#context-state');
  const stale = !state.searching && state.resultsSignature !== resultSignature();
  const st = state.searching ? 'busy' : stale ? 'stale' : 'ok';
  status.textContent = st === 'busy' ? `Calcolo in corso: ${state.progress[0]} di ${state.progress[1] || state.scn.params.searchIterations} varianti`
    : st === 'stale' ? 'Da ricalcolare: parametri modificati' : 'Risultati aggiornati';
  status.dataset.state = st;
  status.dataset.busy = String(st !== 'ok');
  $('#nav-report').disabled = !ready;
  $('#btn-report').disabled = !ready;
  $('#compare-tools').hidden = state.step !== 'confronta';
  const mt = $('#move-tools'); if (mt) { const f = document.activeElement && mt.contains(document.activeElement) ? document.activeElement.id : null; mt.innerHTML = moveTools(panelCtx()); if (f) document.getElementById(f)?.focus(); }
  $('#btn-split').disabled = !ready;
  $('#btn-split').setAttribute('aria-pressed', String(state.split));
  $('#btn-split').textContent = state.split ? 'Torna alla mappa singola' : 'Affianca prima / dopo';
  const maps = $('#comparison-maps');
  const visible = state.split && state.step === 'confronta' && state.view === 'plan' && ready;
  maps.hidden = !visible;
  if (visible) {
    const ini = state.configs.iniziale, cur = activeKey() === 'personale' ? activeEv() : state.configs.consigliata;
    const data = { hall: state.scn.hall, slots: state.scn.slots, doors: state.scn.doors, obstacles: state.scn.obstacles, corridors: state.scn.corridors,
      beforeAssignment: ini.assignment, afterAssignment: cur.assignment, label: activeKey() === 'personale' ? 'Personale' : 'Consigliata',
      rows: state.scn.stands.map(s => ({ id: s.id, name: s.name, moved: ini.assignment[s.id] !== cur.assignment[s.id] })) };
    maps.innerHTML = `<figure><figcaption><strong>Prima</strong><span>${ini.total.toFixed(1).replace('.', ',')} punti</span></figcaption>${reportMap(data, 'before')}</figure><figure><figcaption><strong>${data.label}</strong><span>${cur.total.toFixed(1).replace('.', ',')} punti</span></figcaption>${reportMap(data, 'after')}</figure>`;
  }
}

function openReport() {
  if (!reportReady()) { toast('Attendi il completamento del calcolo per generare un report aggiornato.'); return; }
  setPlaying(false);
  const key = activeKey() === 'personale' ? 'personale' : 'consigliata';
  state.report = buildReportSnapshot(state.scn, state.configs.iniziale, state.configs[key], { evaluated: state.evaluated.length, label: CONFIG_LABELS[key] });
  $('#report-content').innerHTML = reportBody(state.report);
  $('#decision-report').showModal();
  $('#decision-report').scrollTop = 0;
  $('#report-close').focus();
}

function renderBadge() {
  const b = $('#btn-limits');
  const synth = state.scn.synthetic !== false;
  b.lastChild.textContent = synth ? 'Dati sintetici' : 'Dati importati';
  b.classList.toggle('is-imported', !synth);
}

function renderSteps() {
  document.body.dataset.step = state.step;
  document.querySelectorAll('.steps button').forEach((b) => {
    if (b.dataset.step === state.step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
}

function renderStrip() {
  const el = $('#strip');
  const f = document.activeElement && el.contains(document.activeElement) ? (document.activeElement.id ? `#${CSS.escape(document.activeElement.id)}` : document.activeElement.name === 'cfg' ? `input[name="cfg"][value="${document.activeElement.value}"]` : null) : null;
  el.innerHTML = strip(panelCtx());
  countUp(el);
  if (f) { const n = el.querySelector(f); if (n) n.focus({ preventScroll: true }); }
}

function renderProgress() {
  renderStrip();
  renderWorkspace();
  if (state.step === 'confronta' && !state.configs.consigliata && !state.selected) renderSide();
}

function renderSide() {
  const box = $('#side-inner');
  const focused = document.activeElement;
  const keep = focused && box.contains(focused) && focused.id ? { id: focused.id, value: focused.value, type: focused.type } : null;
  const openDetails = [...box.querySelectorAll('details')].map((d) => d.open);
  const sameView = renderSide.lastKey === `${state.selected}|${state.step}`;
  renderSide.lastKey = `${state.selected}|${state.step}`;
  const a = panelCtx();
  box.innerHTML = state.selected ? standPanel(a) : state.step === 'prepara' && state.budgetOpen ? budgetPanel(a) : stepPanel(state.step, a);
  if (sameView) box.querySelectorAll('details').forEach((d, i) => { if (openDetails[i]) d.open = true; });
  if (state.selected) renderPriceBox();
  countUp(box);
  bindSide();
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) { if (keep.type === 'number') el.value = keep.value; el.focus({ preventScroll: true }); }
  }
}

function renderPriceBox() {
  const pb = $('#price-box'); if (!pb) return;
  const open = pb.querySelector('details')?.open;
  const focusId = document.activeElement && pb.contains(document.activeElement) ? document.activeElement.id : null;
  const typed = focusId === 'price-override' ? document.activeElement.value : null;
  pb.innerHTML = priceBox(panelCtx());
  if (open) pb.querySelector('details').open = true;
  $('#price-override').addEventListener('change', onOverride);
  $('#price-reset').addEventListener('click', () => { delete state.scn.pricing.overrides[state.selected]; renderPriceBox(); $('#price-override').focus(); state.dirty = true; });
  if (focusId) { const el = document.getElementById(focusId); if (el) { if (typed != null) el.value = typed; el.focus({ preventScroll: true }); } }
}

function onOverride(e) {
  const raw = e.target.value.trim();
  if (raw === '') delete state.scn.pricing.overrides[state.selected];
  else {
    const v = Number(raw);
    if (!Number.isFinite(v) || v < 0) { e.target.setAttribute('aria-invalid', 'true'); toast('Scrivi un prezzo in euro, zero o maggiore.', 'error'); return; }
    state.scn.pricing.overrides[state.selected] = Math.round(v);
  }
  renderPriceBox(); state.dirty = true;
}

function liveCountsTick() {
  const el = $('#live-counts'); if (!el) return;
  if (liveCountsTick.last && performance.now() - liveCountsTick.last < 200) return;
  liveCountsTick.last = performance.now();
  el.innerHTML = liveCounts(panelCtx().counts);
}

function renderClock() {
  const d = state.scn.params.duration, t = state.sim ? state.sim.t : 0;
  $('#sim-t').textContent = fmtClock(t);
  $('.player__of').textContent = ` di ${fmtClock(d)}`;
  const s = $('#scrub'); s.max = d; if (document.activeElement !== s) s.value = t;
  s.setAttribute('aria-valuetext', `${fmtClock(t)} di ${fmtClock(d)}`);
  const sub = $('#player-sub'); if (sub) sub.textContent = `${Math.round(d / 60)} minuti, ${state.agents ? state.agents.length : state.scn.params.agents} persone`;
}

function renderLegend() {
  const el = $('#legend');
  const ag = `<span class="legend__key"><span class="legend__dot" style="background:var(--ink)"></span>in cammino</span><span class="legend__key"><span class="legend__dot" style="background:var(--sign)"></span>in sosta</span><span class="legend__key"><span class="legend__dot" style="background:var(--warn)"></span>rallentate</span>`;
  const live = state.sim && state.sim.t > 0;
  let html = '';
  if (state.view === 'campus') {
    el.innerHTML = `<p class="legend__title">Quartiere</p><span class="legend__key"><span class="legend__sw" style="background:var(--sign)"></span>scelto</span><span class="legend__key"><span class="legend__sw" style="background:#2F8F7E"></span>aperto nel simulatore</span><span class="legend__key"><span class="legend__sw" style="background:var(--sign)"></span>ingressi</span><p class="legend__note">Tocca un padiglione per sceglierlo. Pianta approssimata, ricavata da una planimetria pubblica.</p>`;
    return;
  }
  if (state.layer === 'layout') {
    const used = [...new Set(state.scn.stands.map((s) => s.sector))];
    html = `<div class="legend__row">${used.map((k) => `<span class="legend__key"><span class="legend__sw" style="background:${SECTOR_COLORS[k] || '#888'}"></span>${esc(SECTORS[k] || k)}</span>`).join('')}</div>`;
    if (live) html += `<div class="legend__row">${ag}</div>`;
  } else if (state.layer === 'flow') {
    html = `<p class="legend__title">Flussi</p><div class="legend__row">${ag}</div><p class="legend__note">${state.view === 'model' ? 'Nel modellino il pavimento mostra l’affollamento; le frecce del verso di cammino sono nella pianta.' : live ? 'Dal run in corso fino a questo istante.' : 'Giornata completa con lo stesso seme. Avvia per vederla formarsi.'}</p>`;
  } else if (state.layer === 'density') {
    html = `<p class="legend__title">Affollamento</p><div class="legend__row"><span class="legend__key">poco <span class="legend__ramp" style="background:${rampGradient(RAMPS.density)}"></span> molto</span></div><p class="legend__note">${live ? 'Presenza accumulata fino a questo istante.' : 'Presenza accumulata nella giornata completa.'}</p>`;
  } else if (state.layer === 'noise') {
    html = `<p class="legend__title">Rumore <span style="font:400 13px var(--text-font);color:var(--ink-2)">indice relativo, non decibel</span></p><div class="legend__row"><span class="legend__key">0 <span class="legend__ramp" style="background:${rampGradient(RAMPS.noise)}"></span> 100</span></div><details><summary>Come è calcolato</summary><p class="legend__note">${esc(FORMULA)}. d è la distanza dal bordo della sorgente, e la sua intensità, G l’intensità globale. Nessuna calibrazione: non è una simulazione acustica.</p></details>`;
  } else if (state.layer === 'price') {
    const pn = priceNorm(activeEv());
    html = `<p class="legend__title">Prezzo al metro quadro</p><div class="legend__row"><span class="legend__key">${Math.round(pn.lo)} € <span class="legend__ramp" style="background:${rampGradient(RAMPS.price)}"></span> ${Math.round(pn.hi)} €</span></div><p class="legend__note">Indicativo, non di mercato.</p>`;
  }
  el.innerHTML = html;
}

// ------------------------------------------------------------------ azioni
function goStep(step, { play = false } = {}) {
  const prev = state.step;
  state.step = step; state.selected = null; state.budgetOpen = false;
  if (step === 'prepara' && prev !== 'prepara' && state.view !== 'campus') setViewRadio('campus');
  if (step !== 'prepara' && state.view === 'campus') setViewRadio(preferredHallView());
  if (scene3d) scene3d.select(null);
  if (step === 'confronta' && !state.showMoves) {
    state.showMoves = true;
    if (activeKey() === 'iniziale' && state.configs.consigliata) setActive('consigliata');
    else updateGhosts(true);
  }
  if (step !== 'confronta') state.split = false;
  renderAll();
  if (play && state.sim && !state.sim.done) setPlaying(true);
  if (motion.ok) motion.gsap.from('#side-inner > *', { opacity: 0, y: 6, duration: 0.3, stagger: 0.025, clearProps: 'opacity,transform' });
  $('#side').scrollTop = 0;
  // su telefono e tablet si torna all'inizio dell'area di lavoro, dove l'ordine dei blocchi dipende dal passo
  if (window.matchMedia('(max-width: 1080px)').matches) {
    const top = document.querySelector('.workspace-context').getBoundingClientRect().top + window.scrollY;
    if (Math.abs(window.scrollY - top) > 4) window.scrollTo({ top, behavior: motion.ok ? 'smooth' : 'auto' });
  }
}

function setActive(key) {
  if (!state.configs[key]) return;
  const before = activeEv() ? { ...activeEv().assignment } : null;
  state.active = key;
  resetSim();
  applyLayout(before);
  refreshFloor();
  renderAll();
}

function selectStand(id) {
  state.selected = id;
  state.focusMove = id;
  updateGhosts(false);
  renderSide(); state.dirty = true;
  if (scene3d) scene3d.select(id);
  renderCamTools();
  $('#side').scrollTop = 0;
}

function moveStand(standId, slotId) {
  const scn = state.scn;
  const base = { ...activeEv().assignment };
  const from = base[standId]; if (from === slotId) return;
  const other = Object.keys(base).find((k) => base[k] === slotId);
  base[standId] = slotId; if (other) base[other] = from;
  scn.layouts.personale = base;
  const before = { ...activeEv().assignment };
  state.configs.personale = withTotal(evaluateLayout(scn, base, state.agents));
  state.active = 'personale';
  resetSim(); applyLayout(before); refreshFloor(); renderAll();
  const st = scn.stands.find((s) => s.id === standId);
  const fits = slotArea(scn.slots.find((s) => s.id === slotId)) >= st.minArea;
  toast(`${st.name} spostato in ${slotId}${other ? `, scambiato con ${scn.stands.find((s) => s.id === other).name}` : ''}. Disposizione personale valutata con le stesse persone${fits ? '' : ': il lotto è più piccolo del minimo richiesto'}.`, fits ? 'info' : 'error');
  const sel = $('#move-slot'); if (sel) sel.focus();
}

function bindSide() {
  const box = $('#side-inner');
  box.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => goStep(b.dataset.goto, { play: b.dataset.play === '1' })));
  box.querySelectorAll('[data-select]').forEach((b) => b.addEventListener('click', () => selectStand(b.dataset.select)));
  // anteprima budget
  const openBudget = (on) => { state.budgetOpen = on; renderSide(); $('#side').scrollTop = 0; (on ? document.getElementById('budget-' + state.scn.stands[0]?.id) : box.querySelector('[data-budget-open]'))?.focus({ preventScroll: true }); };
  box.querySelectorAll('[data-budget-open]').forEach((b) => b.addEventListener('click', () => openBudget(true)));
  ['btn-budget-back', 'btn-budget-done'].forEach((id) => document.getElementById(id)?.addEventListener('click', () => openBudget(false)));
  box.querySelectorAll('[data-budget]').forEach((inp) => {
    const err = document.getElementById('budget-err-' + inp.dataset.budget);
    const check = (commit) => {
      const raw = inp.value.trim();
      const bad = inp.validity.badInput || (raw !== '' && (!Number.isFinite(Number(raw)) || Number(raw) < 0));
      inp.setAttribute('aria-invalid', String(bad));
      err.textContent = bad ? 'Scrivi un importo in euro, zero o maggiore. Lascia vuoto se non è indicato.' : '';
      if (!commit) return;
      if (bad) { delete state.budgets[inp.dataset.budget]; return; }
      if (raw === '') delete state.budgets[inp.dataset.budget]; else state.budgets[inp.dataset.budget] = Number(raw);
      const c = document.getElementById('budget-count');
      if (c) c.textContent = `${state.scn.stands.filter((st) => state.budgets[st.id] != null).length} di ${state.scn.stands.length} indicati`;
    };
    inp.addEventListener('input', () => check(false));
    inp.addEventListener('change', () => check(true));
  });
  box.querySelectorAll('[data-hall]').forEach((b) => b.addEventListener('click', () => { selectHall(b.dataset.hall); const n = document.querySelector(`[data-hall="${CSS.escape(b.dataset.hall)}"]`); if (n) n.focus(); }));
  box.querySelectorAll('[data-open-hall]').forEach((b) => b.addEventListener('click', () => openHall(b.dataset.openHall)));
  box.querySelectorAll('[data-open-base]').forEach((b) => b.addEventListener('click', () => { useScenario(defaultScenario(), 'Aperta la pianta dimostrativa semplice (12 espositori).'); setViewRadio('plan'); }));
  const back = $('#btn-back');
  if (back) back.addEventListener('click', () => { state.selected = null; if (scene3d) scene3d.select(null); updateGhosts(false); renderSide(); state.dirty = true; $('#side').scrollTop = 0; });
  box.querySelectorAll('[data-report]').forEach(b => b.addEventListener('click', openReport));
  box.querySelectorAll('input[name="preset"]').forEach((r) => r.addEventListener('change', () => { state.scn.params.weights = { ...PRESETS[r.value].w }; onWeightsChanged(); }));
  box.querySelectorAll('[data-weight]').forEach((r) => {
    r.addEventListener('input', () => {
      const w = { ...state.scn.params.weights, [r.dataset.weight]: Number(r.value) };
      const sum = Object.values(w).reduce((x, y) => x + Math.max(0, y), 0) || 1;
      for (const k of Object.keys(w)) { const o = document.getElementById(`o-w-${k}`); if (o) o.textContent = `${Math.round((Math.max(0, w[k]) / sum) * 100)}%`; }
    });
    r.addEventListener('change', () => { state.scn.params.weights[r.dataset.weight] = Number(r.value); onWeightsChanged(); });
  });
  const p = state.scn.params;
  const on = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
  on('p-agents', 'input', (e) => { document.getElementById('o-agents').textContent = e.target.value; });
  on('p-agents', 'change', (e) => { p.agents = Number(e.target.value); recomputeSoon(); });
  on('p-gain', 'input', (e) => { document.getElementById('o-gain').textContent = `×${Number(e.target.value).toLocaleString('it-IT', { minimumFractionDigits: 1 })}`; });
  on('p-gain', 'change', (e) => { p.noiseGain = Number(e.target.value); recomputeSoon(); });
  on('p-audience', 'change', (e) => {
    const v = Number(e.target.value);
    if (!Number.isFinite(v) || v < 0) { e.target.setAttribute('aria-invalid', 'true'); toast('Scrivi un numero di visitatori, zero o maggiore.', 'error'); return; }
    e.target.removeAttribute('aria-invalid'); p.audience = Math.round(v);
  });
  on('p-seed', 'change', (e) => {
    const v = Math.floor(Number(e.target.value));
    if (!Number.isFinite(v) || v < 1) { e.target.setAttribute('aria-invalid', 'true'); toast('Il seme è un numero intero da 1 in su.', 'error'); return; }
    e.target.removeAttribute('aria-invalid'); p.seed = v; computeAll({ search: true });
  });
  const rate = (e) => {
    const v = Number(e.target.value);
    if (!Number.isFinite(v) || v < 0) { e.target.setAttribute('aria-invalid', 'true'); toast('Scrivi una tariffa in €/m², zero o maggiore.', 'error'); return; }
    e.target.removeAttribute('aria-invalid'); state.scn.pricing.baseRate = v; state.dirty = true;
    updatePriceRows(); renderLegend();
  };
  on('p-rate', 'change', rate); on('p-rate2', 'change', rate);
  on('btn-replay', 'click', () => replayMoves());
  on('btn-search', 'click', () => computeAll({ search: true }));
  on('move-slot', 'change', (e) => moveStand(state.selected, e.target.value));
  on('stand-emission', 'input', (e) => { document.getElementById('o-emission').textContent = `${Math.round(Number(e.target.value) * 100)}%`; });
  on('stand-emission', 'change', (e) => { state.scn.stands.find((s) => s.id === state.selected).emission = Number(e.target.value); recomputeSoon(); });
  on('bg-file', 'change', (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 4 * 1024 * 1024) { toast('Immagine troppo grande: usa un file sotto i 4 MB.', 'error'); e.target.value = ''; return; }
    const rd = new FileReader();
    rd.onload = () => { state.scn.background = { dataUrl: rd.result, x: 0, y: 0, w: state.scn.hall.w, h: state.scn.hall.h, opacity: 0.5 }; loadBackground(); renderSide(); toast('Sfondo caricato e adattato al padiglione. Allinealo a mano: muri e stand non vengono riconosciuti.'); };
    rd.readAsDataURL(f); e.target.value = '';
  });
  for (const k of ['x', 'y', 'w', 'h']) on(`bg-${k}`, 'input', (e) => { const v = Number(e.target.value); if (Number.isFinite(v) && state.scn.background) { state.scn.background[k] = (k === 'w' || k === 'h') ? Math.max(1, v) : v; state.dirty = true; } });
  on('bg-op', 'input', (e) => { state.scn.background.opacity = Number(e.target.value); document.getElementById('o-bg-op').textContent = `${Math.round(state.scn.background.opacity * 100)}%`; state.dirty = true; });
  on('bg-remove', 'click', () => { state.scn.background = null; state.bgImage = null; renderSide(); state.dirty = true; });
}

function updatePriceRows() {
  const ev = activeEv(); let total = 0;
  document.querySelectorAll('[data-price]').forEach((el) => {
    const pr = priceStand(state.scn, ev, el.dataset.price); total += pr.final;
    el.innerHTML = `${formatEuro(pr.final)}<small>${pr.override !== null ? 'deciso da te' : `${formatEuro(pr.low)}–${formatEuro(pr.high)}`}</small>`;
  });
  const t = $('#price-total'); if (t) t.textContent = formatEuro(total);
  if (state.selected) renderPriceBox();
}

function replayMoves() {
  if (activeKey() === 'iniziale') return;
  const ini = state.configs.iniziale.assignment;
  for (const st of state.scn.stands) state.anim.rects[st.id] = slotRect(ini[st.id]);
  state.showMoves = true;
  applyLayout(ini);
  renderStrip();
}

// ------------------------------------------------------------------ quartiere
function selectHall(id) {
  state.campusSel = id;
  if (campus3d) campus3d.setSelected(id);
  if (state.step === 'prepara' && !state.selected) renderSide();
}

function openHall(id) {
  const h = hallById(id); if (!h) return;
  let scn;
  try { scn = generateHall(id, { seed: state.scn ? state.scn.params.seed : 42 }); }
  catch (err) { toast(`Non riesco a generare il padiglione ${id}: ${err.message}`, 'error'); return; }
  state.campusSel = id;
  useScenario(scn, `Padiglione ${id} aperto: ${scn.stands.length} espositori di esempio in ${scn.slots.length} lotti. La proposta si calcola in qualche secondo.`);
  if (campus3d) { campus3d.setLoaded(id); campus3d.setSelected(id); }
  setViewRadio(preferredHallView());
}

// il padiglione si apre nel modellino 3D quando il browser ha WebGL; altrimenti nella pianta
function preferredHallView() {
  if (preferredHallView.ok === undefined) { const c = document.createElement('canvas'); preferredHallView.ok = !!(c.getContext('webgl2') || c.getContext('webgl')); }
  return preferredHallView.ok ? 'model' : 'plan';
}

function setViewRadio(view) {
  const r = document.querySelector(`#view-switch input[value="${view}"]`);
  if (r) r.checked = true;
  setView(view);
}

// ------------------------------------------------------------------ file
function loadBackground() {
  const b = state.scn.background; state.bgImage = null;
  if (!b || !b.dataUrl) return;
  const img = new Image(); img.onload = () => { state.bgImage = img; state.dirty = true; }; img.src = b.dataUrl;
}

function useScenario(scn, message) {
  state.scn = scn; state.active = 'iniziale'; state.selected = null; state.showMoves = false; state.budgets = {}; state.budgetOpen = false;
  state.configs = { iniziale: null, consigliata: null, personale: null };
  state.anim.rects = {};
  if (scene3d) scene3d.setScenario(scn);
  if (campus3d) campus3d.setLoaded(scn.campus ? scn.campus.hallId : null);
  loadBackground();
  computeAll({ search: true });
  if (message) toast(message);
}

function saveLocal() {
  try { localStorage.setItem(STORAGE_KEY, serializeScenario(state.scn)); toast(`Scenario salvato in questo browser alle ${new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}.`); }
  catch { toast('Salvataggio non riuscito: spazio del browser pieno o bloccato. Usa Esporta scenario JSON.', 'error'); }
}
function loadLocal() {
  try { const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return null; const r = validateScenario(JSON.parse(raw)); return r.ok ? r.scenario : null; } catch { return null; }
}
function exportJson() {
  const blob = new Blob([serializeScenario(state.scn)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = 'pianificatore-fiera-scenario.json'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Scenario esportato in pianificatore-fiera-scenario.json.');
}
function importJsonText(text, name = 'file') {
  let data; try { data = JSON.parse(text); } catch { toast(`Importazione non riuscita: ${name} non è un JSON valido.`, 'error'); return false; }
  const r = validateScenario(data);
  if (!r.ok) { toast(`Importazione non riuscita: ${r.errors.slice(0, 3).join(' ')}`, 'error'); return false; }
  useScenario(r.scenario, `Scenario importato da ${name}.`); return true;
}
window.__fieraImport = importJsonText;
window.__fieraExport = () => serializeScenario(state.scn);

// ------------------------------------------------------------------ vista 3D
async function setView(view) {
  // il quartiere: modellino dei padiglioni per scegliere quale simulare
  if (view === 'campus') {
    state.split = false;
    if (!campus3d) {
      try {
        const mod = await import('./campus3d.js');
        campus3d = mod.createCampus($('#campus'), { onSelect: (id) => selectHall(id), onOpen: (id) => openHall(id) });
        window.__campusProject = (id) => campus3d.project(id); // usato dai test
      } catch (err) {
        console.warn(err);
        toast('Il modellino del quartiere non è disponibile in questo browser (serve WebGL). Usa l’elenco dei padiglioni nel pannello.', 'error');
        setViewRadio('plan'); return;
      }
    }
    if (state.view === 'model' && scene3d) { await scene3d.leave(plan.fit); $('#model').hidden = true; }
    state.view = 'campus';
    document.querySelector('.stage').classList.add('is-campus');
    $('#campus').hidden = false; $('#pianta').style.visibility = 'hidden';
    campus3d.setLoaded(state.scn.campus ? state.scn.campus.hallId : null);
    campus3d.setSelected(state.campusSel || (state.scn.campus ? state.scn.campus.hallId : null));
    campus3d.show();
    renderLegend();
    renderWorkspace();
    return;
  }
  if (campus3d && state.view === 'campus') { campus3d.hide(); $('#campus').hidden = true; $('#pianta').style.visibility = ''; state.view = 'plan'; document.querySelector('.stage').classList.remove('is-campus'); }
  if (view === 'model') {
    if (!scene3d) {
      try {
        const mod = await import('./scene3d.js');
        scene3d = mod.createScene($('#model'), state.scn, {
          onSelect: (id) => selectStand(id),
          onHome: () => { setViewRadio('plan'); },
          requestDraw: () => { state.dirty = true; },
        });
        window.__scene3dProject = (id) => scene3d.projectStand(id); // usato dai test
        window.__scene3dCarpet = (id) => scene3d.carpetColor(id);
        window.__scene3dStats = () => scene3d.stats();
        window.__scene3dView = () => ({ ...scene3d.hallInView(), mode: scene3d.camMode, cam: scene3d.camera.position.toArray().map((v) => Math.round(v * 10) / 10) });
      } catch (err) {
        console.warn(err);
        toast('Il modellino 3D non è disponibile in questo browser (serve WebGL). Resta la pianta.', 'error');
        setViewRadio('plan'); return;
      }
    }
    state.view = 'model';
    $('#model').hidden = false;
    sizePlan();
    scene3d.setLayout(state.anim.rects, activeEv().assignment, []);
    scene3d.setFloor(floorImageFor(state.layer), state.layer);
    scene3d.select(state.selected);
    scene3d.resize();
    scene3d.enter(plan.fit);
    $('#pianta').style.visibility = 'hidden';
  } else {
    if (scene3d && state.view === 'model') {
      sizePlan();
      await scene3d.leave(plan.fit);
      $('#model').hidden = true;
    }
    $('#pianta').style.visibility = '';
    state.view = 'plan';
  }
  renderLegend();
  renderWorkspace();
  state.dirty = true;
}

// ------------------------------------------------------------------ eventi globali
function bind() {
  document.querySelectorAll('.steps button').forEach((b) => b.addEventListener('click', () => b.dataset.report ? openReport() : goStep(b.dataset.step)));
  $('#btn-report').addEventListener('click', openReport);
  $('#report-close').addEventListener('click', () => $('#decision-report').close());
  $('#report-print').addEventListener('click', () => window.print());
  $('#report-download').addEventListener('click', () => {
    if (!state.report) return;
    const blob = new Blob([standaloneReport(state.report)], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'control-room-report.html'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('#cam-all').addEventListener('click', () => { if (scene3d) { scene3d.showAll(); renderCamTools(); } });
  $('#cam-top').addEventListener('click', () => { if (scene3d) { scene3d.topView(); renderCamTools(); } });
  $('#cam-stand').addEventListener('click', () => {
    const id = state.selected || focusStandId();
    if (scene3d && id) { scene3d.frameStand(id); renderCamTools(); }
  });
  $('#model').addEventListener('pointerdown', () => setTimeout(renderCamTools, 0));
  $('#model').addEventListener('wheel', () => setTimeout(renderCamTools, 0), { passive: true });
  $('#compare-tools').addEventListener('click', (e) => {
    const step = e.target.closest('#move-prev') ? -1 : e.target.closest('#move-next') ? 1 : 0;
    if (step) {
      const ids = changedIds(); if (!ids.length) return;
      const i = Math.max(0, ids.indexOf(focusStandId()));
      state.selected = null; state.focusMove = ids[(i + step + ids.length) % ids.length];
      state.showMoves = true; updateGhosts(true); renderWorkspace(); renderSide(); renderCamTools(); state.dirty = true;
      document.getElementById(step < 0 ? 'move-prev' : 'move-next')?.focus();
      return;
    }
    if (e.target.closest('#btn-toggle-moves')) { state.showMoves = !state.showMoves; updateGhosts(state.showMoves); renderWorkspace(); renderStrip(); $('#btn-toggle-moves').focus(); }
    if (e.target.closest('#btn-move-scope')) { state.moveScope = state.moveScope === 'all' ? 'selected' : 'all'; updateGhosts(false); renderWorkspace(); $('#btn-move-scope').focus(); }
  });
  $('#btn-split').addEventListener('click', () => { state.split = !state.split; if (state.split) setViewRadio('plan'); renderWorkspace(); });
  $('#comparison-maps').addEventListener('click', e => { const st = e.target.closest('[data-report-stand]'); if (st) selectStand(st.dataset.reportStand); });
  $('#layer-switch').addEventListener('change', (e) => setLayer(e.target.value));
  $('#view-switch').addEventListener('change', (e) => setView(e.target.value));
  $('#strip').addEventListener('change', (e) => { if (e.target.name === 'cfg') setActive(e.target.value); });
  $('#strip').addEventListener('click', (e) => {
    if (e.target.closest('#btn-show-proposal')) { state.showMoves = true; setActive('consigliata'); const r = $('input[name="cfg"][value="consigliata"]'); if (r) r.focus(); }
  });
  $('#btn-play').addEventListener('click', () => {
    if (state.playing) { setPlaying(false); renderSide(); return; }
    if (state.sim.done) return;
    setPlaying(true); renderLegend();
    if (state.step !== 'simula' && !state.selected && state.step !== 'confronta') goStep('simula', { play: true });
  });
  $('#btn-reset').addEventListener('click', () => { resetSim(); refreshFloor(); renderClock(); renderLegend(); renderSide(); toast('Simulazione riportata all’inizio, con le stesse persone.'); });
  $('#scrub').addEventListener('input', (e) => { setPlaying(false); seek(Number(e.target.value)); refreshFloor(); });
  $('#scrub').addEventListener('change', () => { renderSide(); renderLegend(); });
  $('#speed').addEventListener('change', (e) => { state.speed = Number(e.target.value); });
  const cv = $('#pianta');
  cv.addEventListener('click', (e) => {
    const r = cv.getBoundingClientRect();
    const id = plan.hitTest(state.scn, activeEv().assignment, e.clientX - r.left, e.clientY - r.top);
    if (id) selectStand(id);
  });
  cv.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const ids = state.scn.stands.map((s) => s.id); const i = ids.indexOf(state.selected);
    selectStand(ids[(i + (e.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length]);
  });
  $('#btn-limits').addEventListener('click', () => $('#limits').showModal());
  $('#btn-save').addEventListener('click', () => { saveLocal(); $('#filemenu').open = false; });
  $('#btn-export').addEventListener('click', () => { exportJson(); $('#filemenu').open = false; });
  $('#file-import').addEventListener('change', async (e) => { const f = e.target.files[0]; if (!f) return; importJsonText(await f.text(), f.name); e.target.value = ''; $('#filemenu').open = false; });
  // conferma nella pagina (secondo tocco entro 5 s): funziona anche dove confirm() è bloccato
  $('#btn-demo').addEventListener('click', (e) => {
    const b = e.currentTarget;
    if (b.dataset.armed !== '1') {
      b.dataset.armed = '1'; b.textContent = 'Tocca di nuovo per ripristinare';
      toast('Ripristinare lo scenario dimostrativo? Le modifiche non salvate andranno perse. Tocca di nuovo «Ripristina» per confermare.');
      clearTimeout(b._t); b._t = setTimeout(() => { b.dataset.armed = ''; b.textContent = 'Ripristina la demo'; }, 5000);
      return;
    }
    clearTimeout(b._t); b.dataset.armed = ''; b.textContent = 'Ripristina la demo';
    $('#filemenu').open = false;
    useScenario(defaultScenario(), 'Scenario dimostrativo ripristinato. Il salvataggio nel browser resta com’era finché non premi Salva.');
  });
  document.addEventListener('click', (e) => { const m = $('#filemenu'); if (m.open && !m.contains(e.target)) m.open = false; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#filemenu').open) { $('#filemenu').open = false; $('#filemenu summary').focus(); } });
  new ResizeObserver(() => { state.dirty = true; if (scene3d) scene3d.resize(); if (campus3d && state.view === 'campus') campus3d.resize(); }).observe($('#viewport'));
  motion.onChange(() => { state.dirty = true; });
}

// Dentro un riquadro (per esempio la pagina su claude.ai) stampa e download sono bloccati dal browser:
// li sostituisco con una nota, invece di lasciare pulsanti che non fanno nulla.
function adaptToFrame() {
  let framed = false; try { framed = window.self !== window.top; } catch { framed = true; }
  if (!framed) return;
  document.documentElement.classList.add('is-framed');
  for (const id of ['report-download', 'report-print', 'btn-export']) { const el = document.getElementById(id); if (el) el.hidden = true; }
  const acts = document.querySelector('.report-actions');
  if (acts) acts.insertAdjacentHTML('afterbegin', '<p class="hint framed-note">Download e stampa sono disponibili nella versione locale del sito.</p>');
}

async function start() {
  adaptToFrame();
  $('#noise-formula').textContent = FORMULA;
  $('#ai-status').textContent = aiProvider.describe();
  const q = new URLSearchParams(location.search);
  const saved = q.get('scenario') === 'base' ? null : loadLocal();
  // esempio predefinito: un padiglione del quartiere; ?scenario=base apre la pianta semplice (usata dai test)
  let firstVisit = false;
  if (q.get('scenario') === 'base') state.scn = defaultScenario();
  else if (saved) state.scn = saved;
  else { state.scn = generateHall('6'); firstVisit = true; }
  state.campusSel = state.scn.campus ? state.scn.campus.hallId : null;
  loadBackground();
  bind();
  if (firstVisit) state.step = 'prepara';
  await computeAll({ search: false });
  setLayer('layout', false);
  intro({ standIds: state.scn.stands.map((s) => s.id), introState: state.anim.intro, onUpdate: () => { state.dirty = true; }, panels: ['#side-inner', '#strip'] });
  computeAll({ search: true, keepProposal: true });
  if (saved) toast('Ripristinato lo scenario salvato in questo browser.');
  if (firstVisit) setViewRadio('campus');
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { state.dirty = true; });
  requestAnimationFrame(frame);
}
start();
