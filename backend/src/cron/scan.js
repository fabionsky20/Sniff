import 'dotenv/config';
import { pathToFileURL } from 'url';
import { pool } from '../db/pool.js';
import { SOURCE_CATALOG } from '../db/seed-sources.js';
import { fetchNewItems, fetchPageImage } from '../services/rss.js';
import { fetchScrapedItems } from '../services/scraper.js';
import { classifyArticles } from '../services/gemini.js';
import { sendPush } from '../services/push.js';
import { isTooOld } from './cleanup.js';

// Quante pagine di articoli scaricare insieme quando si cercano le foto mancanti.
const IMAGE_CONCURRENCY = 5;

// Alcuni siti inseriscono gli articoli nel feed ore dopo l'orario che dichiarano: si ricontrolla
// sempre l'ultimo giorno. I doppioni sono esclusi dall'URL, che è univoco nel database.
const FEED_OVERLAP_MS = 24 * 60 * 60 * 1000;

// Legge tutte le fonti, oppure solo quelle indicate da `sourceIds`.
// Non va chiamata direttamente dal server: scan-queue.js evita che due scan si sovrappongano.
export async function runScan(sourceIds = null) {
  if (!sourceIds) await addCatalogSources();
  const { rows: sources } = await pool.query(
    `SELECT * FROM sources
     WHERE ((type = 'rss' AND rss_feed_url IS NOT NULL) OR type = 'scrape')
       AND ($1::int[] IS NULL OR id = ANY($1))`,
    [sourceIds]
  );

  // Prima si salvano gli articoli, poi si classificano: se Gemini fallisce non si perde nulla.
  let savedCount = 0;
  const withoutImage = [];
  for (const source of sources) {
    try {
      const saved = await scanSource(source);
      savedCount += saved.length;
      // Per i siti senza feed la pagina è già stata letta: se la foto manca, è perché non c'è.
      if (source.type === 'rss') withoutImage.push(...saved.filter(({ imageUrl }) => !imageUrl));
    } catch (err) {
      console.error(`[scan] Errore sulla fonte ${source.url}:`, err.message);
    }
  }
  console.log(`[scan] Nuovi articoli salvati: ${savedCount}`);

  await addMissingImages(withoutImage);
  await classifyPending(sourceIds);
}

// I siti del catalogo vengono letti anche se nessuno li segue: servono per i consigliati.
async function addCatalogSources() {
  await pool.query(
    `INSERT INTO sources (url, type, rss_feed_url)
     SELECT url, 'rss', feed FROM UNNEST($1::text[], $2::text[]) AS t(url, feed)
     ON CONFLICT (url) DO NOTHING`,
    [SOURCE_CATALOG.map(({ url }) => url), SOURCE_CATALOG.map(({ rssFeedUrl }) => rssFeedUrl)]
  );
}

// Da quando leggere il feed: null (tutto) se la fonte non è mai stata controllata.
function getFeedStart({ last_checked_at: lastCheckedAt }) {
  return lastCheckedAt ? new Date(new Date(lastCheckedAt).getTime() - FEED_OVERLAP_MS) : null;
}

// Quali di questi URL sono già nel database.
async function findSavedUrls(urls) {
  const { rows } = await pool.query('SELECT url FROM articles WHERE url = ANY($1)', [urls]);
  return new Set(rows.map(({ url }) => url));
}

// Salva i nuovi articoli della fonte, ancora senza categorie, e li ritorna.
async function scanSource(source) {
  const newItems =
    source.type === 'scrape'
      ? await fetchScrapedItems(source.url, findSavedUrls)
      : await fetchNewItems(source.rss_feed_url, getFeedStart(source));
  const saved = [];

  for (const item of newItems) {
    if (isTooOld(item.publishedAt)) continue; // la pulizia giornaliera lo cancellerebbe subito
    const { rows } = await pool.query(
      `INSERT INTO articles (source_id, title, summary, url, published_at, image_url)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (url) DO NOTHING
       RETURNING id`,
      [source.id, item.title, item.summary, item.url, item.publishedAt, item.imageUrl]
    );
    if (!rows.length) continue; // articolo già esistente
    saved.push({ id: rows[0].id, url: item.url, imageUrl: item.imageUrl });

    await notifyFollowers(source.id, rows[0].id, item);
  }

  await pool.query('UPDATE sources SET last_checked_at = now() WHERE id = $1', [source.id]);
  return saved;
}

// Per gli articoli senza foto nel feed usa quella della loro pagina (og:image), se c'è.
// Gli articoli sono già salvati: se una pagina non risponde restano semplicemente senza foto.
async function addMissingImages(articles) {
  if (!articles.length) return;
  const queue = [...articles];
  let foundCount = 0;

  async function worker() {
    while (queue.length) {
      const { id, url } = queue.shift();
      try {
        const imageUrl = await fetchPageImage(url);
        if (!imageUrl) continue;
        await pool.query('UPDATE articles SET image_url = $1 WHERE id = $2', [imageUrl, id]);
        foundCount++;
      } catch (err) {
        console.error(`[scan] Foto non salvata per ${url}:`, err.message);
      }
    }
  }

  await Promise.all(Array.from({ length: IMAGE_CONCURRENCY }, worker));
  console.log(`[scan] Foto recuperate dalle pagine: ${foundCount} su ${articles.length}`);
}

// Articoli per ogni chiamata a Gemini: con troppi la risposta si interrompe e va persa tutta.
const MAX_CLASSIFY_BATCH = 500;

// Classifica con una sola chiamata a Gemini gli articoli recenti senza categorie: quelli appena
// salvati e quelli rimasti indietro per un errore precedente. Se sono troppi, si parte dai più
// nuovi e il resto passa allo scan successivo.
// Con `sourceIds` si limita agli articoli di quelle fonti.
async function classifyPending(sourceIds) {
  const { rows: articles } = await pool.query(
    `SELECT id, title, summary FROM articles
     WHERE tags = '{}' AND political_lean IS NULL AND created_at > now() - interval '2 days'
       AND ($1::int[] IS NULL OR source_id = ANY($1))
     ORDER BY id DESC
     LIMIT $2`,
    [sourceIds, MAX_CLASSIFY_BATCH]
  );
  if (!articles.length) return;

  const results = await classifyArticles(articles);
  for (const { id, tags, politicalLean } of results) {
    await pool.query('UPDATE articles SET tags = $1, political_lean = $2 WHERE id = $3', [
      tags,
      politicalLean,
      id,
    ]);
  }
  console.log(`[scan] Articoli classificati: ${results.length} su ${articles.length}`);
}

async function notifyFollowers(sourceId, articleId, item) {
  const { rows: followers } = await pool.query(
    `SELECT u.id, u.push_subscription FROM users u
     JOIN user_sources us ON us.user_id = u.id
     WHERE us.source_id = $1 AND u.push_subscription IS NOT NULL`,
    [sourceId]
  );

  for (const follower of followers) {
    await sendPush(follower.push_subscription, {
      title: item.title,
      body: item.summary?.slice(0, 140) || '',
      url: item.url,
    });
    await pool.query(
      `INSERT INTO sent_notifications (user_id, article_id) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [follower.id, articleId]
    );
  }
}

// Esegue lo scan quando il file è lanciato direttamente (npm run cron:run-once).
// pathToFileURL serve su Windows e con percorsi che contengono spazi.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runScan()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
