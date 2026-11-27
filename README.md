**Sito online:** https://marcorenzi07.github.io/pianificatore-fiera/ (funziona anche da telefono). In locale: `node server.mjs`, poi http://127.0.0.1:8765/.

> **Versione attuale: Control Room** (blu notte e menta, padiglione 3D realistico). Dettagli, verifiche e limiti in `CONTROL-ROOM.md`; screenshot reali in `screenshots-control-room/`.
> Test eseguiti il 27/11/2026 (ultimo aggiornamento): `node --test tests/` 27/27; `tests/e2e.mjs` 86/86 con Chromium e 86/86 con WebKit. Screenshot recenti in `screenshots-control-room-v2/`.
> File aggiunti in `vendor/three/addons/`: `environments/RoomEnvironment.js` e `utils/BufferGeometryUtils.js`, da three.js 0.170.0 (npm, licenza MIT come il resto di three.js, vedi `vendor/three/LICENSE`).

# Pianificatore fiera

**Storico:** prima di Control Room c’era l’adattamento Decision Desk con il report finale ([DECISION-DESK.md](DECISION-DESK.md)); il report è stato conservato. Il percorso e il motore v2 descritti sotto sono conservati. Dal confronto si possono affiancare le piante e generare il report; dal report si può scaricare un HTML autosufficiente oppure usare Stampa / Salva PDF. Le nuove verifiche del report sono in `tests/report.test.mjs`.

Applicazione web in italiano per l'organizzatore di una fiera.

- **Si parte dal quartiere.** Un quartiere fieristico di esempio in 3D, con 14 padiglioni, ricavato a occhio da una planimetria pubblica. Si sceglie un padiglione e lo si apre.
- **Dentro il padiglione:** confronta disposizioni degli stand considerando persone simulate, rumore relativo e visibilità. Propone una disposizione consigliata tra quelle valutate e fasce di prezzo indicative, con motivazioni ricavate dai risultati. C'è un modellino 3D esplorabile.

**Tutti i dati sono sintetici.** Non sono stati forniti piantina reale, dati storici, misure sonore o credenziali API.

- **Versione precedente:** copia intatta in `../fiera-site-v1/`, si avvia allo stesso modo.
- **Piano visivo:** `DESIGN.md`.
- **Revisione da cui nasce questo redesign:** `../revisione-e-redesign-fiera.md`.

## Avvio

Serve Node.js (provato con la versione 26), senza dipendenze da installare. Le librerie (three.js 0.170, GSAP 3.12.5) e i caratteri (Barlow, Barlow Condensed) sono salvati in `vendor/` e `assets/fonts/`: nessuna rete richiesta.

```bash
cd outputs/fiera-site
node server.mjs          # http://127.0.0.1:8765/
```

In alternativa: `python3 -m http.server 8765` dalla stessa cartella. Non aprire `index.html` con doppio clic, perché i moduli JavaScript richiedono http.

## Il percorso

