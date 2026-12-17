import { useEffect, useState } from 'react';
import { disablePush, enablePush, getPushState } from '../push.js';
import { Status } from './ui.jsx';

const TEXTS = {
  on: 'Notifiche attive su questo dispositivo: ti avvisiamo quando esce un articolo con una delle tue parole chiave.',
  off: 'Ricevi una notifica quando esce un articolo con una delle tue parole chiave.',
  blocked: 'Hai bloccato le notifiche di Sniff. Riattivale dalle impostazioni del browser o del telefono.',
  install:
    'Su iPhone e iPad le notifiche arrivano solo se Sniff è sulla schermata Home. In Safari tocca Condividi, poi "Aggiungi alla schermata Home", e apri l\'app da lì.',
  unsupported: 'Questo browser non permette le notifiche.',
};

// Riquadro sotto la campanella: attiva o disattiva le notifiche su questo dispositivo.
export default function Notifications() {
  const [state, setState] = useState(null); // null = in caricamento
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    getPushState().then(setState, () => setState('unsupported'));
  }, []);

  async function run(action) {
    setWorking(true);
    setError(null);
    try {
      setState(await action());
    } catch (err) {
      setError({ ok: false, text: `Operazione non riuscita: ${err.message}` });
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="notice">
      <p role="status">{state && TEXTS[state]}</p>
      {state === 'off' && (
        <button className="button" disabled={working} onClick={() => run(enablePush)}>
          {working ? 'Attivo…' : 'Attiva le notifiche'}
        </button>
      )}
      {state === 'on' && (
        <button className="button button-secondary" disabled={working} onClick={() => run(disablePush)}>
          Disattiva
        </button>
      )}
      <Status status={error} />
    </div>
  );
}
