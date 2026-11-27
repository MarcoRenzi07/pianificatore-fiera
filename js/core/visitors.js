// Modulo "simulazione visitatori": agenti con origine, mete, tempi di sosta e uscita.
// Gli agenti (porta di ingresso, istante di arrivo, velocità, mete, soste) dipendono SOLO dal seme
// e dai parametri, non dalla disposizione: così due configurazioni si confrontano con le stesse persone.
// La disposizione cambia la geometria, quindi percorsi, tempi, affollamento e passaggi.

import { createRng } from './rng.js';
import { NEIGHBORS, canStep } from './grid.js';

export const WAIT = 0, WALK = 1, DWELL = 2, DONE = 3;

export function generateAgents(scn, params) {
  const rng = createRng(params.seed);
  const entries = scn.doors.filter((d) => d.kind !== 'uscita');
  const agents = [];
  for (let i = 0; i < params.agents; i++) {
    const door = rng.pickWeighted(entries, (d) => d.share ?? 1);
    const t0 = Math.floor(rng.next() * params.spawnWindow);
    const speed = rng.range(0.9, 1.4); // m/s
    const k = rng.int(1, 4);
    const pool = scn.stands.slice();
    const itinerary = [];
    for (let j = 0; j < k && pool.length; j++) {
      const st = rng.pickWeighted(pool, (s) => s.attract);
      pool.splice(pool.indexOf(st), 1);
      itinerary.push({ standId: st.id, dwell: rng.int(20, 90) });
    }
    agents.push({ id: i, doorId: door.id, doorPick: rng.next(), t0, speed, itinerary, jx: rng.range(-0.32, 0.32), jy: rng.range(-0.32, 0.32) });
  }
  return agents;
}

// Fattore di velocità in base alle persone nelle 3x3 celle intorno (1 cella = 1 m²).
// Fino a 3 persone: velocità piena; poi -12% per persona, minimo 30%. Sotto 0,75 l'agente è "in congestione".
export function crowdFactor(count) { return count <= 3 ? 1 : Math.max(0.3, 1 - 0.12 * (count - 3)); }
export const CONGESTED_BELOW = 0.75;

export class Simulation {
  constructor(scn, grid, fields, agents, params) {
    this.scn = scn; this.g = grid; this.fields = fields; this.params = params;
    this.standIndex = Object.fromEntries(scn.stands.map((s, i) => [s.id, i]));
    this.S = scn.stands.length;
    this.exits = scn.doors.filter((d) => d.kind !== 'ingresso').map((d) => 'exit:' + d.id);
    const n = agents.length;
    this.agents = agents;
    this.state = new Uint8Array(n);
    this.cell = new Int32Array(n).fill(-1);
    this.next = new Int32Array(n).fill(-1);
    this.prog = new Float32Array(n);
    this.leg = new Int16Array(n);
    this.target = new Array(n).fill(null);
    this.dwellLeft = new Int16Array(n);
    this.factor = new Float32Array(n).fill(1);
    this.seen = new Uint8Array(n * this.S);
    this.occ = new Int16Array(grid.N);
    this.density = new Float32Array(grid.N);
    this.flowX = new Float32Array(grid.N);
    this.flowY = new Float32Array(grid.N);
    this.visits = new Int32Array(this.S);
    this.zoneTicks = new Int32Array(this.S);
    this.zoneCongested = new Int32Array(this.S);
    this.movingTicks = 0; this.congestedTicks = 0; this.unreachable = 0;
    this.finished = 0; this.tripTimeSum = 0; this.arrivalTick = new Int32Array(n);
    this.t = 0;
  }

  _chooseExit(cell) {
    let best = null, bd = Infinity;
    for (const e of this.exits) { const d = this.fields[e][cell]; if (d < bd) { bd = d; best = e; } }
    return best;
  }

  _nextTarget(a) {
    const it = this.agents[a].itinerary;
    while (this.leg[a] < it.length) {
      const sid = it[this.leg[a]].standId;
      const f = this.fields[sid];
      if (f && Number.isFinite(f[this.cell[a]])) return sid;
      this.unreachable++; this.leg[a]++;
    }
    return this._chooseExit(this.cell[a]);
  }

  _bestNeighbor(c, f) {
    const g = this.g, x = c % g.W, y = (c / g.W) | 0, here = f[c];
    let best = -1, bs = Infinity;
    for (const [dx, dy] of NEIGHBORS) {
      if (!canStep(g, x, y, dx, dy)) continue;
      const n = (y + dy) * g.W + x + dx;
      if (!(f[n] < here)) continue;
      const s = f[n] + 0.35 * this.occ[n];
      if (s < bs) { bs = s; best = n; }
    }
    return best;
  }

