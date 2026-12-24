import { useRef, useState } from 'react';

const FAR = 6; // pixels: less is a click with an unsteady hand

/** Where in a row the pointer is. The top and bottom part mean before and after, the middle of a folder means into. */
function spot(x, y) {
  const el = document.elementFromPoint(x, y)?.closest('[data-space]');
  if (!el) return null;
  const { space: spaceId, path, holds } = el.dataset;
  const r = el.getBoundingClientRect();
  const at = (y - r.top) / r.height;
  return { spaceId, path, where: !path || (holds && at > 0.28 && at < 0.72) ? 'into' : at < 0.5 ? 'before' : 'after' };
}

/**
 * Dragging rows with plain pointer events. The browser's own drag and drop is not used: a click with a little movement
 * became a drag, and when the popup closed meanwhile the drag never ended and every later click was ignored.
 */
export function useDragging(onDrop) {
  const [state, setState] = useState({ drag: null, over: null });
  const drop = useRef(onDrop);
  drop.current = onDrop; // the list may be refreshed during a drag

  const begin = (e, dragged) => {
    if (e.button !== 0 || e.target.closest('input, select')) return;
    const from = { x: e.clientX, y: e.clientY };
    let at = from;
    let moving = false;
    let timer;
    const list = e.currentTarget.closest('main');
    const look = () => setState({ drag: dragged, over: spot(at.x, at.y) });
    const move = (e) => {
      if (!e.buttons) return end(); // released outside the window
      at = { x: e.clientX, y: e.clientY };
      if (!moving && Math.hypot(at.x - from.x, at.y - from.y) < FAR) return;
      if (!moving) {
        moving = true;
        timer = setInterval(() => { // near the edge the list scrolls along
          const r = list.getBoundingClientRect();
          const by = at.y < r.top + 24 ? -8 : at.y > r.bottom - 24 ? 8 : 0;
          if (by) { list.scrollTop += by; look(); }
        }, 30);
      }
      look();
    };
    const end = () => {
      for (const [name, f] of Object.entries(on)) window.removeEventListener(name, f, true);
      clearInterval(timer);
      setState({ drag: null, over: null });
    };
    const up = () => {
      const target = moving && spot(at.x, at.y);
      if (moving) { // the click that follows a drag is not a click
        const stop = (e) => { e.stopPropagation(); e.preventDefault(); };
        window.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', stop, true), 0);
      }
      end();
      if (target) drop.current(target, dragged);
    };
    const key = (e) => { if (moving && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(); } };
    // The search box losing the focus is also seen here; only the window counts.
    const on = { pointermove: move, pointerup: up, pointercancel: end, blur: (e) => e.target === window && end(), keydown: key };
    for (const [name, f] of Object.entries(on)) window.addEventListener(name, f, true);
  };
  return { ...state, begin };
}
