// Scenario dimostrativo e validazione dei file JSON.
// Tutti i dati sono SINTETICI: piantina, espositori, emissioni sonore e tariffe sono inventati
// per mostrare il funzionamento del prototipo.

export const SCHEMA = 'pianificatore-fiera/scenario';
export const SCHEMA_VERSION = 1;

export const SECTORS = {
  spettacolo: 'Spettacolo e demo',
  incontri: 'Incontri e talk',
  food: 'Food',
  cultura: 'Cultura',
  prodotto: 'Prodotto',
  servizi: 'Servizi',
};

export function defaultScenario() {
  // Padiglione 64 x 40 m, celle da 1 m. Coordinate in metri, origine in alto a sinistra.
  const slots = [];
  const cols = [[4, 7], [11, 7], [23, 8], [31, 8], [44, 8], [52, 8]];
  const rows = [['A', 3, 7], ['B', 14, 8], ['C', 26, 7]];
  for (const [r, y, h] of rows) {
    cols.forEach(([x, w], i) => {
      if (r === 'C' && (i === 2 || i === 3)) return; // foyer centrale davanti all'ingresso
      slots.push({ id: `${r}${i + 1}`, x, y, w, h });
    });
  }
  return {
    schema: SCHEMA,
    version: SCHEMA_VERSION,
    name: 'Padiglione dimostrativo',
    synthetic: true,
    hall: { w: 64, h: 40, cell: 1 },
    doors: [
      { id: 'E1', name: 'Ingresso principale', kind: 'entrambi', x: 27, y: 39, w: 9, h: 1, share: 0.65 },
      { id: 'E2', name: 'Ingresso ovest', kind: 'ingresso', x: 0, y: 10, w: 1, h: 4, share: 0.35 },
      { id: 'U1', name: 'Uscita est', kind: 'uscita', x: 63, y: 22, w: 1, h: 4 },
      { id: 'U2', name: 'Uscita nord', kind: 'uscita', x: 40, y: 0, w: 4, h: 1 },
    ],
    obstacles: [
      { id: 'P1', name: 'Pilastro', x: 20, y: 11, w: 1, h: 1 },
      { id: 'P2', name: 'Pilastro', x: 41, y: 11, w: 1, h: 1 },
      { id: 'P3', name: 'Pilastro', x: 20, y: 23, w: 1, h: 1 },
      { id: 'P4', name: 'Pilastro', x: 41, y: 23, w: 1, h: 1 },
      { id: 'INFO', name: 'Info point', x: 29, y: 29, w: 5, h: 2 },
      { id: 'BAR', name: 'Area ristoro', x: 55, y: 34, w: 7, h: 4 },
      { id: 'WC', name: 'Servizi igienici', x: 1, y: 33, w: 4, h: 5 },
    ],
    corridors: [
      { name: 'Corridoio nord', x: 1, y: 10, w: 62, h: 4 },
      { name: 'Corridoio centrale', x: 1, y: 22, w: 62, h: 4 },
      { name: 'Foyer', x: 19, y: 26, w: 25, h: 13 },
      { name: 'Corsia ovest', x: 18, y: 1, w: 5, h: 32 },
      { name: 'Corsia est', x: 39, y: 1, w: 5, h: 32 },
    ],
    slots,
    // emission: intensità relativa della sorgente (0-1); sensitivity: quanto il rumore altrui
    // danneggia l'attività (0-1); attract: probabilità relativa di essere scelto come meta.
    stands: [
      { id: 's1', name: 'Palco dimostrazioni', sector: 'spettacolo', minArea: 49, emission: 0.9, sensitivity: 0.1, attract: 0.9 },
      { id: 's2', name: 'Sala talk', sector: 'incontri', minArea: 56, emission: 0.35, sensitivity: 0.95, attract: 0.7 },
      { id: 's3', name: 'Cucina live', sector: 'food', minArea: 49, emission: 0.6, sensitivity: 0.2, attract: 0.85 },
      { id: 's4', name: 'Editoria indipendente', sector: 'cultura', minArea: 42, emission: 0.1, sensitivity: 0.7, attract: 0.4 },
      { id: 's5', name: 'Arredo e design', sector: 'prodotto', minArea: 49, emission: 0.15, sensitivity: 0.4, attract: 0.5 },
      { id: 's6', name: 'Area gioco', sector: 'spettacolo', minArea: 49, emission: 0.85, sensitivity: 0.1, attract: 0.75 },
      { id: 's7', name: 'Startup corner', sector: 'incontri', minArea: 42, emission: 0.3, sensitivity: 0.6, attract: 0.5 },
      { id: 's8', name: 'Turismo regionale', sector: 'servizi', minArea: 42, emission: 0.2, sensitivity: 0.4, attract: 0.45 },
      { id: 's9', name: 'Artigianato', sector: 'cultura', minArea: 42, emission: 0.1, sensitivity: 0.6, attract: 0.4 },
      { id: 's10', name: 'Benessere e relax', sector: 'servizi', minArea: 42, emission: 0.1, sensitivity: 0.9, attract: 0.45 },
      { id: 's11', name: 'Mobilità elettrica', sector: 'prodotto', minArea: 56, emission: 0.3, sensitivity: 0.3, attract: 0.6 },
      { id: 's12', name: 'Formazione', sector: 'incontri', minArea: 42, emission: 0.2, sensitivity: 0.75, attract: 0.4 },
    ],
    // Disposizione iniziale volutamente realistica ma non curata: sorgenti forti vicino ad attività tranquille.
    layouts: {
      iniziale: { s1: 'B3', s2: 'B4', s3: 'C2', s4: 'A1', s5: 'A2', s6: 'B2', s7: 'A3', s8: 'A4', s9: 'B1', s10: 'C5', s11: 'B5', s12: 'C6' },
      personale: null,
    },
    params: {
      seed: 42,
      agents: 300,
      duration: 1200,     // secondi simulati
      spawnWindow: 600,   // gli agenti entrano nei primi 600 s
      audience: 6000,     // stima ipotetica di pubblico giornaliero, separata dagli agenti
      noiseGain: 1,
      speed: 2,           // passi di simulazione per fotogramma (non cambia i risultati)
      weights: { flow: 30, congestion: 25, noise: 25, visibility: 20 },
      searchIterations: 36,
    },
    pricing: { baseRate: 120, currency: 'EUR', overrides: {} },
    background: null, // { dataUrl, x, y, w, h, opacity } configurato a mano
  };
}

