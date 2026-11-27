// Pianta 2D su canvas. Disegna solo: non calcola nulla del modello.
// Le posizioni animate degli stand (vm.rects) servono alla resa; la selezione col clic usa sempre
// i lotti reali della configurazione (hitTest con l'assegnazione vera).
import { C, SECTOR_COLORS, RAMPS, rampRgb, rampCss, mixHex } from './palette.js';

const FONT_SIGN = '"Barlow Condensed", "Arial Narrow", system-ui, sans-serif';
const FONT_TEXT = '"Barlow", system-ui, sans-serif';

export class PlanView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cssW = 0; this.cssH = 0; this.dpr = 1;
    this.fit = { s: 10, ox: 0, oy: 0 };
  }

  resize(cssW, cssH, hall) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cssW !== this.cssW || cssH !== this.cssH || dpr !== this.dpr) {
      this.cssW = cssW; this.cssH = cssH; this.dpr = dpr;
      this.canvas.width = Math.round(cssW * dpr); this.canvas.height = Math.round(cssH * dpr);
      this.canvas.style.width = cssW + 'px'; this.canvas.style.height = cssH + 'px';
    }
    const pad = Math.max(12, Math.min(36, cssW * 0.025));
    const s = Math.min((cssW - pad * 2) / hall.w, (cssH - pad * 2) / hall.h);
    this.fit = { s, ox: (cssW - hall.w * s) / 2, oy: (cssH - hall.h * s) / 2 };
  }

  toModel(px, py) { const { s, ox, oy } = this.fit; return [(px - ox) / s, (py - oy) / s]; }

  hitTest(scn, assignment, px, py) {
    const [mx, my] = this.toModel(px, py);
    const slots = Object.fromEntries(scn.slots.map((s) => [s.id, s]));
    for (const st of scn.stands) {
      const r = slots[assignment[st.id]];
      if (r && mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h) return st.id;
    }
    return null;
  }

  draw(vm) {
    const { ctx, dpr } = this;
    const { s, ox, oy } = this.fit;
    const { scn } = vm;
    const W = scn.hall.w, H = scn.hall.h;
    const X = (m) => ox + m * s, Y = (m) => oy + m * s;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);

    // pavimento del padiglione
    ctx.fillStyle = C.hall;
    ctx.fillRect(X(0), Y(0), W * s, H * s);

    if (vm.bgImage && scn.background) {
      const b = scn.background;
      ctx.globalAlpha = b.opacity ?? 0.5;
      ctx.drawImage(vm.bgImage, X(b.x), Y(b.y), b.w * s, b.h * s);
      ctx.globalAlpha = 1;
    }

    // livelli di dati sul pavimento (immagini W×H ingrandite con interpolazione: sfumature continue)
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    for (const fl of vm.floorLayers || []) {
      if (!fl.img || fl.alpha <= 0.001) continue;
      ctx.globalAlpha = fl.alpha;
      ctx.drawImage(fl.img, X(0), Y(0), W * s, H * s);
    }
    ctx.globalAlpha = 1;

    // corridoi e reticolo da 5 m
    if (vm.showAisles) {
      ctx.fillStyle = C.aisle;
      ctx.beginPath();
      for (const c of scn.corridors) ctx.rect(X(c.x), Y(c.y), c.w * s, c.h * s);
      ctx.fill('nonzero'); // unione: gli incroci non diventano più scuri
    }
    ctx.strokeStyle = C.grid; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 5; x < W; x += 5) { ctx.moveTo(X(x) + 0.5, Y(0)); ctx.lineTo(X(x) + 0.5, Y(H)); }
    for (let y = 5; y < H; y += 5) { ctx.moveTo(X(0), Y(y) + 0.5); ctx.lineTo(X(W), Y(y) + 0.5); }
    ctx.stroke();

    // nomi dei corridoi, come la segnaletica a pavimento
    if (vm.showAisles && s >= 9) {
      ctx.fillStyle = C.aisleText;
      ctx.font = `600 ${Math.round(Math.max(11, s * 0.95))}px ${FONT_SIGN}`;
      for (const c of scn.corridors) {
        if (c.h >= c.w) continue;
        const tw = ctx.measureText(c.name).width;
        const lx = c.h > 6 ? X(c.x + 1.2) : X(c.x + c.w / 2) - tw / 2;
        const ly = c.h > 6 ? Y(c.y + c.h - 2) : Y(c.y + c.h / 2) + s * 0.35;
        ctx.fillText(c.name, lx, ly);
      }
    }

    // frecce dei flussi
    if (vm.flow && vm.flow.alpha > 0.01) this._flow(vm, X, Y, s);

    // anelli delle sorgenti sonore
    if (vm.noiseRings && vm.noiseRings.alpha > 0.01) this._rings(vm, X, Y, s);

    // lotti liberi
    const used = new Set(Object.values(vm.assignment));
    ctx.setLineDash([4, 4]); ctx.strokeStyle = C.slotFree; ctx.lineWidth = 1;
    for (const sl of scn.slots) {
      if (used.has(sl.id)) continue;
      ctx.strokeRect(X(sl.x) + 0.5, Y(sl.y) + 0.5, sl.w * s - 1, sl.h * s - 1);
      ctx.fillStyle = C.slotFree;
      ctx.font = `600 ${Math.round(Math.max(11, s * 1.1))}px ${FONT_SIGN}`;
      ctx.fillText(sl.id, X(sl.x) + s * 0.6, Y(sl.y) + s * 1.6);
    }
    ctx.setLineDash([]);

    // origini degli stand spostati (confronto): sotto gli stand
    if (vm.ghosts && vm.ghosts.length) this._ghostOrigins(vm, X, Y, s);

    // ostacoli
    for (const ob of scn.obstacles) {
      ctx.fillStyle = C.obstacle;
      ctx.fillRect(X(ob.x), Y(ob.y), ob.w * s, ob.h * s);
      if (ob.w * s > 40 && ob.h * s > 16) {
        const fsz = Math.round(Math.max(11, s * 0.9));
        ctx.fillStyle = C.inkSoft; ctx.font = `600 ${fsz}px ${FONT_SIGN}`;
        const lines = Math.max(1, Math.floor((ob.h * s - 6) / (fsz * 1.1)));
        wrap(ctx, ob.name, X(ob.x) + 4, Y(ob.y) + fsz + 2, ob.w * s - 8, fsz * 1.05, Math.min(3, lines));
      }
    }

    // stand
    for (const st of scn.stands) {
      const r = vm.rects[st.id]; if (!r) continue;
      this._stand(vm, st, r, X, Y, s);
    }

    // frecce degli spostamenti: sopra gli stand, con alone bianco
    if (vm.ghosts && vm.ghosts.length) this._ghostArrows(vm, X, Y, s);

    // muri con le aperture delle porte
    this._walls(vm, X, Y, s);

    // persone
    if (vm.agents && vm.agents.count) this._agents(vm, X, Y, s);

    // selezione sopra tutto
    const sel = vm.selected && vm.rects[vm.selected];
    if (sel) {
      const lw = Math.max(3, s * 0.32);
      ctx.strokeStyle = C.tape; ctx.lineWidth = lw;
      ctx.strokeRect(X(sel.x) - lw / 2, Y(sel.y) - lw / 2, sel.w * s + lw, sel.h * s + lw);
      ctx.strokeStyle = 'rgba(131,235,211,0.35)'; ctx.lineWidth = 1;
      ctx.strokeRect(X(sel.x) - lw * 1.8, Y(sel.y) - lw * 1.8, sel.w * s + lw * 3.6, sel.h * s + lw * 3.6);
    }
  }

  _stand(vm, st, r, X, Y, s) {
    const ctx = this.ctx;
    const intro = vm.intro ? vm.intro[st.id] ?? 1 : 1;
    if (intro <= 0) return;
    const cx = X(r.x + r.w / 2), cy = Y(r.y + r.h / 2);
    ctx.save();
    if (intro < 1) { ctx.globalAlpha = intro; ctx.translate(cx, cy); ctx.scale(0.85 + 0.15 * intro, 0.85 + 0.15 * intro); ctx.translate(-cx, -cy); }
    const x = X(r.x), y = Y(r.y), w = r.w * s, h = r.h * s;
    const sector = SECTOR_COLORS[st.sector] || '#888';
    let fill = C.paper;
    if (vm.layer === 'price' && vm.prices && vm.prices[st.id] != null) fill = rampCss(RAMPS.price, vm.prices[st.id]);
    else if (vm.layer === 'layout') fill = mixHex(C.paper, sector, 0.16);
    else fill = 'rgba(34,56,74,0.92)';
    ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
    // fascia del settore
    const fh = Math.max(3, s * 0.85);
    ctx.fillStyle = sector; ctx.fillRect(x, y, w, fh);
    ctx.strokeStyle = C.standLine; ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    if (vm.moved && vm.moved.has(st.id)) {
      ctx.setLineDash([6, 4]); ctx.strokeStyle = C.sign; ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 3, y + fh + 3, w - 6, h - fh - 6); ctx.setLineDash([]);
    }
    // testi: numero del lotto grande, nome, valore del livello
    const pad = Math.max(4, s * 0.55);
    const numSize = Math.round(Math.max(13, Math.min(26, s * 2)));
    const dark = vm.layer === 'price' && vm.prices && vm.prices[st.id] > 0.62; // stand chiaro: testo scuro
    ctx.fillStyle = dark ? '#0D1722' : C.ink;
    ctx.font = `700 ${numSize}px ${FONT_SIGN}`;
    ctx.fillText(r.slot, x + pad, y + fh + pad + numSize * 0.8);
    const nameSize = Math.round(Math.max(11, Math.min(15, s * 1.05)));
    const valSize = Math.round(Math.max(11, Math.min(15, s * 1.1)));
    const bottomY = y + h - pad;                       // linea di base del valore
    let textBottom = y + fh + pad + numSize * 0.8;     // fine del numero del lotto
    const v = vm.standLabel && vm.standLabel(st.id);
    const room = (bottomY - valSize - 4) - textBottom; // spazio per il nome sopra il valore
    if (w > 54 && room > nameSize * 1.1) {
      ctx.font = `500 ${nameSize}px ${FONT_TEXT}`;
      const lines = Math.max(1, Math.min(2, Math.floor(room / (nameSize * 1.15))));
      textBottom = wrap(ctx, st.name, x + pad, textBottom + nameSize * 1.3, w - pad * 2, nameSize * 1.15, lines);
    }
    if (v && bottomY - valSize >= textBottom + 2) {
      ctx.font = `600 ${valSize}px ${FONT_SIGN}`;
      ctx.fillStyle = dark ? '#0D1722' : C.inkSoft;
      ctx.fillText(fit(ctx, v, w - pad * 2), x + pad, bottomY);
    }
    ctx.restore();
  }

  _walls(vm, X, Y, s) {
    const ctx = this.ctx, scn = vm.scn, W = scn.hall.w, H = scn.hall.h;
    const t = Math.max(3, s * 0.45);
    ctx.fillStyle = C.wall;
    // ogni lato come segmenti di celle, saltando le porte
    const isDoor = (x, y) => scn.doors.some((d) => x >= d.x && x < d.x + d.w && y >= d.y && y < d.y + d.h);
    for (let x = 0; x < W; x++) {
      if (!isDoor(x, 0)) ctx.fillRect(X(x), Y(0), s + 0.5, t);
      if (!isDoor(x, H - 1)) ctx.fillRect(X(x), Y(H) - t, s + 0.5, t);
    }
    for (let y = 0; y < H; y++) {
      if (!isDoor(0, y)) ctx.fillRect(X(0), Y(y), t, s + 0.5);
      if (!isDoor(W - 1, y)) ctx.fillRect(X(W) - t, Y(y), t, s + 0.5);
    }
    // porte: soglia colorata e frecce del verso di percorrenza
    for (const d of scn.doors) {
      const col = d.kind === 'uscita' ? C.exit : d.kind === 'ingresso' ? C.entry : C.both;
      const horiz = d.h === 1 && (d.y === 0 || d.y === H - 1);
      const x0 = X(d.x), y0 = Y(d.y), w = d.w * s, h = d.h * s;
      ctx.fillStyle = col;
      if (horiz) ctx.fillRect(x0, d.y === 0 ? y0 : Y(H) - t * 0.6, w, t * 0.6);
      else ctx.fillRect(d.x === 0 ? x0 : X(W) - t * 0.6, y0, t * 0.6, h);
      // etichetta
      ctx.font = `600 ${Math.round(Math.max(11, s * 1.0))}px ${FONT_SIGN}`;
      const tw = ctx.measureText(d.name).width;
      let lx, ly;
      if (horiz) { lx = x0 + w / 2 - tw / 2; ly = d.y === 0 ? y0 + t + s * 1.3 : Y(H) - t - s * 0.6; }
      else { lx = d.x === 0 ? x0 + t + 4 : X(W) - t - tw - 4; ly = y0 + h / 2 + s * 0.35; }
      lx = Math.max(X(0) + 2, Math.min(X(W) - tw - 2, lx));
      ctx.fillStyle = 'rgba(13,23,34,0.85)';
      ctx.fillRect(lx - 3, ly - s * 0.95, tw + 6, s * 1.25);
      ctx.fillStyle = col; ctx.fillText(d.name, lx, ly);
    }
  }

  _agents(vm, X, Y, s) {
    const ctx = this.ctx, a = vm.agents;
    const r = Math.max(1.6, s * 0.24);
    const groups = [[1, C.walker], [2, C.sign], [3, C.warn]];
    for (const [code, color] of groups) {
      ctx.fillStyle = color; ctx.beginPath();
      for (let i = 0; i < a.count; i++) {
        if (a.kind[i] !== code) continue;
        const px = X(a.xy[i * 2]), py = Y(a.xy[i * 2 + 1]);
        ctx.moveTo(px + r, py); ctx.arc(px, py, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  _flow(vm, X, Y, s) {
    const ctx = this.ctx, { fx, fy, alpha } = vm.flow, W = vm.scn.hall.w, H = vm.scn.hall.h;
    const B = 2; let max = 0; const cells = [];
    for (let by = 0; by < H; by += B) for (let bx = 0; bx < W; bx += B) {
      let sx = 0, sy = 0;
      for (let y = by; y < Math.min(H, by + B); y++) for (let x = bx; x < Math.min(W, bx + B); x++) { sx += fx[y * W + x]; sy += fy[y * W + x]; }
      const m = Math.hypot(sx, sy); if (m > max) max = m; cells.push([bx, by, sx, sy, m]);
    }
    if (!max) return;
    const phase = vm.flowPhase || 0;
    for (const [bx, by, sx, sy, m] of cells) {
      if (m < max * 0.04) continue;
      const t = Math.sqrt(m / max), ux = sx / m, uy = sy / m;
      const cx = X(bx + B / 2), cy = Y(by + B / 2);
      const len = (0.4 + 0.55 * t) * B * s * 0.5;
      // la freccia scorre lungo la propria direzione: mostra il verso del flusso senza inventare dati
      const shift = ((phase * (0.5 + t)) % 1 - 0.5) * B * s * 0.35;
      const hx = cx + ux * (len + shift), hy = cy + uy * (len + shift);
      const tx = cx - ux * (len - shift), ty = cy - uy * (len - shift);
      ctx.globalAlpha = alpha * (0.3 + 0.7 * t);
      ctx.strokeStyle = C.sign; ctx.lineWidth = Math.max(1, s * 0.14 * (0.7 + t));
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy);
      const hs = Math.max(3, s * 0.4);
      ctx.moveTo(hx, hy); ctx.lineTo(hx - ux * hs - uy * hs * 0.55, hy - uy * hs + ux * hs * 0.55);
      ctx.moveTo(hx, hy); ctx.lineTo(hx - ux * hs + uy * hs * 0.55, hy - uy * hs - ux * hs * 0.55);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  _rings(vm, X, Y, s) {
    const ctx = this.ctx, { sources, phase, alpha } = vm.noiseRings;
    for (const src of sources) {
      const r = vm.rects[src.id]; if (!r) continue;
      const cx = X(r.x + r.w / 2), cy = Y(r.y + r.h / 2);
      const n = Math.max(1, Math.round(src.level * 4));
      for (let k = 0; k < n; k++) {
        const p = ((phase + k / n) % 1);
        const rad = (Math.max(r.w, r.h) * 0.5 + p * 9 * (0.6 + src.level)) * s;
        ctx.globalAlpha = alpha * (1 - p) * 0.55 * Math.min(1, src.level + 0.2);
        ctx.strokeStyle = C.noiseRing; ctx.lineWidth = Math.max(1, s * 0.12);
        ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  _ghostOrigins(vm, X, Y, s) {
    const ctx = this.ctx;
    for (const g of vm.ghosts) {
      const a = g.from;
      ctx.save();
      ctx.globalAlpha = g.alpha ?? 1;
      ctx.fillStyle = 'rgba(131,235,211,0.10)';
      ctx.fillRect(X(a.x), Y(a.y), a.w * s, a.h * s);
      ctx.setLineDash([5, 4]); ctx.strokeStyle = C.sign; ctx.lineWidth = 1.4;
      ctx.strokeRect(X(a.x) + 0.5, Y(a.y) + 0.5, a.w * s - 1, a.h * s - 1);
      ctx.restore();
    }
  }

  _ghostArrows(vm, X, Y, s) {
    const ctx = this.ctx;
    for (const g of vm.ghosts) {
      const a = g.from, b = g.to, p = g.progress ?? 1;
      if (p <= 0.01) continue;
      const x1 = X(a.x + a.w / 2), y1 = Y(a.y + a.h / 2), x2 = X(b.x + b.w / 2), y2 = Y(b.y + b.h / 2);
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, dx = x2 - x1, dy = y2 - y1;
      const cxp = mx - dy * 0.2, cyp = my + dx * 0.2;
      const pts = [];
      const steps = 48;
      // la freccia si ferma sul bordo dello stand di arrivo, per non coprire numero e nome
      const bx0 = X(b.x) - 2, by0 = Y(b.y) - 2, bx1 = X(b.x + b.w) + 2, by1 = Y(b.y + b.h) + 2;
      const inDest = (q) => q[0] > bx0 && q[0] < bx1 && q[1] > by0 && q[1] < by1;
      for (let i = 0; i <= Math.round(steps * p); i++) {
        const t = i / steps;
        const q = [(1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * cxp + t * t * x2, (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * cyp + t * t * y2];
        if (i > 2 && inDest(q)) { pts.push(q); break; }
        pts.push(q);
      }
      if (pts.length < 2) continue;
      const path = () => { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const q of pts) ctx.lineTo(q[0], q[1]); };
      ctx.save();
      ctx.globalAlpha = g.alpha ?? 1;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      path(); ctx.strokeStyle = 'rgba(13,23,34,0.85)'; ctx.lineWidth = Math.max(5, s * 0.5); ctx.stroke();
      path(); ctx.strokeStyle = C.sign; ctx.lineWidth = Math.max(2, s * 0.2); ctx.stroke();
      // punto di partenza
      ctx.fillStyle = C.sign; ctx.beginPath(); ctx.arc(x1, y1, Math.max(3, s * 0.3), 0, Math.PI * 2); ctx.fill();
      if (p > 0.97) {
        const [ex, ey] = pts[pts.length - 1], [px, py] = pts[Math.max(0, pts.length - 4)];
        const ang = Math.atan2(ey - py, ex - px), hs = Math.max(10, s * 1.1);
        const head = () => { ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - hs * Math.cos(ang - 0.42), ey - hs * Math.sin(ang - 0.42)); ctx.lineTo(ex - hs * Math.cos(ang + 0.42), ey - hs * Math.sin(ang + 0.42)); ctx.closePath(); };
        head(); ctx.strokeStyle = 'rgba(13,23,34,0.85)'; ctx.lineWidth = 3; ctx.stroke();
        head(); ctx.fillStyle = C.sign; ctx.fill();
      }
      ctx.restore();
    }
  }
}

// Immagine W×H di un livello (un pixel per cella), riusata dalla pianta e dal pavimento 3D.
export function layerImage(scn, values, stops, { max = 100, sqrt = false, alphaFloor = 0 } = {}) {
  const W = scn.hall.w, H = scn.hall.h;
  // canvas normale quando c'è il DOM: serve anche come texture del pavimento 3D
  const cv = typeof document !== 'undefined' ? Object.assign(document.createElement('canvas'), { width: W, height: H }) : new OffscreenCanvas(W, H);
  const cx = cv.getContext('2d');
  const img = cx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    let v = values[i] / (max || 1); if (sqrt) v = Math.sqrt(Math.max(0, v));
    v = Math.max(0, Math.min(1, v));
    const [r, g, b] = rampRgb(stops, v);
    img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = v < 0.015 ? 0 : Math.round(255 * Math.max(alphaFloor, Math.min(1, 0.35 + v)));
  }
  cx.putImageData(img, 0, 0);
  return cv;
}

function fit(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

function wrap(ctx, text, x, y, maxW, lh, maxLines) {
  // scrive al massimo maxLines righe; restituisce la linea di base dell'ultima riga scritta
  const words = text.split(' ');
  let line = '', n = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + ' ' + words[i] : words[i];
    if (ctx.measureText(test).width > maxW && line) {
      n++;
      if (n === maxLines) { ctx.fillText(fit(ctx, line + ' ' + words.slice(i).join(' '), maxW), x, y); return y; }
      ctx.fillText(line, x, y); y += lh; line = words[i];
    } else line = test;
  }
  if (line) ctx.fillText(fit(ctx, line, maxW), x, y);
  return y;
}
