// A picture of the popup: the HTML of what it last showed, to have something to show before the app has started.
// Every element and site icon in it holds up the moment the popup appears, so it is only what fits, without site icons.
export const inPanel = document.documentElement.classList.contains('panel'); // at the side of the window, and stays open
const KEY = inPanel ? 'picture panel' : 'picture';
const version = () => chrome.runtime.getManifest().version; // another version may look different

/** {nav, main}, or null. */
export function picture() {
  try { const p = JSON.parse(localStorage.getItem(KEY)); return p?.version === version() ? p : null; } catch { return null; }
}
/** Keep how it looks now, without what is only open for the moment: menus, lists of tabs, notices. */
export function takePicture(root) {
  const list = root.querySelector('main');
  if (!list) return;
  const main = list.cloneNode(true);
  main.querySelector('.loose')?.remove(); // tabs that aren't in a project are nobody's business to store
  // Leave out what is below the first screen, and keep its height, so that the scroll bar is right.
  const end = list.getBoundingClientRect().top + list.clientHeight - list.scrollTop;
  const rows = [...main.querySelectorAll('.row, .head.space')];
  let height = 0;
  [...list.querySelectorAll('.row, .head.space')].forEach((e, i) => {
    const r = e.getBoundingClientRect();
    if (r.top > end) { height += r.height; rows[i].remove(); }
  });
  if (height) main.insertAdjacentHTML('beforeend', `<div style="height:${height}px"></div>`);
  for (const e of main.querySelectorAll('.menu, .group ul')) e.remove();
  for (const e of main.querySelectorAll('.expanded')) e.classList.remove('expanded');
  for (const e of main.querySelectorAll('.group [aria-expanded]')) e.setAttribute('aria-expanded', 'false');
  for (const e of main.querySelectorAll('img')) e.removeAttribute('src');
  try { localStorage.setItem(KEY, JSON.stringify({ version: version(), nav: root.querySelector('nav').innerHTML, main: main.outerHTML })); } catch { /* full: it only opens slower */ }
}

/** What someone does to the picture, for the app to do once it is there: the last click on something with a data-key, and Enter. */
export const early = {
  key: null, enter: false, pressed: null, // pressed: a promise, while a mouse button is down
  watch(root) {
    const on = {
      click: (e) => { early.key = e.target.closest?.('[data-key]')?.dataset.key ?? early.key; },
      keydown: (e) => { if (e.key === 'Enter' && e.target.matches?.('.find input')) early.enter = true; },
      // The app replaces the picture. Halfway a click that would lose the click.
      pointerdown: () => { early.pressed = new Promise((done) => { for (const t of ['click', 'pointercancel']) addEventListener(t, () => done(), { once: true }); setTimeout(done, 1000); }); },
    };
    for (const [type, f] of Object.entries(on)) root.addEventListener(type, f, true);
    early.stop = () => { for (const [type, f] of Object.entries(on)) root.removeEventListener(type, f, true); };
  },
};
