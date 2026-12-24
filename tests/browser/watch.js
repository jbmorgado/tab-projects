// Put into the popup by the tests: a short diary of what it received and sent, to be read when a check fails.
(() => {
  if (window.diary) return;
  const t0 = performance.now();
  const log = (window.diary = []);
  const add = (...x) => { log.push([Math.round(performance.now() - t0), ...x]); if (log.length > 60) log.shift(); };
  for (const n of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'blur']) {
    window.addEventListener(n, (e) => (n !== 'blur' || e.target === window) && add(n, e.isTrusted ? 'real' : 'made', e.buttons, Math.round(e.clientY || 0)), true);
  }
  const send = chrome.runtime.sendMessage.bind(chrome.runtime);
  chrome.runtime.sendMessage = async (m) => { add('send', JSON.stringify(m)); const r = await send(m); add('answer', m.cmd, r.error || 'ok'); return r; };
  let was;
  new MutationObserver(() => {
    const now = [...document.querySelectorAll('main .space, main .row')].map((e) => e.querySelector('b')?.textContent + ('slot' in e.dataset ? '*' : '')).join(' ');
    if (now !== was) add('list', (was = now));
  }).observe(document.body, { childList: true, subtree: true, attributes: true });
})();
