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
  for (let i = 0; i < 300; i++) { if ((await lim(ev(`document.querySelectorAll('.row').length`), 2000)) > 0) break; await wait(15); }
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
const again = async () => { if (!(await find())) await openReal(); };
const log = [];
for (let k = 0; k < 6; k++) {
  await again(); await mouse(`g.querySelector('.more')`, k % 5); await wait(200);
  await mouse(`[...g.querySelectorAll('.menu button')].find(b=>b.textContent==='Close')`, k % 5); log.push(await until(isOpen, false)); await wait(500);
  await again(); await mouse(`g.querySelector('.label')`, k % 5); log.push(await until(isOpen, true)); await wait(700);
}
ck('closing and opening a group six times, also with an unsteady hand', log.every(Boolean), log);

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
await again(); await mouse(`g.querySelector('.more')`); await wait(300);
ck('…and clicks still work afterwards', await ev(`!!document.querySelector('.menu')`));
await ev('window.close()'); await wait(40000);
ck('the extension stays awake, so the popup opens quickly', await L.swAlive());
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
