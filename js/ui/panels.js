// Contenuto del pannello laterale: un passo del percorso oppure la scheda dello stand selezionato.
// Tutti i numeri arrivano dai risultati del motore; qui si formatta e basta.
import { SECTORS, slotArea } from '../core/scenario.js';
import { OBJECTIVES, SCORE_DEFINITIONS } from '../core/evaluate.js';
import { priceStand, formatEuro } from '../core/pricing.js';
import { suitability, explainStand, explainComparison } from '../core/explain.js';
import { SECTOR_COLORS } from './palette.js';
import { CAMPUS, CAMPUS_NOTE, hallById } from './campus.js';
import { describeChange } from './report.js';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('it-IT');
const n1 = (v) => v.toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const CONFIG_LABELS = { iniziale: 'Iniziale', consigliata: 'Consigliata', personale: 'Personale' };
export const PRESETS = {
  balanced: { label: 'Equilibrato', text: 'Bilancia passaggi (30%), scorrevolezza (25%), rumore (25%) e visibilità (20%).', w: { flow: 30, congestion: 25, noise: 25, visibility: 20 } },
  flow: { label: 'Più passaggi davanti agli stand', text: 'Porta più persone davanti a tutti gli espositori, anche a costo di un po’ di folla.', w: { flow: 55, congestion: 15, noise: 10, visibility: 20 } },
  safety: { label: 'Meno affollamento', text: 'Corridoi più scorrevoli e meno punti dove la gente rallenta.', w: { flow: 15, congestion: 55, noise: 15, visibility: 15 } },
  comfort: { label: 'Meno interferenze sonore', text: 'Tiene le attività rumorose lontane da quelle sensibili al rumore.', w: { flow: 15, congestion: 20, noise: 55, visibility: 10 } },
};
export const LAYER_TEXT = {
  layout: 'Ogni stand ha la fascia colorata del suo settore, il numero del lotto e il nome. I riquadri tratteggiati sono lotti liberi, calpestabili.',
  flow: 'Le frecce mostrano la direzione prevalente del cammino ogni 2 × 2 m: più sono scure e spesse, più persone passano.',
  density: 'Il colore mostra quante persone sono state in ogni metro quadrato nel tempo: dove è scuro la gente si accumula.',
  noise: 'Indice relativo di rumore da 0 a 100, non decibel. Gli anelli partono dalle sorgenti forti; il colore del pavimento è il valore calcolato.',
  price: 'Gli stand sono colorati dal prezzo al metro quadro proposto dal modello o deciso da te.',
};

const signed = (v, dec = 0) => `${Math.abs(v) < 0.5 * 10 ** -dec ? '' : v > 0 ? '+' : '−'}${Math.abs(v).toLocaleString('it-IT', { minimumFractionDigits: dec, maximumFractionDigits: dec })}`;
const cls = (v) => (v > 0.5 ? 'is-up' : v < -0.5 ? 'is-down' : '');

function metricRows(ev, ref, keyPrefix) {
  return Object.entries(OBJECTIVES).map(([k, o]) => {
    const v = ev.scores[k], r = ref ? ref.scores[k] : null;
    const d = r == null ? null : v - r;
    return `<div class="metric">
      <span class="metric__label">${esc(o.label)}</span>
      <span><span class="metric__value" data-count="${v.toFixed(2)}" data-key="${keyPrefix}-${k}">${Math.round(v)}</span>${d != null && Math.abs(d) >= 0.5 ? `<span class="metric__delta ${cls(d)}">${signed(d)}</span>` : ''}</span>
      <span class="metric__bar"><i style="--v:${Math.max(0, Math.min(100, v))}%"></i>${r != null ? `<s style="--ref:${Math.max(0, Math.min(100, r))}%" title="Iniziale ${Math.round(r)}"></s>` : ''}</span>
    </div>`;
  }).join('');
}

// Intestazione uniforme: dove sono, che cosa devo fare. In fondo: il prossimo passo, unica azione principale.
const STEPS = ['Prepara', 'Obiettivi', 'Simula', 'Confronta', 'Stand e prezzi', 'Report'];
function head(n, title, todo) {
  return `<p class="panel-step">Passo ${n} di ${STEPS.length} · ${STEPS[n - 1]}</p>
    <h2 class="panel-title">${title}</h2>
    <p class="todo"><span class="todo__label">Da fare</span>${todo}</p>`;
}
function next(label, attrs) {
  return `<div class="panel-next"><p class="next-label">Prossimo passo</p><button type="button" class="btn btn--primary btn--block" ${attrs}>${label}</button></div>`;
}

