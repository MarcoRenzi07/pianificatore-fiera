// Il report conserva un'istantanea dei risultati. Nessun ricalcolo o chiamata AI.
import { priceStand, formatEuro } from '../core/pricing.js';
import { OBJECTIVES, totalScore } from '../core/evaluate.js';

export const escapeHTML = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = (v, d = 0) => Number(v).toLocaleString('it-IT', { maximumFractionDigits: d, minimumFractionDigits: d });
const signed = (v, d = 0) => `${Math.abs(v) < 0.5 * 10 ** -d ? '' : v > 0 ? '+' : '−'}${n(Math.abs(v), d)}`;

export function describeChange(scn, before, after, stand) {
  const a = before.perStand[stand.id], b = after.perStand[stand.id];
  const benefits = [], drawbacks = [];
  const passageThreshold = Math.max(1, before.raw.agents * 0.02);
  const add = (delta, threshold, positive, negative) => {
    if (delta >= threshold) benefits.push(positive);
    else if (delta <= -threshold) drawbacks.push(negative);
  };
  add(b.passes - a.passes, passageThreshold, 'Più persone passano davanti allo stand', 'Meno persone passano davanti allo stand');
  add(a.conflict - b.conflict, 3, 'Meno disturbo acustico per questa attività', 'Più disturbo acustico per questa attività');
  add(b.visibility - a.visibility, 5, 'Maggiore visibilità', 'Minore visibilità');
  add(a.zoneCongestion - b.zoneCongestion, 0.03, 'Meno tempo in condizioni di affollamento', 'Più tempo in condizioni di affollamento');
  if (!b.fits) drawbacks.push('Superficie inferiore al minimo richiesto');
  const category = drawbacks.length ? (benefits.length ? 'compromesso' : 'penalizzato') : benefits.length ? 'migliorato' : 'stabile';
  return { category, benefits, drawbacks, moved: a.slot !== b.slot };
}

export function buildReportSnapshot(scn, before, after, { evaluated = 0, label = 'Consigliata', now = new Date() } = {}) {
  const weights = { ...scn.params.weights };
  const weightSum = Object.keys(OBJECTIVES).reduce((s, k) => s + Math.max(0, weights[k] || 0), 0);
  const metrics = Object.entries(OBJECTIVES).map(([key, o]) => ({
    key, label: o.label, before: before.scores[key], after: after.scores[key],
    delta: after.scores[key] - before.scores[key],
    weight: weightSum ? Math.max(0, weights[key] || 0) / weightSum : 0,
    contribution: weightSum ? (after.scores[key] - before.scores[key]) * Math.max(0, weights[key] || 0) / weightSum : 0,
  }));
  const rows = scn.stands.map(st => {
    const a = before.perStand[st.id], b = after.perStand[st.id];
    const pa = priceStand(scn, before, st.id), pb = priceStand(scn, after, st.id);
    const source = b.dominant && scn.stands.find(s => s.id === b.dominant.id);
    return {
      id: st.id, name: st.name, ...describeChange(scn, before, after, st),
      before: { slot: a.slot, area: a.area, passes: a.passes, visits: a.visits, exposure: a.exposure, conflict: a.conflict, visibility: a.visibility, congestion: a.zoneCongestion },
      after: { slot: b.slot, area: b.area, passes: b.passes, visits: b.visits, exposure: b.exposure, conflict: b.conflict, visibility: b.visibility, congestion: b.zoneCongestion },
      source: source?.name || null, sensitivity: st.sensitivity,
      price: { before: pa.proposal, after: pb.proposal, finalBefore: pa.final, finalAfter: pb.final, override: pb.override, rate: pb.rate, factorsBefore: pa.factors, factorsAfter: pb.factors, areaEffect: (b.area - a.area) * pb.rate },
    };
  });
  const counts = Object.fromEntries(['migliorato', 'compromesso', 'penalizzato', 'stabile'].map(k => [k, rows.filter(r => r.category === k).length]));
  return JSON.parse(JSON.stringify({
    version: 1, generatedAt: now.toISOString(), scenario: scn.name, synthetic: scn.synthetic !== false,
    hall: scn.hall, slots: scn.slots, doors: scn.doors, obstacles: scn.obstacles, corridors: scn.corridors,
    beforeAssignment: before.assignment, afterAssignment: after.assignment, label,
    params: scn.params, weights, evaluated, metrics, rows, counts,
    beforeTotal: totalScore(before.scores, weights), afterTotal: totalScore(after.scores, weights),
    moved: rows.filter(r => r.moved).length,
    economics: { before: rows.reduce((s, r) => s + r.price.before, 0), after: rows.reduce((s, r) => s + r.price.after, 0), final: rows.reduce((s, r) => s + r.price.finalAfter, 0) },
    congestion: { before: before.raw.congestedFraction, after: after.raw.congestedFraction },
  }));
}

