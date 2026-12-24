import { useLayoutEffect, useRef, useState } from 'react';
import { aim, aimHome } from './aim.js';

const FAR = 6; // pixels: less is a click with an unsteady hand
const what = (home) => (home ? '[data-home]' : '[data-space]');

/** Where a row belongs in the list, whatever it is sliding from at the moment. */
function topIn(list, el) {
  let y = 0;
  for (let e = el; e && e !== list; e = e.offsetParent) y += e.offsetTop;
  return y;
}
const rowsOf = (list, home) => [...list.querySelectorAll(what(home))].map((el) => {
  const top = topIn(list, el);
  const { space: spaceId, path } = el.dataset;
  return { top, bottom: top + el.offsetHeight, head: (el.querySelector('.head') || el).offsetHeight, left: el.getBoundingClientRect().left,
    spaceId, path, home: el.dataset.home, slot: 'slot' in el.dataset };
});

/** The label itself, taken off the list: it moves with the pointer, held where it was picked up. */
function lift(source, from) {
  const label = source.querySelector('.label, .fold') || source;
  const r = label.getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'ghost';
  el.setAttribute('aria-hidden', 'true');
  const copy = label.cloneNode(true); // a group's label, a heading, or an icon
  if (source.querySelector('.group.open')) copy.classList.add('open');
  const styles = getComputedStyle(source.querySelector('.group') || source);
  for (const k of ['--hue', '--on']) el.style.setProperty(k, styles.getPropertyValue(k));
  el.append(copy);
  document.body.append(el);
  const { offsetWidth: w, offsetHeight: h } = el;
  const dx = from.x >= r.left && from.x <= r.left + w ? from.x - r.left : w / 2; // picked up beside the label
  const dy = Math.max(0, Math.min(h, from.y - r.top));
  const inside = (v, max) => Math.max(0, Math.min(v, max));
  return {
    to: ({ x, y }) => { el.style.transform = `translate(${inside(x - dx, innerWidth - w)}px, ${inside(y - dy, innerHeight - h)}px)`; },
    remove: () => el.remove(),
  };
}

/**
 * Dragging rows and workspaces with plain pointer events: gives {drag, target}, for drawing the list as it would be after
 * dropping. The browser's own drag and drop is not used: a click with a little movement became a drag, and when the popup
 * closed meanwhile the drag never ended and every later click was ignored.
 * What is dragged is {spaceId, node}, or {home} for a workspace.
 */
export function useDragging(onDrop) {
  const [state, setState] = useState({ drag: null, target: null });
  const drop = useRef(onDrop);
  drop.current = onDrop; // the list may be refreshed during a drag

  // The others slide to their new places. Afterwards nothing may still be on its way: what is seen has to be where it is.
  const places = useRef(null);
  const slides = useRef([]);
  useLayoutEffect(() => {
    const was = places.current;
    places.current = state.drag && new Map();
    if (!state.drag) {
      for (const s of slides.current.splice(0)) s.cancel();
      return;
    }
    for (const list of document.querySelectorAll('main, .spaces')) {
      for (const el of list.querySelectorAll(what(state.drag.home))) {
        const key = `${list.className}|${el.dataset.home}|${el.dataset.space}|${el.dataset.path}`;
        const top = topIn(list, el);
        places.current.set(key, top);
        const by = 'slot' in el.dataset || !was?.has(key) ? 0 : was.get(key) - top;
        if (by) slides.current.push(el.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 130, easing: 'ease-out' }));
      }
    }
  });

  const begin = (e, dragged) => {
    if (e.button !== 0 || e.target.closest('input, select')) return;
    const from = { x: e.clientX, y: e.clientY };
    const source = e.currentTarget;
    const list = source.closest('main, .spaces');
    const left = source.getBoundingClientRect().left;
    let at = from;
    let target = null;
    let ghost;
    let timer;
    const look = () => {
      ghost.to(at);
      const y = at.y - list.getBoundingClientRect().top + list.scrollTop;
      const rows = rowsOf(list, dragged.home);
      const found = dragged.home ? aimHome(rows, y) : aim(rows, y, left + at.x - from.x, target);
      if (!found || JSON.stringify(found) === JSON.stringify(target)) return;
      target = found;
      setState({ drag: dragged, target });
    };
    const move = (e) => {
      if (!e.buttons) return end(); // released outside the window
      at = { x: e.clientX, y: e.clientY };
      if (!ghost) {
        if (Math.hypot(at.x - from.x, at.y - from.y) < FAR) return;
        ghost = lift(source, from);
        ghost.to(at);
        document.body.classList.add('dragging');
        timer = setInterval(() => { // near the edge the list scrolls along
          const r = list.getBoundingClientRect();
          const by = at.y < r.top + 24 ? -8 : at.y > r.bottom - 24 ? 8 : 0;
          const was = list.scrollTop;
          if (by) list.scrollTop += by;
          if (list.scrollTop !== was) look();
        }, 30);
        return setState({ drag: dragged, target }); // first take it off the list
      }
      look();
    };
    const end = () => {
      for (const [name, f] of Object.entries(on)) window.removeEventListener(name, f, true);
      clearInterval(timer);
      ghost?.remove();
      document.body.classList.remove('dragging');
      setState({ drag: null, target: null });
    };
    const up = () => {
      if (ghost) { // the click that follows a drag is not a click
        const stop = (e) => { e.stopPropagation(); e.preventDefault(); };
        window.addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => window.removeEventListener('click', stop, true), 0);
      }
      end();
      if (target) drop.current(target, dragged); // drawn in the same go as the end of the drag
    };
    const key = (e) => { if (ghost && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(); } };
    // The search box losing the focus is also seen here; only the window counts.
    const on = { pointermove: move, pointerup: up, pointercancel: end, blur: (e) => e.target === window && end(), keydown: key };
    for (const [name, f] of Object.entries(on)) window.addEventListener(name, f, true);
  };
  return { ...state, begin };
}