export function stepPanel(step, a) {
  const { scn, configs, active } = a;
  const ev = configs[active] || configs.iniziale;
  const p = scn.params;
  if (step === 'prepara') {
    const b = scn.background;
    return `
      ${head(1, 'Prepara la fiera', 'scegli il padiglione nel modellino del quartiere o nell’elenco e aprilo. Se va bene quello aperto, prosegui.')}
      <div class="budget-entry">
        <div><p class="budget-entry__title">Budget degli espositori</p>
        <p class="hint">Indica quanto può spendere ogni espositore. Anteprima: non cambia ancora disposizioni né prezzi.</p></div>
        <button type="button" class="btn btn--ghost" data-budget-open="1">Budget degli espositori</button>
      </div>
      ${campusSection(a)}
      <div class="panel-section">
        <h3>Aperto ora: ${esc(scn.name || 'Scenario')}</h3>
        <dl class="facts">
          <div class="fact"><dt>Padiglione</dt><dd>${scn.hall.w} × ${scn.hall.h}&nbsp;m</dd></div>
          <div class="fact"><dt>Lotti per stand</dt><dd>${scn.slots.length}</dd></div>
          <div class="fact"><dt>Espositori</dt><dd>${scn.stands.length}</dd></div>
          <div class="fact"><dt>Porte</dt><dd>${scn.doors.length}</dd></div>
        </dl>
      </div>
      <div class="panel-section">
        <h3>Cosa usa il modello</h3>
        <ul class="recog">
          <li class="yes">Muri, porte, ostacoli, corridoi e lotti descritti nello scenario.</li>
          <li class="yes">Per ogni espositore: superficie minima, intensità sonora, sensibilità al rumore, attrattività.</li>
          <li class="no">Nessun riconoscimento automatico da immagini o PDF: l’immagine resta uno sfondo da allineare a mano.</li>
          <li class="no">Nessuna misura reale: i valori della demo sono inventati.</li>
        </ul>
      </div>
      <div class="panel-section">
        <h3>Piantina come sfondo</h3>
        <label class="btn btn--ghost" for="bg-file">${b ? 'Sostituisci l’immagine' : 'Carica un’immagine della piantina'}</label>
        <input class="sr-only" type="file" id="bg-file" accept="image/png,image/jpeg,image/webp">
        ${b ? `
        <p class="hint" style="margin:10px 0">Allinea l’immagine ai muri del modello. Le misure sono in metri.</p>
        <div class="two">
          <div class="field"><label for="bg-x">Da sinistra</label><input type="number" id="bg-x" step="0.5" value="${b.x}"></div>
          <div class="field"><label for="bg-y">Dall’alto</label><input type="number" id="bg-y" step="0.5" value="${b.y}"></div>
          <div class="field"><label for="bg-w">Larghezza</label><input type="number" id="bg-w" step="0.5" min="1" value="${b.w}"></div>
          <div class="field"><label for="bg-h">Altezza</label><input type="number" id="bg-h" step="0.5" min="1" value="${b.h}"></div>
        </div>
        <div class="field"><label for="bg-op">Opacità <output id="o-bg-op">${Math.round(b.opacity * 100)}%</output></label><input type="range" id="bg-op" min="0.1" max="1" step="0.05" value="${b.opacity}"></div>
        <button type="button" class="btn btn--ghost" id="bg-remove">Rimuovi lo sfondo</button>` : ''}
      </div>
      ${next('Avanti: scegli gli obiettivi', 'data-goto="obiettivi"')}`;
  }

  if (step === 'obiettivi') {
    const cur = Object.entries(PRESETS).find(([, v]) => Object.keys(v.w).every((k) => v.w[k] === p.weights[k]));
    const sum = Object.values(p.weights).reduce((x, y) => x + Math.max(0, y), 0) || 1;
    return `
      ${head(2, 'Che cosa conta di più?', 'scegli una priorità. Il modello ricalcola la proposta da solo; i parametri tecnici sono nelle impostazioni avanzate.')}
      <fieldset class="panel-section" style="border:0;padding-left:0;padding-right:0;margin:22px 0 0">
        <legend class="sr-only">Priorità</legend>
        <div class="choice">
          ${Object.entries(PRESETS).map(([k, v]) => `<label><input type="radio" name="preset" value="${k}"${cur && cur[0] === k ? ' checked' : ''}><strong>${esc(v.label)}</strong><small>${esc(v.text)}</small></label>`).join('')}
        </div>
        ${cur ? '' : '<p class="hint" style="margin-top:8px">Stai usando pesi personalizzati (vedi impostazioni avanzate).</p>'}
      </fieldset>
      <details class="more">
        <summary>Impostazioni avanzate</summary>
        <div>
          <p class="hint" style="margin-bottom:12px">Pesi degli obiettivi. Conta il rapporto tra loro.</p>
          ${Object.entries(OBJECTIVES).map(([k, o]) => `<div class="field"><label for="w-${k}">${esc(o.label)} <output id="o-w-${k}">${Math.round((Math.max(0, p.weights[k]) / sum) * 100)}%</output></label><input type="range" id="w-${k}" data-weight="${k}" min="0" max="100" step="5" value="${p.weights[k]}"></div>`).join('')}
          <div class="field"><label for="p-agents">Persone simulate <output id="o-agents">${p.agents}</output></label><input type="range" id="p-agents" min="50" max="600" step="10" value="${p.agents}"><p class="hint">Persone disegnate e simulate: più persone, più folla.</p></div>
          <div class="field"><label for="p-audience">Pubblico giornaliero stimato</label><input type="number" id="p-audience" min="0" max="10000000" step="100" inputmode="numeric" value="${p.audience}"><p class="hint">Ipotesi separata: serve solo a proiettare i passaggi al giorno.</p></div>
          <div class="field"><label for="p-gain">Intensità di tutte le sorgenti sonore <output id="o-gain">×${n1(p.noiseGain)}</output></label><input type="range" id="p-gain" min="0" max="2" step="0.1" value="${p.noiseGain}"></div>
          <div class="two">
            <div class="field"><label for="p-seed">Seme</label><input type="number" id="p-seed" min="1" max="999999" step="1" inputmode="numeric" value="${p.seed}"></div>
            <div class="field"><label for="p-rate">Tariffa base €/m²</label><input type="number" id="p-rate" min="0" max="5000" step="5" inputmode="numeric" value="${scn.pricing.baseRate}"></div>
          </div>
          <p class="hint">Stesso seme, stesse persone: il confronto tra disposizioni resta alla pari.</p>
        </div>
      </details>
      ${next(`Avanti: simula ${Math.round(p.duration / 60)} minuti di fiera`, 'data-goto="simula" data-play="1"')}`;
  }

  if (step === 'simula') {
    return `
      ${head(3, 'La fiera in movimento', 'avvia la simulazione sotto la mappa e guarda flussi, affollamento e rumore con i livelli in alto.')}
      <p class="panel-lead">${p.agents} persone entrano dalle porte nei primi ${Math.round(p.spawnWindow / 60)} minuti, visitano da 1 a 4 stand ed escono. Configurazione mostrata: <strong>${CONFIG_LABELS[a.activeKey].toLowerCase()}</strong>.</p>
      <div class="panel-section">
        <h3>Adesso</h3>
        <div class="counts" id="live-counts">${liveCounts(a.counts)}</div>
      </div>
      <div class="panel-section">
        <h3>Risultato dei ${Math.round(p.duration / 60)} minuti simulati</h3>
        <div class="metrics">${metricRows(ev, null, 'sim')}</div>
        <p class="hint" style="margin-top:10px">Punteggi da 0 a 100, più alto è meglio. Calcolati sulla simulazione completa con lo stesso seme, non sull’istante mostrato.</p>
      </div>
      <div class="panel-section">
        <h3>Livello ${esc(a.layerName)}</h3>
        <p>${esc(LAYER_TEXT[a.layer])}</p>
      </div>
      ${next('Avanti: confronta con la proposta', 'data-goto="confronta"')}`;
  }

  if (step === 'confronta') {
    const ini = configs.iniziale, rec = configs.consigliata, per = configs.personale;
    if (!rec) {
      return `
        ${head(4, 'Cosa cambia con la proposta', 'attendi la fine del calcolo: il confronto si apre da solo.')}
        <p class="panel-lead">Sto valutando le varianti: ${a.progress[0]} di ${a.progress[1]}. Ogni variante è una simulazione completa con le stesse persone.</p>`;
    }
    const other = active === 'personale' && per ? per : rec;
    const otherKey = other === per ? 'personale' : 'consigliata';
    const e = explainComparison(scn, ini, other, p.weights, ['iniziale', otherKey]);
    const moved = scn.stands.filter((s) => ini.assignment[s.id] !== other.assignment[s.id]);
    const outcomes = scn.stands.map(s => describeChange(scn, ini, other, s));
    const improved = outcomes.filter(r => r.category === 'migliorato').length;
    const mixed = outcomes.filter(r => r.category === 'compromesso').length;
    const penalized = outcomes.filter(r => r.category === 'penalizzato').length;
    const dt = other.total - ini.total;
    const objs = Object.entries(OBJECTIVES).map(([k, o]) => ({ k, label: o.short.toLowerCase(), d: other.scores[k] - ini.scores[k] }));
    const ups = objs.filter((x) => x.d >= 1).sort((x, y) => y.d - x.d), downs = objs.filter((x) => x.d <= -1).sort((x, y) => x.d - y.d);
    const stable = outcomes.length - improved - mixed - penalized;
    const groups = [
      ['penalizzato', 'Penalizzati', 'solo peggioramenti oltre le soglie'],
      ['compromesso', 'Con compromessi', 'benefici e svantaggi insieme'],
      ['migliorato', 'Migliorati', 'solo benefici oltre le soglie'],
      ['stabile', 'Stabili', 'variazioni entro le soglie'],
    ];
    const rowFor = (st) => {
      const pa = ini.perStand[st.id], pb = other.perStand[st.id], c = describeChange(scn, ini, other, st);
      const main = [c.benefits[0] && `+ ${c.benefits[0]}`, c.drawbacks[0] && `− ${c.drawbacks[0]}`].filter(Boolean).join(' · ') || 'Nessuna variazione oltre le soglie';
      return `<button type="button" class="row" data-select="${esc(st.id)}">
        <span class="move-arrow" style="grid-row:1/span 2">${esc(pa.slot)}</span>
        <span class="row__name">${esc(st.name)}</span>
        <span class="row__sub">${esc(main)}</span>
        <span class="row__end">${pa.slot !== pb.slot ? `<span aria-hidden="true" style="color:var(--ink-3)">→ </span>${esc(pb.slot)}` : '<small>non spostato</small>'}</span>
      </button>`;
    };
    return `
      ${head(4, `Cosa cambia con la ${otherKey === 'personale' ? 'tua disposizione' : 'proposta'}`, 'leggi la sintesi, poi apri gli stand penalizzati e quelli con compromessi. Tocca uno stand per i dettagli.')}
      <p class="panel-lead">Stesse ${p.agents} persone e stesso seme (${p.seed}): cambia solo dove stanno gli espositori. ${moved.length} stand su ${scn.stands.length} cambiano lotto.</p>
      <section class="summary-card" aria-labelledby="sum-title">
        <h3 id="sum-title">Sintesi</h3>
        <div class="metric" style="margin:6px 0 10px">
          <span class="metric__label">Punteggio complessivo con le tue priorità</span>
          <span><span class="metric__value" style="font-size:30px" data-count="${other.total.toFixed(2)}" data-dec="1" data-key="cmp-total">${n1(other.total)}</span><span class="metric__delta ${cls(dt)}" style="font-size:18px">${signed(dt, 1)}</span></span>
        </div>
        <p class="sum-line"><strong>Migliora:</strong> ${ups.length ? ups.map((x) => `${esc(x.label)} ${signed(x.d)}`).join(', ') : 'nessun obiettivo oltre 1 punto'}.</p>
        <p class="sum-line"><strong>Peggiora:</strong> ${downs.length ? downs.map((x) => `${esc(x.label)} ${signed(x.d)}`).join(', ') : 'nessun obiettivo oltre 1 punto'}.</p>
        <div class="outcome-counts">
          <a href="#grp-migliorato"><strong>${improved}</strong><span>stand migliorati</span></a>
          <a href="#grp-compromesso"><strong>${mixed}</strong><span>con compromessi</span></a>
          <a href="#grp-penalizzato"><strong>${penalized}</strong><span>penalizzati</span></a>
        </div>
        <p class="hint">Punti di punteggio 0-100, non percentuali. ${stable} stand restano entro le soglie.</p>
        <a class="map-jump" href="#viewport">Vedi le disposizioni sulla mappa</a>
      </section>
      <div class="panel-section">
        <h3>Stand per esito</h3>
        <p class="hint" style="margin-bottom:6px">Comprende anche gli stand non spostati che cambiano per i nuovi vicini. Gli effetti sono dell’intera disposizione: il contributo del singolo spostamento non è isolato.</p>
        ${groups.map(([k, label, sub]) => {
          const list = scn.stands.filter((st) => outcomes[scn.stands.indexOf(st)].category === k);
          if (!list.length) return '';
          return `<details class="more grp grp--${k}" id="grp-${k}"${k === 'penalizzato' || (k === 'compromesso' && !penalized) ? ' open' : ''}>
            <summary><span>${label} <b>${list.length}</b></span><small>${sub}</small></summary>
            <div class="rows">${list.map(rowFor).join('')}</div>
          </details>`;
        }).join('')}
      </div>
      <div class="panel-section">
        <h3>Obiettivi, prima e dopo</h3>
        <div class="metrics">${metricRows(other, ini, 'cmp')}</div>
        <p class="hint" style="margin-top:10px">Il segno sulla barra indica il valore iniziale.</p>
      </div>
      <div class="panel-section explain">
        <h3>Perché</h3>
        ${e.summary.filter((l) => !/cambiano lotto/.test(l)).map((l) => `<p>${esc(l)}</p>`).join('')}
        <p class="source">Testo generato da regole locali sui numeri calcolati. Nessun modello AI collegato.</p>
      </div>
      <p class="hint" style="margin-top:16px">${esc(a.searchNote)}</p>
      <details class="more">
        <summary>Tabella, definizioni e formule</summary>
        <div class="table-scroll"><table class="score-table">
          <thead><tr><th>Disposizione</th><th>Totale</th>${Object.values(OBJECTIVES).map((o) => `<th>${esc(o.short)}</th>`).join('')}</tr></thead>
          <tbody>${['iniziale', 'consigliata', 'personale'].filter((k) => configs[k]).map((k) => `<tr><td>${CONFIG_LABELS[k]}</td><td>${Math.round(configs[k].total)}</td>${Object.keys(OBJECTIVES).map((o) => `<td>${Math.round(configs[k].scores[o])}</td>`).join('')}</tr>`).join('')}</tbody>
        </table></div>
        <dl class="defs" style="margin-top:14px">${Object.entries(SCORE_DEFINITIONS).map(([k, v]) => `<div><dt>${esc(OBJECTIVES[k].label)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
        <p class="hint" style="margin-top:10px">Soglie degli esiti: passaggi ±2% del campione, disturbo acustico ±3 punti, visibilità ±5 punti, tempo in folla ±3 punti percentuali.</p>
        <button type="button" class="btn btn--ghost" id="btn-replay" style="margin-top:14px">Rivedi gli spostamenti</button>
        <button type="button" class="btn btn--ghost" id="btn-search" style="margin-top:14px">Ricalcola la proposta</button>
      </details>
      ${next('Avanti: stand e prezzi', 'data-goto="stand"')}`;
  }

  // stand e prezzi
  const rows = scn.stands.map((s) => ({ s, ps: ev.perStand[s.id], pr: priceStand(scn, ev, s.id), su: suitability(scn, ev, s.id) }))
    .sort((x, y) => x.ps.slot.localeCompare(y.ps.slot, 'it', { numeric: true }));
  const total = rows.reduce((acc, r) => acc + r.pr.final, 0);
  return `
    ${head(5, 'Stand e prezzi', 'controlla le fasce di prezzo; tocca uno stand per il calcolo o per decidere tu il prezzo.')}
    <p class="panel-lead">Prezzi indicativi per la disposizione ${CONFIG_LABELS[a.activeKey].toLowerCase()}: superficie per tariffa base, corretti da passaggi, lati liberi, visibilità, rumore e folla.</p>
    <div class="panel-section">
      <div class="field"><label for="p-rate2">Tariffa base €/m²</label><input type="number" id="p-rate2" min="0" max="5000" step="5" inputmode="numeric" value="${scn.pricing.baseRate}"></div>
      <div class="rows">
        ${rows.map(({ s, ps, pr, su }) => `<button type="button" class="row${a.selected === s.id ? ' is-selected' : ''}" data-select="${esc(s.id)}">
          <span class="row__slot" style="grid-row:1/span 2">${esc(ps.slot)}</span>
          <span class="row__name">${esc(s.name)}</span>
          <span class="row__sub"><span class="pill pill--${su.level}">${esc(su.label)}</span></span>
          <span class="row__end" data-price="${esc(s.id)}">${formatEuro(pr.final)}<small>${pr.override !== null ? 'deciso da te' : `${formatEuro(pr.low)}–${formatEuro(pr.high)}`}</small></span>
        </button>`).join('')}
      </div>
      <p class="hint" style="margin-top:12px">Totale indicativo: <strong id="price-total">${formatEuro(total)}</strong>. Non sono prezzi di mercato verificati.</p>
    </div>
    ${next('Avanti: genera il report', `data-report="1"${a.reportReady ? '' : ' disabled'}`)}
    ${a.reportReady ? '' : '<p class="hint" style="margin-top:6px">Il report è disponibile quando i risultati sono aggiornati.</p>'}`;
}

function campusSection(a) {
  const loaded = a.scn.campus && a.scn.campus.hallId;
  const sel = a.campusSel && hallById(a.campusSel);
  const pick = sel || (loaded && hallById(loaded));
  return `
      <div class="panel-section">
        <h3>${esc(CAMPUS.name)}</h3>
        ${pick ? `<div class="hall-pick">
          <p class="hall-pick__n">${esc(pick.id)}</p>
          <div><p class="hall-pick__t">Padiglione ${esc(pick.id)}${pick.upper ? `, piano superiore del ${esc(pick.upper)}` : ''}</p>
          <p class="hint">${Math.round(pick.w)} × ${Math.round(pick.h)}&nbsp;m, circa ${nf.format(Math.round(pick.w * pick.h))}&nbsp;m²${loaded === pick.id ? '. È quello aperto adesso.' : ''}</p></div>
        </div>
        ${loaded !== pick.id ? `<button type="button" class="btn btn--primary btn--block" data-open-hall="${esc(pick.id)}" style="margin-top:10px">Apri il padiglione ${esc(pick.id)}</button>` : ''}` : '<p class="hint">Tocca un padiglione nel modellino o nell’elenco.</p>'}
        <div class="halls" role="group" aria-label="Padiglioni">
          ${CAMPUS.halls.map((h) => `<button type="button" class="halls__b${h.id === loaded ? ' is-loaded' : ''}${a.campusSel === h.id ? ' is-sel' : ''}" data-hall="${esc(h.id)}" aria-pressed="${a.campusSel === h.id}">${esc(h.id)}</button>`).join('')}
        </div>
        <p class="hint" style="margin-top:10px">${esc(CAMPUS_NOTE)}</p>
        <button type="button" class="btn btn--ghost" data-open-base="1" style="margin-top:10px">Usa la pianta dimostrativa semplice</button>
      </div>`;
}

export function liveCounts(c) {
  if (!c) return '';
  return [['In cammino', c.walk, 'var(--ink)'], ['In sosta', c.dwell, 'var(--sign)'], ['Rallentate', c.slow, 'var(--warn)'], ['Uscite', c.done, 'var(--ink-3)']]
    .map(([l, v, col]) => `<div class="count" style="--c:${col}"><b>${v}</b><span>${l}</span></div>`).join('');
}

const ICON = {
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="m7.5 12.5 3 3 6-6.5" fill="none" stroke="#06201B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  scale: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16M7 20h10M5 7h14M5 7l-3 6a3 3 0 0 0 6 0L5 7zm14 0-3 6a3 3 0 0 0 6 0l-3-6z"/></svg>',
  dash: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M8 12h8" stroke-linecap="round"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6" stroke-linecap="round"/></svg>',
  up: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 17 6-6 4 4 7-8"/><path d="M15 7h5v5"/></svg>',
  down: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 7 6 6 4-4 7 8"/><path d="M15 17h5v-5"/></svg>',
  arrow: '<svg class="slot-move__arrow" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 6l6 6-6 6"/></svg>',
};

// Variazioni dello stand tra due disposizioni, nelle loro unità, con il verso "buono".
// Soglie uguali a quelle del report (describeChange): sotto soglia la variazione non viene indicata.
function standDeltas(ref, ev, id) {
  const a = ref.perStand[id], b = ev.perStand[id], N = ref.raw.agents;
  const tp = Math.max(1, N * 0.02);
  return [
    { label: 'Passaggi davanti allo stand', unit: 'persone', d: b.passes - a.passes, good: b.passes - a.passes, norm: (b.passes - a.passes) / tp, before: a.passes, after: b.passes, fmt: (v) => signed(v) },
    { label: 'Rumore davanti allo stand', unit: 'punti di indice', d: b.exposure - a.exposure, good: a.exposure - b.exposure, norm: (a.conflict - b.conflict) / 3, before: Math.round(a.exposure), after: Math.round(b.exposure), fmt: (v) => signed(v) },
    { label: 'Visibilità', unit: 'punti', d: b.visibility - a.visibility, good: b.visibility - a.visibility, norm: (b.visibility - a.visibility) / 5, before: Math.round(a.visibility), after: Math.round(b.visibility), fmt: (v) => signed(v) },
    { label: 'Tempo in folla davanti', unit: 'punti %', d: (b.zoneCongestion - a.zoneCongestion) * 100, good: (a.zoneCongestion - b.zoneCongestion) * 100, norm: (a.zoneCongestion - b.zoneCongestion) / 0.03, before: Math.round(a.zoneCongestion * 100), after: Math.round(b.zoneCongestion * 100), fmt: (v) => signed(v, 1) },
  ];
}

// Scheda "Stand selezionato": posizione prima/dopo, motivo, compromesso, beneficio e svantaggio misurati, prezzo.
export function selCard(a, id, { withReport = true, standalone = false } = {}) {
  const { scn, configs } = a;
  const ev = configs[a.activeKey];
  const st = scn.stands.find((s) => s.id === id); if (!st || !ev) return '';
  const ref = a.activeKey !== 'iniziale' ? configs.iniziale : null;
  const ps = ev.perStand[id], was = ref ? ref.perStand[id] : null;
  const moved = was && was.slot !== ps.slot;
  const change = ref ? describeChange(scn, ref, ev, st) : null;
  const su = suitability(scn, ev, id);
  const pr = priceStand(scn, ev, id);
  let why, cost;
  if (change) {
    why = change.benefits[0] ? { cls: 'good', icon: ICON.check, label: 'Motivo', text: change.benefits[0] } : { cls: 'none', icon: ICON.dash, label: 'Motivo', text: 'Nessun beneficio individuale oltre le soglie' };
    cost = change.drawbacks[0] ? { cls: 'bad', icon: ICON.scale, label: 'Compromesso', text: change.drawbacks[0] } : { cls: 'none', icon: ICON.scale, label: 'Compromesso', text: 'Nessuno svantaggio oltre le soglie' };
  } else {
    why = { cls: su.level === 2 ? 'good' : 'none', icon: su.level === 2 ? ICON.check : ICON.dash, label: 'Valutazione', text: su.label };
    cost = { cls: su.reasons.length ? 'bad' : 'none', icon: ICON.scale, label: 'Da considerare', text: su.reasons[0] ? su.reasons[0].charAt(0).toUpperCase() + su.reasons[0].slice(1) : 'Nessun punto critico oltre le soglie' };
  }
  let kpis = '';
  if (ref) {
    const ds = standDeltas(ref, ev, id);
    const best = ds.filter((x) => x.norm >= 1).sort((x, y) => y.norm - x.norm)[0];
    const worst = ds.filter((x) => x.norm <= -1).sort((x, y) => x.norm - y.norm)[0];
    const row = (x, kind) => x
      ? `<div class="kpi kpi--${kind}">${kind === 'good' ? ICON.up : ICON.down}<span class="kpi__label">${kind === 'good' ? 'Beneficio' : 'Compromesso'}</span><span class="kpi__sub">${esc(x.label)}: ${x.before} → ${x.after}</span><span class="kpi__val">${x.fmt(x.d)}<small>${esc(x.unit)}</small></span></div>`
      : `<div class="kpi">${ICON.dash}<span class="kpi__label">${kind === 'good' ? 'Beneficio' : 'Compromesso'}</span><span class="kpi__sub">Nessuna variazione oltre le soglie</span><span class="kpi__val">—</span></div>`;
    kpis = `<div class="sel-report"><p class="sel-report__title">${ICON.doc}Effetto per questo stand</p>${row(best, 'good')}${row(worst, 'bad')}<p class="source" style="margin-top:8px">Effetti dell’intera disposizione ${esc(CONFIG_LABELS[a.activeKey].toLowerCase())} rispetto all’iniziale, con le stesse persone. Il contributo del solo spostamento non è isolato.</p></div>`;
  }
  return `<div class="sel-card" data-sel-card="${esc(id)}">
    <p class="sel-card__kicker">Stand selezionato</p>
    ${standalone ? `<h2 class="sel-card__name">${esc(st.name)}</h2>` : `<p class="sel-card__name">${esc(st.name)}</p>`}
    <p class="sel-card__meta">${esc(SECTORS[st.sector] || st.sector)} · ${ps.area}&nbsp;m² · disposizione ${esc(CONFIG_LABELS[a.activeKey].toLowerCase())}</p>
    <div class="slot-move" aria-label="${moved ? `Da ${esc(was.slot)} a ${esc(ps.slot)}` : `Lotto ${esc(ps.slot)}`}">
      ${moved ? `<span class="slot-chip">${esc(was.slot)}</span>${ICON.arrow}<span class="slot-chip slot-chip--to">${esc(ps.slot)}</span>` : `<span class="slot-chip slot-chip--same">${esc(ps.slot)}</span><span class="hint">${ref ? 'Posizione invariata' : 'Posizione attuale'}</span>`}
    </div>
    <div class="sel-why">
      <div class="sel-why__row sel-why__row--${why.cls}">${why.icon}<span class="sel-why__label">${why.label}</span><span class="sel-why__text">${esc(why.text)}</span></div>
      <div class="sel-why__row sel-why__row--${cost.cls}">${cost.icon}<span class="sel-why__label">${cost.label}</span><span class="sel-why__text">${esc(cost.text)}</span></div>
    </div>
    ${kpis}
    <div class="sel-why__row" style="border-top:1px solid var(--rule);margin-top:12px"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 7h16v10H4z"/><circle cx="12" cy="12" r="2.5"/></svg><span class="sel-why__label">Prezzo indicativo</span><span class="sel-why__text">${formatEuro(pr.final)} <span class="hint" style="font-weight:400">${pr.override !== null ? 'deciso da te' : `fascia ${formatEuro(pr.low)}–${formatEuro(pr.high)}`}</span></span></div>
    ${withReport ? `<button type="button" class="btn btn--primary btn--report" data-report="1"${a.reportReady ? '' : ' disabled'}>${ICON.doc.replace('<svg', '<svg class="btn__icon"')}Genera report</button>${a.reportReady ? '' : '<p class="hint" style="margin-top:6px">Disponibile al termine del calcolo della proposta.</p>'}` : ''}
  </div>`;
}

export function standPanel(a) {
  const { scn, configs } = a;
  const ev = configs[a.activeKey];
  const st = scn.stands.find((s) => s.id === a.selected);
  const ps = ev.perStand[st.id];
  const su = suitability(scn, ev, st.id);
  const dom = ps.dominant ? scn.stands.find((s) => s.id === ps.dominant.id) : null;
  const ref = a.activeKey !== 'iniziale' ? configs.iniziale : null;
  const lines = explainStand(scn, ev, st.id, ref);
  const baseline = ref?.perStand[st.id];
  const change = ref ? describeChange(scn, ref, ev, st) : null;
  const used = Object.fromEntries(Object.entries(ev.assignment).map(([sid, sl]) => [sl, sid]));
  const daily = Math.round(ps.share * scn.params.audience);
  return `
    <button type="button" class="back" id="btn-back">Torna a ${esc(a.stepName)}</button>
    ${selCard(a, st.id, { standalone: true })}
    <p style="margin-top:14px"><span class="pill pill--${su.level}">${esc(su.label)}</span></p>
    ${baseline ? beforeAfter(a, st, baseline, ps, change) : ''}
    <dl class="facts panel-section">
      <div class="fact"><dt>Superficie</dt><dd>${ps.area}&nbsp;m²<small>minimo richiesto ${st.minArea}&nbsp;m²</small></dd></div>
      <div class="fact"><dt>Passano davanti</dt><dd>${Math.round(ps.share * 100)}%<small>${ps.passes} persone su ${ev.raw.agents}; circa ${nf.format(daily)} al giorno se il pubblico è ${nf.format(scn.params.audience)}</small></dd></div>
      <div class="fact"><dt>Rumore davanti</dt><dd>${Math.round(ps.exposure)}<small>indice 0-100${dom ? `, soprattutto da ${esc(dom.name)}` : ''}</small></dd></div>
      <div class="fact"><dt>Visibilità</dt><dd>${Math.round(ps.visibility)}<small>${ps.openSides} lati aperti, visibile da ${ps.losCount} ingress${ps.losCount === 1 ? 'o' : 'i'}</small></dd></div>
    </dl>
    <div class="panel-section">
      <h3>Perché questa valutazione</h3>
      <ul class="reasons">
        ${su.reasons.length ? `<li>${esc(su.reasons[0].charAt(0).toUpperCase() + su.reasons.join('; ').slice(1))}.</li>` : ''}
        ${lines.map((l) => `<li>${esc(l)}</li>`).join('')}
      </ul>
      <p class="source">Regole locali sui risultati di questa simulazione. Nessun modello AI collegato.</p>
    </div>
    <div class="panel-section" id="price-box"></div>
    <details class="more">
      <summary>Sposta o modifica lo stand</summary>
      <div class="field">
        <label for="move-slot">Sposta nel lotto</label>
        <select id="move-slot" data-stand="${esc(st.id)}">
          ${scn.slots.map((sl) => {
            const occ = used[sl.id];
            const tag = sl.id === ps.slot ? 'attuale' : occ ? `scambia con ${scn.stands.find((x) => x.id === occ).name}` : 'libero';
            const small = slotArea(sl) < st.minArea ? ', troppo piccolo' : '';
            return `<option value="${sl.id}"${sl.id === ps.slot ? ' selected' : ''}>${sl.id}, ${slotArea(sl)} m², ${esc(tag)}${small}</option>`;
          }).join('')}
        </select>
        <p class="hint">Lo spostamento crea la tua disposizione personale e la valuta con le stesse persone.</p>
      </div>
      <div class="field">
        <label for="stand-emission">Intensità sonora dello stand <output id="o-emission">${Math.round(st.emission * 100)}%</output></label>
        <input type="range" id="stand-emission" data-stand="${esc(st.id)}" min="0" max="1" step="0.05" value="${st.emission}">
      </div>
    </details>`;
}

// tabella prima/dopo con unità esplicite e variazione del prezzo spiegata dai fattori
function beforeAfter(a, st, b, ps, change) {
  const { scn, configs } = a;
  const ref = configs.iniziale, ev = configs[a.activeKey];
  const p0 = priceStand(scn, ref, st.id), p1 = priceStand(scn, ev, st.id);
  const row = (label, unit, x, y, dec = 0, goodUp = true) => {
    const d = y - x, show = Math.abs(d) >= 0.5 * 10 ** -dec;
    const good = goodUp ? d > 0 : d < 0;
    const f = (v) => v.toLocaleString('it-IT', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return `<tr><td>${label}<small>${unit}</small></td><td>${f(x)}</td><td>${f(y)}</td><td class="${show ? (good ? 'up' : 'down') : ''}">${show ? signed(d, dec) : '='}</td></tr>`;
  };
  const fac = p1.factors.map((f1, i) => {
    const f0 = p0.factors[i]; const d = (f1.pct - f0.pct) * 100;
    if (Math.abs(d) < 0.05) return '';
    return `<tr><td>${esc(f1.label)}<small>${esc(f1.why)}</small></td><td>${signed(f0.pct * 100, 1)}%</td><td>${signed(f1.pct * 100, 1)}%</td><td class="${d > 0 ? 'up' : 'down'}">${signed(d, 1)}</td></tr>`;
  }).join('');
  const dP = p1.proposal - p0.proposal;
  return `<div class="panel-section"><h3>Prima e dopo</h3>
    <div class="table-scroll"><table class="before-after">
      <thead><tr><th>Indicatore</th><th>Prima</th><th>Dopo</th><th>Diff.</th></tr></thead>
      <tbody>
        <tr><td>Lotto</td><td>${esc(b.slot)}</td><td>${esc(ps.slot)}</td><td>${b.slot === ps.slot ? '=' : 'spostato'}</td></tr>
        ${row('Superficie', 'm²', b.area, ps.area)}
        ${row('Passaggi davanti', 'persone nel campione', b.passes, ps.passes)}
        ${row('Soste', 'persone', b.visits, ps.visits)}
        ${row('Rumore davanti', 'indice 0-100, più basso è meglio', b.exposure, ps.exposure, 0, false)}
        ${row('Visibilità', 'punti 0-100', b.visibility, ps.visibility)}
        ${row('Tempo in folla davanti', '% del tempo', b.zoneCongestion * 100, ps.zoneCongestion * 100, 1, false)}
      </tbody></table></div>
    ${change && change.drawbacks.length ? `<p class="decision-notice">Da considerare: ${esc(change.drawbacks.join('; ').toLowerCase())}.</p>` : ''}
    <h3 style="margin-top:18px">Prezzo proposto: ${formatEuro(p0.proposal)} → ${formatEuro(p1.proposal)} <span class="${dP > 0 ? 'up' : dP < 0 ? 'down' : ''}">(${dP ? (dP > 0 ? '+' : '−') + formatEuro(Math.abs(dP)) : 'invariato'})</span></h3>
    <div class="table-scroll"><table class="before-after">
      <thead><tr><th>Che cosa lo cambia</th><th>Prima</th><th>Dopo</th><th>Diff. punti %</th></tr></thead>
      <tbody>
        <tr><td>Base: superficie × tariffa<small>${b.area} → ${ps.area} m² × ${nf.format(p1.rate)} €/m²</small></td><td>${formatEuro(p0.base)}</td><td>${formatEuro(p1.base)}</td><td>${p1.base === p0.base ? '=' : (p1.base > p0.base ? '+' : '−') + formatEuro(Math.abs(p1.base - p0.base))}</td></tr>
        ${fac || '<tr><td colspan="4">Gli aggiustamenti non cambiano.</td></tr>'}
      </tbody></table></div>
    <p class="hint" style="margin-top:6px">Proposta del modello, non prezzo di mercato.${p1.override !== null ? ' Il prezzo deciso da te resta quello indicato sotto.' : ''}</p>
  </div>`;
}

export function priceBox(a) {
  const { scn } = a;
  const ev = a.configs[a.activeKey];
  const st = scn.stands.find((s) => s.id === a.selected);
  const ps = ev.perStand[st.id];
  const pr = priceStand(scn, ev, st.id);
  return `
    <h3>Prezzo indicativo</h3>
    <div class="price"><strong id="price-final">${formatEuro(pr.final)}</strong><span>${pr.override !== null ? `deciso da te; il modello propone ${formatEuro(pr.proposal)}` : `fascia ${formatEuro(pr.low)}–${formatEuro(pr.high)}`}</span></div>
    <details class="more" style="margin-top:10px">
      <summary>Come è calcolato</summary>
      <table class="factors"><tbody>
        <tr><th scope="row">Base<small>${ps.area}&nbsp;m² × ${nf.format(pr.rate)}&nbsp;€/m²</small></th><td>${formatEuro(pr.base)}</td></tr>
        ${pr.factors.map((f) => { const v = Math.round(f.pct * 1000) / 10; return `<tr><th scope="row">${esc(f.label)}<small>${esc(f.why)}</small></th><td class="${v > 0 ? 'up' : v < 0 ? 'down' : ''}">${v > 0 ? '+' : v < 0 ? '−' : ''}${n1(Math.abs(v))}%</td></tr>`; }).join('')}
        <tr><th scope="row"><strong>Proposta del modello</strong><small>base × (1 + aggiustamenti), arrotondata a 50 €</small></th><td>${formatEuro(pr.proposal)}</td></tr>
      </tbody></table>
    </details>
    <div class="override">
      <div class="field"><label for="price-override">Prezzo deciso da te (€)</label><input type="number" id="price-override" data-stand="${esc(st.id)}" min="0" step="50" inputmode="numeric" placeholder="${pr.proposal}" value="${scn.pricing.overrides[st.id] ?? ''}"></div>
      <button type="button" class="btn btn--ghost" id="price-reset"${pr.override === null ? ' disabled' : ''}>Usa la proposta</button>
    </div>
    <p class="hint" style="margin-top:8px">Fascia indicativa del modello, non un prezzo di mercato verificato.</p>`;
}

export function strip(a) {
  const { configs, active } = a;
  const keys = ['iniziale', 'consigliata', 'personale'];
  const radios = keys.map((k) => {
    const ev = configs[k];
    const dis = !ev;
    const label = k === 'consigliata' && !ev && a.searching ? `Proposta ${a.progress[0]}/${a.progress[1]}` : CONFIG_LABELS[k];
    if (k === 'personale' && !ev) return '';
    return `<label><input type="radio" name="cfg" value="${k}"${a.activeKey === k ? ' checked' : ''}${dis ? ' disabled' : ''}><span>${label}${ev ? ` <b data-count="${ev.total.toFixed(2)}" data-key="strip-${k}">${Math.round(ev.total)}</b>` : ''}</span></label>`;
  }).join('');
  const ini = configs.iniziale, cur = configs[a.activeKey];
  let middle = '';
  if (cur && a.activeKey !== 'iniziale') {
    const d = cur.total - ini.total;
    middle = `<div class="strip__deltas">
      <span class="delta ${cls(d)}">rispetto all’iniziale <b>${signed(d, 1)}</b></span>
      ${Object.entries(OBJECTIVES).map(([k, o]) => { const v = cur.scores[k] - ini.scores[k]; return Math.abs(v) >= 1 ? `<span class="delta ${cls(v)}">${esc(o.short.toLowerCase())} <b>${signed(v)}</b></span>` : ''; }).join('')}
    </div>`;
  } else if (configs.consigliata) {
    const d = configs.consigliata.total - ini.total;
    middle = `<p class="strip__note">Proposta del modello: <strong>${signed(d, 1)}</strong> punti con le tue priorità</p>`;
  } else {
    middle = `<p class="strip__note">Calcolo della proposta: ${a.progress[0]} di ${a.progress[1]} varianti</p>`;
  }
  const moved = cur && a.activeKey !== 'iniziale' ? Object.keys(cur.assignment).filter((id) => cur.assignment[id] !== ini.assignment[id]).length : 0;
  const end = a.activeKey === 'iniziale'
    ? (configs.consigliata ? '<button type="button" class="btn btn--ghost" id="btn-show-proposal">Mostra la proposta</button>' : '')
    : `<span class="strip__note">${moved} stand spostati</span>`;
  return `<div class="strip__cfg" role="radiogroup" aria-label="Disposizione mostrata">${radios}</div>${middle}<div class="strip__moves">${end}</div>`;
}

// comandi degli spostamenti, accanto agli strumenti del confronto
export function moveTools(a) {
  if (a.activeKey === 'iniziale' || !a.changedIds || !a.changedIds.length) return '';
  const i = Math.max(0, a.changedIds.indexOf(a.focusId)), n = a.changedIds.length;
  const st = a.scn.stands.find((x) => x.id === a.changedIds[i]);
  const from = a.configs.iniziale.perStand[st.id].slot, to = a.configs[a.activeKey].perStand[st.id].slot;
  const stepper = a.moveScope === 'all' ? '' : `<span class="move-step" role="group" aria-label="Spostamento mostrato">
      <button type="button" class="icon-btn" id="move-prev" aria-label="Spostamento precedente">‹</button>
      <span class="move-step__txt"><b>${esc(from)} → ${esc(to)}</b> ${esc(st.name)} <small>${i + 1} di ${n}</small></span>
      <button type="button" class="icon-btn" id="move-next" aria-label="Spostamento successivo">›</button>
    </span>`;
  return `${stepper}<button type="button" class="move-scope" id="btn-move-scope" aria-pressed="${a.moveScope === 'all'}">${a.moveScope === 'all' ? 'Una freccia alla volta' : `Tutte le frecce (${n})`}</button><button type="button" class="move-scope" id="btn-toggle-moves" aria-pressed="${!a.showMoves}">${a.showMoves ? 'Nascondi frecce' : 'Mostra frecce'}</button>`;
}

// Anteprima: budget degli espositori. Solo raccolta in pagina; nessun uso nei calcoli, nessun salvataggio.
export function budgetPanel(a) {
  const { scn, budgets } = a;
  const filled = scn.stands.filter((st) => budgets[st.id] != null).length;
  return `
    <button type="button" class="back" id="btn-budget-back">Torna a Prepara</button>
    <p class="panel-step" style="margin-top:10px">Passo 1 di 6 · Prepara</p>
    <h2 class="panel-title">Quanto può spendere ogni espositore?</h2>
    <p class="panel-lead">Inserisci il budget massimo che ogni azienda è disposta a pagare per il proprio spazio espositivo.</p>
    <p class="preview-note" role="note"><span class="preview-note__tag">Anteprima</span>i budget inseriti non vengono ancora utilizzati per calcolare le disposizioni o i prezzi. I valori di questa anteprima non vengono salvati: si perdono ricaricando la pagina o cambiando scenario.</p>
    <div class="panel-section">
      <div class="budget-head"><h3>Espositori dello scenario</h3><span class="hint" id="budget-count">${filled} di ${scn.stands.length} indicati</span></div>
      <p class="hint" style="margin-bottom:8px">Lascia vuoto se il budget non è noto: vuoto significa «Non indicato», non zero.</p>
      <table class="budget-table">
        <thead><tr><th scope="col">Espositore</th><th scope="col">Budget massimo (€)</th></tr></thead>
        <tbody>
          ${scn.stands.map((st) => {
            const v = budgets[st.id];
            return `<tr>
              <th scope="row"><label for="budget-${esc(st.id)}">${esc(st.name)}</label></th>
              <td>
                <input type="number" class="budget-input" id="budget-${esc(st.id)}" data-budget="${esc(st.id)}" min="0" step="100" inputmode="numeric" placeholder="Non indicato" value="${v != null ? v : ''}" aria-describedby="budget-err-${esc(st.id)}">
                <span class="field__error" id="budget-err-${esc(st.id)}" role="alert"></span>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <div class="panel-section future-box">
      <h3>Come verranno utilizzati questi dati</h3>
      <p>In futuro il programma confronterà budget, superficie richiesta, rumore stimato e altre esigenze degli espositori per proporre posizioni compatibili. Potrai anche importare un elenco delle aziende con i rispettivi budget, invece di compilarli uno alla volta.</p>
    </div>
    <div class="panel-next"><p class="next-label">Quando hai finito</p><button type="button" class="btn btn--primary btn--block" id="btn-budget-done">Torna a Prepara</button></div>`;
}
