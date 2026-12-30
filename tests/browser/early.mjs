// The popup shows the list before the app has started, and what is done to it in between isn't lost.
import { writeFileSync } from 'node:fs';
import { start, sleep } from './lib.mjs';
import { evalIn } from './cdp.mjs';
const L = await start();
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
for (const n of ['Work/A', 'Work/B', 'Home/C']) { await L.mk(n, 'blue', [n + '/1', n + '/2']); await sleep(1500); }
await sleep(4000);
const url = `chrome-extension://${L.tgm}/popup.html`;
const { targetId } = await L.c.send('Target.createTarget', { url, background: true });
const { sessionId } = await L.c.send('Target.attachToTarget', { targetId, flatten: true });
const send = (m, p = {}) => L.c.send(m, p, sessionId);
const page = (x) => evalIn(L.c, targetId, x);
await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 480, height: 560, deviceScaleFactor: 2, mobile: false });
const shot = async (n) => { if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/${n}.png`, Buffer.from((await send('Page.captureScreenshot')).data, 'base64')); };
const rows = `[...document.querySelectorAll('main .row')].map(e=>e.querySelector('b').textContent+(e.querySelector('.group.open')?'+':'-')).join(' ')`;
/** Open it again and do something the moment it has loaded, before the app is there. */
const reopen = async (act = '') => {
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('load',()=>{const app=!!performance.getEntriesByName('ready').length;window.first={app,rows:${rows},focus:document.activeElement?.ariaLabel};${act}})` });
  await send('Page.reload'); await sleep(2500);
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  return page('window.first').catch(() => null);
};
const groups = () => L.h(async () => (await chrome.tabGroups.query({})).map((g) => g.title.split(' ').at(-1)).sort().join());
await sleep(2500); const full = await page(rows); await shot('app');
let v = await reopen(); ck('the list is there before the app', v.rows === 'A+ B+ C+' && !v.app && v.rows === full, v);
ck('…and the app takes over with the same list', (await page(rows)) === full && (await page(`performance.getEntriesByName('ready').length`)) === 1, await page(rows));
const plain = (e) => `(${e}).replace(/ (src|style)="[^"]*"/g,'')`;
const app = await page(plain(`document.querySelector('nav').innerHTML+(m=>{m.querySelector('.loose')?.remove();return m.outerHTML})(document.querySelector('main').cloneNode(true))`)); // tabs that aren't in a project are never stored
const pic = await page(plain(`(p=>p.nav+p.main)(JSON.parse(localStorage.getItem('picture')))`));
ck('…that looks the same, so nothing jumps', app === pic, [app.length, pic.length]);
await send('Network.enable'); await send('Network.setBlockedURLs', { urls: ['*main.js'] }); await send('Page.bringToFront'); await send('Page.reload'); await sleep(1500); await shot('picture');
v = await page('document.activeElement.ariaLabel'); ck('the picture has the cursor in the search field', /^Search/.test(v), v);
v = await page(`(()=>{const r=(s)=>[...document.querySelectorAll(s)].map(e=>{const b=e.getBoundingClientRect();return[b.x,b.y,b.width,b.height].map(Math.round)});return r('.find,.find input,.find svg,.ri,.row .label,.head')})()`);
await send('Network.setBlockedURLs', { urls: [] }); await send('Page.reload'); await sleep(2500);
const boxes = await page(`(()=>{const r=(s)=>[...document.querySelectorAll(s)].map(e=>{const b=e.getBoundingClientRect();return[b.x,b.y,b.width,b.height].map(Math.round)});return r('.find,.find input,.find svg,.ri,.row .label,.head')})()`);
ck('…with everything in the same place', v.length > 10 && JSON.stringify(v) === JSON.stringify(boxes), [v, boxes]);

await reopen(`[...document.querySelectorAll('.label')].find(e=>e.textContent==='B').click()`); await sleep(2000);
ck('a click before the app is there closes that group', (await groups()) === 'A,C' && (await page(rows)) === 'A+ B- C+', [await groups(), await page(rows)]);
v = await reopen(); ck('…and the next picture knows', v.rows === 'A+ B- C+', v);
await reopen(`document.querySelector('.group [data-key^=more]').click()`); ck('a click on “⋯” too', await page(`!!document.querySelector('.menu')`)); await reopen();
await reopen(`document.querySelector('nav [title=Home]').click()`); ck('a click on a workspace too', (await page(`document.querySelector('main h3').textContent`)) === 'Home', await page(rows));
await page(`document.querySelector('nav [title=All]').click()`); await sleep(500);
await reopen(`const i=document.querySelector('.find input');i.value='B';`); ck('typing before the app is there becomes a search', (await page(rows.replace('main .row', 'main .group'))).startsWith('B'), await page(rows.replace('main .row', 'main .group')));
// An icon that isn't on the toolbar first slides into it, which more than triples the time to open.
const pinned = async (on) => {
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `chrome.action.getUserSettings=async()=>({isOnToolbar:${on}})` });
  await send('Page.reload'); await sleep(2500);
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  return page(`!!document.querySelector('.pin')`);
};
ck('no tip about pinning when the icon is pinned', !(await pinned(true)));
ck('a tip when it is not', await pinned(false)); await shot('pin');
await page(`document.querySelector('.pin button:last-child').click()`); await sleep(300);
ck('…that goes away', !(await page(`!!document.querySelector('.pin')`)) && !(await pinned(false)));
await reopen(`const i=document.querySelector('.find input');i.value='B';i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));`).catch(() => {}); await sleep(2000);
v = await L.h(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].url); ck('…and with Enter, it goes there', /Work\/B\/1/.test(v) && (await groups()) === 'A,B,C', [v, await groups()]);
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
