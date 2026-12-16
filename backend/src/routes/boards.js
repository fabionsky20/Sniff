import { Router } from 'express';
import { pool } from '../db/pool.js';

const router = Router();

async function isMember(boardId, userId) {
  const { rowCount } = await pool.query(
    'SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2',
    [boardId, userId]
  );
  return rowCount > 0;
}

async function areFriends(userId, friendId) {
  const { rowCount } = await pool.query(
    "SELECT 1 FROM friendships WHERE user_id = $1 AND friend_id = $2 AND status = 'accepted'",
    [userId, friendId]
  );
  return rowCount > 0;
}

// Motivo per cui l'utente non può condividere o scrivere nella bacheca, oppure null se può.
async function getWriteRefusal(boardId, userId) {
  if (!(await isMember(boardId, userId))) return 'Non fai parte di questa bacheca';
  const { rows } = await pool.query(
    `SELECT other.user_id FROM boards b
     JOIN board_members other ON other.board_id = b.id AND other.user_id <> $2
     WHERE b.id = $1 AND b.is_direct`,
    [boardId, userId]
  );
  if (rows.length && !(await areFriends(userId, rows[0].user_id))) {
    return 'In questa chat non siete più amici';
  }
  return null;
}

const MAX_BOARD_NAME_LENGTH = 60;

router.post('/', async (req, res) => {
  const ownerId = req.user.id;
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const { memberIds = [] } = req.body;
  if (!name || name.length > MAX_BOARD_NAME_LENGTH) {
    return res.status(400).json({ error: `Scegli un nome, al massimo di ${MAX_BOARD_NAME_LENGTH} caratteri` });
  }
  if (!Array.isArray(memberIds)) return res.status(400).json({ error: 'Richiesta non valida' });
  for (const memberId of memberIds) {
    if (!(await areFriends(ownerId, memberId))) {
      return res.status(403).json({ error: 'Puoi aggiungere solo i tuoi amici' });
    }
  }

  const { rows } = await pool.query(
    'INSERT INTO boards (owner_id, name) VALUES ($1, $2) RETURNING id',
    [ownerId, name]
  );
  const boardId = rows[0].id;

  const members = [ownerId, ...memberIds];
  for (const userId of members) {
    await pool.query(
      'INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [boardId, userId]
    );
  }
  res.status(201).json({ boardId });
});

