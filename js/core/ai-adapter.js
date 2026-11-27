// Punto di integrazione FUTURO per un modello AI che riformuli le spiegazioni.
// Stato attuale: NON collegato. Nessuna chiave nel browser, nessuna chiamata di rete.
//
// Architettura prevista (quattro moduli separati, già distinti nel codice):
//   1. simulazione visitatori  -> js/core/visitors.js
//   2. calcolo acustico        -> js/core/acoustics.js
//   3. ricerca disposizioni    -> js/core/search.js
//   4. spiegazione             -> js/core/explain.js (regole locali) + questo adattatore
//
// Per collegare un modello: esporre un endpoint sul proprio server (es. POST /api/spiegazione)
// che tenga la chiave lato server, riceva SOLO i numeri già calcolati (punteggi, metriche per stand)
// e restituisca testo. Il browser non deve mai contenere chiavi né chiamare servizi a pagamento
// senza un accordo esplicito.

export const aiProvider = {
  connected: false,
  name: 'nessuno',
  describe() {
    return 'Nessun modello AI collegato: le spiegazioni sono generate da regole locali sui risultati della simulazione.';
  },
  async rewrite(/* payload */) {
    throw new Error('Integrazione AI non configurata in questo prototipo.');
  },
};
