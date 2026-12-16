import { useEffect, useRef } from 'react';

const LONG_PRESS_MS = 450;
const MAX_MOVE_PX = 10; // oltre, il dito sta scorrendo la pagina

// Distingue la pressione prolungata (dito o tasto sinistro) dal tocco normale su un articolo,
// e chiude l'estratto con un secondo tocco, dentro o fuori dall'articolo.
// Ritorna il ref e i gestori di eventi da mettere sull'elemento.
export function useLongPress({ expanded, onExpand, onCollapse }) {
  const ref = useRef(null);
  const timer = useRef(null);
  const start = useRef({});
  // True da quando scatta la pressione fino al "click" che arriva al rilascio, da ignorare.
  const ignoreClick = useRef(false);

  function cancel() {
    clearTimeout(timer.current);
    timer.current = null;
  }

  useEffect(() => cancel, []);

  useEffect(() => {
    if (!expanded) return;

    function handlePointerDown() {
      ignoreClick.current = false;
    }
    function handleClick(e) {
      if (ref.current.contains(e.target)) return;
      if (ignoreClick.current) {
        ignoreClick.current = false;
        return;
      }
      // Toccare un altro articolo chiude soltanto l'estratto, senza aprire la pagina.
      if (e.target.closest('.articles a')) e.preventDefault();
      onCollapse();
    }
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('click', handleClick, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('click', handleClick, true);
    };
  }, [expanded, onCollapse]);

  return {
    ref,
    onPointerDown(e) {
      cancel();
      ignoreClick.current = false;
      start.current = { x: e.clientX, y: e.clientY, isTouch: e.pointerType !== 'mouse' };
      if (expanded || !e.isPrimary || e.button !== 0) return;
      if (e.target.closest('button')) return;
      timer.current = setTimeout(() => {
        timer.current = null;
        ignoreClick.current = true;
        onExpand();
      }, LONG_PRESS_MS);
    },
    onPointerMove(e) {
      const { x, y } = start.current;
      if (timer.current && Math.hypot(e.clientX - x, e.clientY - y) > MAX_MOVE_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    // Sul telefono la pressione prolungata su un link aprirebbe il menu del browser.
    onContextMenu(e) {
      if (start.current.isTouch) e.preventDefault();
    },
    // Con il mouse, tenere premuto e muoversi trascinerebbe il link.
    onDragStart(e) {
      e.preventDefault();
    },
    onClickCapture(e) {
      const isKeyboard = e.detail === 0;
      if (!ignoreClick.current || isKeyboard) return;
      ignoreClick.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
    onClick(e) {
      if (!expanded || e.target.closest('button, .excerpt-link')) return;
      e.preventDefault();
      onCollapse();
    },
  };
}
