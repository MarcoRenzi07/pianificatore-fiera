// Colori dell'interfaccia e dei dati. Gli stessi valori servono alla pianta 2D e al modellino 3D.
export const C = {
  floor: '#0D1722',      // fondo dell'app
  hall: '#172836',       // pavimento del padiglione nella pianta
  paper: '#22384A',      // stand nella pianta
  standLine: '#4F6577',
  ink: '#F1F6F8',        // testo chiaro
  inkSoft: '#AFBFCC',
  sign: '#83EBD3',       // menta: selezione, percorso, azione
  tape: '#83EBD3',
  warn: '#FFAB85',       // corallo: rallentati, svantaggi
  wall: '#AFBFCC',
  obstacle: '#4A5C6B',
  grid: 'rgba(255,255,255,0.045)',
  aisle: 'rgba(131,235,211,0.045)',
  aisleText: 'rgba(131,235,211,0.55)',
  slotFree: 'rgba(175,191,204,0.35)',
  walker: '#E3EAEE',
  entry: '#83EBD3',
  exit: '#FFAB85',
  both: '#F1F6F8',
  noiseRing: '#FFB77A',
};

export const SECTOR_COLORS = {
  spettacolo: '#D1495B',
  incontri: '#2E86AB',
  food: '#E09F3E',
  cultura: '#5B8E7D',
  prodotto: '#7A7F87',
  servizi: '#B56576',
};

// Rampe da scuro a chiaro: si leggono sul pavimento blu notte (pianta e modellino 3D).
export const RAMPS = {
  noise: ['#1E2A3A', '#4A3350', '#A2484C', '#E9824E', '#FFD27F'],
  density: ['#132B36', '#17505A', '#1F8A86', '#57CDB4', '#C9FFF1'],
  price: ['#2B2E2A', '#5A5228', '#9C8436', '#D9B85A', '#FFE7A3'],
};

function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const RGB_CACHE = new Map();
export function rampRgb(stops, t) {
  t = Math.max(0, Math.min(1, t));
  const seg = (stops.length - 1) * t;
  const i = Math.min(stops.length - 2, Math.floor(seg));
  const f = seg - i;
  let a = RGB_CACHE.get(stops[i]); if (!a) { a = hexToRgb(stops[i]); RGB_CACHE.set(stops[i], a); }
  let b = RGB_CACHE.get(stops[i + 1]); if (!b) { b = hexToRgb(stops[i + 1]); RGB_CACHE.set(stops[i + 1], b); }
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
export function rampCss(stops, t) { const [r, g, b] = rampRgb(stops, t); return `rgb(${r | 0},${g | 0},${b | 0})`; }
export function rampGradient(stops) { return `linear-gradient(90deg, ${stops.join(', ')})`; }
export function tint(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgb(${Math.round(255 + (r - 255) * a)},${Math.round(255 + (g - 255) * a)},${Math.round(255 + (b - 255) * a)})`;
}

// Miscela due colori esadecimali (t = quota di b).
export function mixHex(a, b, t) {
  const x = hexToRgb(a), y = hexToRgb(b);
  return `rgb(${Math.round(x[0] + (y[0] - x[0]) * t)},${Math.round(x[1] + (y[1] - x[1]) * t)},${Math.round(x[2] + (y[2] - x[2]) * t)})`;
}
