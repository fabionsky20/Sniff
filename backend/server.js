import 'dotenv/config';
import 'express-async-errors';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';

import authRoutes from './src/routes/auth.js';
import sourcesRoutes from './src/routes/sources.js';
import articlesRoutes from './src/routes/articles.js';
import friendsRoutes from './src/routes/friends.js';
import boardsRoutes from './src/routes/boards.js';
import keywordsRoutes from './src/routes/keywords.js';
import pushRoutes from './src/routes/push.js';
import { startScheduler } from './src/cron/scheduler.js';
import { requireUser } from './src/services/session.js';

// Codici di errore di Postgres: campo obbligatorio mancante e riferimento a una riga inesistente.
const NOT_NULL_VIOLATION = '23502';
const FOREIGN_KEY_VIOLATION = '23503';

const app = express();

app.use(cors());
app.use(express.json());

// Se il frontend è compilato (npm run build) lo serve lo stesso server: su Render ne basta uno.
app.use(express.static(fileURLToPath(new URL('../frontend/dist', import.meta.url))));

app.get('/health', (_req, res) => res.json({ ok: true }));

// Dentro /api/auth solo il login è pubblico. Tutto il resto richiede una sessione valida.
app.use('/api/auth', authRoutes);
app.use('/api/sources', requireUser, sourcesRoutes);
app.use('/api/articles', requireUser, articlesRoutes);
app.use('/api/friends', requireUser, friendsRoutes);
app.use('/api/boards', requireUser, boardsRoutes);
app.use('/api/keywords', requireUser, keywordsRoutes);
app.use('/api/push', requireUser, pushRoutes);

// Gestione centralizzata degli errori: deve restare dopo tutte le route
app.use((err, req, res, next) => {
  // Errori dovuti alla richiesta, non al server: JSON illeggibile, id che non sono numeri o date
  // non valide (classe 22 di Postgres), campi mancanti, riferimenti a righe che non esistono.
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: 'Richiesta non valida' });
  }
  if (err.code === NOT_NULL_VIOLATION || err.code?.startsWith?.('22')) {
    return res.status(400).json({ error: 'Richiesta non valida' });
  }
  if (err.code === FOREIGN_KEY_VIOLATION) return res.status(404).json({ error: 'Non trovato' });

  console.error(err);
  res.status(500).json({ error: 'Errore interno del server' });
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Scout backend in ascolto sulla porta ${PORT}`);
  // Avvia il cron: scan orario, in pausa 00:00-05:00
  startScheduler();
});
