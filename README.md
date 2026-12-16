# Scout

App di news personale: segui i siti di cui ti fidi, ricevi una notifica quando escono nuovi articoli (con titolo, breve descrizione e tag di argomento/orientamento politico), e condividi articoli con gli amici su bacheche.

## Stack
- **Backend**: Node.js / Express, con i lavori programmati (scan orario e pulizia giornaliera) nello stesso processo
- **Frontend**: React + Vite, come PWA installabile dal browser. Compilato, lo serve il backend
- **Database**: Neon (Postgres)
- **Classificazione articoli**: Gemini (tag + stima orientamento politico)
- **Raccolta notizie**: feed RSS ufficiali in primis, scraping come fallback per i siti senza feed

Dettagli e decisioni architetturali: vedi il documento di progetto "App notizie" su Claude.

## Struttura cartelle
```
scout/
  backend/          Express API + cron di scan
    src/
      routes/       auth, sources, articles, friends, boards
      services/     session.js (sessioni), rss.js e scraper.js (raccolta), gemini.js (tag/orientamento), push.js
      cron/         scheduler.js (orari), scan.js (scan), cleanup.js (articoli più vecchi di 30 giorni)
      db/           pool.js, schema.sql, migrate.js, seed-sources.js (catalogo dei siti)
  frontend/         PWA React (Vite)
```

## Setup locale

### 1. Database (Neon)
1. Crea un progetto gratuito su https://neon.tech
2. Copia la connection string in `backend/.env` (`DATABASE_URL`)
3. Applica lo schema: `cd backend && npm install && npm run db:migrate`

### 2. Google OAuth
1. Console Google Cloud → crea credenziali OAuth 2.0 (tipo "Web application")
2. Tra le "Origini JavaScript autorizzate" metti `http://localhost:5173` e, dopo il deploy, l'indirizzo del sito
3. Aggiungi `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` in `backend/.env`, e lo stesso client id in `frontend/.env` (`VITE_GOOGLE_CLIENT_ID`)

### 3. Gemini
1. Crea una API key gratuita su https://aistudio.google.com/apikey
2. Aggiungi `GEMINI_API_KEY` in `backend/.env`

### 4. Web Push (notifiche PWA)
```
cd backend
npx web-push generate-vapid-keys
```
Copia le chiavi generate in `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` in `.env`.

### 5. Sessioni
`JWT_SECRET` in `backend/.env` firma le sessioni degli utenti: almeno 32 caratteri casuali (il comando
per generarlo è in `.env.example`). Senza, il backend non parte. Cambiarlo disconnette tutti.

### 6. Avvio
```
# backend
cd backend
cp .env.example .env   # poi riempi i valori
npm install
npm run dev             # http://localhost:3000

# frontend (altro terminale)
cd frontend
npm install
npm run dev             # http://localhost:5173
```

## Sessioni
Dopo l'accesso con Google il backend rilascia un token (JWT, 60 giorni, rinnovato a ogni apertura
dell'app) che il frontend manda in ogni chiamata come `Authorization: Bearer …`. Tutte le route lo
richiedono, tranne il login. Le route ricavano l'utente solo da `req.user.id`: nessuna accetta
l'id di chi fa la richiesta.

## Deploy su Render
Un solo Web Service, dalla cartella principale del progetto:
- **Build command**: `npm ci --include=dev --prefix frontend && npm run build --prefix frontend && npm ci --prefix backend`
- **Start command**: `npm start --prefix backend`
- **Health check path**: `/health`
- **Variabili**: tutte quelle di `backend/.env.example` (tranne `PORT`, la imposta Render, e `GOOGLE_CLIENT_SECRET`, che il codice non usa) più `VITE_GOOGLE_CLIENT_ID` e `NODE_VERSION=24`

Gli scan partono solo mentre il servizio è acceso: il piano gratuito lo spegne dopo circa 15 minuti
senza visite, e in quel caso le notizie non si accumulano.

## Cosa manca ancora (prossimi passi)
- Notifiche push: il backend sa inviarle, ma il frontend non chiede ancora il permesso
- Consigliati anche nel feed principale
- Fase 2: fonti social non ufficiali (Instagram/TikTok/Facebook)