export function reportMap(snapshot, which) {
  const { hall, slots, doors, obstacles } = snapshot;
  const asg = which === 'before' ? snapshot.beforeAssignment : snapshot.afterAssignment;
  const slotById = Object.fromEntries(slots.map(s => [s.id, s]));
  const pad = 4, font = Math.max(hall.w / 30, 1.4);
  const rect = (r, attrs) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" ${attrs}/>`;
  const content = snapshot.rows.map(r => {
    const sl = slotById[asg[r.id]];
    const change = r.moved ? 'changed' : '';
    const lines = `<text x="${sl.x + sl.w / 2}" y="${sl.y + sl.h / 2}" font-size="${font}" text-anchor="middle" dominant-baseline="middle">${escapeHTML(sl.id)}</text>`;
    return `<g data-report-stand="${escapeHTML(r.id)}"><title>${escapeHTML(r.name)} — ${escapeHTML(sl.id)}</title>${rect(sl, `class="booth ${change}"`)}${lines}</g>`;
  }).join('');
  return `<svg viewBox="${-pad} ${-pad} ${hall.w + pad * 2} ${hall.h + pad * 2}" role="img" aria-label="${which === 'before' ? 'Disposizione iniziale' : 'Disposizione ' + escapeHTML(snapshot.label)}: i lotti degli stand spostati sono evidenziati">
    ${rect({ x: 0, y: 0, w: hall.w, h: hall.h }, 'class="boundary"')}
    ${(snapshot.corridors || []).map(c => rect(c, 'class="aisle"')).join('')}
    ${slots.filter(s => !Object.values(asg).includes(s.id)).map(s => rect(s, 'class="empty"')).join('')}
    ${(obstacles || []).map(o => `<g><title>${escapeHTML(o.name)}</title>${rect(o, 'class="obstacle"')}</g>`).join('')}
    ${content}${doors.map(d => `<g><title>${escapeHTML(d.name)}</title>${rect(d, 'class="door"')}</g>`).join('')}
  </svg>`;
}

