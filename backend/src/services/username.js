import { pool } from '../db/pool.js';

const MAX_LENGTH = 20;
const VALID_USERNAME = /^[a-z0-9][a-z0-9._]{2,19}$/;

// Codice con cui Postgres segnala un valore già presente in una colonna UNIQUE.
export const UNIQUE_VIOLATION = '23505';

// Toglie spazi, maiuscole e l'eventuale "@" iniziale.
export function normalizeUsername(value) {
  return String(value ?? '').trim().toLowerCase().replace(/^@/, '');
}

export function isValidUsername(username) {
  return VALID_USERNAME.test(username);
}

// Es. "Nicolò De Rossi" diventa "nicolo.de.rossi".
function getBaseUsername(name) {
  const base = String(name ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // accenti
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .slice(0, MAX_LENGTH - 4) // spazio per un eventuale numero
    .replace(/^\.+|\.+$/g, '');
  return isValidUsername(base) ? base : 'utente';
}

// Assegna all'utente un nome ricavato dal suo, aggiungendo un numero se è già preso.
// Non cambia il nome di chi ne ha già uno.
export async function assignDefaultUsername(userId, name) {
  const base = getBaseUsername(name);
  for (let number = 1; ; number++) {
    const username = number === 1 ? base : `${base}${number}`;
    try {
      await pool.query('UPDATE users SET username = $1 WHERE id = $2 AND username IS NULL', [
        username,
        userId,
      ]);
      return username;
    } catch (err) {
      if (err.code !== UNIQUE_VIOLATION) throw err;
    }
  }
}
