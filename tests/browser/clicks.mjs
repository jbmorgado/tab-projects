// The real popup, clicked with a real mouse: opening and closing over and over, unsteady clicks, and drags cut short.
import { start, sleep } from './lib.mjs';
import { evalIn, targets } from './cdp.mjs';
const L = await start();
const lim = (p, ms = 6000) => Promise.race([Promise.resolve(p).catch((e) => 'ERR ' + e.message.slice(0, 160)), new Promise((r) => setTimeout(() => r('TIMEOUT'), ms))]);
for (const n of ['Work/A', 'Work/B', 'Home/C']) await L.mk(n, 'blue', [n + '/1', n + '/2', n + '/3']);
await sleep(8000);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const find = async () => (await targets(L.c)).find((t) => t.type === 'page' && t.url.includes(L.tgm + '/popup'));
const swT = async () => (await targets(L.c)).find((t) => t.type === 'service_worker' && t.url.includes(L.tgm));
const sw = async (x) => { const t = await swT(); return t ? lim(evalIn(L.c, t.targetId, x)) : 'asleep'; };
let sess, tid;
const openReal = async () => {
  await sw(`chrome.windows.getLastFocused().then(w=>chrome.action.openPopup({windowId:w.id})).then(()=>'ok',e=>e.message)`);
  let t; for (let i = 0; i < 100 && !(t = await find()); i++) await wait(20);
  if (!t) throw new Error('the popup did not open');
  tid = t.targetId; sess = (await L.c.send('Target.attachToTarget', { targetId: tid, flatten: true })).sessionId;
  for (let i = 0; i < 300; i++) { if ((await lim(ev(`performance.getEntriesByName('ready').length`), 2000)) > 0) break; await wait(15); }
};
const ev = async (expression) => { const r = await lim(L.c.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sess)); return r?.result ? r.result.value : r; };
const mouse = async (sel, wiggle = 0) => {
  const p = await ev(`(()=>{const g=[...document.querySelectorAll('.row')].find(e=>e.querySelector('b').textContent==='A');const e=${sel};if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  if (!p?.x) return console.log('  nothing to click', sel, p);
  const m = (type, x, y, o = {}) => lim(L.c.send('Input.dispatchMouseEvent', { type, x, y, ...o }, sess), 3000);
  const r = [await m('mouseMoved', p.x, p.y), await m('mousePressed', p.x, p.y, { button: 'left', buttons: 1, clickCount: 1 })];
  for (let i = 1; i <= wiggle; i++) r.push(await m('mouseMoved', p.x + i, p.y + i / 2, { button: 'left', buttons: 1 }));
  r.push(await m('mouseReleased', p.x + wiggle, p.y + wiggle / 2, { button: 'left', clickCount: 1 }));
  if (r.some((x) => typeof x === 'string')) console.log('  mouse:', r);
};
const rows = () => ev(`[...document.querySelectorAll('.row')].map(e=>e.querySelector('b').textContent+(e.querySelector('.group.open')?'+':'-')).join(' ')`);
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
const isOpen = () => L.h(async () => (await chrome.tabGroups.query({})).some((g) => g.title.endsWith('A')));
const until = async (f, want) => { for (let i = 0; i < 50; i++) { if ((await f()) === want) return true; await wait(100); } return false; };
const again = async () => {
  const t = await find();
  if (!t) return openReal();
  if (t.targetId !== tid) { tid = t.targetId; sess = (await L.c.send('Target.attachToTarget', { targetId: tid, flatten: true })).sessionId; } // it came back by itself
};
const log = [];
for (let k = 0; k < 6; k++) {
  await again(); await mouse(`g.querySelector('.label')`, k % 5); log.push(await until(isOpen, false)); await wait(500);
  await again(); await mouse(`g.querySelector('.label')`, k % 5); log.push(await until(isOpen, true)); await wait(700);
}
ck('closing and opening a group six times, also with an unsteady hand', log.every(Boolean), log);


// A click opens or closes a group in place: the popup stays, and so does the tab that is showing.
const front = () => L.h(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].url);
const shows = async (want) => { for (let i = 0; i < 60; i++) { if (new RegExp(want).test(await rows())) return true; await wait(100); } return false; };
await again(); if (await isOpen()) { await mouse(`g.querySelector('.label')`); await until(isOpen, false); await wait(500); }
await again(); const [popup, tab] = [tid, await front()];
await mouse(`g.querySelector('.label')`); ck('opening a group shows it open', (await until(isOpen, true)) && (await shows('A\\+')), await rows()); await wait(1200);
ck('…the popup stays, and so does the tab that was showing', (await find())?.targetId === popup && (await front()) === tab, [popup, await find(), tab, await front()]);
await mouse(`g.querySelector('.label')`); await until(isOpen, false); await wait(1200);
ck('closing it leaves the popup too', (await find())?.targetId === popup && /A-/.test(await rows()), await rows());
await mouse(`g.querySelector('.label')`); await until(isOpen, true); await wait(1200);
await L.h(async () => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('A')); await chrome.tabs.update((await chrome.tabs.query({ groupId: g.id }))[0].id, { active: true }); }); await wait(800);
ck('(the browser closes the popup when another tab shows)', !(await find()));
await again(); await mouse(`g.querySelector('.label')`); await until(isOpen, false); await wait(2000);
ck('closing the group that is showing: the popup comes back', !!(await find()), 'gone');
await again(); ck('…with the group closed', await shows('A-'), await rows());
await mouse(`g.querySelector('[data-key^=more]')`); await wait(300); await ev(`[...document.querySelectorAll('.menu button')].find(b=>/go to it/i.test(b.textContent)).click()`); await until(isOpen, true); await wait(1500);
ck('"Open and go to it" goes there, and closes the popup', /Work\/A\/1/.test(await front()) && !(await find()), [await front(), await find()]);

const at = (name) => ev(`(()=>{const r=[...document.querySelectorAll('.row')].find(e=>e.querySelector('b').textContent==='${name}').getBoundingClientRect();return{x:r.x+60,y:r.y,h:r.height}})()`);
const m = (type, x, y, o) => L.c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: 1, clickCount: 1, ...o }, sess);
const pull = async (from, to, share) => { const a = await at(from), b = await at(to); const y = b.y + b.h * share; await m('mousePressed', a.x, a.y + a.h / 2); for (let i = 1; i <= 8; i++) { await m('mouseMoved', a.x, a.y + a.h / 2 + ((y - a.y - a.h / 2) * i) / 8); await wait(20); } return [a.x, y]; };
const order = () => L.h(async () => { const f = (await chrome.bookmarks.search({ title: 'Work' })).find((b) => !b.url); return (await chrome.bookmarks.getChildren(f.id)).filter((b) => !b.url).map((b) => b.title).join(); });
await again(); const was = await order(); const [first, second] = was.split(',');
let p = await pull(second, first, 0.2); await m('mouseReleased', ...p, { buttons: 0 });
ck('dragging with the mouse changes the order', await until(order, `${second},${first}`), await order());
ck('…without opening or closing the popup', !!(await find()));
await again(); await pull(first, second, 0.2); await ev('window.close()'); await wait(800);
ck('a drag cut short by the popup closing changes nothing', (await order()) === `${second},${first}`, await order());
await again(); await mouse(`g.querySelector('[data-key^=more]')`); await wait(300);
ck('…and clicks still work afterwards', await ev(`!!document.querySelector('.menu')`));
await ev('window.close()'); await wait(40000);
ck('the extension stays awake, so the popup opens quickly', await L.swAlive());
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
