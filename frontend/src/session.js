import { dropSubscription } from './push.js';

// Sessione dell'app: il token che il server rilascia all'accesso e l'id dell'utente a cui
// appartiene. L'id serve solo all'interfaccia (es. per scrivere "Tu"): il server riconosce
// l'utente dal token.
const SESSION_KEY = 'sniff_session';

export function loadSession() {
  try {
    const { token, userId } = JSON.parse(localStorage.getItem(SESSION_KEY));
    return token && userId ? { token, userId } : null;
  } catch {
    return null; // nessuna sessione salvata, o illeggibile
  }
}

export function saveSession(token, userId) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ token, userId }));
}

// Esce e torna alla schermata di accesso.
export async function endSession() {
  localStorage.removeItem(SESSION_KEY);
  await dropSubscription().catch(() => {});
  location.reload();
}
