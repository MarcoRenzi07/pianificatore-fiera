// Verifica nel browser dell'interfaccia v2 (Playwright). Copre la lista della revisione:
// avvio/pausa/reset, riproduzione a tempo reale, selezione degli stand (pianta e 3D), livelli,
// confronto equo, parametri e priorità, prezzi, configurazione personale, salvataggio,
// esportazione/importazione, sfondo, tastiera, telefono, movimento ridotto, errori in console.
// Uso: node server.mjs  poi  node tests/e2e.mjs [url] [cartella-screenshot]
// BROWSER=webkit per il motore di Safari. PLAYWRIGHT_MODULE=/percorso/playwright/index.mjs se serve.
const pw = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ENGINE = process.env.BROWSER || 'chromium';
import { mkdir, readFile } from 'node:fs/promises';

const URL_ = process.argv[2] || 'http://127.0.0.1:8765/';
const BASE = URL_ + (URL_.includes('?') ? '&' : '?') + 'scenario=base'; // pianta dimostrativa semplice, valori noti
const OUT = process.argv[3] || 'shots';
await mkdir(OUT, { recursive: true });

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); };

const launchArgs = ENGINE === 'chromium' ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {};
const browser = await pw[ENGINE].launch(launchArgs);
console.log(`Motore: ${ENGINE}`);
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(e.message));
page.on('dialog', (d) => d.accept());

const ready = () => page.waitForFunction(() => window.__fiera && window.__fiera.configs.consigliata && !window.__fiera.searching, null, { timeout: 60000 });
const S = (fn, arg) => page.evaluate(fn, arg);
const goStep = async (step) => { await page.click(`.steps button[data-step="${step}"]`); await page.waitForTimeout(150); };

