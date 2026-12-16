import { pool } from '../db/pool.js';

// Dopo quanti giorni dalla pubblicazione un articolo viene cancellato.
const MAX_ARTICLE_AGE_DAYS = 30;

export function isTooOld(publishedAt) {
  return Date.now() - new Date(publishedAt).getTime() > MAX_ARTICLE_AGE_DAYS * 24 * 60 * 60 * 1000;
}

// Cancella gli articoli vecchi che nessuno ha voluto tenere e ritorna quanti erano. Restano quelli
// salvati da qualcuno, condivisi in una bacheca o in una chat, o citati in un messaggio.
// Non cancella altro: utenti, siti, bacheche e messaggi restano per sempre.
export async function deleteOldArticles(db = pool) {
  const { rowCount } = await db.query(
    `DELETE FROM articles a
     WHERE COALESCE(a.published_at, a.created_at) < now() - make_interval(days => $1)
       AND NOT EXISTS (SELECT 1 FROM saved_articles WHERE article_id = a.id)
       AND NOT EXISTS (SELECT 1 FROM board_articles WHERE article_id = a.id)
       AND NOT EXISTS (SELECT 1 FROM messages WHERE reply_to_article_id = a.id)`,
    [MAX_ARTICLE_AGE_DAYS]
  );
  console.log(`[pulizia] Articoli cancellati (più vecchi di ${MAX_ARTICLE_AGE_DAYS} giorni): ${rowCount}`);
  return rowCount;
}
