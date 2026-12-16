import { useRef } from 'react';

const START_PX = 12; // prima di questo movimento non si sa se il dito scorre o trascina
const TRIGGER_PX = 56;
const MAX_PX = 84;

// Trascinamento verso destra col dito. L'elemento segue il dito; se lo si lascia oltre la soglia
// parte onSwipe. Ritorna il ref e i gestori di eventi da mettere sull'elemento, che deve avere
// "touch-action: pan-y" per lasciare al browser solo lo scorrimento verticale.
export function useSwipeRight(onSwipe) {
  const ref = useRef(null);
  const drag = useRef(null); // { x, y, active, offset } oppure null

  function moveTo(offset) {
    ref.current.style.transform = offset ? `translateX(${offset}px)` : '';
    ref.current.classList.toggle('swipe-ready', offset >= TRIGGER_PX);
  }

  function reset() {
    drag.current = null;
    ref.current.classList.remove('swiping');
    moveTo(0);
  }

  return {
    ref,
    onPointerDown(e) {
      if (e.pointerType === 'mouse' || !e.isPrimary) return;
      drag.current = { x: e.clientX, y: e.clientY, active: false, offset: 0 };
    },
    onPointerMove(e) {
      const state = drag.current;
      if (!state) return;
      const dx = e.clientX - state.x;
      const dy = Math.abs(e.clientY - state.y);
      if (!state.active) {
        if (dy > START_PX || dx < -START_PX) drag.current = null; // sta facendo altro
        if (dx < START_PX || dx < dy * 1.5) return;
        state.active = true;
        ref.current.classList.add('swiping');
        ref.current.setPointerCapture(e.pointerId);
      }
      state.offset = Math.min(Math.max(dx, 0), MAX_PX);
      moveTo(state.offset);
    },
    onPointerUp() {
      if (!drag.current) return;
      const triggered = drag.current.active && drag.current.offset >= TRIGGER_PX;
      reset();
      if (triggered) onSwipe();
    },
    onPointerCancel() {
      if (drag.current) reset();
    },
  };
}