await page.goto(URL_, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.goto(BASE, { waitUntil: 'networkidle' });
await ready();
await page.waitForTimeout(900);
await page.screenshot({ path: `${OUT}/01-area-di-lavoro.png` });

// --- la pianta domina l'area di lavoro
const geo = await S(() => { const v = document.getElementById('viewport').getBoundingClientRect(); return { w: v.width, h: v.height, top: v.top, bottom: v.bottom, vw: innerWidth, vh: innerHeight }; });
check('La pianta occupa almeno due terzi della larghezza su desktop', geo.w / geo.vw >= 0.66, `${Math.round((geo.w / geo.vw) * 100)}%`);
check('La pianta è tutta sopra la piega', geo.bottom <= geo.vh, `fondo a ${Math.round(geo.bottom)} px`);

// --- avvio, pausa, ripristino
await page.click('#btn-play');
await page.waitForTimeout(2000);
const t1 = await S(() => window.__fiera.sim.t);
check('Avvia fa avanzare il tempo', t1 > 0, `t=${t1}`);
// riproduzione a tempo reale: 15 s simulati al secondo, indipendente dalla frequenza dei fotogrammi
check('La velocità è in secondi simulati per secondo reale', t1 >= 20 && t1 <= 45, `${t1} s dopo 2 s a 15 s/s`);
await page.click('#btn-play');
const tp = await S(() => window.__fiera.sim.t);
await page.waitForTimeout(700);
check('Pausa ferma il tempo', tp === (await S(() => window.__fiera.sim.t)));
check('Persone visibili durante la simulazione', await S(() => { const c = window.__fiera.sim.counts(); return c.walk + c.dwell; }) > 0);
await page.screenshot({ path: `${OUT}/02-simulazione.png` });
await page.click('#btn-reset');
check('Ripristina torna a 0', await S(() => window.__fiera.sim.t) === 0);

// --- run visibile completo = valutazione senza grafica
await page.selectOption('#speed', '100');
await page.click('#btn-play');
await page.waitForFunction(() => window.__fiera.sim.done, null, { timeout: 60000 });
check('Run visibile completo uguale alla valutazione senza grafica', await S(() => {
  const s = window.__fiera.sim, ev = window.__fiera.configs.iniziale, p = s.passes();
  return window.__fiera.scn.stands.every((st, i) => p[i] === ev.perStand[st.id].passes);
}));
// cursore temporale
await page.fill('#scrub', '300'); await page.dispatchEvent('#scrub', 'input');
check('Il cursore porta la simulazione all’istante scelto', await S(() => window.__fiera.sim.t) === 300);
await page.click('#btn-reset');
await page.selectOption('#speed', '15');

// --- livelli e dissolvenza
for (const layer of ['flow', 'density', 'noise', 'price', 'layout']) {
  await page.check(`#layer-switch input[value="${layer}"]`);
  await page.waitForTimeout(550);
  await page.locator('.stage').screenshot({ path: `${OUT}/10-livello-${layer}.png` });
}
check('Il livello rumore usa i valori del modello', await S(() => !!window.__fiera.configs.iniziale._noiseImg));

// --- selezione sulla pianta e da tastiera
const box = await page.locator('#pianta').boundingBox();
const target = await S(() => {
  const f = window.__fiera, cv = document.getElementById('pianta');
  const sl = f.scn.slots.find((x) => x.id === f.configs.iniziale.assignment.s10);
  const pad = Math.max(12, Math.min(36, cv.clientWidth * 0.025));
  const s = Math.min((cv.clientWidth - pad * 2) / f.scn.hall.w, (cv.clientHeight - pad * 2) / f.scn.hall.h);
  const ox = (cv.clientWidth - f.scn.hall.w * s) / 2, oy = (cv.clientHeight - f.scn.hall.h * s) / 2;
  return { x: ox + (sl.x + sl.w / 2) * s, y: oy + (sl.y + sl.h / 2) * s };
});
await page.mouse.click(box.x + target.x, box.y + target.y);
await page.waitForTimeout(150);
check('Clic sulla pianta seleziona lo stand', await S(() => window.__fiera.selected) === 's10');
check('Si apre la scheda dello stand', (await page.textContent('.sel-card__name')) === 'Benessere e relax');
await page.focus('#pianta'); await page.keyboard.press('ArrowRight');
check('Le frecce da tastiera cambiano stand', await S(() => window.__fiera.selected) === 's11');
await page.click('#btn-back');
check('«Torna a…» chiude la scheda', await S(() => window.__fiera.selected) === null);

// --- priorità: cambiano proposta e motivazioni
await goStep('obiettivi');
await page.check('input[name="preset"][value="comfort"]');
await page.waitForTimeout(1300); await ready();
const comfort = await S(() => JSON.stringify(window.__fiera.configs.consigliata.assignment));
await goStep('confronta'); await page.waitForTimeout(300);
const comfortText = await page.textContent('.explain');
await goStep('obiettivi');
await page.check('input[name="preset"][value="flow"]');
await page.waitForTimeout(1300); await ready();
const flow = await S(() => JSON.stringify(window.__fiera.configs.consigliata.assignment));
await goStep('confronta'); await page.waitForTimeout(300);
const flowText = await page.textContent('.explain');
check('Priorità diverse portano a proposte diverse', comfort !== flow);
check('Motivazioni diverse con priorità diverse', comfortText !== flowText);
await goStep('obiettivi');
await page.check('input[name="preset"][value="balanced"]');
await page.waitForTimeout(1300); await ready();

// --- scegliere una priorità e poi simulare subito: la riproduzione non deve fermarsi
await page.check('input[name="preset"][value="safety"]');
await page.click('[data-goto="simula"]');
await page.waitForTimeout(2500);
const keep = await S(() => ({ playing: window.__fiera.playing, t: window.__fiera.sim.t }));
check('Priorità e subito «Simula la giornata»: la riproduzione continua', keep.playing && keep.t > 0, `playing=${keep.playing}, t=${keep.t}`);
await page.click('#btn-play'); await page.click('#btn-reset');
await ready();
await goStep('obiettivi');
await page.check('input[name="preset"][value="balanced"]');
await page.waitForTimeout(1300); await ready();

// --- parametro avanzato: intensità sonora
await page.click('details.more > summary');
const noiseBefore = await S(() => window.__fiera.configs.iniziale.scores.noise);
await page.fill('#p-gain', '2'); await page.dispatchEvent('#p-gain', 'change');
await page.waitForTimeout(600); await ready();
const noiseAfter = await S(() => window.__fiera.configs.iniziale.scores.noise);
check('Più intensità sonora abbassa il punteggio acustico', noiseAfter < noiseBefore, `${noiseBefore.toFixed(1)} → ${noiseAfter.toFixed(1)}`);
await page.fill('#p-gain', '1'); await page.dispatchEvent('#p-gain', 'change');
await page.waitForTimeout(600); await ready();

// --- confronto equo e animazione degli spostamenti
await goStep('confronta');
await page.waitForTimeout(200);
const lead = await page.textContent('.panel-lead');
check('Il confronto dichiara le stesse condizioni', /300 persone/.test(lead) && /seme \(42\)/.test(lead), lead.trim());
check('Si vede la disposizione consigliata', await S(() => window.__fiera.active === 'consigliata'));
check('Dicitura «tra le … varianti valutate»', /tra le \d+ varianti valutate/.test(await page.textContent('#side-inner')));
const moving = await S(() => { const f = window.__fiera; return f.anim.ghosts.length > 0 && f.moved.size === f.anim.ghosts.length; });
check('Gli stand spostati hanno origine e destinazione disegnate', moving);
await page.waitForTimeout(1400);
const settled = await S(() => { const f = window.__fiera; const ev = f.configs.consigliata;
  return f.scn.stands.every((s) => { const sl = f.scn.slots.find((x) => x.id === ev.assignment[s.id]); const r = f.anim.rects[s.id]; return Math.abs(r.x - sl.x) < 0.01 && Math.abs(r.y - sl.y) < 0.01; }); });
check('A fine animazione gli stand sono nei lotti calcolati', settled);
await page.screenshot({ path: `${OUT}/20-confronto.png` });
// --- scheda "Stand selezionato" e report finale
// sintesi del confronto: conteggi coerenti, nessuno stand favorevole scelto in automatico, penalizzati subito apribili
const sum = await S(() => { const f = window.__fiera; const t = [...document.querySelectorAll('.outcome-counts a strong')].map((x) => Number(x.textContent)); const open = [...document.querySelectorAll('details.grp[open]')].map((d) => d.id); return { t, n: f.scn.stands.length, sel: f.selected, open, sintesi: !!document.querySelector('.summary-card'), focus: [...f.moved][0], first: f.scn.stands.find((s) => f.configs.iniziale.assignment[s.id] !== f.configs.consigliata.assignment[s.id])?.id }; });
check('Il confronto si apre con la sintesi e i conteggi degli esiti', sum.sintesi && sum.t.length === 3, JSON.stringify(sum.t));
check('Nessuno stand viene selezionato in automatico; la freccia mostrata è il primo spostamento in ordine', sum.sel === null && sum.focus === sum.first, `${sum.focus} / ${sum.first}`);
check('Il gruppo dei penalizzati (o dei compromessi) è aperto subito', sum.open.some((id) => /penalizzato|compromesso/.test(id)), sum.open.join(','));
await page.click('#move-next'); await page.waitForTimeout(200);
check('‹ › scorrono gli spostamenti uno alla volta', await S(() => window.__fiera.moved.size === 1 && [...window.__fiera.moved][0]) !== sum.focus);
await page.click('#move-prev'); await page.waitForTimeout(200);
const grpRow = await S(() => { const r = document.querySelector('details.grp[open] .row'); return r ? r.dataset.select : null; });
await page.click(`details.grp[open] .row[data-select="${grpRow}"]`); await page.waitForTimeout(300);
const ba = await S(() => [...document.querySelectorAll('.before-after tbody tr td:first-child')].map((x) => x.textContent));
check('Scheda dello stand: tabella prima/dopo con unità e variazione del prezzo', ba.some((x) => /persone/.test(x)) && ba.some((x) => /indice/.test(x)) && ba.some((x) => /m²/.test(x)) && /Prezzo proposto:/.test(await page.textContent('#side-inner')), ba.slice(0, 4).join(' | '));
const card = await S(() => { const c = document.querySelector('.sel-card'); return c ? { chips: [...c.querySelectorAll('.slot-chip')].map((x) => x.textContent.trim()), why: c.querySelectorAll('.sel-why__row').length, report: !!c.querySelector('[data-report]') } : null; });
check('Scheda «Stand selezionato» con posizione, motivo, compromesso e report', card && card.chips.length >= 1 && card.why >= 2 && card.report, JSON.stringify(card));
await page.click('#btn-back');
await page.click('#btn-report');
await page.waitForTimeout(400);
const rep = await S(() => ({ open: document.getElementById('decision-report').open, text: document.getElementById('report-content').textContent }));
check('Il report si apre con sintesi, mappe, effetti sugli espositori e prezzi', rep.open && /In sintesi/.test(rep.text) && rep.text.indexOf('In sintesi') < rep.text.indexOf('Prima e dopo') && rep.text.indexOf('Prima e dopo') < rep.text.indexOf('Benefici e compromessi') && /Gli effetti sugli espositori/.test(rep.text) && /valore indicativo degli spazi/.test(rep.text) && /condizioni e limiti/i.test(rep.text));
check('Il report non attribuisce cause non verificate', /non è stato isolato/.test(rep.text) && /nessun modello AI collegato/i.test(rep.text));
const [rdl] = await Promise.all([page.waitForEvent('download'), page.click('#report-download')]);
const rfile = `${OUT}/report-scaricato.html`; await rdl.saveAs(rfile);
const rhtml = await readFile(rfile, 'utf8');
check('Il report scaricato è HTML autosufficiente senza script', /^<!doctype html>/i.test(rhtml) && rhtml.includes('report-document') && !/<script/i.test(rhtml) && !/<link /i.test(rhtml));
await page.emulateMedia({ media: 'print' });
const pr = await S(() => ({ bar: getComputedStyle(document.querySelector('.bar')).display, work: getComputedStyle(document.querySelector('.work')).display, bg: getComputedStyle(document.querySelector('.report-document')).backgroundColor }));
check('In stampa resta solo il report, su fondo chiaro', pr.bar === 'none' && pr.work === 'none' && /255, 255, 255|247, 249, 250/.test(pr.bg), JSON.stringify(pr));
await page.emulateMedia({ media: 'screen' });
await page.click('#report-close');
// la selezione usa i lotti veri anche durante l'animazione
await page.evaluate(() => document.getElementById('btn-replay').click());
await page.waitForTimeout(150);
const midHit = await S(() => { const f = window.__fiera; const id = [...f.moved][0]; const sl = f.scn.slots.find((x) => x.id === f.configs.consigliata.assignment[id]); return { id, sl }; });
const b2 = await page.locator('#pianta').boundingBox();
const tgt2 = await S((sl) => { const f = window.__fiera, cv = document.getElementById('pianta');
  const pad = Math.max(12, Math.min(36, cv.clientWidth * 0.025)); const s = Math.min((cv.clientWidth - pad * 2) / f.scn.hall.w, (cv.clientHeight - pad * 2) / f.scn.hall.h);
  const ox = (cv.clientWidth - f.scn.hall.w * s) / 2, oy = (cv.clientHeight - f.scn.hall.h * s) / 2; return { x: ox + (sl.x + sl.w / 2) * s, y: oy + (sl.y + sl.h / 2) * s }; }, midHit.sl);
await page.mouse.click(b2.x + tgt2.x, b2.y + tgt2.y);
check('Durante l’animazione il clic seleziona in base al lotto vero', await S(() => window.__fiera.selected) === midHit.id, midHit.id);
await page.waitForTimeout(1200);

// --- configurazione personale
await S(() => { window.__fiera.selected = null; });
await goStep('stand');
await page.click('.row[data-select="s1"]');
await page.click('details.more > summary >> nth=-1');
await page.selectOption('#move-slot', 'A6');
await page.waitForTimeout(300);
check('Spostare uno stand crea la disposizione personale', await S(() => window.__fiera.active === 'personale' && window.__fiera.configs.personale.assignment.s1 === 'A6'));
check('La personale compare nella barra di confronto', await page.isVisible('input[name="cfg"][value="personale"]'));
await page.waitForTimeout(1000);

// --- prezzi
await page.click('#btn-back');
await goStep('stand');
const before = await page.textContent('#price-total');
await page.fill('#p-rate2', '200'); await page.dispatchEvent('#p-rate2', 'change');
const after = await page.textContent('#price-total');
check('La tariffa base cambia i prezzi', before !== after, `${before} → ${after}`);
await page.click('.row[data-select="s2"]');
await page.fill('#price-override', '9999'); await page.dispatchEvent('#price-override', 'change');
check('Il prezzo deciso dall’organizzatore sostituisce la proposta', (await page.textContent('#price-final')).replace(/\D/g, '') === '9999');
check('I fattori del prezzo sono elencati', (await page.locator('.factors tbody tr').count()) >= 6);
await page.click('#price-reset');
check('«Usa la proposta» toglie la sostituzione', await S(() => !('s2' in window.__fiera.scn.pricing.overrides)));
await page.fill('#price-override', '7000'); await page.dispatchEvent('#price-override', 'change');

// --- esportazione / importazione
await page.click('#filemenu summary');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export')]);
const file = `${OUT}/scenario-esportato.json`; await dl.saveAs(file);
const exported = JSON.parse(await readFile(file, 'utf8'));
check('Il JSON esportato contiene personale e prezzi', exported.layouts.personale?.s1 === 'A6' && exported.pricing.overrides.s2 === 7000 && exported.pricing.baseRate === 200);
const snap = await S(() => JSON.stringify({ i: window.__fiera.configs.iniziale.scores, p: window.__fiera.configs.personale.scores }));
await page.click('#filemenu summary'); await page.click('#btn-demo'); await page.click('#btn-demo');
await ready();
check('Ripristina la demo azzera lo scenario', await S(() => window.__fiera.scn.pricing.baseRate === 120 && !window.__fiera.scn.layouts.personale));
await page.setInputFiles('#file-import', file);
await page.waitForTimeout(300); await ready();
check('Importazione: stessi risultati dopo il giro completo', snap === await S(() => JSON.stringify({ i: window.__fiera.configs.iniziale.scores, p: window.__fiera.configs.personale && window.__fiera.configs.personale.scores })));
await page.setInputFiles('#file-import', { name: 'rotto.json', mimeType: 'application/json', buffer: Buffer.from('{"schema":"x"}') });
await page.waitForTimeout(200);
check('Un file non valido viene rifiutato con un messaggio', /Importazione non riuscita/.test(await page.textContent('#toast')));

// --- salvataggio nel browser
await page.click('#filemenu summary'); await page.click('#btn-save');
await page.goto(URL_, { waitUntil: 'networkidle' }); await ready();
check('Il salvataggio sopravvive al ricaricamento', await S(() => window.__fiera.scn.pricing.baseRate === 200 && window.__fiera.scn.layouts.personale?.s1 === 'A6'));
await page.evaluate(() => localStorage.clear());

// --- sfondo della piantina
await goStep('prepara');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP4z8Dwn4GBgYGJAQoAAB0hAgGDLWsBAAAAAElFTkSuQmCC', 'base64');
await page.setInputFiles('#bg-file', { name: 'piantina.png', mimeType: 'image/png', buffer: png });
await page.waitForTimeout(300);
check('Sfondo caricato con allineamento manuale', await page.isVisible('#bg-x'));
await page.click('#bg-remove');

// --- limiti a portata di mano
await page.click('#btn-limits');
check('Il pannello «Dati e limiti» si apre', await page.isVisible('#limits'));
check('Il rumore è dichiarato come indice relativo', /non decibel/.test(await page.textContent('#limits')));
await page.click('#limits button[type="submit"]');

// --- modellino 3D
await page.check('#view-switch input[value="model"]');
await page.waitForTimeout(1900);
const has3d = await S(() => !!document.getElementById('modellino'));
check('Il modellino 3D si apre', has3d);
if (has3d) {
  await page.screenshot({ path: `${OUT}/30-modellino.png` });
  const proj = await S(() => window.__scene3dProject ? window.__scene3dProject('s3') : null);
  if (proj) {
    const mb = await page.locator('#modellino').boundingBox();
    await page.mouse.click(mb.x + proj.x, mb.y + proj.y);
    await page.waitForTimeout(200);
    check('Clic nel modellino seleziona lo stand giusto', await S(() => window.__fiera.selected) === 's3', 's3');
  } else check('Clic nel modellino seleziona lo stand giusto', false, 'proiezione non disponibile');
  const carpets = {}; let flowLegend = '';
  const fit = await S(() => window.__scene3dView());
  check('Mostra tutto: tutto il padiglione nel riquadro e spazio usato bene', fit.inside === fit.total && Math.max(fit.fillX, fit.fillY) > 0.8, JSON.stringify(fit));
  await page.click('#cam-top'); await page.waitForTimeout(900);
  const top = await S(() => window.__scene3dView());
  check('Vista dall’alto: camera sopra il padiglione, tutto visibile', top.mode === 'top' && top.inside === top.total, JSON.stringify(top));
  await page.click('#cam-stand'); await page.waitForTimeout(900);
  check('Inquadra lo stand: la camera si avvicina allo stand', await S(() => window.__scene3dView().mode === 'stand'));
  const camBefore = await S(() => window.__scene3dView().cam.join(','));
  await page.fill('#scrub', '200'); await page.dispatchEvent('#scrub', 'input'); await page.waitForTimeout(300);
  check('La camera non si sposta da sola durante la simulazione', camBefore === await S(() => window.__scene3dView().cam.join(',')));
  await page.click('#cam-all'); await page.waitForTimeout(900);
  for (const layer of ['flow', 'density', 'noise', 'price', 'layout']) {
    await page.check(`#layer-switch input[value="${layer}"]`); await page.waitForTimeout(600);
    carpets[layer] = await S(() => window.__fiera.scn.stands.map((s) => window.__scene3dCarpet(s.id)));
    if (layer === 'flow') flowLegend = await page.textContent('#legend');
    await page.locator('.stage').screenshot({ path: `${OUT}/31-modellino-${layer}.png` });
  }
  // con i prezzi i tappeti cambiano colore e stand con prezzo al m² diverso hanno colori diversi
  check('Nel modellino il livello prezzi ricolora gli stand', carpets.price.every((c, i) => c !== carpets.layout[i]) && new Set(carpets.price).size > 3, `${new Set(carpets.price).size} colori diversi`);
  check('Nel modellino il livello flussi dice che le frecce sono nella pianta', /frecce .*nella pianta/.test(flowLegend), flowLegend.trim().slice(0, 90));
  await page.click('#btn-home');
  await page.waitForFunction(() => window.__fiera.view === 'plan', null, { timeout: 10000 }).catch(() => {});
  check('«Torna alla pianta» riporta la vista dall’alto', await S(() => window.__fiera.view === 'plan' && document.getElementById('model').hidden));
}

// --- tastiera
await page.goto(BASE, { waitUntil: 'networkidle' }); await ready();
await page.keyboard.press(ENGINE === 'webkit' ? 'Alt+Tab' : 'Tab');
check('Il primo Tab porta a «Vai alla pianta»', await S(() => document.activeElement.classList.contains('skip')));

// --- movimento ridotto: tutto arriva subito
const rm = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
const rp = await rm.newPage();
await rp.goto(BASE, { waitUntil: 'networkidle' });
await rp.waitForFunction(() => window.__fiera && window.__fiera.configs.consigliata && !window.__fiera.searching, null, { timeout: 60000 });
await rp.click('#btn-show-proposal');
const instant = await rp.evaluate(() => { const f = window.__fiera; const ev = f.configs.consigliata;
  return f.scn.stands.every((s) => { const sl = f.scn.slots.find((x) => x.id === ev.assignment[s.id]); const r = f.anim.rects[s.id]; return r.x === sl.x && r.y === sl.y; }); });
check('Con «riduci movimento» gli stand arrivano subito', instant);
await rm.close();

// --- quartiere fieristico di esempio (prima visita, senza salvataggi)
const qc = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const qp = await qc.newPage();
qp.on('pageerror', (e) => errors.push(e.message)); qp.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await qp.goto(URL_, { waitUntil: 'networkidle' });
await qp.waitForTimeout(1500);
const q0 = await qp.evaluate(() => ({ view: window.__fiera.view, step: window.__fiera.step, name: window.__fiera.scn.name }));
check('Alla prima visita si apre il quartiere al passo Prepara', q0.view === 'campus' && q0.step === 'prepara', JSON.stringify(q0));
check('L’esempio predefinito è un padiglione del quartiere', /^Padiglione /.test(q0.name), q0.name);
check('Il pannello dichiara che la pianta del quartiere è approssimata', /approssimate e non ufficiali/.test(await qp.textContent('#side-inner')));
await qp.screenshot({ path: `${OUT}/50-quartiere.png` });
const hp = await qp.evaluate(() => window.__campusProject && window.__campusProject('12'));
if (hp) {
  const qb = await qp.locator('#quartiere').boundingBox();
  await qp.mouse.click(qb.x + hp.x, qb.y + hp.y); await qp.waitForTimeout(300);
  check('Clic su un padiglione nel modellino lo seleziona', await qp.evaluate(() => window.__fiera.campusSel) === '12');
} else check('Clic su un padiglione nel modellino lo seleziona', false, 'proiezione non disponibile');
await qp.click('[data-hall="4"]');
check('L’elenco dei padiglioni seleziona da tastiera o senza 3D', await qp.evaluate(() => window.__fiera.campusSel) === '4');
await qp.click('[data-open-hall="4"]');
await qp.waitForFunction(() => window.__fiera.scn.name === 'Padiglione 4' && window.__fiera.configs.consigliata && !window.__fiera.searching, null, { timeout: 60000 });
const q1 = await qp.evaluate(() => ({ view: window.__fiera.view, w: window.__fiera.scn.hall.w, h: window.__fiera.scn.hall.h, n: window.__fiera.scn.stands.length, free: window.__fiera.scn.slots.length - window.__fiera.scn.stands.length, unreach: window.__fiera.configs.iniziale.raw.unreachable }));
check('Aprire un padiglione genera stand e lotti liberi e lo mostra nel modellino 3D', q1.view === 'model' && q1.n >= 8 && q1.free > 0 && q1.unreach === 0, JSON.stringify(q1));
await qp.click('#btn-play'); await qp.waitForTimeout(1500);
check('Nel padiglione generato la simulazione si avvia', await qp.evaluate(() => window.__fiera.sim.t > 0));
await qp.click('#btn-play');
await qp.screenshot({ path: `${OUT}/51-padiglione-4.png` });
await qp.click('.steps button[data-step="confronta"]'); await qp.waitForTimeout(400);
check('Nel padiglione generato il confronto mostra la proposta', await qp.evaluate(() => window.__fiera.active === 'consigliata') && /varianti valutate/.test(await qp.textContent('#side-inner')));
await qp.setViewportSize({ width: 390, height: 844 });
await qp.click('.steps button[data-step="prepara"]'); await qp.waitForTimeout(900);
const qov = await qp.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
check('Quartiere su telefono senza scorrimento orizzontale', qov[0] <= qov[1], qov.join(' vs '));
await qp.screenshot({ path: `${OUT}/52-quartiere-390.png` });
await qc.close();

// --- telefono: il pannello operativo viene prima della mappa in Obiettivi, la mappa prima in Simula
{
  const pc = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: ENGINE !== 'firefox', hasTouch: true });
  const pp = await pc.newPage();
  await pp.goto(BASE, { waitUntil: 'networkidle' });
  await pp.waitForFunction(() => window.__fiera && window.__fiera.configs.consigliata && !window.__fiera.searching, null, { timeout: 60000 });
  await pp.click('.steps button[data-step="obiettivi"]'); await pp.waitForTimeout(900);
  const vis = await pp.evaluate(() => { const r = document.querySelector('input[name="preset"]').closest('label').getBoundingClientRect(); return { top: Math.round(r.top), h: innerHeight }; });
  check('Telefono, Obiettivi: le priorità sono visibili senza cercarle', vis.top > 0 && vis.top < vis.h, JSON.stringify(vis));
  await pp.click('.steps button[data-step="simula"]'); await pp.waitForTimeout(900);
  const ord = await pp.evaluate(() => document.querySelector('.stage').getBoundingClientRect().top < document.querySelector('.side').getBoundingClientRect().top);
  check('Telefono, Simula: prima la mappa e i comandi', ord);
  for (const st of ['confronta', 'stand']) { await pp.click(`.steps button[data-step="${st}"]`); await pp.waitForTimeout(500); }
  await pp.setViewportSize({ width: 320, height: 640 }); await pp.click('.steps button[data-step="confronta"]'); await pp.waitForTimeout(600);
  const w320 = await pp.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  check('Telefono a 320 px, Confronta: nessuno scorrimento orizzontale', w320[0] <= 320 && w320[1] <= 320, w320.join(' vs '));
  await pc.close();
}

// --- telefono e schermi intermedi
for (const [w, h] of [[390, 844], [320, 640], [768, 1024], [1024, 768], [1100, 700], [1280, 720], [1440, 900]]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(350);
  const ov = await S(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
  check(`Nessuno scorrimento orizzontale a ${w}px`, ov.sw <= ov.iw, `${ov.sw} vs ${ov.iw}`);
  const small = await S(() => [...document.querySelectorAll('button, .btn, select, input[type=number], .seg span, .strip__cfg span')].filter((el) => {
    const r = el.getBoundingClientRect(); const st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && r.height < 32 && st.visibility !== 'hidden' && !el.closest('dialog:not([open])') && !el.closest('.filemenu:not([open]) .filemenu__list');
  }).map((el) => el.id || el.textContent.trim().slice(0, 20)));
  check(`Controlli abbastanza alti a ${w}px`, small.length === 0, small.join(', '));
  await page.screenshot({ path: `${OUT}/40-${w}.png` });
}

check('Nessun errore in console', errors.length === 0, errors.join(' | '));
await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} verifiche superate`);
process.exit(failed.length ? 1 : 0);
