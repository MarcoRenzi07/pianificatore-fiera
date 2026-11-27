// Quartiere fieristico di esempio e generatore di scenari per un padiglione.
// La disposizione dei padiglioni è ricavata a occhio da una planimetria pubblica di un quartiere
// fieristico reale: posizioni e misure sono APPROSSIMATE e non ufficiali; nessun marchio.
// Ogni padiglione diventa uno scenario normale del motore (stesso formato, stessa validazione).
import { defaultScenario, validateScenario, SCHEMA, SCHEMA_VERSION } from '../core/scenario.js';
import { createRng, hashString } from '../core/rng.js';

export const CAMPUS_NOTE = 'Pianta del quartiere ricavata a occhio da una planimetria pubblica di un quartiere fieristico reale. Posizioni e misure sono approssimate e non ufficiali; l’interno dei padiglioni è generato per la dimostrazione.';

// Coordinate del quartiere in metri: x verso est, y verso sud. Il viale centrale corre lungo x = 0.
// side: lato del padiglione rivolto verso il viale (lì c'è l'ingresso principale del padiglione).
export const CAMPUS = {
  name: 'Quartiere fieristico di esempio',
  bounds: { x0: -470, y0: -560, x1: 420, y1: 140 },
  halls: [
    { id: '1', x: -125, y: -95, w: 110, h: 62, side: 'e' },
    { id: '3', x: -175, y: -190, w: 160, h: 70, side: 'e' },
    { id: '5', x: -140, y: -285, w: 125, h: 66, side: 'e' },
    { id: '5.1', x: -205, y: -285, w: 55, h: 50, side: 'e' },
    { id: '7', x: -165, y: -378, w: 150, h: 64, side: 'e' },
    { id: '9', x: -170, y: -472, w: 155, h: 70, side: 'e' },
    { id: '2', x: 15, y: -95, w: 105, h: 62, side: 'w' },
    { id: '4', x: 15, y: -190, w: 160, h: 70, side: 'w' },
    { id: '6', x: 15, y: -285, w: 125, h: 66, side: 'w' },
    { id: '8', x: 15, y: -378, w: 135, h: 64, side: 'w' },
    { id: '10', x: 15, y: -472, w: 150, h: 70, side: 'w' },
    { id: '12', x: 215, y: -160, w: 120, h: 110, side: 'w' },
    { id: '14', x: 215, y: -300, w: 115, h: 100, side: 'w' },
    { id: '14.1', x: 215, y: -300, w: 115, h: 100, side: 'w', upper: '14' },
  ],
  // edifici non simulabili e aree esterne (solo contesto)
  buildings: [
    { name: 'Ingresso sud', x: -14, y: -78, w: 28, h: 40, kind: 'entrance' },
    { name: 'Ingresso nord', x: -55, y: -505, w: 110, h: 18, kind: 'entrance' },
    { name: 'Centro congressi', x: 60, y: 20, w: 110, h: 80, kind: 'other' },
  ],
  parkings: [
    { x: -440, y: -520, w: 70, h: 90 }, { x: -350, y: -520, w: 70, h: 90 }, { x: -260, y: -520, w: 60, h: 90 },
    { x: -440, y: -400, w: 70, h: 90 }, { x: -350, y: -400, w: 70, h: 90 }, { x: -260, y: -400, w: 60, h: 90 },
    { x: 220, y: -520, w: 90, h: 60 }, { x: -260, y: -20, w: 200, h: 30 }, { x: 200, y: -10, w: 180, h: 30 },
  ],
  mall: { x: -15, y: -500, w: 30, h: 440 },
};

export function hallById(id) { return CAMPUS.halls.find((h) => h.id === id); }

