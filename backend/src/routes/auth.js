import { Router } from 'express';
import { OAuth2Client } from 'google-auth-library';
import { pool } from '../db/pool.js';
import { CATEGORIES } from '../services/gemini.js';
import { createSessionToken, requireUser } from '../services/session.js';
import {
  UNIQUE_VIOLATION,
  assignDefaultUsername,
  isValidUsername,
  normalizeUsername,
} from '../services/username.js';

const router = Router();
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Il frontend ottiene un ID token da Google Sign-In e lo manda qui. Verifichiamo il token,
// creiamo/recuperiamo l'utente e gli diamo il token di sessione dell'app.
router.post('/google', async (req, res) => {
  const { idToken } = req.body;
  if (!idToken) return res.status(400).json({ error: 'idToken mancante' });

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    payload = ticket.getPayload();
  } catch (err) {
    console.error('[auth] Token Google rifiutato:', err.message);
    return res.status(401).json({ error: 'Token Google non valido' });
  }

  const { sub: googleId, email, name, picture } = payload;
  const { rows } = await pool.query(
    `INSERT INTO users (google_id, email, name, avatar_url)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (google_id) DO UPDATE SET name = $3, avatar_url = $4
     RETURNING id, name, username, avatar_url`,
    [googleId, email, name || 'Utente', picture]
  );

  // Al primo accesso si propone un nome utente, che l'interfaccia fa confermare o cambiare.
  const user = rows[0];
  const isNew = !user.username;
  if (isNew) user.username = await assignDefaultUsername(user.id, user.name);

  res.json({ token: createSessionToken(user.id), user, isNew });
});

// Dati dell'utente collegato. Il token nuovo rinnova la sessione di chi usa l'app.
router.get('/me', requireUser, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, name, username, avatar_url, interests FROM users WHERE id = $1',
    [req.user.id]
  );
  if (!rows.length) return res.status(401).json({ error: 'Questo account non esiste più' });
  res.json({ token: createSessionToken(req.user.id), user: rows[0] });
});

// Argomenti che l'utente vuole nella Home. Se sono tutti si salva null, che vuol dire "nessuna
// scelta": così comprende anche le categorie che si aggiungeranno in futuro.
router.put('/me/interests', requireUser, async (req, res) => {
  const { interests } = req.body;
  if (!Array.isArray(interests) || !interests.every((item) => CATEGORIES.includes(item))) {
    return res.status(400).json({ error: 'Argomenti non validi' });
  }
  const selected = CATEGORIES.filter((category) => interests.includes(category));
  if (!selected.length) return res.status(400).json({ error: 'Scegli almeno un argomento' });

  const { rows } = await pool.query('UPDATE users SET interests = $1 WHERE id = $2 RETURNING interests', [
    selected.length < CATEGORIES.length ? selected : null,
    req.user.id,
  ]);
  if (!rows.length) return res.status(404).json({ error: 'Utente non trovato' });
  res.json(rows[0]);
});

router.put('/me/username', requireUser, async (req, res) => {
  const username = normalizeUsername(req.body.username);
  if (!isValidUsername(username)) {
    return res.status(400).json({
      error: 'Usa da 3 a 20 caratteri: lettere senza accenti, numeri, punto o trattino basso.',
    });
  }
  try {
    const { rowCount } = await pool.query('UPDATE users SET username = $1 WHERE id = $2', [
      username,
      req.user.id,
    ]);
    if (!rowCount) return res.status(404).json({ error: 'Utente non trovato' });
  } catch (err) {
    if (err.code === UNIQUE_VIOLATION) {
      return res.status(409).json({ error: 'Questo nome utente è già preso.' });
    }
    throw err;
  }
  res.json({ username });
});

export default router;
