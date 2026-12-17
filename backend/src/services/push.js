import webPush from 'web-push';
import { pool } from '../db/pool.js';

webPush.setVapidDetails(
  process.env.VAPID_SUBJECT,
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

// Se il dispositivo è spento, per quanto tempo il servizio push conserva la notifica.
const TTL_SECONDS = 12 * 60 * 60;

// Il servizio push risponde così quando l'iscrizione non esiste più (app rimossa, permesso tolto).
const GONE_STATUSES = [404, 410];

// Manda una notifica a un dispositivo: una riga di push_subscriptions con { id, subscription }.
// Se l'iscrizione non è più valida la cancella. Ritorna true se la notifica è stata accettata.
export async function sendPush({ id, subscription }, payload) {
  try {
    await webPush.sendNotification(subscription, JSON.stringify(payload), {
      TTL: TTL_SECONDS,
      urgency: 'high',
      timeout: 10000,
    });
    return true;
  } catch (err) {
    if (GONE_STATUSES.includes(err.statusCode)) {
      await pool.query('DELETE FROM push_subscriptions WHERE id = $1', [id]);
      console.log(`[push] Iscrizione ${id} non più valida (HTTP ${err.statusCode}): rimossa`);
    } else {
      console.error(`[push] Invio all'iscrizione ${id} fallito:`, err.statusCode ?? '', err.message);
    }
    return false;
  }
}