  step() {
    const g = this.g, occ = this.occ, W = g.W;
    occ.fill(0);
    for (let a = 0; a < this.agents.length; a++) if (this.state[a] === WALK || this.state[a] === DWELL) occ[this.cell[a]]++;
    for (let a = 0; a < this.agents.length; a++) {
      const st = this.state[a];
      if (st === DONE) continue;
      const ag = this.agents[a];
      if (st === WAIT) {
        if (this.t < ag.t0) continue;
        const cells = g.doorCells[ag.doorId];
        this.cell[a] = cells[Math.min(cells.length - 1, Math.floor(ag.doorPick * cells.length))];
        this.state[a] = WALK; this.leg[a] = 0; this.arrivalTick[a] = this.t;
        this.target[a] = this._nextTarget(a); this.next[a] = -1; this.prog[a] = 0;
        continue;
      }
      const c = this.cell[a];
      // fascia frontale: passaggi unici e affollamento davanti agli stand
      const zl = g.zoneLists[c];
      const x = c % W, y = (c / W) | 0;
      let crowd = 0;
      for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) {
        if (xx >= 0 && yy >= 0 && xx < W && yy < g.H) crowd += occ[yy * W + xx];
      }
      const fct = crowdFactor(crowd);
      this.factor[a] = fct;
      if (zl) for (const si of zl) {
        this.seen[a * this.S + si] = 1; this.zoneTicks[si]++;
        if (fct < CONGESTED_BELOW) this.zoneCongested[si]++;
      }
      this.density[c] += 1;
      if (st === DWELL) {
        if (--this.dwellLeft[a] <= 0) {
          this.leg[a]++; this.state[a] = WALK; this.target[a] = this._nextTarget(a); this.next[a] = -1; this.prog[a] = 0;
        }
        continue;
      }
      // WALK
      const tgt = this.target[a];
      const f = this.fields[tgt];
      if (!f || f[c] === 0) {
        if (tgt && !tgt.startsWith('exit:')) {
          this.visits[this.standIndex[tgt]]++;
          this.state[a] = DWELL; this.dwellLeft[a] = ag.itinerary[this.leg[a]].dwell;
        } else {
          this.state[a] = DONE; this.finished++; this.tripTimeSum += this.t - this.arrivalTick[a];
        }
        continue;
      }
      this.movingTicks++;
      if (fct < CONGESTED_BELOW) this.congestedTicks++;
      if (this.next[a] < 0) {
        this.next[a] = this._bestNeighbor(c, f);
        if (this.next[a] < 0) { this.state[a] = DONE; this.unreachable++; continue; }
      }
      const nx = this.next[a];
      const len = (nx % W !== x && ((nx / W) | 0) !== y) ? Math.SQRT2 : 1;
      this.prog[a] += (ag.speed * fct) / len;
      if (this.prog[a] >= 1) {
        this.flowX[c] += (nx % W) - x; this.flowY[c] += ((nx / W) | 0) - y;
        this.cell[a] = nx; this.prog[a] = 0; this.next[a] = -1;
      }
    }
    this.t++;
  }

  run(ticks) { for (let i = 0; i < ticks; i++) this.step(); return this; }

  get done() { return this.t >= this.params.duration; }

  // Posizione di disegno (metri, centro cella + scostamento personale).
  position(a) {
    const g = this.g, c = this.cell[a];
    if (c < 0) return null;
    let x = (c % g.W) + 0.5, y = ((c / g.W) | 0) + 0.5;
    const n = this.next[a];
    if (n >= 0) { const p = this.prog[a]; x += ((n % g.W) + 0.5 - x) * p; y += (((n / g.W) | 0) + 0.5 - y) * p; }
    const ag = this.agents[a];
    return [x + ag.jx, y + ag.jy];
  }

  counts() {
    let wait = 0, walk = 0, dwell = 0, done = 0;
    for (const s of this.state) { if (s === WAIT) wait++; else if (s === WALK) walk++; else if (s === DWELL) dwell++; else done++; }
    return { wait, walk, dwell, done };
  }

  passes() {
    const out = new Int32Array(this.S);
    for (let a = 0; a < this.agents.length; a++) for (let s = 0; s < this.S; s++) out[s] += this.seen[a * this.S + s];
    return out;
  }
}