export const REPORT_CSS = `
.report-document{--rf-bg:#F7F9FA;--rf-ink:#0D1722;--rf-muted:#4A5866;--rf-line:#D5DEE5;--rf-accent:#0E7C68;--rf-mint:#83EBD3;--rf-warn:#A4481F;background:var(--rf-bg);color:var(--rf-ink);font:15px/1.55 Barlow,"Helvetica Neue",Arial,sans-serif;padding:32px 40px;max-width:1300px;margin:auto}
.report-document *{box-sizing:border-box}.report-document h1,.report-document h2,.report-document h3,.report-document p{margin:0}.report-document h1{font:600 clamp(26px,2.8vw,38px)/1.15 Barlow,"Helvetica Neue",Arial,sans-serif;letter-spacing:-.01em;margin:10px 0 14px}.report-document h2{font:600 23px/1.25 Barlow,"Helvetica Neue",Arial,sans-serif;margin:28px 0 12px;padding-top:6px;border-top:3px solid var(--rf-mint);display:inline-block}.report-document h3{font:600 16px/1.4 Barlow,"Helvetica Neue",Arial,sans-serif;margin:14px 0 8px}.report-document .report-kicker{font-size:12px;color:var(--rf-muted);letter-spacing:.02em}.report-document .report-lead{max-width:75ch;color:var(--rf-muted)}
.report-document .report-summary{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;padding:4px 0;margin:22px 0}.report-document .report-summary>div{background:#fff;border:1px solid var(--rf-line);border-radius:10px;padding:14px 16px}.report-document .report-summary strong{display:block;font:600 30px/1.15 Barlow,"Helvetica Neue",Arial,sans-serif;font-variant-numeric:tabular-nums}.report-document .report-summary span{font-size:13px;color:var(--rf-muted)}
.report-document .report-map-pair{display:grid;grid-template-columns:1fr 1fr;gap:24px}.report-document .report-map-pair figure{margin:0;min-width:0}.report-document figcaption{display:flex;justify-content:space-between;font-size:14px;margin:0 0 10px}.report-document svg{width:100%;height:auto;display:block}.report-document svg .boundary{fill:#fff;stroke:#0D1722;stroke-width:.5}.report-document svg .aisle{fill:#EEF3F6}.report-document svg .booth{fill:#fff;stroke:#8496A6;stroke-width:.25}.report-document svg .changed{fill:#CFF6EC;stroke:#0E7C68;stroke-width:.5}.report-document svg .empty{fill:none;stroke:#B5C3CF;stroke-dasharray:1 1;stroke-width:.2}.report-document svg .obstacle{fill:#5D6B78}.report-document svg .door{fill:#0E7C68}.report-document svg text{fill:#0D1722;font-family:Barlow,Arial,sans-serif}
.report-document .report-table-wrap{overflow:auto}.report-document table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}.report-document th,.report-document td{text-align:left;padding:10px 9px;border-bottom:1px solid var(--rf-line);vertical-align:top}.report-document th{font-weight:600;background:#E8EEF2}.report-document td small{display:block;color:var(--rf-muted)}.report-document .report-good{color:var(--rf-accent)}.report-document .report-caution{color:var(--rf-warn)}.report-document .report-note{font-size:12px;color:var(--rf-muted);margin:12px 0}.report-document .report-notice{padding:14px 18px;background:#FFF4EC;border:1px solid #F2C9B3;border-left:4px solid var(--rf-warn);border-radius:8px;margin:16px 0}.report-document .report-change{border-top:1px solid var(--rf-line);padding:15px 0;break-inside:avoid}.report-document .report-change-head{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.report-document .report-change-head h3{margin:0}.report-document .report-tag{font-size:12px;color:var(--rf-muted)}.report-document .report-details{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:12px}.report-document ul{list-style:disc;padding-left:18px;margin:5px 0}.report-document li{margin:4px 0}.report-document .report-bullets{list-style:none;padding:0;margin:0;display:grid;gap:6px}.report-document .report-bullets li{margin:0;padding-left:14px;border-left:3px solid var(--rf-mint)}.report-document .report-facts{display:flex;gap:12px 22px;flex-wrap:wrap;font-size:12px;color:var(--rf-muted);padding-top:15px;border-top:1px solid var(--rf-line);margin-top:24px}
@media(max-width:650px){.report-document{padding:22px 16px}.report-document .report-map-pair,.report-document .report-details{grid-template-columns:1fr}.report-document .report-summary{grid-template-columns:1fr 1fr}.report-document table{min-width:570px}}
@media print{.report-document{font-size:10pt;padding:0;max-width:none;background:white;color:#0D1722}.report-document h1{font-size:22pt}.report-document h2{font-size:15pt;break-after:avoid}.report-document h3{break-after:avoid}.report-document .report-map-pair{grid-template-columns:1fr 1fr;break-inside:avoid}.report-document .report-summary{grid-template-columns:repeat(4,1fr);break-inside:avoid}.report-document .report-table-wrap{overflow:visible}.report-document table{min-width:0;font-size:8pt}.report-document tr{break-inside:avoid}.report-document thead{display:table-header-group}.report-document .report-details{grid-template-columns:1fr 1fr}.report-document *{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;

export function reportBody(s) {
  const delta = s.afterTotal - s.beforeTotal;
  const changes = s.rows.filter(r => r.moved || r.category !== 'stabile');
  const significant = s.rows.filter(r => r.category === 'penalizzato' || r.category === 'compromesso');
  const labels = { migliorato: 'Migliorato', compromesso: 'Con compromessi', penalizzato: 'Penalizzato', stabile: 'Sostanzialmente stabile' };
  const money = formatEuro;
  const rowValues = r => `<tr><td><strong>${escapeHTML(r.name)}</strong><small>${escapeHTML(r.before.slot)} → ${escapeHTML(r.after.slot)}${!r.moved ? ' · posizione invariata' : ''}</small></td><td>${r.before.passes} → ${r.after.passes}<small>${signed(r.after.passes - r.before.passes)} persone</small></td><td>${n(r.before.exposure)} → ${n(r.after.exposure)}<small>${signed(r.after.exposure - r.before.exposure)} punti di indice</small></td><td>${n(r.before.visibility)} → ${n(r.after.visibility)}<small>${signed(r.after.visibility - r.before.visibility)} punti</small></td><td>${n(r.before.congestion * 100, 1)}% → ${n(r.after.congestion * 100, 1)}%<small>${signed((r.after.congestion - r.before.congestion) * 100, 1)} punti percentuali</small></td><td class="${r.drawbacks.length ? 'report-caution' : 'report-good'}">${labels[r.category]}</td></tr>`;
  return `<style>${REPORT_CSS}</style><article class="report-document">
    <p class="report-kicker">Control Room · Report della disposizione · ${escapeHTML(new Date(s.generatedAt).toLocaleString('it-IT'))}</p>
    <h1>${escapeHTML(s.scenario)}: disposizione ${escapeHTML(s.label.toLowerCase())} rispetto all’iniziale</h1>
    <p class="report-lead">${escapeHTML(s.scenario)}. Confronto tra disposizione iniziale e ${escapeHTML(s.label.toLowerCase())}, con le stesse ${s.params.agents} persone e gli stessi obiettivi. ${s.synthetic ? 'Dati dimostrativi, non misure reali.' : 'Scenario importato: origine e qualità dei dati da verificare.'}</p>
    <div class="report-summary"><div><strong>${signed(delta, 1)}</strong><span>punti complessivi</span></div><div><strong>${s.moved}</strong><span>stand spostati su ${s.rows.length}</span></div><div><strong>${s.counts.migliorato}</strong><span>stand migliorati</span></div><div><strong>${significant.length}</strong><span>stand con svantaggi da esaminare</span></div></div>
    <h2>In sintesi</h2>
    <ul class="report-bullets">
      <li><strong>Nel complesso:</strong> ${signed(delta, 1)} punti con le priorità scelte (${n(s.beforeTotal, 1)} → ${n(s.afterTotal, 1)}).</li>
      <li><strong>Migliora:</strong> ${s.metrics.filter((m) => m.delta >= 1).sort((a, b) => b.delta - a.delta).map((m) => `${escapeHTML(m.label.toLowerCase())} ${signed(m.delta)}`).join(', ') || 'nessun obiettivo oltre 1 punto'}.</li>
      <li><strong>Peggiora:</strong> ${s.metrics.filter((m) => m.delta <= -1).sort((a, b) => a.delta - b.delta).map((m) => `${escapeHTML(m.label.toLowerCase())} ${signed(m.delta)}`).join(', ') || 'nessun obiettivo oltre 1 punto'}.</li>
      <li><strong>Espositori:</strong> ${s.counts.migliorato} migliorati, ${s.counts.compromesso} con compromessi, ${s.counts.penalizzato} penalizzati, ${s.counts.stabile} stabili; ${s.moved} spostati su ${s.rows.length}.</li>
      <li><strong>Valore indicativo degli spazi:</strong> ${money(s.economics.before)} → ${money(s.economics.after)}.</li>
    </ul>
    <h2>Prima e dopo</h2><div class="report-map-pair"><figure><figcaption><strong>Iniziale</strong><span>${n(s.beforeTotal, 1)} punti</span></figcaption>${reportMap(s, 'before')}</figure><figure><figcaption><strong>${escapeHTML(s.label)}</strong><span>${n(s.afterTotal, 1)} punti</span></figcaption>${reportMap(s, 'after')}</figure></div>
    <p class="report-note">Stessa scala e orientamento. Evidenziati: lotti degli stand spostati, anche nella posizione di partenza. Le porte sono i segmenti colorati sul perimetro. Geometria dello scenario, non una planimetria certificata.</p>
    <h2>Benefici e compromessi complessivi</h2><div class="report-table-wrap"><table><thead><tr><th>Obiettivo</th><th>Iniziale</th><th>${escapeHTML(s.label)}</th><th>Variazione</th><th>Peso</th><th>Contributo al totale</th></tr></thead><tbody>${s.metrics.map(m => `<tr><td>${escapeHTML(m.label)}</td><td>${n(m.before, 1)}</td><td>${n(m.after, 1)}</td><td>${signed(m.delta, 1)} punti</td><td>${n(m.weight * 100)}%</td><td>${signed(m.contribution, 2)} punti</td></tr>`).join('')}</tbody></table></div>
    <p class="report-note">Il totale è la media pesata dei quattro punteggi 0–100: la somma dei contributi spiega la differenza complessiva (salvo arrotondamenti). Più alto è meglio. I punteggi non sono percentuali di miglioramento fisico.</p>
    <p>Tempo di cammino in affollamento: <strong>${n(s.congestion.before * 100, 1)}% → ${n(s.congestion.after * 100, 1)}%</strong> (${signed((s.congestion.after - s.congestion.before) * 100, 1)} punti percentuali).</p>
    ${significant.length ? `<div class="report-notice"><strong>Una proposta migliore nel complesso può penalizzare alcuni stand.</strong><p>${s.counts.penalizzato} stand hanno solo peggioramenti rilevanti; ${s.counts.compromesso} combinano benefici e svantaggi. Valutali prima di adottare la disposizione.</p></div>` : '<p class="report-note">Nessun peggioramento individuale oltre le soglie dichiarate, nelle condizioni di questo confronto.</p>'}
    <h2>Gli effetti sugli espositori</h2><div class="report-table-wrap"><table><thead><tr><th>Stand e posizione</th><th>Passaggi</th><th>Rumore relativo</th><th>Visibilità</th><th>Tempo in folla</th><th>Valutazione</th></tr></thead><tbody>${s.rows.slice().sort((a,b) => (b.drawbacks.length > 0) - (a.drawbacks.length > 0)).map(rowValues).join('')}</tbody></table></div>
    <p class="report-note">Classificazione descrittiva: variazioni rilevanti da 2% del campione nei passaggi (almeno 1 persona), 3 punti di disturbo acustico ponderato per sensibilità, 5 punti di visibilità o 3 punti percentuali di congestione. “Stabile” significa entro queste soglie, non identico. La superficie sotto il minimo richiesto è sempre uno svantaggio. La tabella rumore mostra l’esposizione non ponderata.</p>
    <h2>Motivi e compromessi, stand per stand</h2><p class="report-note">In ordine: penalizzati, con compromessi, migliorati, poi gli altri spostati.</p>${changes.slice().sort((a, b) => ['penalizzato', 'compromesso', 'migliorato', 'stabile'].indexOf(a.category) - ['penalizzato', 'compromesso', 'migliorato', 'stabile'].indexOf(b.category)).map(r => `<section class="report-change"><div class="report-change-head"><h3>${escapeHTML(r.name)}</h3><span class="report-tag">${escapeHTML(r.before.slot)} → ${escapeHTML(r.after.slot)} · ${labels[r.category]}</span></div><div class="report-details"><div><strong>Benefici osservati</strong><ul>${r.benefits.length ? r.benefits.map(x => `<li>${escapeHTML(x)}</li>`).join('') : '<li>Nessun beneficio individuale oltre le soglie.</li>'}</ul></div><div><strong>Compromessi</strong><ul>${r.drawbacks.length ? r.drawbacks.map(x => `<li>${escapeHTML(x)}</li>`).join('') : '<li>Nessuno svantaggio oltre le soglie.</li>'}</ul></div></div>${r.source ? `<p class="report-note">Nella nuova posizione la sorgente esterna prevalente è ${escapeHTML(r.source)}. Sensibilità al rumore dell’attività: ${n(r.sensitivity * 100)}%.</p>` : ''}<p class="report-note">Questi sono gli effetti dell’intera disposizione. Il contributo causale del singolo spostamento non è stato isolato con una prova alternativa.</p></section>`).join('') || '<p>Nessuno spostamento o effetto oltre le soglie.</p>'}
    <h2>Il valore indicativo degli spazi</h2><p>Somma dei prezzi proposti dal modello: <strong>${money(s.economics.before)} → ${money(s.economics.after)}</strong>. Variazione: ${money(s.economics.after - s.economics.before)}. Con eventuali prezzi decisi dall’organizzatore, il totale finale è ${money(s.economics.final)}.</p>
    <div class="report-table-wrap"><table><thead><tr><th>Stand</th><th>Superficie prima / dopo</th><th>Proposta prima / dopo</th><th>Variazione</th><th>Prezzo finale</th></tr></thead><tbody>${s.rows.map(r => `<tr><td>${escapeHTML(r.name)}</td><td>${r.before.area} / ${r.after.area} m²</td><td>${money(r.price.before)} / ${money(r.price.after)}</td><td>${money(r.price.after - r.price.before)}<small>Effetto superficie sulla base: ${money(r.price.areaEffect)}</small></td><td>${money(r.price.finalAfter)}${r.price.override !== null ? '<small>Deciso dall’organizzatore</small>' : ''}</td></tr>`).join('')}</tbody></table></div>
    <p class="report-note">Valore commerciale del modello, non ricavo garantito o prezzo di mercato. L’effetto superficie è la sola differenza di area × tariffa base, prima degli aggiustamenti. Non rappresenta una scomposizione completa del prezzo finale. Costi di riallestimento non disponibili e non inclusi.</p>
    <h2>Ipotesi, condizioni e limiti</h2><p>${s.evaluated} alternative valutate. La scelta è relativa agli obiettivi impostati e alle alternative esplorate; non è garantito l’ottimo globale. Il modello non penalizza il numero degli spostamenti. Rumore su indice relativo, senza decibel o calibrazione. Spiegazioni da regole locali: nessun modello AI collegato. Robustezza su più campioni non verificata.</p>
    <div class="report-facts"><span>Campione: ${s.params.agents} persone</span><span>Durata: ${n(s.params.duration / 60, 1)} minuti</span><span>Seme: ${s.params.seed}</span><span>Intensità sonora: ×${n(s.params.noiseGain, 1)}</span><span>Report v${s.version}</span></div>
    <p class="report-note">Istantanea generata il ${escapeHTML(new Date(s.generatedAt).toLocaleString('it-IT'))}. Le modifiche successive allo scenario non cambiano questo report.</p>
  </article>`;
}

export function standaloneReport(s) {
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Control Room — ${escapeHTML(s.scenario)}</title><style>body{margin:0;background:#F7F9FA}@page{size:A4;margin:14mm}</style></head><body>${reportBody(s)}</body></html>`;
}