| Passo | Cosa fa l'organizzatore |
|---|---|
| 1 Prepara | Sceglie il padiglione nel modellino del quartiere (o nell'elenco) e lo apre; in alternativa usa la pianta dimostrativa semplice o importa uno scenario; può caricare una piantina come sfondo da allineare a mano |
| 2 Obiettivi | Sceglie una priorità tra quattro (equilibrato, più passaggi, meno affollamento, meno interferenze sonore); i parametri avanzati sono richiudibili |
| 3 Simula | Guarda le persone muoversi; livelli disposizione, flussi, affollamento, rumore e prezzi; pianta o modellino 3D |
| 4 Confronta | Prima e dopo con le stesse persone: gli stand spostati scivolano nel nuovo lotto, con origine e freccia; differenze per obiettivo e motivazioni |
| 5 Stand e prezzi | Elenco con idoneità e fascia di prezzo; scheda dello stand con calcolo espandibile, prezzo deciso a mano e spostamento |

- **Sempre visibili:** la barra sotto la pianta (iniziale, consigliata, personale, con le differenze) e il pulsante «Dati sintetici», che apre i limiti.
- **Menu File:** salva nel browser, esporta e importa JSON, ripristina la demo.

## Quartiere di esempio

- **Origine:** pianta del quartiere ricavata a occhio dalla planimetria pubblica di un quartiere fieristico reale fornita dall'utente (`js/ui/campus.js`).
  - Si vedono: padiglioni dispari a ovest e pari a est del viale centrale, 5.1, 12, 14 e 14.1 (piano superiore del 14), ingressi nord e sud, parcheggi, parco, centro congressi.
  - Posizioni e misure sono approssimate e non ufficiali.
  - Nessun nome, logo o colore del marchio.
- **Interno dei padiglioni:** generato per la dimostrazione.
  - Lotti in doppia fila, corridoi da 6 m, corridoio trasversale, pilastri.
  - Porta principale sul lato del viale, ingresso laterale, due uscite.
  - Info point, ristoro, servizi.
  - Da 11 a 30 espositori presi da un elenco sintetico, con circa un terzo di lotti in più lasciati liberi e sparsi.
- **Formato:** ogni padiglione generato è uno scenario normale del motore, passa la stessa validazione e si esporta e importa come gli altri.
- **Pianta dimostrativa semplice:** resta disponibile dal passo Prepara, oppure con `?scenario=base`.

## Verifiche eseguite

```bash
node --test tests/                                                # 18 test del motore + 5 del quartiere, senza browser
node tests/e2e.mjs http://127.0.0.1:8765/ shots                   # 67 verifiche nel browser (Playwright)
BROWSER=webkit node tests/e2e.mjs http://127.0.0.1:8765/ shots-s  # le stesse con il motore di Safari
```

Se Playwright non è nel progetto: `npm i -D playwright && npx playwright install chromium webkit`, oppure `PLAYWRIGHT_MODULE=/percorso/node_modules/playwright/index.mjs`.

**Esito:** 18/18 test del motore e 5/5 del quartiere; 67/67 verifiche con Chromium e 67/67 con WebKit (Playwright). Il motore `js/core/` è identico, byte per byte, a quello della versione verificata (`fiera-site-v1/js/core`).

Il test nel browser controlla:
- la pianta occupa almeno due terzi della larghezza ed è sopra la piega;
- avvio, pausa e ripristino;
- la riproduzione a tempo reale (15 secondi simulati per secondo, indipendente dai fotogrammi);
- il run visibile completo coincide con la valutazione senza grafica;
- il cursore temporale;
- i cinque livelli;
- selezione sulla pianta, da tastiera e nel modellino 3D;
- durante l'animazione il clic usa il lotto vero;
- priorità e intensità sonora cambiano proposta, punteggi e motivazioni;
- il confronto dichiara stesso seme e stesse persone, e la dicitura «tra le … varianti valutate»;
- gli stand arrivano nei lotti calcolati;
- disposizione personale;
- prezzi: tariffa, prezzo deciso a mano, fattori;
- esportazione e importazione, con risultati identici e file non validi rifiutati;
- salvataggio nel browser e sfondo;
- pannello dei limiti;
- primo Tab;
- con «riduci movimento» non c'è animazione;
- priorità scelta e subito «Simula»: la riproduzione non si ferma;
- nel modellino i prezzi ricolorano gli stand e la legenda dei flussi dice dove sono le frecce;
- niente scorrimento orizzontale a 320, 390, 768, 1024, 1100 e 1280 px;
- controlli abbastanza alti;
- quartiere: prima visita al passo Prepara, nota sull'approssimazione, clic su un padiglione nel modellino e dall'elenco, apertura con stand e lotti liberi, simulazione e proposta nel padiglione generato, telefono senza scorrimento;
- nessun errore in console.

In WebKit il primo Tab raggiunge i link con Opzione+Tab, come da impostazione predefinita di Safari.

## Cosa è reale, cosa è semplificato, cosa è futuro

**Funziona davvero**
- La simulazione delle persone (ingresso, 1-4 mete, soste, uscita, percorso più breve tra ostacoli, rallentamento nella folla) con seme riproducibile. Cambiare disposizione cambia percorsi e risultati.
- La valutazione con quattro punteggi 0-100 a definizione fissa, visibili in «Tabella e definizioni».
- La ricerca della proposta, la disposizione personale, i prezzi con fattori elencati e sostituibili.
- JSON con validazione, salvataggio nel browser.
- Le animazioni mostrano dati veri:
  - le persone sono le posizioni del motore, interpolate tra un secondo simulato e il successivo;
  - gli anelli partono dalle sorgenti con forza proporzionale all'intensità;
  - le frecce dei flussi scorrono nel verso misurato;
  - gli stand scivolano tra lotti calcolati;
  - i numeri contano verso il nuovo valore.
- Il modellino 3D (three.js): stessa geometria, stesse persone, stesso colore dei livelli sul pavimento, orbit, zoom, «Torna alla pianta», selezione col clic.

**Simulato in modo semplificato**
- **Rumore:** indice relativo, non decibel, senza pareti né frequenze. Formula nella legenda e nei limiti.
- **Persone:** niente gruppi, code o segnaletica.
- **Pubblico giornaliero:** proiezione lineare.
- **Proposta:** migliore tra alcune decine di varianti che spostano espositori tra lotti prefissati, senza ridisegnare il padiglione e senza garanzia di ottimo.
- **Modellino 3D:** altezze convenzionali, non un modello architettonico.

**Integrazioni future, non presenti**
- Nessun modello AI è collegato (`js/core/ai-adapter.js`, `connected: false`). Le spiegazioni sono regole locali, e l'interfaccia non mostra attività di agenti.
- La piantina caricata non viene riconosciuta: è solo uno sfondo da allineare a mano.

## Architettura

```
js/core/         motore, identico alla v1: scenario, griglia, visitatori, acustica, valutazione, ricerca, prezzi, spiegazioni, aggancio AI
js/ui/app.js     stato, riproduzione a tempo reale (accumulatore su passo fisso), ricalcoli, eventi
js/ui/plan.js    pianta 2D su canvas: livelli in dissolvenza, stand animabili, frecce degli spostamenti, persone interpolate
js/ui/scene3d.js modellino three.js del padiglione, caricato solo quando si apre la vista 3D
js/ui/campus.js  quartiere di esempio (dati approssimati) e generatore degli scenari dei padiglioni
js/ui/campus3d.js modellino three.js del quartiere per scegliere il padiglione
js/ui/panels.js  contenuto del pannello laterale e della barra di confronto
js/ui/motion.js  GSAP: entrata iniziale, numeri che contano, rispetto di «riduci movimento»
```

**Correzione rispetto alla v1** (revisione, punto 8): la velocità ora è in secondi simulati per secondo reale, con accumulatore sul tempo trascorso. Prima dipendeva dalla frequenza dei fotogrammi. I risultati riproducibili del motore non cambiano.

## Skill usate

- **frontend-design:** direzione visiva e piano in `DESIGN.md`. Lessico preso da piante fieristiche, nastro a pavimento e segnaletica; pianta protagonista; niente schede ripetute né monospazio.
- **gsap-core, gsap-timeline, gsap-performance:** una sola entrata coordinata, movimento solo per spiegare cambiamenti, trasformazioni e opacità, `prefers-reduced-motion`.
- **webapp-testing:** verifiche con Playwright, ricognizione e poi azioni, screenshot controllati a vista.
- **Taste Skill:** già usata nella v1 per token e accessibilità. Qui resta secondaria (contrasto, focus, controlli da 44 px, niente scorrimento orizzontale). Le sue regole da landing page non si applicano a questa applicazione.
