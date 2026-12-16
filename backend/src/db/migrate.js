import 'dotenv/config';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { assignDefaultUsername } from '../services/username.js';
import { pool } from './pool.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function migrate() {
  const sql = readFileSync(join(__dirname, 'schema.sql'), 'utf-8');
  await pool.query(sql);
  console.log('Schema applicato con successo su Neon.');

  // Chi si è registrato prima dei nomi utente ne riceve uno ricavato dal nome.
  const { rows: users } = await pool.query('SELECT id, name FROM users WHERE username IS NULL');
  for (const { id, name } of users) await assignDefaultUsername(id, name);
  if (users.length) console.log(`Nomi utente assegnati: ${users.length}`);
  await pool.end();
}

migrate().catch((err) => {
  console.error('Errore durante la migrazione:', err);
  process.exit(1);
});
