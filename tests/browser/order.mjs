// The list in the popup: nesting, dragging, and that all of it ends up in the bookmarks.
import { writeFileSync } from 'node:fs';
import { start, sleep } from './lib.mjs';
import { evalIn } from './cdp.mjs';
const L = await start();
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const [n, c, k] of [['Work/Alpha', 'blue', 2], ['Work/Paper/draft', 'blue', 3], ['Work/Paper/review', 'blue', 1], ['Work/Beta', 'blue', 1], ['Home/Shed', 'green', 4], ['Home/Trips/Ferry', 'green', 2], ['Home/Trips', 'green', 1]])
  { await L.mk(n, c, Array.from({ length: k }, (_, i) => `${n}/${i}`)); await sleep(1800); }
await sleep(3000);
const q = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true });
const page = (x) => evalIn(L.c, q.targetId, x);
for (let i = 0; i < 40 && !(await page(`!!document.querySelector('.row')`).catch(() => 0)); i++) await sleep(500);
const { sessionId } = await L.c.send('Target.attachToTarget', { targetId: q.targetId, flatten: true });
await L.c.send('Emulation.setDeviceMetricsOverride', { width: 480, height: 560, deviceScaleFactor: 2, mobile: false }, sessionId);
const shot = async (n) => { if (process.env.SHOTS) { await sleep(600); writeFileSync(`${process.env.SHOTS}/${n}.png`, Buffer.from((await L.c.send('Page.captureScreenshot', {}, sessionId)).data, 'base64')); } };
const names = (space) => L.h(async (s) => { const f = (await chrome.bookmarks.search({ title: s })).find((b) => !b.url); return (await chrome.bookmarks.getChildren(f.id)).filter((b) => !b.url).map((b) => b.title); }, space);
// Depth and name of every row on screen.
const seen = () => page(`[...document.querySelectorAll('main .space, main .row')].map(e=>{let d=0;for(let p=e.parentElement;p;p=p.parentElement)if(p.className==='kids')d++;return '-'.repeat(d)+e.querySelector('b').textContent})`);
const row = (name) => `[...document.querySelectorAll('main .space, main .row')].find(e=>e.querySelector('b').textContent===${JSON.stringify(name)})`;
const dragTo = async (from, to, y, stay) => { await page(`(async()=>{const a=${row(from)},b=${row(to)};const p=(e,y)=>{const r=e.getBoundingClientRect();return{bubbles:true,cancelable:true,button:0,buttons:1,clientX:r.left+30,clientY:r.top+r.height*y}};const w=()=>new Promise(r=>setTimeout(r,60));const fire=(e,n,o)=>e.dispatchEvent(new PointerEvent(n,o));fire(a,'pointerdown',p(a,.5));await w();fire(b,'pointermove',p(b,${y}));await w();${stay ? '' : `fire(b,'pointerup',{...p(b,${y}),buttons:0})`}})()`); };

let v = await seen();
ck('“All” shows workspaces with folders and projects inside', eq(v, ['Home', '-Shed', '-Trips', '--Ferry', 'Work', '-Alpha', '-Paper', '--draft', '--review', '-Beta']), v);
await L.h(async () => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('Alpha')); await chrome.tabs.remove((await chrome.tabs.query({ groupId: g.id })).map((t) => t.id)); });
await sleep(3000); await page('location.reload()'); await sleep(2500);
v = [await seen(), await page(`${row('Alpha')}.querySelector('.group').className + ${row('Beta')}.querySelector('.group').className`)];
ck('a closed project keeps its place and only looks different', v[0][5] === '-Alpha' && /closed.*open/.test(v[1]), v);
await shot('all');

await dragTo('Beta', 'Alpha', 0.2);
v = await seen(); ck('dragging shows the new order at once', eq(v.slice(4, 7), ['Work', '-Beta', '-Alpha']), v);
await sleep(2500); v = await names('Work'); ck('…and the bookmarks have it', eq(v, ['Beta', 'Alpha', 'Paper/draft', 'Paper/review']), v);
await dragTo('Alpha', 'Paper', 0.5); await sleep(3000);
v = await names('Work'); ck('dropped on a folder: goes inside', eq(v, ['Beta', 'Paper/draft', 'Paper/review', 'Paper/Alpha']), v);
await dragTo('Paper', 'Home', 0.5); await sleep(4000);
v = [await names('Work'), await names('Home')]; ck('a whole folder moves to another workspace', eq(v, [['Beta'], ['Shed', 'Trips/Ferry', 'Trips', 'Paper/draft', 'Paper/review', 'Paper/Alpha']]), v);
v = await L.h(async () => (await chrome.tabGroups.query({})).map((g) => `${g.title}|${g.color}`)); ck('…and its open groups take the new name and colour', v.filter((t) => /Home · Paper\//.test(t)).length === 2 && new Set(v.filter((t) => t.startsWith('Home')).map((t) => t.split('|')[1])).size === 1, v);
await dragTo('review', 'Shed', 0.2); await sleep(3000);
v = await names('Home'); ck('dragged out of a folder', eq(v, ['review', 'Shed', 'Trips/Ferry', 'Trips', 'Paper/draft', 'Paper/Alpha']), v);
await page(`${row('Shed')}.querySelector('.label').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',altKey:true,bubbles:true,cancelable:true}))`); await sleep(2500);
v = await names('Home'); ck('Alt+↑ moves a project up', eq(v.slice(0, 2), ['Shed', 'review']), v);
await page(`document.querySelector('[aria-label="Rename folder Paper"]').click()`); await sleep(300);
await page(`(()=>{const e=document.querySelector('[aria-label="Folder name"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Article');e.dispatchEvent(new Event('input',{bubbles:true}));e.form.requestSubmit()})()`); await sleep(3500);
v = await names('Home'); ck('renaming a folder renames what is in it', eq(v.slice(-2), ['Article/draft', 'Article/Alpha']), v);
await page(`${row('Home')}.querySelector('.fold').click()`); await sleep(200); await page('location.reload()'); await sleep(2000);
v = await seen(); ck('a folded workspace stays folded', eq(v, ['Home', 'Work', '-Beta']), v);
await page(`${row('Home')}.querySelector('.fold').click()`); await sleep(200);
v = await names('Home'); await sleep(65000); ck('the minute check leaves the order alone', eq(await names('Home'), v), [v, await names('Home')]);
await dragTo('Beta', 'Article', 0.5, true); await shot('drag');
await page('location.reload()'); await sleep(1500); await page(`document.querySelector('nav [title=Home]').click()`); await sleep(300); await page(`${row('Shed')}.querySelector('.caret').click();${row('review')}.querySelector('.more').click()`); await shot('home');
const prob = await page(`chrome.storage.local.get('problems').then(x=>x.problems||[])`); ck('no problems were logged', !prob.length, prob);
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