// 30 espositori sintetici: settore, superficie minima, intensità sonora, sensibilità, attrattività.
const POOL = [
  ['Palco dimostrazioni', 'spettacolo', 56, 0.9, 0.1, 0.9], ['Sala talk', 'incontri', 56, 0.35, 0.95, 0.7],
  ['Cucina live', 'food', 49, 0.6, 0.2, 0.85], ['Editoria indipendente', 'cultura', 42, 0.1, 0.7, 0.4],
  ['Arredo e design', 'prodotto', 49, 0.15, 0.4, 0.5], ['Area gioco', 'spettacolo', 49, 0.85, 0.1, 0.75],
  ['Startup corner', 'incontri', 42, 0.3, 0.6, 0.5], ['Turismo regionale', 'servizi', 42, 0.2, 0.4, 0.45],
  ['Artigianato', 'cultura', 42, 0.1, 0.6, 0.4], ['Benessere e relax', 'servizi', 42, 0.1, 0.9, 0.45],
  ['Mobilità elettrica', 'prodotto', 56, 0.3, 0.3, 0.6], ['Formazione', 'incontri', 42, 0.2, 0.75, 0.4],
  ['Musica dal vivo', 'spettacolo', 56, 0.95, 0.1, 0.8], ['Degustazioni', 'food', 49, 0.4, 0.3, 0.7],
  ['Libri per ragazzi', 'cultura', 42, 0.2, 0.6, 0.45], ['Domotica', 'prodotto', 49, 0.25, 0.4, 0.55],
  ['Incontri d’affari', 'incontri', 56, 0.2, 0.9, 0.5], ['Sport e outdoor', 'prodotto', 56, 0.5, 0.2, 0.6],
  ['Realtà virtuale', 'spettacolo', 49, 0.7, 0.2, 0.8], ['Caffetteria artigianale', 'food', 42, 0.45, 0.2, 0.65],
  ['Fotografia', 'cultura', 42, 0.1, 0.5, 0.45], ['Servizi alle imprese', 'servizi', 42, 0.15, 0.6, 0.35],
  ['Moda sostenibile', 'prodotto', 49, 0.3, 0.4, 0.55], ['Laboratori per bambini', 'spettacolo', 49, 0.75, 0.3, 0.7],
  ['Biblioteca digitale', 'cultura', 42, 0.1, 0.8, 0.35], ['Agenzie di viaggio', 'servizi', 42, 0.2, 0.4, 0.45],
  ['Robotica', 'prodotto', 56, 0.55, 0.3, 0.75], ['Street food', 'food', 49, 0.65, 0.15, 0.8],
  ['Spazio conferenze stampa', 'incontri', 56, 0.25, 0.95, 0.4], ['Consulenza energetica', 'servizi', 42, 0.15, 0.5, 0.4],
];

