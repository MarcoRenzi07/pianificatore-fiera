// Prezzi INDICATIVI del modello: superficie × tariffa base × (1 + somma degli aggiustamenti).
// Non sono prezzi di mercato verificati. L'organizzatore può sostituire la proposta con un proprio valore.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round50 = (v) => Math.round(v / 50) * 50;

export function median(values) {
  const s = values.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function priceStand(scn, evaluation, standId) {
  const ps = evaluation.perStand[standId];
  const st = scn.stands.find((s) => s.id === standId);
  const rate = Number(scn.pricing.baseRate) || 0;
  const base = ps.area * rate;
  const med = median(Object.values(evaluation.perStand).map((p) => p.share)) || 1e-9;
  const factors = [];
  const rel = ps.share / med - 1;
  factors.push({ key: 'passaggi', label: 'Passaggi simulati', pct: clamp(0.25 * rel, -0.2, 0.2),
    why: `${Math.round(ps.share * 100)}% degli agenti passa davanti allo stand (mediana ${Math.round(med * 100)}%)` });
  factors.push({ key: 'lati', label: 'Lati liberi', pct: 0.04 * clamp(ps.openSides - 1, 0, 3),
    why: `${ps.openSides} ${ps.openSides === 1 ? 'lato aperto' : 'lati aperti'} sul corridoio` });
  factors.push({ key: 'vista', label: 'Visibilità dagli ingressi', pct: 0.08 * ps.los,
    why: ps.losCount ? `visibile da ${ps.losCount} ingress${ps.losCount === 1 ? 'o' : 'i'}` : 'non visibile direttamente dagli ingressi' });
  factors.push({ key: 'rumore', label: 'Esposizione al rumore', pct: -0.1 * (ps.exposure / 100) * (0.5 + 0.5 * st.sensitivity),
    why: `indice di rumore ${Math.round(ps.exposure)}/100 davanti allo stand, sensibilità ${Math.round(st.sensitivity * 100)}%` });
  factors.push({ key: 'affollamento', label: 'Affollamento davanti allo stand', pct: -0.12 * clamp(ps.zoneCongestion / 0.5, 0, 1),
    why: `${Math.round(ps.zoneCongestion * 100)}% del tempo con folla rallentata nella fascia frontale` });
  const adj = factors.reduce((a, f) => a + f.pct, 0);
  const proposal = round50(base * (1 + adj));
  const override = scn.pricing.overrides[standId];
  const hasOverride = typeof override === 'number' && Number.isFinite(override) && override >= 0;
  return {
    area: ps.area, rate, base, factors, adjustment: adj, proposal,
    low: round50(proposal * 0.92), high: round50(proposal * 1.08),
    override: hasOverride ? override : null,
    final: hasOverride ? override : proposal,
    perSqm: (hasOverride ? override : proposal) / ps.area,
  };
}

export function formatEuro(v) {
  return new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v);
}
