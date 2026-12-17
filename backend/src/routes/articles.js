import { Router } from 'express';
import { pool } from '../db/pool.js';

const router = Router();

const FEED_PAGE_SIZE = 30;

// Legge filtri e posizione dalla query string. Ritorna null se un valore non è valido.
// - categories, sources: elenchi separati da virgola. Senza categories valgono gli argomenti di
//   interesse dell'utente;
// - keyword: parola chiave che l'articolo deve avere, in aggiunta agli altri filtri;
// - from, to: inizio e fine del giorno scelto (il fuso orario lo conosce solo il browser);
// - asOf, offset: posizione della pagina successiva, come ritornata in `next`.
function parseFeedQuery({ categories, sources, keyword, from, to, asOf, offset = '0' }) {
  const parseDate = (value) => (value ? new Date(value) : null);
  const query = {
    categories: categories ? String(categories).split(',') : null,
    sourceIds: sources ? String(sources).split(',').map(Number) : null,
    keyword: keyword ? String(keyword) : null,
    from: parseDate(from),
    to: parseDate(to),
    asOf: parseDate(asOf) ?? new Date(),
    offset: Number(offset),
  };
  const isValid =
    [query.from, query.to, query.asOf].every((date) => !date || !Number.isNaN(date.getTime())) &&
    (query.sourceIds ?? []).every(Number.isSafeInteger) &&
    Number.isSafeInteger(query.offset) &&
    query.offset >= 0;
  return isValid ? query : null;
}

// Feed della Home: articoli dalle fonti seguite, divisi in fasce di un'ora ("ultima ora",
// "un'ora fa"…). Dentro una fascia le categorie si alternano: prima il più recente di ognuna,
// poi il secondo di ognuna e così via.
// Di ogni articolo conta la prima categoria, la principale, anche per decidere se mostrarlo: un
// articolo di gossip non compare a chi ha tolto il gossip, qualunque sia il sito. Se l'utente non
// ha scelto gli argomenti compaiono tutti, anche quelli non ancora classificati.
// Le fasce si misurano da `asOf`, il momento della prima pagina: resta uguale nelle pagine
// successive, così l'ordine non cambia mentre si scorre.
router.get('/feed', async (req, res) => {
  const query = parseFeedQuery(req.query);
  if (!query) return res.status(400).json({ error: 'filtri non validi' });
  const { categories, sourceIds, keyword, from, to, asOf, offset } = query;

  const { rows } = await pool.query(
    `WITH wanted AS (
       SELECT COALESCE($3::text[], interests) AS categories FROM users WHERE id = $1
     ),
     selected AS (
       SELECT a.id, a.published_at,
         COALESCE(a.tags[1], '') AS category,
         GREATEST(0, FLOOR(EXTRACT(EPOCH FROM ($2::timestamptz - a.published_at)) / 3600)) AS band
       FROM articles a
       JOIN user_sources us ON us.source_id = a.source_id
       CROSS JOIN wanted w
       WHERE us.user_id = $1
         AND a.created_at <= $2
         AND (w.categories IS NULL OR a.tags[1] = ANY(w.categories))
         AND ($4::int[] IS NULL OR a.source_id = ANY($4))
         AND ($9::text IS NULL OR matches_keyword(a.keywords, $9))
         AND ($5::timestamptz IS NULL OR a.published_at >= $5)
         AND ($6::timestamptz IS NULL OR a.published_at < $6)
     ),
     ranked AS (
       SELECT id, band, category,
         ROW_NUMBER() OVER (PARTITION BY band, category ORDER BY published_at DESC, id DESC) AS turn,
         MAX(published_at) OVER (PARTITION BY band, category) AS category_latest
       FROM selected
     ),
     page AS (
       SELECT id, ROW_NUMBER() OVER (ORDER BY band, turn, category_latest DESC, category) AS position
       FROM ranked
       ORDER BY position
       LIMIT $7 OFFSET $8
     )
     SELECT a.id, a.source_id, a.title, LEFT(a.summary, 600) AS summary, a.url, a.published_at,
       a.tags, a.political_lean, a.image_url
     FROM page JOIN articles a USING (id)
     ORDER BY page.position`,
    // Un articolo in più del necessario dice se esiste una pagina successiva.
    [req.user.id, asOf, categories, sourceIds, from, to, FEED_PAGE_SIZE + 1, offset, keyword]
  );

  const hasMore = rows.length > FEED_PAGE_SIZE;
  res.json({
    articles: rows.slice(0, FEED_PAGE_SIZE),
    next: hasMore ? { asOf: asOf.toISOString(), offset: offset + FEED_PAGE_SIZE } : null,
  });
});

