import { addPushSubscription, getPushKey, removePushSubscription } from './api.js';

// Notifiche push su questo dispositivo. Il permesso e l'iscrizione appartengono al browser;
// il server ne tiene una copia per sapere dove mandare le notifiche.

async function getRegistration() {
  return (await navigator.serviceWorker?.getRegistration()) ?? null;
}

async function getSubscription() {
  return (await (await getRegistration())?.pushManager?.getSubscription()) ?? null;
}

const isAppleMobile = () =>
  /iPhone|iPad/.test(navigator.userAgent) ||
  (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// 'on', 'off', 'blocked' (permesso negato), 'install' (su iPhone e iPad le notifiche esistono solo
// per le app aggiunte alla schermata Home) oppure 'unsupported'.
export async function getPushState() {
  if (!('PushManager' in window) || !('Notification' in window)) {
    return isAppleMobile() ? 'install' : 'unsupported';
  }
  if (!(await getRegistration())) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' && (await getSubscription()) ? 'on' : 'off';
}

// Va chiamata dal tocco su un pulsante: altrimenti il browser non mostra la richiesta di permesso.
// Ritorna il nuovo stato.
export async function enablePush() {
  if ((await Notification.requestPermission()) !== 'granted') return getPushState();
  const { publicKey } = await getPushKey();
  const { pushManager } = await navigator.serviceWorker.ready;
  const subscription = await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  await addPushSubscription(subscription);
  return getPushState();
}

export async function disablePush() {
  const subscription = await getSubscription();
  if (subscription) {
    await removePushSubscription(subscription.endpoint);
    await subscription.unsubscribe();
  }
  return getPushState();
}

// All'avvio: il server potrebbe non conoscere l'iscrizione, o averla ancora con un altro utente.
export async function syncPush() {
  if ((await getPushState()) === 'on') await addPushSubscription(await getSubscription());
}

// All'uscita dall'account: le notifiche di chi esce non devono più arrivare su questo dispositivo.
export async function dropSubscription() {
  await (await getSubscription())?.unsubscribe();
}
