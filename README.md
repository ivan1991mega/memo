# Nota

App di promemoria con archivio su server, spunta di completamento, promemoria
ricorrenti, notifiche push, viste settimana e mese, note, liste, backup e
export nel Calendario Apple. Dark mode. Installabile come icona (PWA).

## Novità v2
- Promemoria ricorrenti (giorno/settimana/mese): al completamento nasce la prossima occorrenza.
- Notifiche push: l'app ti avvisa all'orario, senza passare dal Calendario.
- Modifica: tocca un promemoria per cambiarne testo, data, priorità; pulsanti rapidi "+1 ora / Domani / +1 sett.".
- Note e liste (Lavoro, Casa, Spesa…).
- Backup ed importazione dell'archivio in un file JSON.

## Struttura
```
server.js     backend Express + SQLite + web-push
public/       frontend PWA
package.json  dipendenze
railway.json  config deploy
```

## Deploy su Railway — passo per passo

1. **GitHub**: crea un repo e carica tutti i file (senza node_modules e data).
2. **Railway**: railway.app → New Project → Deploy from GitHub repo → scegli il repo.
   Node viene rilevato da solo; avvio con `npm start`.
3. **Volume (dati persistenti)**: servizio → Volumes → New Volume → mount path `/data`.
   Senza questo l'archivio si azzera a ogni deploy.
4. **Notifiche push (opzionale ma consigliato)**: genera le chiavi VAPID e mettile
   tra le Variables del servizio Railway:
   - in locale: `npm run genkeys` → copia le due righe;
   - oppure il server ne genera di sue al primo avvio e le salva nel database (funziona
     comunque, ma impostarle come Variables è più robusto).
     Variables da aggiungere: `VAPID_PUBLIC` e `VAPID_PRIVATE`.
5. **Dominio**: Settings → Networking → Generate Domain. Quello è l'URL dell'app.

## Icona sull'iPhone
Apri l'URL in **Safari** → Condividi → **Aggiungi a Home**.
Poi apri l'app dall'icona e, nella scheda **Altro**, tocca **Attiva** per le notifiche.
(Le notifiche push su iPhone funzionano solo con l'app installata sulla Home, non dal browser.)

## In locale
```
npm install
npm start        # http://localhost:3000
```

## Note oneste
- L'app non legge il Calendario Apple (impossibile da web): le viste mostrano i promemoria dell'app.
- L'export nel Calendario resta a un tap di conferma (limite iOS).
- Le notifiche push richiedono HTTPS (Railway lo fornisce) e l'app installata sulla Home su iPhone.
- Fai ogni tanto un Backup dalla scheda Altro: è la tua rete di sicurezza.

## Nota tecnica (v2.1)
Il database usa il modulo SQLite **incluso in Node** (`node:sqlite`), quindi non c'è
niente da compilare: nessun errore di build su Railway, nessuna dipendenza da Python.
Richiede Node 22 o superiore (Railway usa Node 24, quindi va bene).