// Genera lo scenario di un padiglione. Struttura:
//   corsia perimetrale da 4 m, blocchi di due file di lotti (profondità 7-8 m) separati da corridoi da 5 m,
//   corridoio trasversale centrale da 6 m, pilastri agli incroci, info point vicino all'ingresso principale,
//   ristoro e servizi lungo il lato opposto. Porte: ingresso principale sul lato del viale, ingresso
//   secondario su un lato corto, due uscite sul lato opposto al viale.
export function generateHall(hallId, { seed = 42 } = {}) {
  const hall = hallById(hallId);
  if (!hall) throw new Error(`Padiglione ${hallId} sconosciuto`);
  const base = defaultScenario();
  const W = Math.round(hall.w), H = Math.round(hall.h);
  // il lato del viale (side) diventa sempre "ovest" o "est" nella pianta interna; la pianta è nell'orientamento del quartiere
  const mallSide = hall.side; // 'e' oppure 'w'
  const gutter = 4, aisle = 6, cross = 6;
  // quanti espositori: circa uno ogni 250 m² di padiglione, massimo quanti ne ha il pool
  const nWanted = Math.max(8, Math.min(POOL.length, Math.floor((W * H) / 250)));
  const slots = [], corridors = [], obstacles = [];
  // righe: coppie di file di lotti (profondità 7 e 8 m alternate) con corridoi da 5 m
  const rowsY = [];
  let y = gutter;
  let k = 0;
  while (y + 15 <= H - gutter) {
    const d1 = 7, d2 = k % 2 ? 7 : 8;
    rowsY.push([y, d1], [y + d1, d2]);
    y += d1 + d2;
    if (y + aisle + 15 <= H - gutter) { corridors.push({ name: `Corridoio ${String.fromCharCode(65 + k)}`, x: 1, y, w: W - 2, h: aisle }); y += aisle; }
    else break;
    k++;
  }
  // colonne: larghezza dei lotti scelta perché ci siano circa un terzo di lotti in più degli espositori
  // (stand più grandi nei padiglioni grandi), con un corridoio trasversale da 6 m al centro
  const usableX0 = gutter + 2, usableX1 = W - gutter - 2;
  const mid = Math.round((usableX0 + usableX1) / 2);
  const halfW = mid - cross / 2 - usableX0;
  const perHalf = Math.max(1, Math.round((nWanted * 1.35) / (rowsY.length * 2)));
  const slotW = Math.max(7, Math.min(22, Math.floor(halfW / perHalf)));
  const colsX = [];
  for (let x = usableX0; x + slotW <= mid - cross / 2; x += slotW) colsX.push(x);
  for (let x = mid + cross / 2; x + slotW <= usableX1; x += slotW) colsX.push(x);
  corridors.push({ name: 'Corridoio trasversale', x: mid - cross / 2, y: 1, w: cross, h: H - 2 });
  const letters = 'ABCDEFGHIJKLMNOP';
  rowsY.forEach(([ry, rd], ri) => {
    colsX.forEach((cx, ci) => slots.push({ id: `${letters[ri]}${ci + 1}`, x: cx, y: ry, w: slotW, h: rd }));
  });
  // pilastri agli incroci dei corridoi
  for (const c of corridors.filter((c) => c.h === aisle)) {
    for (let px = 20; px < W - 10; px += 20) {
      const pxx = Math.min(W - 3, px);
      if (Math.abs(pxx - mid) < cross / 2 + 1) continue;
      obstacles.push({ id: `P${obstacles.length + 1}`, name: 'Pilastro', x: pxx, y: c.y + Math.floor(aisle / 2), w: 1, h: 1 });
    }
  }
  // porte
  const doorW = Math.min(12, Math.max(6, Math.round(H * 0.15)));
  const mainX = mallSide === 'e' ? W - 1 : 0, farX = mallSide === 'e' ? 0 : W - 1;
  const midY = Math.round(H / 2 - doorW / 2);
  const doors = [
    { id: 'E1', name: 'Ingresso dal viale', kind: 'entrambi', x: mainX, y: midY, w: 1, h: doorW, share: 0.7 },
    { id: 'E2', name: 'Ingresso laterale', kind: 'ingresso', x: Math.round(W / 2 - 4), y: H - 1, w: 8, h: 1, share: 0.3 },
    { id: 'U1', name: 'Uscita nord', kind: 'uscita', x: farX, y: Math.max(1, Math.round(H * 0.2)), w: 1, h: 5 },
    { id: 'U2', name: 'Uscita sud', kind: 'uscita', x: farX, y: Math.min(H - 6, Math.round(H * 0.75)), w: 1, h: 5 },
  ];
  // info point davanti all'ingresso principale (nella corsia perimetrale), servizi e ristoro sul lato opposto
  const infoX = mallSide === 'e' ? W - 4 : 2;
  obstacles.push({ id: 'INFO', name: 'Info point', x: infoX, y: midY + doorW + 2, w: 2, h: 4 });
  // i lotti che toccano ostacoli o porte vengono tolti
  const services = [
    { id: 'WC', name: 'Servizi igienici', x: mallSide === 'e' ? 1 : W - 4, y: 1, w: 3, h: 6 },
    { id: 'BAR', name: 'Area ristoro', x: mallSide === 'e' ? 1 : W - 4, y: H - 9, w: 3, h: 8 },
  ];
  obstacles.push(...services);
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const freeSlots = slots.filter((s) => !obstacles.some((o) => overlaps(s, { x: o.x - 1, y: o.y - 1, w: o.w + 2, h: o.h + 2 })));
  // espositori: circa due terzi dei lotti, dal pool, ordine deterministico per padiglione
  const rng = createRng(hashString(`hall-${hallId}`));
  const nStands = Math.min(nWanted, Math.floor(freeSlots.length * 0.8));
  const pool = POOL.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const stands = pool.slice(0, nStands).map(([name, sector, minArea, emission, sensitivity, attract], i) => ({ id: `s${i + 1}`, name, sector, minArea, emission, sensitivity, attract }));
  // disposizione iniziale volutamente non curata: in ordine di lotto, alternando rumorosi e sensibili
  const loud = stands.filter((s) => s.emission >= 0.5), quiet = stands.filter((s) => s.emission < 0.5).sort((a, b) => b.sensitivity - a.sensitivity);
  const mixed = [];
  while (loud.length || quiet.length) { if (loud.length) mixed.push(loud.shift()); if (quiet.length) mixed.push(quiet.shift()); }
  // i lotti lasciati liberi sono distribuiti in tutto il padiglione (uno ogni tanto), non tutti in fondo
  const spare = freeSlots.length - mixed.length;
  const every = spare > 0 ? freeSlots.length / spare : Infinity;
  const order = freeSlots.filter((_, i) => spare <= 0 || Math.floor((i + 1) / every) === Math.floor(i / every));
  const iniziale = {};
  const used = new Set();
  for (const st of mixed) {
    const sl = order.find((s) => !used.has(s.id) && s.w * s.h >= st.minArea) || freeSlots.find((s) => !used.has(s.id) && s.w * s.h >= st.minArea);
    if (!sl) continue;
    used.add(sl.id); iniziale[st.id] = sl.id;
  }
  const placed = stands.filter((s) => iniziale[s.id]);
  const scn = {
    ...base,
    schema: SCHEMA, version: SCHEMA_VERSION,
    name: `Padiglione ${hallId}`,
    synthetic: true,
    campus: { hallId, note: CAMPUS_NOTE },
    hall: { w: W, h: H, cell: 1 },
    doors, obstacles, corridors, slots: freeSlots,
    stands: placed,
    layouts: { iniziale, personale: null },
    params: { ...base.params, seed, agents: Math.min(400, Math.max(250, Math.round(placed.length * 12))), searchIterations: placed.length > 16 ? 28 : 36 },
    pricing: { ...base.pricing, overrides: {} },
    background: null,
  };
  const v = validateScenario(JSON.parse(JSON.stringify(scn)));
  if (!v.ok) throw new Error(`Scenario del padiglione ${hallId} non valido: ${v.errors.join(' ')}`);
  return v.scenario;
}
