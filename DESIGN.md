# Piano visivo: redesign 2

Fonti: revisione Codex (`../revisione-e-redesign-fiera.md`), skill `frontend-design`, `gsap-core`, `gsap-timeline`, `gsap-performance`, `webapp-testing`. Taste Skill resta una risorsa secondaria: da qui vengono le regole di accessibilità, non le convenzioni da landing page.

## Soggetto, pubblico, compito
- **Soggetto:** la pianta di un padiglione fieristico. Corridoi, stand numerati, porte e persone che si muovono.
- **Pubblico:** l'organizzatore e il suo ufficio tecnico e commerciale.
- **Compito principale:** vedere come si muove la gente e dove arriva il rumore, capire quale disposizione è migliore e perché, e dare un prezzo agli stand.

## Lessico visivo preso dal mondo reale
- Le piante delle fiere: numero dello stand grande, nome dell'espositore piccolo, corridoi con nome.
- Il nastro giallo a pavimento, usato per segnare e delimitare.
- La segnaletica di orientamento: caratteri stretti di tipo DIN, grafite su chiaro.
- Gli stand preallestiti: pannelli bianchi e la fascia con il nome in alto.

## Token
| Nome | Hex | Ruolo |
|---|---|---|
| Pavimento | `#ECEEEA` | fondo del padiglione e dell'app (cemento chiaro, leggermente verde) |
| Carta | `#FFFFFF` | pannelli e stand |
| Grafite | `#1E2422` | testo, muri, persone in cammino |
| Segnaletica | `#0E5A66` | azioni principali, link, persone in sosta |
| Nastro | `#F5C518` | selezione e «adesso»: stand selezionato, stand spostati, posizione della riproduzione |
| Avviso | `#C2410C` | persone rallentate dalla folla, peggioramenti |

- **Colori dei dati, identici in pianta e in 3D:**
  - rumore: rampa calda `#FFF7D6 → #7A1F3D`;
  - densità: rampa petrolio `#EEF6F6 → #06323A`;
  - prezzi: rampa ocra `#FBF3DB → #6E4F12`;
  - settori: sei toni smorzati, usati solo sulla fascia degli stand.
- **Caratteri:** Barlow Condensed 600/700 per numeri degli stand, titoli, passi e etichette della pianta (il registro della segnaletica). Barlow 400/500/600 per il testo. Cifre tabulari. Nessun monospazio.
- **Forme:** angoli piccoli (6 px) sui controlli, nessun raggio sui riquadri della pianta. Pannelli separati da filetti e spazio, non da schede ripetute.

## Struttura
Desktop, almeno 1100 px:
```
┌ Pianificatore fiera   1 Prepara  2 Obiettivi  3 Simula  4 Confronta  5 Stand    Dati sintetici ⓘ  File ▾ ┐
├──────────────────────────────────────────────────────────────┬───────────────────┤
│ [Disposizione|Flussi|Densità|Rumore|Prezzi]   [Pianta|3D]    │  Pannello del     │
│                                                              │  passo attivo     │
│                    PIANTA (circa 74% della larghezza)        │  oppure dello     │
│                                                              │  stand selezionato│
│ legenda                                                      │                   │
│ ▶ ❚❚ ↺  ───────●──────────  412 s di 1200  ×15               │                   │
├──────────────────────────────────────────────────────────────┤                   │
│ Iniziale 66  ⇄  Consigliata 71  +4,6 │ fluidità +9 │ acustica +6 │ 5 stand spostati  [Mostra] │
└──────────────────────────────────────────────────────────────┴───────────────────┘
```
- **Telefono:** passi in una striscia scorrevole, pianta a tutta larghezza, comandi sotto la pianta, pannello sotto.
- **Allineamento:** testo a sinistra; numeri allineati a destra nelle righe di confronto.

## Principi
1. **La pianta è la protagonista.** Il resto è silenzioso: carta bianca, gerarchia tipografica, filetti.
2. **Il colore significa sempre un dato** (settore, rumore, densità, prezzo) oppure lo stato «selezionato o cambiato» (nastro).
3. **Il movimento spiega un cambiamento:**
   - le persone si muovono secondo la simulazione;
   - gli stand scivolano dal lotto vecchio al nuovo, con origine e freccia;
   - i livelli sfumano l'uno nell'altro;
   - i numeri contano verso il nuovo valore.

   Un'unica entrata breve all'avvio. Niente comparse a ogni scorrimento. Con «riduci movimento» tutto si ferma, tranne la simulazione avviata dall'utente.
4. **Limiti a portata di mano ma non in mezzo:** pulsante ⓘ accanto a ciò che spiegano, più il pannello «Dati e limiti».

## Revisione del piano contro i difetti tipici
- La v1 aveva monospazio per i numeri e testi con punti centrali («64 × 40 m · 12 stand»): eliminati, sono due segni di pagina generata.
- La v1 aveva tre colonne di schede uguali: sostituite da pianta dominante e un solo pannello.
- Grafite con accento giallo potrebbe ricordare lo schema «fondo scuro + accento acceso»: qui il fondo è chiaro e il giallo serve solo da nastro di selezione. Le azioni sono in petrolio.

## Vista 3D
È una vera scena three.js con orbit, zoom, «torna alla pianta» e selezione col clic. Il passaggio da pianta a modellino è continuo: si parte dalla stessa inquadratura dall'alto, poi la camera si inclina. La geometria è letta dallo stesso scenario. Il pavimento usa la stessa immagine del livello attivo, quindi gli stessi colori dei dati. Le persone sono le posizioni del motore. Senza WebGL, la vista 3D si disattiva e resta la pianta.
