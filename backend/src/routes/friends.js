import { Router } from 'express';
import { pool } from '../db/pool.js';
import { normalizeUsername } from '../services/username.js';

const router = Router();

const MIN_SEARCH_LENGTH = 2;

// Cerca utenti per inizio del nome utente oppure per email esatta (l'email non viene mai mostrata).
// `relation` dice il rapporto con chi cerca: 'friend', 'sent', 'received' oppure null.
router.get('/search', async (req, res) => {
  const text = normalizeUsername(req.query.q);
  if (text.length < MIN_SEARCH_LENGTH) return res.json([]);

  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.username, u.avatar_url,
       CASE
         WHEN mine.status = 'accepted' THEN 'friend'
         WHEN mine.status = 'pending' THEN 'sent'
         WHEN theirs.status = 'pending' THEN 'received'
       END AS relation
     FROM users u
     LEFT JOIN friendships mine ON mine.user_id = $1 AND mine.friend_id = u.id
     LEFT JOIN friendships theirs ON theirs.user_id = u.id AND theirs.friend_id = $1
     WHERE u.id <> $1 AND (starts_with(u.username, $2) OR LOWER(u.email) = $2)
     ORDER BY u.username
     LIMIT 10`,
    [req.user.id, text]
  );
  res.json(rows);
});

router.post('/request', async (req, res) => {
  const userId = req.user.id;
  const { friendId } = req.body;
  if (String(friendId) === String(userId)) {
    return res.status(400).json({ error: 'Non puoi inviare una richiesta a te stesso' });
  }
  const { rowCount: exists } = await pool.query('SELECT 1 FROM users WHERE id = $1', [friendId]);
  if (!exists) return res.status(404).json({ error: 'Utente non trovato' });

  // Se l'altro ha già mandato una richiesta, basta accettare quella.
  const { rowCount: received } = await pool.query(
    "SELECT 1 FROM friendships WHERE user_id = $1 AND friend_id = $2 AND status = 'pending'",
    [friendId, userId]
  );
  if (received) return res.status(409).json({ error: 'Ti ha già mandato una richiesta: accettala' });

  await pool.query(
    `INSERT INTO friendships (user_id, friend_id, status) VALUES ($1, $2, 'pending')
     ON CONFLICT DO NOTHING`,
    [userId, friendId]
  );
  res.status(201).end();
});

router.post('/accept', async (req, res) => {
  const userId = req.user.id;
  const { friendId } = req.body;
  const { rowCount } = await pool.query(
    `UPDATE friendships SET status = 'accepted' WHERE user_id = $1 AND friend_id = $2`,
    [friendId, userId]
  );
  if (!rowCount) return res.status(404).json({ error: 'Richiesta di amicizia non trovata' });

  // Riga simmetrica: l'amicizia vale in entrambe le direzioni una volta accettata
  await pool.query(
    `INSERT INTO friendships (user_id, friend_id, status) VALUES ($1, $2, 'accepted')
     ON CONFLICT (user_id, friend_id) DO UPDATE SET status = 'accepted'`,
    [userId, friendId]
  );
  res.status(200).end();
});

// Rifiuta una richiesta in arrivo, ne annulla una inviata o rimuove un amico:
// in tutti i casi tra i due utenti non resta nulla. La chat già avviata rimane.
router.delete('/:friendId', async (req, res) => {
  await pool.query(
    `DELETE FROM friendships
     WHERE (user_id = $1 AND friend_id = $2) OR (user_id = $2 AND friend_id = $1)`,
    [req.user.id, req.params.friendId]
  );
  res.status(204).end();
});

// Richieste di amicizia in arrivo, non ancora accettate
router.get('/pending', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.username, u.avatar_url FROM friendships f
     JOIN users u ON u.id = f.user_id
     WHERE f.friend_id = $1 AND f.status = 'pending'
     ORDER BY f.created_at`,
    [req.user.id]
  );
  res.json(rows);
});

router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.username, u.avatar_url FROM friendships f
     JOIN users u ON u.id = f.friend_id
     WHERE f.user_id = $1 AND f.status = 'accepted'
     ORDER BY LOWER(u.name)`,
    [req.user.id]
  );
  res.json(rows);
});

export default router;
