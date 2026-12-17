import { pool } from '../db/pool.js';
import { SOURCE_CATALOG } from '../db/seed-sources.js';
import { sendPush } from './push.js';

// Oltre questo numero di articoli nello stesso scan, gli altri finiscono in un'unica notifica.
const MAX_SINGLE_ALERTS = 3;

// Nome della testata: dal catalogo, altrimenti l'indirizzo senza "www.".
function getSourceName(url) {
  return (
    SOURCE_CATALOG.find((site) => site.url === url)?.name ?? new URL(url).hostname.replace(/^www\./, '')
  );
}

// Coppie utente-articolo in cui l'articolo contiene una parola chiave dell'utente. Solo per chi
// ha le notifiche attive e solo notizie dell'ultimo giorno: un sito appena aggiunto porta anche
// articoli vecchi.
async function findMatches(articleIds) {
  const { rows } = await pool.query(
    `SELECT DISTINCT ON (uk.user_id, a.id)
       uk.user_id, uk.keyword, a.id AS article_id, a.title, a.published_at, s.url AS source_url
     FROM articles a
     JOIN sources s ON s.id = a.source_id
     JOIN user_keywords uk ON matches_keyword(a.keywords, uk.keyword)
     WHERE a.id = ANY($1)
       AND a.published_at > now() - interval '1 day'
       AND EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id = uk.user_id)
     ORDER BY uk.user_id, a.id, uk.created_at`,
    [articleIds]
  );
  return rows;
}

// Segna la notifica come inviata. False se lo era già: nessuno la riceve due volte.
async function claimAlert({ user_id: userId, article_id: articleId }) {
  const { rowCount } = await pool.query(
    'INSERT INTO sent_notifications (user_id, article_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [userId, articleId]
  );
  return rowCount > 0;
}

function buildPayloads(matches) {
  const payloads = matches.slice(0, MAX_SINGLE_ALERTS).map((match) => ({
    title: match.title,
    body: `${getSourceName(match.source_url)}, per la parola chiave "${match.keyword}"`,
    articleId: match.article_id,
  }));
  const others = matches.slice(MAX_SINGLE_ALERTS);
  if (others.length) {
    const keywords = [...new Set(others.map(({ keyword }) => keyword))].join(', ');
    payloads.push({
      title: others.length === 1 ? 'Un altro articolo per te' : `Altri ${others.length} articoli per te`,
      body: `Parole chiave: ${keywords}`,
    });
  }
  return payloads;
}

// Avvisa gli utenti le cui parole chiave compaiono negli articoli appena classificati.
export async function sendKeywordAlerts(articleIds) {
  const byUser = new Map();
  for (const match of await findMatches(articleIds)) {
    if (await claimAlert(match)) {
      byUser.set(match.user_id, [...(byUser.get(match.user_id) ?? []), match]);
    }
  }

  let sentCount = 0;
  for (const [userId, matches] of byUser) {
    matches.sort((a, b) => b.published_at - a.published_at);
    const { rows: devices } = await pool.query(
      'SELECT id, subscription FROM push_subscriptions WHERE user_id = $1',
      [userId]
    );
    for (const device of devices) {
      for (const payload of buildPayloads(matches)) {
        if (await sendPush(device, payload)) sentCount++;
      }
    }
  }
  if (byUser.size) console.log(`[push] Notifiche inviate: ${sentCount}, a ${byUser.size} utenti`);
}
