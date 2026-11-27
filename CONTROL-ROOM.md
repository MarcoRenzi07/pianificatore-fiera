# Adattamento Control Room (27 novembre 2026)

Riferimento: `../claude-control-room/riferimento-control-room.png` e `ISTRUZIONI.md`. Il tema Decision Desk è stato sostituito, non sommato. Copia dello stato precedente: `../fiera-site-backup-2026-11-27-1309-decision-desk/`.

## Cosa è cambiato
- **Tema** (`css/control-room.css`, al posto di `decision-desk.css`)
  - Blu notte `#0D1722`, superfici `#142330` e `#1B2C3A`, testo `#F1F6F8` e `#AFBFCC`, divisori `#324554`.
  - Menta `#83EBD3`, con testo scuro, solo per passo attivo, selezione, percorso e azione principale. Corallo e ambra per svantaggi e calcolo in corso.
  - Caratteri: Barlow, senza serif.
- **Struttura**
  - Barra con percorso a pillole (Prepara, Obiettivi, Simula, Confronta, Stand e prezzi, Report).
  - Barra di contesto sempre visibile: padiglione, disposizione mostrata, obiettivo, differenza, stand spostati, stato del calcolo.
  - Padiglione dominante, pannello contestuale a destra, riproduzione in basso.
  - Colonna a tutta altezza: niente scorrimento della pagina su desktop.
- **Scheda «Stand selezionato»** (`selCard` in `panels.js`)
  - Nome, lotto di origine e di destinazione, motivo e compromesso presi da `describeChange` (stesse soglie del report).
  - Beneficio e svantaggio misurati per lo stand, nelle loro unità; prezzo indicativo; «Genera report».
  - Dice esplicitamente che il contributo del solo spostamento non è isolato.
  - Nel Confronto è in evidenza per default lo spostamento più leggibile, cioè quello con più benefici misurati e meno svantaggi. Gli altri compaiono su richiesta («Tutti gli spostamenti»).
- **Modellino 3D** (`scene3d.js`, stessa interfaccia, stessa geometria e assegnazioni)
  - Ambiente: cemento lucido con giunti, involucro parziale (pareti alte con finestre e pilastri a nord, ovest ed est, parete bassa a sud), nome del padiglione sulla parete di fondo, luce morbida con riflessi d'ambiente, ombre, nebbia leggera.
  - Stand: guscio scuro, pareti interne chiare, insegna scura illuminata proporzionata al fronte con numero del lotto e nome. Arredi per settore, ripetuti lungo i fronti larghi.
  - Persone: figure istanziate (corpo e testa) nelle posizioni del motore; cerchio corallo sotto chi è rallentato dalla folla.
  - Selezione e spostamenti: cornice menta con cartello, origine tratteggiata e una sola freccia verso la destinazione. La camera va verso lo stand in evidenza.
  - Il padiglione aperto dal quartiere parte nel modellino 3D; pianta 2D sempre disponibile.
- **Prestazioni**
  - I pezzi di ogni stand e dell'involucro sono uniti per materiale: da 850 a circa 280 chiamate di disegno.
  - Qualità adattiva: sotto circa 25 fotogrammi al secondo spegne le ombre e riduce la risoluzione. Dettaglio ridotto su telefono.
  - Misurato con la GPU del Mac (Apple M5, Metal): 54-60 fotogrammi al secondo con 288 persone.
- **Pianta, quartiere, confronto affiancato:** colori scuri coerenti. Le rampe dei livelli vanno da scuro a chiaro e sono le stesse in pianta e in 3D.
- **Report:** stessi contenuti e calcoli; impaginazione chiara con tipografia Control Room, adatta alla stampa. Download `control-room-report.html` autosufficiente.

## Invariato
Motore `js/core/` (impronte identiche alla versione verificata), simulazione, selezione 2D/3D, prezzi e prezzo deciso a mano, confronto, report, salvataggio, import/export, quartiere e generatore dei padiglioni.

## Verifiche eseguite
- `node --test tests/`: 27/27 (motore, quartiere, report).
- `tests/e2e.mjs`: 72/72 con Chromium e 72/72 con WebKit di Playwright. Le 5 verifiche nuove riguardano la scheda dello stand selezionato, il report aperto, l'assenza di cause non verificate, l'HTML scaricato autosufficiente e la stampa su fondo chiaro.
- Controllo visivo a 1440×900, 1280×720, 768×1024, 390 e 320 px. Report reso in A4 con gli stili di stampa.
- Screenshot reali in `screenshots-control-room/`.

## Limiti residui
- I test automatici del browser disegnano il 3D in software (SwiftShader, circa 8 fotogrammi al secondo). La fluidità vera è stata misurata solo sulla GPU di questo Mac.
- Arredi, piante, finestre e insegne sono rappresentazione: non entrano nell'acustica né nei percorsi. I padiglioni generati hanno stand molto ampi, quindi gli interni restano più radi della reference.
- Sul telefono il 3D è piccolo e a dettaglio ridotto; la pianta resta l'alternativa più leggibile.
- Il PDF di stampa è stato generato e controllato con gli stili di stampa, non stampato su carta.

## Miglioramenti del 27 novembre, pomeriggio (copia precedente: `../fiera-site-backup-2026-11-27-1439-control-room/`)
- **3D, inquadratura:** «Mostra tutto», «Inquadra lo stand», «Vista dall’alto» calcolati proiettando gli angoli del padiglione nel riquadro reale (riempimento tra 80 e 95%). Transizioni da 0,6 s, interrompibili trascinando, istantanee con «riduci movimento». La camera non si muove più da sola durante simulazione e ricalcoli; si riadatta al ridimensionamento solo se l’utente non l’ha spostata.
- **Insegne:** da lontano cartellini con il codice a dimensione costante; avvicinandosi l’insegna mostra codice e nome (soglia: nome ≥ 11 px sullo schermo). Lotti liberi tratteggiati anche nel 3D.
- **Resa:** luce di riempimento, ombre di contatto sotto arredi e persone, materiali più vari, arredi per settore in 2-3 varianti alternate e proporzionate alla superficie (circa un modulo ogni 6 m di fronte). Solo rappresentazione, non entrano nel calcolo.
- **Percorso:** ogni passo dice «Passo n di 6», «Da fare» e ha una sola azione principale «Avanti: …». Stato dei risultati in tre forme: calcolo in corso, da ricalcolare, aggiornati.
- **Telefono e tablet:** in Prepara, Obiettivi, Confronta e Stand il pannello viene prima della mappa; in Simula prima la mappa. Cambiando passo la pagina torna alla barra di contesto.
- **Confronto:** sintesi (migliora, peggiora, conteggi migliorati, con compromessi e penalizzati), stand raggruppati per esito con i penalizzati aperti. Nessuno stand favorevole scelto in automatico: la freccia mostra il primo spostamento in ordine, scorribile con ‹ ›. Scheda dello stand con tabella prima/dopo con unità e variazione del prezzo per fattore.
- **Report:** ordine sintesi, mappe, benefici e compromessi, stand (penalizzati per primi), prezzi, ipotesi. Nel sito ha i colori Control Room; stampa e HTML scaricato restano chiari.
- **Verifiche:** `node --test tests/` 27/27; `tests/e2e.mjs` 86/86 con Chromium e con WebKit. Screenshot in `screenshots-control-room-v2/`.
- **Limiti:** chiamate di disegno salite a circa 520 per gli arredi; 61 fps sulla GPU del Mac, la qualità adattiva interviene sotto 25 fps (misura reale solo su questo Mac). Su telefono il 3D resta piccolo e i comandi della camera stanno sotto il riquadro.