export function slotArea(slot) { return slot.w * slot.h; }

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Valida uno scenario importato. Restituisce { ok, errors, scenario } senza mai lanciare eccezioni.
export function validateScenario(input) {
  const errors = [];
  if (!input || typeof input !== 'object') return { ok: false, errors: ['Il file non contiene un oggetto JSON.'] };
  if (input.schema !== SCHEMA) errors.push(`Campo "schema" atteso: ${SCHEMA}.`);
  if (input.version !== SCHEMA_VERSION) errors.push(`Versione non supportata: ${input.version}.`);
  const hall = input.hall;
  if (!hall || !isNum(hall.w) || !isNum(hall.h) || hall.w < 10 || hall.h < 10 || hall.w > 200 || hall.h > 200) {
    errors.push('Dimensioni del padiglione mancanti o fuori intervallo (10-200 m).');
  }
  const rectOk = (r) => r && isNum(r.x) && isNum(r.y) && isNum(r.w) && isNum(r.h) && r.w > 0 && r.h > 0;
  for (const key of ['doors', 'obstacles', 'slots', 'stands']) {
    if (!Array.isArray(input[key])) errors.push(`Elenco "${key}" mancante.`);
  }
  if (errors.length) return { ok: false, errors };
  input.doors.forEach((d) => { if (!rectOk(d) || !d.id) errors.push(`Porta non valida: ${d && d.id}.`); });
  input.obstacles.forEach((o) => { if (!rectOk(o)) errors.push(`Ostacolo non valido: ${o && o.id}.`); });
  input.slots.forEach((s) => { if (!rectOk(s) || !s.id) errors.push(`Lotto non valido: ${s && s.id}.`); });
  input.stands.forEach((s) => {
    if (!s || !s.id || !s.name) errors.push('Stand senza id o nome.');
    else for (const k of ['minArea', 'emission', 'sensitivity', 'attract']) if (!isNum(s[k])) errors.push(`Stand ${s.id}: campo ${k} non numerico.`);
  });
  const W = hall.w, H = hall.h;
  const inHall = (r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H;
  input.doors.forEach((d) => { if (rectOk(d) && (!inHall(d) || !(d.x === 0 || d.y === 0 || d.x + d.w === W || d.y + d.h === H))) errors.push(`La porta ${d.id} deve stare sul perimetro del padiglione.`); });
  input.slots.forEach((s) => { if (rectOk(s) && !inHall(s)) errors.push(`Il lotto ${s.id} esce dal padiglione.`); });
  input.obstacles.forEach((o) => { if (rectOk(o) && !inHall(o)) errors.push(`L’ostacolo ${o.id} esce dal padiglione.`); });
  if (new Set(input.slots.map((s) => s.id)).size !== input.slots.length) errors.push('Ci sono lotti con lo stesso id.');
  if (new Set(input.stands.map((s) => s.id)).size !== input.stands.length) errors.push('Ci sono stand con lo stesso id.');
  if (!input.stands.length) errors.push('Serve almeno uno stand.');
  const pr = input.params || {};
  const range = (k, lo, hi) => { if (pr[k] !== undefined && (!isNum(pr[k]) || pr[k] < lo || pr[k] > hi)) errors.push(`Parametro ${k} fuori intervallo (${lo}-${hi}).`); };
  range('seed', 1, 1e9); range('agents', 1, 2000); range('duration', 60, 7200); range('spawnWindow', 0, 7200);
  range('audience', 0, 1e7); range('noiseGain', 0, 5); range('speed', 1, 50); range('searchIterations', 0, 500);
  if (pr.weights) for (const [k, v] of Object.entries(pr.weights)) if (!isNum(v) || v < 0 || v > 1000) errors.push(`Peso ${k} non valido.`);
  if (input.pricing && input.pricing.baseRate !== undefined && (!isNum(input.pricing.baseRate) || input.pricing.baseRate < 0)) errors.push('Tariffa base non valida.');
  if (!input.doors.some((d) => d.kind !== 'uscita')) errors.push('Serve almeno un ingresso.');
  if (!input.doors.some((d) => d.kind !== 'ingresso')) errors.push('Serve almeno un’uscita.');
  if (input.stands.length > input.slots.length) errors.push('Ci sono più stand che lotti disponibili.');
  const slotIds = new Set(input.slots.map((s) => s.id));
  const ini = input.layouts && input.layouts.iniziale;
  if (!ini) errors.push('Disposizione iniziale mancante.');
  else {
    const used = new Set();
    for (const st of input.stands) {
      const sl = ini[st.id];
      if (!slotIds.has(sl)) errors.push(`Disposizione iniziale: lo stand ${st.id} non ha un lotto valido.`);
      else if (used.has(sl)) errors.push(`Disposizione iniziale: il lotto ${sl} è usato due volte.`);
      used.add(sl);
    }
  }
  const per = input.layouts && input.layouts.personale;
  if (per) {
    const used = new Set();
    for (const st of input.stands) {
      const sl = per[st.id];
      if (!slotIds.has(sl)) errors.push(`Disposizione personale: lo stand ${st.id} non ha un lotto valido.`);
      else if (used.has(sl)) errors.push(`Disposizione personale: il lotto ${sl} è usato due volte.`);
      used.add(sl);
    }
  }
  if (errors.length) return { ok: false, errors };
  // Completa i campi facoltativi con i valori predefiniti.
  const base = defaultScenario();
  const scenario = {
    ...base,
    ...input,
    corridors: Array.isArray(input.corridors) ? input.corridors : [],
    params: { ...base.params, ...(input.params || {}), weights: { ...base.params.weights, ...((input.params || {}).weights || {}) } },
    pricing: { ...base.pricing, ...(input.pricing || {}), overrides: { ...((input.pricing || {}).overrides || {}) } },
    layouts: { iniziale: { ...ini }, personale: input.layouts.personale ? { ...input.layouts.personale } : null },
    background: input.background || null,
  };
  return { ok: true, errors: [], scenario };
}

export function serializeScenario(scn) {
  return JSON.stringify({ ...scn, exportedAt: new Date().toISOString() }, null, 2);
}