// Quanto l'utente legge ogni categoria: conta gli articoli salvati o, se non ce ne sono, quelli
// usciti nell'ultima settimana dalle fonti seguite. Ritorna { source, counts: [{ tag, count }] }.
async function getTopicCounts(userId) {
  const { rows: saved } = await pool.query(
    `SELECT tag, COUNT(*)::int AS count FROM saved_articles sa
     JOIN articles a ON a.id = sa.article_id
     CROSS JOIN LATERAL UNNEST(a.tags) AS tag
     WHERE sa.user_id = $1
     GROUP BY tag
     ORDER BY count DESC, tag`,
    [userId]
  );
  if (saved.length) return { source: 'saved', counts: saved };

  const { rows: followed } = await pool.query(
    `SELECT tag, COUNT(*)::int AS count FROM articles a
     JOIN user_sources us ON us.source_id = a.source_id
     CROSS JOIN LATERAL UNNEST(a.tags) AS tag
     WHERE us.user_id = $1 AND a.published_at > now() - interval '7 days'
     GROUP BY tag
     ORDER BY count DESC, tag`,
    [userId]
  );
  return { source: 'followed', counts: followed };
}

// "I tuoi argomenti" nel profilo: le categorie più lette
router.get('/topics', async (req, res) => {
  const { source, counts } = await getTopicCounts(req.user.id);
  res.json({ source, categories: counts.slice(0, 6).map(({ tag }) => tag) });
});

// Quanto pesa al massimo nei consigliati una categoria molto letta rispetto a una mai letta.
const MAX_TOPIC_BOOST = 3;

// Feed "consigliati": articoli da fonti NON seguite dall'utente, dal giorno più recente.
// In ogni giorno le categorie si alternano, ma quelle più lette tornano più spesso
// (fino a 4 articoli per ognuno delle altre), senza escludere il resto.
router.get('/suggested', async (req, res) => {
  const { counts } = await getTopicCounts(req.user.id);
  const maxCount = counts[0]?.count; // sono già in ordine, dalla più letta
  const { rows } = await pool.query(
    `WITH topics AS (
       SELECT * FROM UNNEST($2::text[], $3::float8[]) AS t(category, weight)
     ),
     ranked AS (
       SELECT a.id, a.published_at, COALESCE(a.tags[1], '') AS category,
         FLOOR(EXTRACT(EPOCH FROM (now() - a.published_at)) / 86400) AS day,
         ROW_NUMBER() OVER (
           PARTITION BY FLOOR(EXTRACT(EPOCH FROM (now() - a.published_at)) / 86400), a.tags[1]
           ORDER BY a.published_at DESC, a.id DESC
         ) AS turn
       FROM articles a
       WHERE NOT EXISTS (
         SELECT 1 FROM user_sources us WHERE us.user_id = $1 AND us.source_id = a.source_id
       )
     )
     SELECT a.id, a.source_id, a.title, LEFT(a.summary, 600) AS summary, a.url, a.published_at,
       a.tags, a.political_lean, a.image_url
     FROM ranked r
     JOIN articles a USING (id)
     LEFT JOIN topics t USING (category)
     ORDER BY r.day, (r.turn - 0.5) / COALESCE(t.weight, 1), r.published_at DESC
     LIMIT 50`,
    [
      req.user.id,
      counts.map(({ tag }) => tag),
      counts.map(({ count }) => 1 + (MAX_TOPIC_BOOST * count) / maxCount),
    ]
  );
  res.json(rows);
});

router.post('/:articleId/save', async (req, res) => {
  await pool.query(
    `INSERT INTO saved_articles (user_id, article_id) VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [req.user.id, req.params.articleId]
  );
  res.status(201).end();
});

router.delete('/:articleId/save', async (req, res) => {
  await pool.query('DELETE FROM saved_articles WHERE user_id = $1 AND article_id = $2', [
    req.user.id,
    req.params.articleId,
  ]);
  res.status(204).end();
});

router.get('/saved', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT a.* FROM saved_articles sa
     JOIN articles a ON a.id = sa.article_id
     WHERE sa.user_id = $1
     ORDER BY sa.saved_at DESC`,
    [req.user.id]
  );
  res.json(rows);
});

// Un articolo solo, es. quello di una notifica. Va dopo le route con un nome fisso.
router.get('/:articleId', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, source_id, title, LEFT(summary, 600) AS summary, url, published_at, tags,
       political_lean, image_url
     FROM articles WHERE id = $1`,
    [req.params.articleId]
  );
  if (!rows.length) return res.status(404).json({ error: "non c'è più" });
  res.json(rows[0]);
});

export default router;
