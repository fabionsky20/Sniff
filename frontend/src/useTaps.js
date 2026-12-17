import { useEffect, useLayoutEffect, useRef } from 'react';

// Quanto si aspetta un secondo tocco prima di considerarlo singolo.
const DOUBLE_TAP_MS = 280;

// Su un articolo, un tocco (o clic) apre o chiude l'estratto, due tocchi rapidi aprono la pagina
// originale. Un tocco fuori dagli articoli chiude l'estratto.
// Ritorna il ref e i gestori di eventi da mettere sull'elemento.
export function useTaps({ expanded, onExpand, onCollapse }) {
  const ref = useRef(null);
  const timer = useRef(null); // c'è un primo tocco in attesa del secondo
  const topBeforeExpand = useRef(null);

  function cancel() {
    clearTimeout(timer.current);
    timer.current = null;
  }

  useEffect(() => cancel, []);

  useEffect(() => {
    if (!expanded) return;
    function handleClick(e) {
      // Se il tocco è su un altro articolo, l'estratto si chiude quando si apre quello nuovo.
      if (!ref.current.contains(e.target) && !e.target.closest('.articles a')) onCollapse();
    }
    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [expanded, onCollapse]);

  // Se si è chiuso un estratto più in alto la pagina si accorcia: l'articolo toccato resta fermo.
  useLayoutEffect(() => {
    if (!expanded || topBeforeExpand.current === null) return;
    window.scrollBy(0, ref.current.getBoundingClientRect().top - topBeforeExpand.current);
    topBeforeExpand.current = null;
  }, [expanded]);

  function handleSingleTap() {
    timer.current = null;
    if (expanded) {
      onCollapse();
    } else {
      topBeforeExpand.current = ref.current.getBoundingClientRect().top;
      onExpand();
    }
  }

  return {
    ref,
    onClick(e) {
      if (e.target.closest('button, .excerpt-link')) return;
      // Tastiera (Invio sul titolo) e clic con Ctrl, Maiusc o Cmd aprono il link, come sempre.
      if (e.detail === 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      // Secondo tocco: si lascia fare al link che copre l'articolo.
      if (timer.current) return cancel();
      e.preventDefault();
      if (e.detail > 2) return; // tocchi in più, quando la pagina si è già aperta
      timer.current = setTimeout(handleSingleTap, DOUBLE_TAP_MS);
    },
  };
}
