import { Router } from 'express';
import { pool } from '../db/pool.js';
import { isPublicSite } from '../services/public-host.js';
import { sendPush } from '../services/push.js';

const router = Router();

// Chiave con cui il browser crea l'iscrizione
router.get('/key', (_req, res) => {
  res.json({ publicKey: process.env.VAPID_PUBLIC_KEY });
});

// L'indirizzo a cui il server manderà le notifiche arriva dal browser: deve essere un servizio
// pubblico, e le chiavi devono avere la lunghezza prevista dallo standard Web Push.
async function isValidSubscription(subscription) {
  const { endpoint, keys } = subscription ?? {};
  const hasLength = (value, bytes) =>
    typeof value === 'string' && Buffer.from(value, 'base64url').length === bytes;
  return (
    typeof endpoint === 'string' &&
    endpoint.length < 1000 &&
    /^https:\/\//.test(endpoint) &&
    URL.canParse(endpoint) &&
    hasLength(keys?.p256dh, 65) &&
    hasLength(keys?.auth, 16) &&
    (await isPublicSite(endpoint))
  );
}

// Registra il dispositivo. L'app lo ripete a ogni avvio: se sul dispositivo è entrato un altro
// utente, l'iscrizione passa a lui. Solo la prima volta manda una notifica di conferma.
router.post('/', async (req, res) => {
  const { subscription } = req.body;
  if (!(await isValidSubscription(subscription))) {
    return res.status(400).json({ error: 'Iscrizione alle notifiche non valida' });
  }
  const { rows: known } = await pool.query('SELECT 1 FROM push_subscriptions WHERE endpoint = $1', [
    subscription.endpoint,
  ]);
  const { rows } = await pool.query(
    `INSERT INTO push_subscriptions (user_id, endpoint, subscription) VALUES ($1, $2, $3)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = $1, subscription = $3
     RETURNING id, subscription`,
    [req.user.id, subscription.endpoint, subscription]
  );
  res.status(known.length ? 200 : 201).end();

  if (!known.length) {
    await sendPush(rows[0], {
      title: 'Notifiche attive',
      body: 'Ti avviseremo quando esce un articolo con una delle tue parole chiave.',
    });
  }
});

router.delete('/', async (req, res) => {
  await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2', [
    req.body.endpoint,
    req.user.id,
  ]);
  res.status(204).end();
});

export default router;
