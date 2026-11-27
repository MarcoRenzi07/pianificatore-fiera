# Adattamento Decision Desk

Il sito esistente è stato adattato, senza sostituire il motore di simulazione o il sistema 3D.

## Novità
- Interfaccia avorio e verde bosco, titoli serif e controlli più discreti.
- Contesto sempre visibile: padiglione, disposizione, obiettivo e stato dei risultati.
- Un solo spostamento evidenziato per default; possibilità di mostrare tutte le frecce.
- Confronto affiancato delle geometrie iniziale e proposta, con stessa scala e stand selezionabili.
- Scheda dello stand con indicatori prima/dopo e svantaggi espliciti.
- Classificazione descrittiva degli effetti: migliorati, con compromessi, penalizzati, stabili. Include anche gli stand non spostati.
- Report finale con mappe, contributi al punteggio, indicatori per tutti gli espositori, benefici, svantaggi, prezzi e ipotesi.
- Download del report HTML autosufficiente e stampa/salvataggio PDF tramite la finestra di stampa del browser.
- Il report conserva i risultati del momento di generazione. Si impedisce di generarne uno nuovo mentre i risultati non corrispondono ai parametri correnti.
- Testi corretti per pesi del profilo equilibrato e durata effettiva della simulazione.

## Avvio
Da questa cartella: `node server.mjs`, poi aprire http://127.0.0.1:8765/.
Nessuna dipendenza nuova. Continuano a funzionare librerie e font già locali.

## Verifiche
Il 27 novembre 2026: 27 test del motore, dei padiglioni e del report superati. Confrontate le impronte dei file js/core con la versione precedente: identiche. Verifiche manuali nel browser su simulazione, 3D, confronto, apertura/chiusura e download del report; schermi a 320, 390 e 1280 px. La suite e2e preesistente non è stata rieseguita integralmente: la versione del browser attesa dal runtime Playwright locale non è installata.

## Limiti mantenuti espliciti
Gli scenari restano dimostrativi. La pianta del quartiere, ricavata da una planimetria pubblica, non certifica gli interni generati. Il rumore è un indice relativo non calibrato, i prezzi sono indicativi e l'ottimizzatore valuta un numero limitato di alternative. Le spiegazioni derivano da regole sui numeri: non è stato aggiunto un modello AI. Il report descrive gli effetti complessivi della disposizione e non attribuisce a un singolo spostamento un contributo causale non verificato.

La vista affiancata mostra la disposizione, non i livelli dinamici di rumore o flussi; per questi ultimi si usa la mappa singola esistente.
