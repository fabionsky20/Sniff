import { Router } from 'express';
import { pool } from '../db/pool.js';

const router = Router();

const MAX_LENGTH = 60;
const MAX_KEYWORDS = 50;

// Parole chiave preferite dell'utente, dalla più recente
router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, keyword FROM user_keywords WHERE user_id = $1 ORDER BY created_at DESC, id DESC',
    [req.user.id]
  );
  res.json(rows);
});

// Aggiunge una parola chiave. Se c'è già, anche scritta con altre maiuscole o accenti, resta quella.
router.post('/', async (req, res) => {
  const keyword = typeof req.body.keyword === 'string' ? req.body.keyword.trim().replace(/\s+/g, ' ') : '';
  const characters = keyword.match(/[\p{L}\p{N}]/gu) ?? [];
  if (characters.length < 2 || keyword.length > MAX_LENGTH) {
    return res.status(400).json({ error: `Scrivi da 2 a ${MAX_LENGTH} caratteri` });
  }
  const { rows: counts } = await pool.query(
    'SELECT COUNT(*)::int AS count FROM user_keywords WHERE user_id = $1',
    [req.user.id]
  );
  if (counts[0].count >= MAX_KEYWORDS) {
    return res.status(400).json({ error: `Puoi salvare al massimo ${MAX_KEYWORDS} parole chiave` });
  }
  await pool.query('INSERT INTO user_keywords (user_id, keyword) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
    req.user.id,
    keyword,
  ]);
  const { rows } = await pool.query(
    `SELECT id, keyword FROM user_keywords
     WHERE user_id = $1 AND normalize_keyword(keyword) = normalize_keyword($2)`,
    [req.user.id, keyword]
  );
  res.status(201).json(rows[0]);
});

router.delete('/:keywordId', async (req, res) => {
  await pool.query('DELETE FROM user_keywords WHERE id = $1 AND user_id = $2', [
    req.params.keywordId,
    req.user.id,
  ]);
  res.status(204).end();
});

export default router;
