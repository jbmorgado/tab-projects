// Tabs that aren't in a group: at the bottom of the list. And pages open as a pinned tab, which are left out of their project.
import { start, quiet as sleep } from './lib.mjs';
import { evalIn } from './cdp.mjs';
const L = await start();
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
await L.mk('Work/Alpha', 'blue', ['a', 'b', 'c']); await sleep(2000); await L.mk('Work/Beta', 'blue', ['d', 'e']); await sleep(3000);
const q = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true });
const page = (x) => evalIn(L.c, q.targetId, x);
for (let i = 0; i < 40 && !(await page(`!!document.querySelector('.row')`).catch(() => 0)); i++) await sleep(500);
const send = (cmd, args) => page(`chrome.runtime.sendMessage(${JSON.stringify({ cmd, args })})`);
const tail = (u) => u.split('/').pop();
const mk = (p, pinned = false) => L.h(async (p, pinned) => (await chrome.tabs.create({ url: `http://localhost:8799/${p}`, active: false, pinned })).id, p, pinned);
const loose = () => page(`[...document.querySelectorAll('.loose li')].map((e) => e.querySelector('button').title.split('/').pop() + (e.querySelector('[aria-label=Pinned]') ? '*' : '')).filter((t) => !/html/.test(t) && t !== 'blank' && t !== '')`);
const shown = async (n) => (await send('list')).projects.find((p) => p.name === n);
const saved = (id) => L.h(async (id) => (await chrome.bookmarks.getChildren(id)).map((b) => b.url.split('/').pop()), id);
const inStrip = (n) => L.h(async (n) => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith(n)); return g ? (await chrome.tabs.query({ groupId: g.id })).map((t) => (t.url || t.pendingUrl).split('/').pop()) : null; }, n);
const alpha = (await shown('Alpha')).id; const beta = (await shown('Beta')).id;

const x = await mk('x'); await mk('y'); await sleep(1500);
let v = await loose(); ck('tabs outside groups are at the bottom of the list, at once', eq(v, ['x', 'y']), v);
v = await page(`document.querySelector('main').lastElementChild.previousElementSibling?.className + '|' + document.querySelector('main').lastElementChild.className + '|' + document.querySelectorAll('main .row').length`); ck('…below the projects', /loose/.test(v), v);
v = await page(`localStorage.getItem('list') + localStorage.getItem('picture')`); ck('…and are not stored', !v.includes('8799/x') && !v.includes('8799/y'), 'stored');
await L.h(async (x) => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('Beta')); await chrome.tabs.group({ groupId: g.id, tabIds: x }); }, x); await sleep(2500);
v = await loose(); ck('one that goes into a group leaves the list', eq(v, ['y']), v);
await page(`document.querySelector('.loose [title$="/y"]').click()`).catch(() => {}); await sleep(800);
v = await L.h(async () => (await chrome.tabs.query({ active: true })).map((t) => t.url)); ck('a click goes to the tab', v.some((u) => tail(u) === 'y'), v);

// The popup closes itself after that: open it again.
const again = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true }); q.targetId = again.targetId; await sleep(2500);
await page(`document.querySelector('.loose [title$="/y"]').parentElement.querySelector('.more').click()`); await sleep(1200);
v = await loose(); ck('and the cross closes it', eq(v, []), v);

// Pinned separately, with its project closed.
await send('store', { id: alpha }); await sleep(1500);
const pin = await mk('b', true); await sleep(2000);
v = [(await shown('Alpha')).pages.map((b) => tail(b.url)), await saved(alpha), await loose()]; ck('a pinned page is left out of its project, but stays saved', eq(v, [['a', 'c'], ['a', 'b', 'c'], ['b*']]), v);
await send('open', { id: alpha, stay: true }); await sleep(4000);
v = [await inStrip('Alpha'), await saved(alpha)]; ck('opening the project does not open it a second time', eq(v, [['a', 'c'], ['a', 'b', 'c']]), v);
await L.h(async () => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('Alpha')); const [, c] = await chrome.tabs.query({ groupId: g.id }); await chrome.tabs.move(c.id, { index: c.index - 1 }); }); await sleep(3000);
v = [await inStrip('Alpha'), await saved(alpha)]; ck('…nor does changing the open group touch it', eq(v[0], ['c', 'a']) && v[1].length === 3 && v[1].indexOf('c') < v[1].indexOf('a'), v);
await L.h((id) => chrome.tabs.remove(id), pin); await sleep(4000);
v = [(await inStrip('Alpha')).sort(), (await shown('Alpha')).pages.length]; ck('once it is closed, it is back in the project', eq(v, [['a', 'b', 'c'], 3]), v);

// Pinned out of an open group: it leaves the project, as before.
await L.h(async () => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('Beta')); const [d] = await chrome.tabs.query({ groupId: g.id }); await chrome.tabs.update(d.id, { pinned: true }); }); await sleep(3500);
v = [await inStrip('Beta'), await saved(beta), (await shown('Beta')).pages.map((b) => tail(b.url)), await loose()]; ck('pinning a tab of an open group takes it out', eq(v, [['e', 'x'], ['e', 'x'], ['e', 'x'], ['d*']]), v);
// Everything in a project pinned: opening it goes to the pinned tab.
await send('store', { id: beta }); await sleep(1500); await mk('e', true); await mk('x', true); await sleep(2000);
await send('open', { id: beta }); await sleep(1500);
v = [await inStrip('Beta'), await L.h(async () => (await chrome.tabs.query({ active: true, pinned: true })).map((t) => t.url.split('/').pop())), await saved(beta), (await shown('Beta')).folder]; ck('all of it pinned: opening goes there, and nothing is lost', eq(v, [null, ['e'], ['e', 'x'], false]), v);
const prob = await page(`chrome.storage.local.get('problems').then(x=>x.problems||[])`); ck('no problems were logged', !prob.length, prob);
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
