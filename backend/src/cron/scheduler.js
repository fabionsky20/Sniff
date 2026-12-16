import cron from 'node-cron';
import { deleteOldArticles } from './cleanup.js';
import { runFullScan } from './scan-queue.js';

// Gli orari valgono in Italia anche se il server ha un altro fuso (Render usa UTC).
const TIMEZONE = 'Europe/Rome';

// Ogni ora, in pausa dalle 00:00 alle 04:59 (fascia notturna).
// Niente notizie perse: quelle uscite nella pausa vengono recuperate al giro delle 05:00.
const SCAN_SCHEDULE = '0 5-23 * * *';

// Una volta al giorno, durante la pausa notturna degli scan.
const CLEANUP_SCHEDULE = '30 4 * * *';

export function startScheduler() {
  cron.schedule(
    SCAN_SCHEDULE,
    () => {
      console.log('[cron] Avvio scan notizie:', new Date().toISOString());
      runFullScan().catch((err) => console.error('[cron] Errore durante lo scan:', err));
    },
    { timezone: TIMEZONE }
  );
  cron.schedule(
    CLEANUP_SCHEDULE,
    () => {
      console.log('[cron] Avvio pulizia articoli:', new Date().toISOString());
      deleteOldArticles().catch((err) => console.error('[cron] Errore durante la pulizia:', err));
    },
    { timezone: TIMEZONE }
  );
  console.log(
    `[cron] Scheduler attivo: scan (${SCAN_SCHEDULE}), pulizia (${CLEANUP_SCHEDULE}), ora di ${TIMEZONE}`
  );
}
