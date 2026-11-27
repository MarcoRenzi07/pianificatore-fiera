// Movimento dell'interfaccia con GSAP (vendor/gsap.min.js).
// Regole: si anima solo ciò che spiega un cambiamento; con "riduci movimento" tutto arriva subito.
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false, addEventListener() {} };

export const motion = {
  get ok() { return !mq.matches && !!window.gsap; },
  get gsap() { return window.gsap; },
  onChange(fn) { mq.addEventListener && mq.addEventListener('change', fn); },
};

// Porta le proprietà di obj ai valori di target: con animazione se permessa, altrimenti subito.
export function tweenObj(obj, target, opts = {}) {
  if (!motion.ok) { Object.assign(obj, target); opts.onUpdate && opts.onUpdate(); opts.onComplete && opts.onComplete(); return null; }
  return motion.gsap.to(obj, { ...target, duration: opts.duration ?? 0.6, ease: opts.ease ?? 'power2.inOut', delay: opts.delay ?? 0, overwrite: 'auto', onUpdate: opts.onUpdate, onComplete: opts.onComplete });
}

// Numeri che contano dal valore mostrato prima al nuovo: rendono visibile cosa è cambiato.
const shown = new Map();
export function countUp(root) {
  root.querySelectorAll('[data-count]').forEach((el) => {
    const key = el.dataset.key || null;
    const to = Number(el.dataset.count);
    const dec = Number(el.dataset.dec || 0);
    const prefix = el.dataset.sign === '1' ? (v) => (v > 0.05 ? '+' : v < -0.05 ? '−' : '±') : () => '';
    const fmt = (v) => prefix(v) + Math.abs(v).toLocaleString('it-IT', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const from = key && shown.has(key) ? shown.get(key) : to;
    if (key) shown.set(key, to);
    el.textContent = fmt(from);
    if (from === to || !motion.ok) { el.textContent = fmt(to); return; }
    const o = { v: from };
    motion.gsap.to(o, { v: to, duration: 0.7, ease: 'power2.out', onUpdate: () => { el.textContent = fmt(o.v); } });
    // un breve segno di cambiamento sul numero
    motion.gsap.fromTo(el, { backgroundColor: 'rgba(245,197,24,0.55)' }, { backgroundColor: 'rgba(245,197,24,0)', duration: 1.1, ease: 'power1.out', clearProps: 'backgroundColor' });
  });
}

// Entrata iniziale: una sola sequenza breve, i controlli restano usabili da subito.
export function intro({ standIds, introState, onUpdate, panels }) {
  if (!motion.ok) { for (const id of standIds) introState[id] = 1; onUpdate(); return; }
  const g = motion.gsap;
  for (const id of standIds) introState[id] = 0;
  const tl = g.timeline({ defaults: { ease: 'power3.out' } });
  standIds.forEach((id, i) => {
    const o = { v: 0 };
    tl.to(o, { v: 1, duration: 0.5, onUpdate: () => { introState[id] = o.v; onUpdate(); } }, 0.05 + i * 0.04);
  });
  if (panels && panels.length) tl.from(panels, { opacity: 0, y: 8, duration: 0.45, stagger: 0.06, clearProps: 'opacity,transform' }, 0);
  return tl;
}
