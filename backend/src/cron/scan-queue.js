import { runScan } from './scan.js';

// Coordina lo scan orario e quello "al volo" dei siti appena aggiunti.
// Lo stato vive solo in memoria: se il backend si riavvia con un timer in sospeso,
// i siti in attesa vengono letti dal prossimo scan orario.

const QUICK_SCAN_DELAY_MS = 3 * 60 * 1000;

const pendingSourceIds = new Set();
let quickScanTimer = null;
let isScanning = false;
let lastScan = Promise.resolve();

// Esegue uno scan alla volta: se ce n'è già uno in corso, il nuovo parte quando finisce.
function runExclusive(scan) {
  if (isScanning) console.log('[scan] Scan già in corso: il prossimo parte appena finisce');
  const result = lastScan.then(async () => {
    isScanning = true;
    try {
      await scan();
    } finally {
      isScanning = false;
    }
  });
  lastScan = result.catch(() => {}); // un errore non deve bloccare gli scan successivi
  return result;
}

// Scan completo. Comprende anche i siti in attesa, che quindi non servono più al volo.
export function runFullScan() {
  return runExclusive(() => {
    clearTimeout(quickScanTimer);
    pendingSourceIds.clear();
    return runScan();
  });
}

// Mette un sito in attesa e fa ripartire il timer: più aggiunte ravvicinate = un solo scan.
export function queueQuickScan(sourceId) {
  pendingSourceIds.add(sourceId);
  clearTimeout(quickScanTimer);
  quickScanTimer = setTimeout(() => {
    runExclusive(runPendingScan).catch((err) =>
      console.error('[scan] Errore durante lo scan al volo:', err)
    );
  }, QUICK_SCAN_DELAY_MS);
  console.log(
    `[scan] Siti in attesa dello scan al volo: ${pendingSourceIds.size}, ` +
      `parte tra ${QUICK_SCAN_DELAY_MS / 60000} minuti`
  );
}

async function runPendingScan() {
  const sourceIds = [...pendingSourceIds];
  pendingSourceIds.clear();
  if (!sourceIds.length) return; // già letti da uno scan completo
  console.log(`[scan] Avvio scan al volo di ${sourceIds.length} siti:`, new Date().toISOString());
  await runScan(sourceIds);
}
