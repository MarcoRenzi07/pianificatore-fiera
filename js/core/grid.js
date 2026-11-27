// Geometria a celle da 1 m: celle bloccate, campi di distanza (Dijkstra), linea di vista.
// Gli stand occupano per intero il loro lotto e bloccano il passaggio; i lotti liberi sono calpestabili.

const SQRT2 = Math.SQRT2;
export const NEIGHBORS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];

export function buildGrid(scn, assignment) {
  const W = Math.round(scn.hall.w), H = Math.round(scn.hall.h);
  const N = W * H;
  const blocked = new Uint8Array(N);
  const owner = new Int16Array(N).fill(-1); // indice dello stand che occupa la cella
  const idx = (x, y) => y * W + x;
  const fill = (r, val, own = -1) => {
    for (let y = Math.max(0, r.y); y < Math.min(H, r.y + r.h); y++)
      for (let x = Math.max(0, r.x); x < Math.min(W, r.x + r.w); x++) { blocked[idx(x, y)] = val; if (own >= 0) owner[idx(x, y)] = own; }
  };
  // perimetro
  for (let x = 0; x < W; x++) { blocked[idx(x, 0)] = 1; blocked[idx(x, H - 1)] = 1; }
  for (let y = 0; y < H; y++) { blocked[idx(0, y)] = 1; blocked[idx(W - 1, y)] = 1; }
  const doorCells = {};
  for (const d of scn.doors) {
    const cells = [];
    for (let y = d.y; y < d.y + d.h; y++) for (let x = d.x; x < d.x + d.w; x++) {
      if (x >= 0 && y >= 0 && x < W && y < H) { blocked[idx(x, y)] = 0; cells.push(idx(x, y)); }
    }
    doorCells[d.id] = cells;
  }
  for (const o of scn.obstacles) fill(o, 1);
  const slotById = Object.fromEntries(scn.slots.map((s) => [s.id, s]));
  const standRects = {};
  scn.stands.forEach((st, i) => {
    const sl = slotById[assignment[st.id]];
    if (!sl) return;
    standRects[st.id] = { x: sl.x, y: sl.y, w: sl.w, h: sl.h, slot: sl.id };
    fill(sl, 1, i);
  });

  // Celle di accesso (libere e adiacenti al bordo) e fascia frontale (entro 2 m dal bordo).
  const access = {}, frontage = {}, openSides = {};
  const zoneLists = Array.from({ length: N }, () => null);
  scn.stands.forEach((st, si) => {
    const r = standRects[st.id];
    if (!r) return;
    const acc = [];
    const sides = { n: [0, 0], s: [0, 0], w: [0, 0], e: [0, 0] };
    const test = (x, y, side) => {
      if (x < 0 || y < 0 || x >= W || y >= H) { sides[side][1]++; return; }
      sides[side][1]++;
      if (!blocked[idx(x, y)]) { acc.push(idx(x, y)); sides[side][0]++; }
    };
    for (let x = r.x; x < r.x + r.w; x++) { test(x, r.y - 1, 'n'); test(x, r.y + r.h, 's'); }
    for (let y = r.y; y < r.y + r.h; y++) { test(r.x - 1, y, 'w'); test(r.x + r.w, y, 'e'); }
    access[st.id] = acc;
    openSides[st.id] = Object.values(sides).filter(([free, tot]) => tot && free / tot >= 0.5).length;
    const fr = [];
    for (let y = r.y - 2; y < r.y + r.h + 2; y++) for (let x = r.x - 2; x < r.x + r.w + 2; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = idx(x, y);
      if (blocked[i]) continue;
      fr.push(i);
      (zoneLists[i] ||= []).push(si);
    }
    frontage[st.id] = fr;
  });

  return { W, H, N, blocked, owner, idx, doorCells, standRects, access, frontage, openSides, zoneLists };
}

// Heap binario minimale per Dijkstra.
class Heap {
  constructor() { this.k = []; this.v = []; }
  push(key, val) {
    const k = this.k, v = this.v; let i = k.length; k.push(key); v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v; const top = v[0]; const lk = k.pop(), lv = v.pop();
    if (k.length) {
      let i = 0; const n = k.length;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= lk) break; k[i] = k[c]; v[i] = v[c]; i = c; }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
  get size() { return this.k.length; }
}

export function canStep(g, x, y, dx, dy) {
  const nx = x + dx, ny = y + dy;
  if (nx < 0 || ny < 0 || nx >= g.W || ny >= g.H) return false;
  if (g.blocked[ny * g.W + nx]) return false;
  if (dx && dy && (g.blocked[y * g.W + nx] || g.blocked[ny * g.W + x])) return false; // niente tagli d'angolo
  return true;
}

// Distanza percorribile (m) da ogni cella all'insieme di celle sorgente.
export function distanceField(g, sources) {
  const dist = new Float32Array(g.N).fill(Infinity);
  const heap = new Heap();
  for (const s of sources) { dist[s] = 0; heap.push(0, s); }
  while (heap.size) {
    const c = heap.pop();
    const d = dist[c];
    const x = c % g.W, y = (c / g.W) | 0;
    for (const [dx, dy, cost] of NEIGHBORS) {
      if (!canStep(g, x, y, dx, dy)) continue;
      const n = (y + dy) * g.W + x + dx;
      const nd = d + cost;
      if (nd < dist[n] - 1e-6) { dist[n] = nd; heap.push(nd, n); }
    }
  }
  return dist;
}

export function buildFields(scn, g) {
  const fields = {};
  for (const st of scn.stands) if (g.access[st.id]) fields[st.id] = distanceField(g, g.access[st.id]);
  for (const d of scn.doors) if (d.kind !== 'ingresso') fields['exit:' + d.id] = distanceField(g, g.doorCells[d.id]);
  return fields;
}

// Linea di vista tra due celle: falsa se attraversa una cella bloccata (pareti escluse dagli estremi).
export function lineOfSight(g, x0, y0, x1, y1, ignoreOwner = -1) {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy, x = x0, y = y0;
  for (let guard = 0; guard < 1000; guard++) {
    if (x === x1 && y === y1) return true;
    if (!(x === x0 && y === y0)) {
      const i = y * g.W + x;
      if (g.blocked[i] && g.owner[i] !== ignoreOwner) return false;
    }
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
  return false;
}

// Centro interno di una porta (una cella verso l'interno del padiglione).
export function doorViewpoint(g, door) {
  let cx = Math.floor(door.x + door.w / 2), cy = Math.floor(door.y + door.h / 2);
  cx = Math.min(g.W - 1, Math.max(0, cx)); cy = Math.min(g.H - 1, Math.max(0, cy));
  if (cy === 0) cy = 1; else if (cy === g.H - 1) cy = g.H - 2;
  if (cx === 0) cx = 1; else if (cx === g.W - 1) cx = g.W - 2;
  return [cx, cy];
}
