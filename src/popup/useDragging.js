import { useRef, useState } from 'react';

const FAR = 6; // pixels: less is a click with an unsteady hand

/**
 * Where in a row the pointer is. The top and bottom part mean before and after, the middle means into.
 * A workspace goes before or after another one: its icon on the left, or its heading with all that is below it.
 */
function spot(x, y, { home }) {
  const el = document.elementFromPoint(x, y)?.closest(home ? '[data-home]' : '[data-space]');
  if (!el) return null;
  if (home) {
    const r = el.getBoundingClientRect();
    return { home: el.dataset.home, where: y - r.top < r.height / 2 ? 'before' : 'after' };
  }
  const { space: spaceId, path } = el.dataset;
  const r = el.getBoundingClientRect();
  const at = (y - r.top) / r.height;
  return { spaceId, path, name: el.querySelector('b').textContent, where: !path || (at > 0.28 && at < 0.72) ? 'into' : at < 0.5 ? 'before' : 'after' };
}

/** A picture of what is dragged, that follows the pointer and says what it would go into. */
function picture(source) {
  const el = document.createElement('div');
  el.className = 'ghost';
  el.style.setProperty('--hue', getComputedStyle(source).getPropertyValue('--hue'));
  const copy = (source.querySelector('.label, .fold') || source).cloneNode(true); // a group's label, a heading, or an icon
  copy.className += source.querySelector('.group.open') ? ' open' : '';
  const group = source.querySelector('.group');
  if (group) el.style.setProperty('--on', group.style.getPropertyValue('--on'));
  const goes = document.createElement('small');
  el.append(copy, goes);
  el.setAttribute('aria-hidden', 'true');
  document.body.append(el);
  return {
    show({ x, y }, over) {
      goes.textContent = over?.where === 'into' ? `into ${over.name}` : '';
      const { offsetWidth: w, offsetHeight: h } = el;
      const top = y + 14 + h > innerHeight ? y - 10 - h : y + 14; // beside the pointer: the place itself stays visible
      el.style.transform = `translate(${Math.max(0, Math.min(x + 10, innerWidth - w))}px, ${top}px)`;
    },
    remove: () => el.remove(),
  };
}

/**
 * Dragging rows with plain pointer events. The browser's own drag and drop is not used: a click with a little movement
 * became a drag, and when the popup closed meanwhile the drag never ended and every later click was ignored.
 */
export function useDragging(onDrop) { // what is dragged: {spaceId, node}, or {home} for a workspace
  const [state, setState] = useState({ drag: null, over: null });
  const drop = useRef(onDrop);
  drop.current = onDrop; // the list may be refreshed during a drag

  const begin = (e, dragged) => {
    if (e.button !== 0 || e.target.closest('input, select')) return;
    const from = { x: e.clientX, y: e.clientY };
    let at = from;
    let moving = false;
    let timer;
    let ghost;
    const source = e.currentTarget;
    const list = e.currentTarget.closest('main, .spaces');
    const look = () => {
      const over = spot(at.x, at.y, dragged);
      ghost.show(at, over);
      setState({ drag: dragged, over });
    };
    const move = (e) => {
      if (!e.buttons) return end(); // released outside the window
      at = { x: e.clientX, y: e.clientY };
      if (!moving && Math.hypot(at.x - from.x, at.y - from.y) < FAR) return;
      if (!moving) {
        moving = true;
        ghost = picture(source);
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
      ghost?.remove();
      setState({ drag: null, over: null });
    };
    const up = () => {
      const target = moving && spot(at.x, at.y, dragged);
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
