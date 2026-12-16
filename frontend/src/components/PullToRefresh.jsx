import { useEffect, useRef, useState } from 'react';
import { ArrowDownIcon } from './icons.jsx';

const TRIGGER_PX = 64;
const MAX_PX = 96;
const RESISTANCE = 0.5; // l'indicatore si muove la metà del dito

// Aggiornamento trascinando verso il basso dalla cima della pagina. Quello del browser non c'è
// nell'app installata su iPhone e altrove ricarica tutta la pagina: questo lo sostituisce.
// `onRefresh` ritorna una Promise.
export default function PullToRefresh({ onRefresh }) {
  const [distance, setDistance] = useState(0);
  const [phase, setPhase] = useState('idle'); // 'idle' | 'refreshing' | 'failed'
  const refresh = useRef(onRefresh);
  const busy = useRef(false);
  refresh.current = onRefresh;

  useEffect(() => {
    let start = null; // { x, y } del dito, oppure null se il gesto non ci riguarda
    let pulled = 0;

    function handleStart(e) {
      const canPull = window.scrollY <= 0 && e.touches.length === 1 && !busy.current;
      const isOnPage = !e.target.closest('dialog, .active-filters');
      start = canPull && isOnPage ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
      pulled = 0;
    }

    function handleMove(e) {
      if (!start) return;
      const dy = e.touches[0].clientY - start.y;
      const dx = Math.abs(e.touches[0].clientX - start.x);
      if (!pulled && (dy < 0 || dx > Math.abs(dy))) {
        start = null; // sta scorrendo verso il basso o di lato
        return;
      }
      if (dy < 8 && !pulled) return;
      if (e.cancelable) e.preventDefault(); // niente rimbalzo né ricaricamento del browser
      pulled = Math.max(Math.min(dy * RESISTANCE, MAX_PX), 1);
      setDistance(pulled);
    }

    async function handleEnd() {
      if (!start || !pulled) return;
      start = null;
      if (pulled < TRIGGER_PX) {
        setDistance(0);
        return;
      }
      busy.current = true;
      setPhase('refreshing');
      setDistance(TRIGGER_PX);
      try {
        // Una durata minima, altrimenti l'indicatore sparisce prima di essere visto.
        await Promise.all([refresh.current(), new Promise((resolve) => setTimeout(resolve, 500))]);
      } catch {
        setPhase('failed');
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      busy.current = false;
      setPhase('idle');
      setDistance(0);
    }

    document.documentElement.classList.add('own-pull-to-refresh');
    window.addEventListener('touchstart', handleStart, { passive: true });
    window.addEventListener('touchmove', handleMove, { passive: false });
    window.addEventListener('touchend', handleEnd);
    window.addEventListener('touchcancel', handleEnd);
    return () => {
      document.documentElement.classList.remove('own-pull-to-refresh');
      window.removeEventListener('touchstart', handleStart);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleEnd);
      window.removeEventListener('touchcancel', handleEnd);
    };
  }, []);

  const isReady = distance >= TRIGGER_PX;
  const label = {
    idle: isReady ? 'Rilascia per aggiornare' : 'Trascina per aggiornare',
    refreshing: 'Aggiorno…',
    failed: 'Aggiornamento non riuscito',
  }[phase];

  return (
    <div className={`pull pull-${phase}`} style={{ height: distance }} role="status">
      {distance > 0 && (
        <p>
          <span className={`pull-icon ${isReady && phase === 'idle' ? 'pull-ready' : ''}`}>
            <ArrowDownIcon size={20} />
          </span>
          {label}
        </p>
      )}
    </div>
  );
}
