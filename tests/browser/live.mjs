// The plugin stays right while it is open: groups closed, deleted, renamed and made outside it. Also a click on an open group, and the icons.
import { writeFileSync } from 'node:fs';
import { start, sleep as pause, quiet as sleep } from './lib.mjs';
import { evalIn } from './cdp.mjs';
const L = await start();
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
for (const n of ['Work/A', 'Work/B', 'Home/C']) { await L.mk(n, 'blue', [n + '/1', n + '/2']); await sleep(1500); }
await sleep(4000);
const q = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true });
const page = (x) => evalIn(L.c, q.targetId, x);
const { sessionId } = await L.c.send('Target.attachToTarget', { targetId: q.targetId, flatten: true });
await L.c.send('Emulation.setDeviceMetricsOverride', { width: 480, height: 560, deviceScaleFactor: 2, mobile: false }, sessionId);
const shot = async (n) => { if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/${n}.png`, Buffer.from((await L.c.send('Page.captureScreenshot', {}, sessionId)).data, 'base64')); };
const rows = () => page(`[...document.querySelectorAll('main .row')].map(e=>e.querySelector('b').textContent+(e.querySelector('.group.open')?'+':'-')).join(' ')`).catch(() => '');
const until = async (f, want, ms = 8000) => { const t = Date.now(); let v; do { v = await f(); if (v === want) return Date.now() - t; await new Promise((r) => setTimeout(r, 50)); } while (Date.now() - t < ms * (process.env.SLOW || 1)); return false; };
const close = (end) => L.h(async (end) => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith(end)); await chrome.tabs.remove((await chrome.tabs.query({ groupId: g.id })).map((t) => t.id)); }, end);
const groups = () => L.h(async () => (await chrome.tabGroups.query({})).map((g) => g.title.split(' ').at(-1)).sort().join());
const row = (name) => `[...document.querySelectorAll('main .row')].find(e=>e.querySelector('b').textContent==='${name}')`;
let ms = await until(rows, 'A+ B+ C+'); ck('all open', ms !== false, await rows());

await close('A'); ms = await until(rows, 'A- B+ C+'); ck(`a group closed in the tab strip shows as closed (${ms} ms)`, ms !== false, await rows());
// Even when nothing has been saved yet: the extension's own notes still say it is open.
const stale = await page(`(async()=>{const {links}=await chrome.storage.session.get('links');const g=Math.max(...Object.keys(links).map(Number))+1;const f=(await chrome.bookmarks.search({title:'A'}))[0].id;await chrome.storage.session.set({links:{...links,[g]:f}});await new Promise(r=>setTimeout(r,800));const v=[...document.querySelectorAll('main .row')].find(e=>e.querySelector('b').textContent==='A').querySelector('.group.open');await chrome.storage.session.set({links});return !!v})()`);
ck('a group that no longer exists is never shown as open', stale === false, stale);
await L.h(async () => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('B')); await chrome.tabGroups.update(g.id, { title: 'Work/B2' }); });
ms = await until(rows, 'A- B2+ C+'); ck(`renamed in the tab strip (${ms} ms)`, ms !== false, await rows());
await L.mk('Home/D', 'green', ['d/1']); ms = await until(rows, 'A- B2+ C+ D+', 15000); ck(`a new group appears (${ms} ms)`, ms !== false, await rows());
await L.h(async () => { const f = (await chrome.bookmarks.search({ title: 'A' })).find((b) => !b.url); await chrome.bookmarks.removeTree(f.id); });
ms = await until(rows, 'B2+ C+ D+'); ck(`a deleted project disappears (${ms} ms)`, ms !== false, await rows());

await page(`${row('B2')}.querySelector('.label').click()`); ms = await until(rows, 'B2- C+ D+', 1000); ck(`a click on an open group shows it closed at once (${ms} ms)`, ms !== false, await rows());
ms = await until(groups, 'C,D'); ck('…and closes it in the browser', ms !== false, await groups());
const kept = await L.h(async () => { const f = (await chrome.bookmarks.search({ title: 'B2' })).find((b) => !b.url); return (await chrome.bookmarks.getChildren(f.id)).length; }); ck('…with its tabs saved', kept === 2, kept);
await sleep(1500); ck('…and it stays that way', (await rows()) === 'B2- C+ D+', await rows());

const type = (sel, v) => page(`(()=>{const e=document.querySelector('${sel}');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'${v}');e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await page(`document.querySelector('[aria-label="Edit Work"]').click()`); await sleep(1200);
let v = await page(`[document.querySelectorAll('.icons button svg').length,document.querySelector('[aria-label="Search icons"]').placeholder]`); ck('the icons to choose from', v[0] > 150, v); await shot('icons');
await type('[aria-label="Search icons"]', 'money'); await sleep(300);
v = await page(`[...document.querySelectorAll('.icons button')].map(b=>b.ariaLabel)`); ck('searching finds icons by meaning', v.includes('wallet') && v.includes('banknote'), v); await shot('icons-money');
await type('[aria-label="Search icons"]', 'sailboat'); await sleep(300);
await page(`document.querySelector('.icons [aria-label=sailboat]').click()`); await sleep(100); await page(`document.querySelector('.editor .primary').click()`); await sleep(1500);
const mast = `(()=>{const s=document.querySelector('nav [title=Work] svg');return !!s&&!s.classList.contains('lucide-folder')&&s.innerHTML.length>40})()`;
ck('the chosen icon is used', await page(mast), await page(`document.querySelector('nav [title=Work]').innerHTML`));
await page(`localStorage.removeItem('icon:sailboat');location.reload()`); await sleep(2500); ck('…also on another computer, that has not seen it before', await page(mast), await page(`document.querySelector('nav [title=Work]').innerHTML`));
const prob = await page(`chrome.storage.local.get('problems').then(x=>x.problems||[])`); ck('no problems were logged', !prob.length, prob);
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
