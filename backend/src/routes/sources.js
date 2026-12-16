import { Router } from 'express';
import { queueQuickScan } from '../cron/scan-queue.js';
import { pool } from '../db/pool.js';
import { SOURCE_CATALOG, findCatalogFeed } from '../db/seed-sources.js';
import { isPublicSite } from '../services/public-host.js';
import { discoverRssFeed, normalizeSiteUrl } from '../services/rss.js';

const router = Router();

// Siti suggeriti
router.get('/catalog', (req, res) => {
  res.json(SOURCE_CATALOG);
});

// "https://sito.it" e "https://www.sito.it" sono lo stesso sito: se uno dei due è già noto,
// nel database o nel catalogo, si usa quello.
async function findKnownUrl(url) {
  const otherUrl = /^https?:\/\/www\./i.test(url)
    ? url.replace(/\/\/www\./i, '//')
    : url.replace('//', '//www.');
  const { rows } = await pool.query(
    'SELECT url FROM sources WHERE url IN ($1, $2) ORDER BY url = $1 DESC LIMIT 1',
    [url, otherUrl]
  );
  if (rows.length) return rows[0].url;
  return !findCatalogFeed(url) && findCatalogFeed(otherUrl) ? otherUrl : url;
}

// True se la fonte non ha articoli salvati nelle ultime 24 ore: è appena stata creata, oppure
// è rimasta ferma.
async function needsQuickScan(sourceId) {
  const { rowCount } = await pool.query(
    "SELECT 1 FROM articles WHERE source_id = $1 AND created_at > now() - interval '1 day' LIMIT 1",
    [sourceId]
  );
  return rowCount === 0;
}

// Lista dei siti preferiti dell'utente
router.get('/', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT s.*, us.notify_social
     FROM sources s
     JOIN user_sources us ON us.source_id = s.id
     WHERE us.user_id = $1`,
    [req.user.id]
  );
  res.json(rows);
});

// Aggiunge un sito ai preferiti (se non esiste ancora, lo crea e cerca il feed RSS)
router.post('/', async (req, res) => {
  const { url: rawUrl, notifySocial } = req.body;
  const typedUrl = typeof rawUrl === 'string' ? normalizeSiteUrl(rawUrl) : '';
  if (!typedUrl) return res.status(400).json({ error: 'url mancante' });
  if (!URL.canParse(typedUrl)) return res.status(400).json({ error: 'indirizzo non valido' });
  const url = await findKnownUrl(typedUrl);
  if (!(await isPublicSite(url))) {
    return res.status(400).json({ error: "sito non trovato, controlla l'indirizzo" });
  }

  // Per i siti del catalogo il feed è già noto: non serve cercarlo.
  const rssFeedUrl = findCatalogFeed(url) ?? (await discoverRssFeed(url));

  const { rows: sourceRows } = await pool.query(
    `INSERT INTO sources (url, type, rss_feed_url)
     VALUES ($1, $2, $3)
     ON CONFLICT (url) DO UPDATE SET
       rss_feed_url = COALESCE(sources.rss_feed_url, $3),
       type = CASE WHEN COALESCE(sources.rss_feed_url, $3) IS NOT NULL THEN 'rss' ELSE sources.type END
     RETURNING id`,
    [url, rssFeedUrl ? 'rss' : 'scrape', rssFeedUrl]
  );
  const sourceId = sourceRows[0].id;

  await pool.query(
    `INSERT INTO user_sources (user_id, source_id, notify_social)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, source_id) DO UPDATE SET notify_social = $3`,
    [req.user.id, sourceId, !!notifySocial]
  );

  // Un sito nuovo non aspetta lo scan orario: viene letto entro pochi minuti.
  if (await needsQuickScan(sourceId)) queueQuickScan(sourceId);

  res.status(201).json({ sourceId, rssFeedUrl });
});

router.delete('/:sourceId', async (req, res) => {
  await pool.query('DELETE FROM user_sources WHERE user_id = $1 AND source_id = $2', [
    req.user.id,
    req.params.sourceId,
  ]);
  res.status(204).end();
});

export default router;