// Chat con un amico: è una bacheca a due (is_direct). Ritorna quella esistente o la crea.
router.post('/direct', async (req, res) => {
  const userId = req.user.id;
  const { friendId } = req.body;
  if (!(await areFriends(userId, friendId))) {
    return res.status(403).json({ error: 'Puoi condividere solo con i tuoi amici' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Il blocco evita che due richieste contemporanee creino due chat per la stessa coppia.
    await client.query('SELECT pg_advisory_xact_lock(LEAST($1::int, $2::int), GREATEST($1::int, $2::int))', [
      userId,
      friendId,
    ]);
    const { rows: existing } = await client.query(
      `SELECT b.id FROM boards b
       JOIN board_members me ON me.board_id = b.id AND me.user_id = $1
       JOIN board_members friend ON friend.board_id = b.id AND friend.user_id = $2
       WHERE b.is_direct
       LIMIT 1`,
      [userId, friendId]
    );
    let boardId = existing[0]?.id;
    if (!boardId) {
      const { rows } = await client.query(
        "INSERT INTO boards (owner_id, name, is_direct) VALUES ($1, 'Chat', true) RETURNING id",
        [userId]
      );
      boardId = rows[0].id;
      await client.query('INSERT INTO board_members (board_id, user_id) VALUES ($1, $2), ($1, $3)', [
        boardId,
        userId,
        friendId,
      ]);
    }
    await client.query('COMMIT');
    res.status(existing.length ? 200 : 201).json({ boardId });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// Chat dell'utente, con l'altro partecipante e l'ultima cosa inviata (articolo o messaggio).
// Comprende tutti gli amici: `board_id` è null finché la chat non esiste. Chi non è più
// amico resta solo se la chat non è vuota.
router.get('/chats', async (req, res) => {
  const { rows } = await pool.query(
    `WITH direct AS (
       SELECT b.id AS board_id, other.user_id AS friend_id
       FROM boards b
       JOIN board_members me ON me.board_id = b.id AND me.user_id = $1
       JOIN board_members other ON other.board_id = b.id AND other.user_id <> $1
       WHERE b.is_direct
     ),
     friends AS (
       SELECT friend_id FROM friendships WHERE user_id = $1 AND status = 'accepted'
     )
     SELECT d.board_id, u.id AS friend_id, u.name AS friend_name, u.avatar_url AS friend_avatar_url,
            f.friend_id IS NOT NULL AS is_friend,
            last.text AS last_text, last.user_id AS last_user_id, last.at AS last_at
     FROM direct d
     FULL JOIN friends f ON f.friend_id = d.friend_id
     JOIN users u ON u.id = COALESCE(d.friend_id, f.friend_id)
     LEFT JOIN LATERAL (
       SELECT a.title AS text, ba.shared_by AS user_id, ba.shared_at AS at FROM board_articles ba
       JOIN articles a ON a.id = ba.article_id
       WHERE ba.board_id = d.board_id
       UNION ALL
       SELECT m.text, m.sender_id, m.created_at FROM messages m
       WHERE m.board_id = d.board_id
       ORDER BY at DESC
       LIMIT 1
     ) last ON true
     WHERE f.friend_id IS NOT NULL OR last.at IS NOT NULL
     ORDER BY last.at DESC NULLS LAST, LOWER(u.name)`,
    [req.user.id]
  );
  res.json(rows);
});

router.post('/:boardId/share', async (req, res) => {
  const sharedBy = req.user.id;
  const { articleId } = req.body;
  const { boardId } = req.params;
  const refusal = await getWriteRefusal(boardId, sharedBy);
  if (refusal) return res.status(403).json({ error: refusal });
  // Un articolo condiviso di nuovo torna in cima.
  await pool.query(
    `INSERT INTO board_articles (board_id, article_id, shared_by) VALUES ($1, $2, $3)
     ON CONFLICT (board_id, article_id) DO UPDATE SET shared_by = $3, shared_at = now()`,
    [boardId, articleId, sharedBy]
  );
  res.status(201).end();
});

// Toglie un articolo dalla bacheca o dalla chat: può farlo ogni membro.
router.delete('/:boardId/articles/:articleId', async (req, res) => {
  const { boardId, articleId } = req.params;
  if (!(await isMember(boardId, req.user.id))) {
    return res.status(403).json({ error: 'Non fai parte di questa bacheca' });
  }
  await pool.query('DELETE FROM board_articles WHERE board_id = $1 AND article_id = $2', [
    boardId,
    articleId,
  ]);
  res.status(204).end();
});

router.get('/:boardId/members', async (req, res) => {
  if (!(await isMember(req.params.boardId, req.user.id))) {
    return res.status(403).json({ error: 'Non fai parte di questa bacheca' });
  }
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.username, u.avatar_url FROM board_members bm
     JOIN users u ON u.id = bm.user_id
     WHERE bm.board_id = $1
     ORDER BY LOWER(u.name)`,
    [req.params.boardId]
  );
  res.json(rows);
});

// Aggiunge alla bacheca un amico di chi invita. Le chat restano a due.
router.post('/:boardId/members', async (req, res) => {
  const userId = req.user.id;
  const { friendId } = req.body;
  const { boardId } = req.params;
  const { rowCount: isGroup } = await pool.query(
    'SELECT 1 FROM boards WHERE id = $1 AND NOT is_direct',
    [boardId]
  );
  if (!isGroup) return res.status(404).json({ error: 'Bacheca non trovata' });
  if (!(await isMember(boardId, userId))) {
    return res.status(403).json({ error: 'Non fai parte di questa bacheca' });
  }
  if (!(await areFriends(userId, friendId))) {
    return res.status(403).json({ error: 'Puoi invitare solo i tuoi amici' });
  }
  await pool.query(
    'INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [boardId, friendId]
  );
  res.status(201).end();
});

// Bacheche di gruppo di cui l'utente è membro (le chat a due sono in /chats)
router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT b.id, b.name, b.owner_id, b.created_at FROM boards b
     JOIN board_members bm ON bm.board_id = b.id
     WHERE bm.user_id = $1 AND NOT b.is_direct
     ORDER BY b.created_at DESC`,
    [req.user.id]
  );
  res.json(rows);
});

const TIMELINE_PAGE_SIZE = 50;

// Cronologia di una bacheca o di una chat: articoli condivisi e messaggi, dal più vecchio al più
// recente. Senza `before` ritorna gli ultimi; per i precedenti si ripassa il `before` ricevuto,
// che è null quando non ce ne sono altri.
router.get('/:boardId/timeline', async (req, res) => {
  const { boardId } = req.params;
  if (!(await isMember(boardId, req.user.id))) {
    return res.status(403).json({ error: 'Non fai parte di questa bacheca' });
  }
  const { rows } = await pool.query(
    `WITH page AS (
       SELECT * FROM (
         SELECT 'article' AS type, article_id AS id, shared_by AS user_id, shared_at AS at
         FROM board_articles WHERE board_id = $1
         UNION ALL
         SELECT 'message', id, sender_id, created_at FROM messages WHERE board_id = $1
       ) items
       WHERE $2::timestamptz IS NULL OR at < $2
       ORDER BY at DESC
       LIMIT $3
     )
     SELECT p.type, p.id, p.user_id, u.name AS user_name, p.at, p.at::text AS cursor, m.text,
       CASE WHEN a.id IS NOT NULL THEN json_build_object(
         'id', a.id, 'title', a.title, 'summary', LEFT(a.summary, 600), 'url', a.url,
         'published_at', a.published_at, 'tags', a.tags, 'political_lean', a.political_lean,
         'image_url', a.image_url
       ) END AS article,
       CASE
         WHEN ra.id IS NOT NULL THEN json_build_object('type', 'article', 'id', ra.id, 'text', ra.title)
         WHEN rm.id IS NOT NULL THEN json_build_object(
           'type', 'message', 'id', rm.id, 'text', LEFT(rm.text, 200),
           'user_id', rm.sender_id, 'user_name', ru.name
         )
       END AS reply_to
     FROM page p
     LEFT JOIN users u ON u.id = p.user_id
     LEFT JOIN articles a ON p.type = 'article' AND a.id = p.id
     LEFT JOIN messages m ON p.type = 'message' AND m.id = p.id
     LEFT JOIN articles ra ON ra.id = m.reply_to_article_id
     LEFT JOIN messages rm ON rm.id = m.reply_to_message_id
     LEFT JOIN users ru ON ru.id = rm.sender_id
     ORDER BY p.at DESC`,
    // Uno in più del necessario dice se ce ne sono altri.
    [boardId, req.query.before ?? null, TIMELINE_PAGE_SIZE + 1]
  );
  const items = rows.slice(0, TIMELINE_PAGE_SIZE);
  const before = rows.length > TIMELINE_PAGE_SIZE ? items.at(-1).cursor : null;
  res.json({ items: items.reverse(), before });
});

const MAX_MESSAGE_LENGTH = 2000;

// True se l'articolo o il messaggio a cui si risponde appartiene alla bacheca.
async function isInBoard(boardId, { type, id }) {
  const sql =
    type === 'article'
      ? 'SELECT 1 FROM board_articles WHERE board_id = $1 AND article_id = $2'
      : 'SELECT 1 FROM messages WHERE board_id = $1 AND id = $2';
  const { rowCount } = await pool.query(sql, [boardId, id]);
  return rowCount > 0;
}

// Invia un messaggio. `replyTo` è { type: 'article' | 'message', id } oppure assente.
router.post('/:boardId/messages', async (req, res) => {
  const { boardId } = req.params;
  const senderId = req.user.id;
  const { replyTo } = req.body;
  const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
  if (!text) return res.status(400).json({ error: 'Scrivi qualcosa prima di inviare' });
  if (text.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ error: `Il messaggio supera i ${MAX_MESSAGE_LENGTH} caratteri` });
  }
  const refusal = await getWriteRefusal(boardId, senderId);
  if (refusal) return res.status(403).json({ error: refusal });
  if (replyTo && !(await isInBoard(boardId, replyTo))) {
    return res.status(404).json({ error: 'Quello a cui rispondi non è più in questa chat' });
  }

  const { rows } = await pool.query(
    `INSERT INTO messages (board_id, sender_id, text, reply_to_article_id, reply_to_message_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [
      boardId,
      senderId,
      text,
      replyTo?.type === 'article' ? replyTo.id : null,
      replyTo?.type === 'message' ? replyTo.id : null,
    ]
  );
  res.status(201).json({ messageId: rows[0].id });
});

export default router;
