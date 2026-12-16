import pg from 'pg';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: true, // richiesto da Neon
});

// Neon chiude le connessioni inattive: il pool ne apre altre da solo, ma senza questo gestore
// l'errore fermerebbe tutto il server.
pool.on('error', (err) => console.error('[db] Connessione inattiva chiusa:', err.message));
