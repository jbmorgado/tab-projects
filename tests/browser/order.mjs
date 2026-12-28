// The list in the popup: nesting, dragging, and that all of it ends up in the bookmarks.
import { readFileSync, writeFileSync } from 'node:fs';
import { start, sleep as pause, quiet as sleep } from './lib.mjs';
import { evalIn, targets } from './cdp.mjs';
const L = await start();
let bad = 0;
let failed = false;
const ck = (n, ok, x) => { if (!ok) { bad++; failed = true; } console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const [n, c, k] of [['Work/Alpha', 'blue', 2], ['Work/Paper/draft', 'blue', 3], ['Work/Paper/review', 'blue', 1], ['Work/Beta', 'blue', 1], ['Home/Shed', 'green', 4], ['Home/Trips/Ferry', 'green', 2], ['Home/Trips', 'green', 1]])
  { await L.mk(n, c, Array.from({ length: k }, (_, i) => `${n}/${i}`)); await sleep(1800); }
await sleep(3000);
const q = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true });
const page = (x) => evalIn(L.c, q.targetId, x);
for (let i = 0; i < 40 && !(await page(`!!document.querySelector('.row')`).catch(() => 0)); i++) await sleep(500);
const { sessionId } = await L.c.send('Target.attachToTarget', { targetId: q.targetId, flatten: true });
await L.c.send('Emulation.setDeviceMetricsOverride', { width: 480, height: 560, deviceScaleFactor: 2, mobile: false }, sessionId);
const watch = readFileSync(import.meta.dirname + '/watch.js', 'utf8');
await page(watch);
let told = 0;
const diary = async () => { if (!told++) console.log('  what the popup saw:\n   ' + (await page('window.diary.map(x=>x.join(" ")).join("\\n   ")').catch(String))); };
const shot = async (n) => { if (process.env.SHOTS) { await sleep(600); writeFileSync(`${process.env.SHOTS}/${n}.png`, Buffer.from((await L.c.send('Page.captureScreenshot', {}, sessionId)).data, 'base64')); } };
const names = (space) => L.h(async (s) => { const f = (await chrome.bookmarks.search({ title: s })).find((b) => !b.url); return (await chrome.bookmarks.getChildren(f.id)).filter((b) => !b.url).map((b) => b.title); }, space);
// Depth and name of every row on screen.
const seen = () => page(`[...document.querySelectorAll('main .space, main .row')].map(e=>{let d=0;for(let p=e.parentElement;p;p=p.parentElement)if(p.className==='kids')d++;return '-'.repeat(d)+e.querySelector('b').textContent})`);
const row = (name) => `[...document.querySelectorAll('main .space, main .row')].find(e=>e.querySelector('b').textContent===${JSON.stringify(name)})`;
const dragTo = async (from, to, y, stay) => { if (failed) await diary(); await page(`(async()=>{const a=${row(from)};const p=(e,y)=>{const r=e.getBoundingClientRect();return{bubbles:true,cancelable:true,button:0,buttons:1,clientX:r.left+30,clientY:r.top+r.height*y}};const w=()=>new Promise(r=>setTimeout(r,60));const fire=(e,n,o)=>e.dispatchEvent(new PointerEvent(n,o));const f=p(a,.5);fire(a,'pointerdown',f);await w();fire(window,'pointermove',{...f,clientY:f.clientY+7});await new Promise(r=>setTimeout(r,250));const to=p(${row(to)},${y});fire(window,'pointermove',to);await w();${stay ? '' : `fire(window,'pointerup',{...to,buttons:0})`}})()`); };

// Load the popup again and wait until it is drawn: on a busy machine that can take a while. A list that never comes still fails.
const reopen = async () => {
  await page('window.old=1;location.reload()').catch(() => {});
  for (let i = 0; i < 60; i++) { await sleep(500); if (await page(`!window.old&&!!document.querySelector('main .row, main .space')`).catch(() => 0)) { await page(watch); return sleep(1000); } }
  throw new Error('the list did not appear in 30 s');
};
const homes = () => L.h(async () => { const f = (await chrome.bookmarks.search({ title: 'Projects' })).find((b) => !b.url); return (await chrome.bookmarks.getChildren(f.id)).map((b) => b.title).filter((t) => !t.startsWith('_')); });
let v = await seen();
ck('“All” shows workspaces with folders and projects inside', eq(v, ['Work', '-Alpha', '-Paper', '--draft', '--review', '-Beta', 'Home', '-Shed', '-Trips', '--Ferry']), v);
await L.h(async () => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('Alpha')); await chrome.tabs.remove((await chrome.tabs.query({ groupId: g.id })).map((t) => t.id)); });
await sleep(3000); await reopen();
v = [await seen(), await page(`${row('Alpha')}.querySelector('.group').className + ${row('Beta')}.querySelector('.group').className`)];
ck('a closed project keeps its place and only looks different', v[0][1] === '-Alpha' && /closed.*open/.test(v[1]), v);
await shot('all');

await dragTo('Beta', 'Alpha', 0.2);
v = await seen(); ck('dragging shows the new order at once', eq(v.slice(0, 3), ['Work', '-Beta', '-Alpha']), v);
// So far in the background, where the browser doesn't run animations: they would be stuck halfway.
v = await page(`document.querySelector('main').getAnimations({subtree:true}).length`); ck('nothing is still sliding after a drag', v === 0, v);
await L.c.send('Page.bringToFront', {}, sessionId);
await sleep(2500); v = await names('Work'); ck('…and the bookmarks have it', eq(v, ['Beta', 'Alpha', 'Paper/draft', 'Paper/review']), v);
await dragTo('Alpha', 'Paper', 0.5); await sleep(3000);
v = await names('Work'); ck('dropped on a folder: goes inside', eq(v, ['Beta', 'Paper/Alpha', 'Paper/draft', 'Paper/review']), v);
await dragTo('Paper', 'Home', 0.5); await sleep(4000);
v = [await names('Work'), await names('Home')]; ck('a whole folder moves to another workspace', eq(v, [['Beta'], ['Paper/Alpha', 'Paper/draft', 'Paper/review', 'Shed', 'Trips/Ferry', 'Trips']]), v);
v = await L.h(async () => (await chrome.tabGroups.query({})).map((g) => `${g.title}|${g.color}`)); ck('…and its open groups take the new name and colour', v.filter((t) => /Home · Paper\//.test(t)).length === 2 && new Set(v.filter((t) => t.startsWith('Home')).map((t) => t.split('|')[1])).size === 1, v);
await dragTo('review', 'Shed', 0.2); await sleep(3000);
v = await names('Home'); ck('dragged out of a folder', eq(v, ['Paper/Alpha', 'Paper/draft', 'review', 'Shed', 'Trips/Ferry', 'Trips']), v);
await page(`${row('Shed')}.querySelector('.label').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',altKey:true,bubbles:true,cancelable:true}))`); await sleep(2500);
v = await names('Home'); ck('Alt+↑ moves a project up', eq(v.slice(2, 4), ['Shed', 'review']), v);
await page(`document.querySelector('[aria-label="Rename folder Paper"]').click()`); await sleep(300);
await page(`(()=>{const e=document.querySelector('[aria-label="Folder name"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'Article');e.dispatchEvent(new Event('input',{bubbles:true}));e.form.requestSubmit()})()`); await sleep(3500);
v = await names('Home'); ck('renaming a folder renames what is in it', eq(v.slice(0, 2), ['Article/Alpha', 'Article/draft']), v);
await page(`${row('Home')}.querySelector('.fold').click()`); await sleep(200); await reopen();
v = await seen(); ck('a folded workspace stays folded', eq(v, ['Work', '-Beta', 'Home']), v);
await page(`${row('Home')}.querySelector('.fold').click()`); await sleep(200);
v = await names('Home'); { const w = (await targets(L.c)).find((t) => t.type === 'service_worker' && t.url.includes(L.tgm)); await evalIn(L.c, w.targetId, `new Promise((r) => { chrome.alarms.onAlarm.addListener(() => r(1)); chrome.alarms.create('save', { when: Date.now() }); })`); await sleep(5000); } ck('the minute check leaves the order alone', eq(await names('Home'), v), [v, await names('Home')]);
await dragTo('Beta', 'Article', 0.5, true); await shot('drag');
await reopen(); await page(`document.querySelector('nav [title=Home]').click()`); await sleep(300); await page(`${row('Shed')}.querySelector('.caret').click();${row('review')}.querySelector('.more').click()`); await shot('home');

// Workspaces: by their heading, by their icon on the left, and with the keyboard.
const icons = () => page(`[...document.querySelectorAll('.spaces .ri:not(.add)')].map(e=>e.title).join()`);
const icon = (n) => `document.querySelector('nav [title=${n}]')`;
const carry = async (from, to, y, stay) => { // real mouse events
  if (failed) await diary();
  const at = (e, y) => page(`(()=>{const r=${e}.getBoundingClientRect();return [r.left+30,r.top+r.height*${y}]})()`);
  const m = (type, [x, y], buttons) => L.c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 }, sessionId);
  const a = await at(from, 0.5);
  await m('mousePressed', a, 1); await m('mouseMoved', [a[0], a[1] + 8], 1); await new Promise((r) => setTimeout(r, 250)); // a folder or workspace gets shorter when it is picked up
  const b = await at(to, y); await m('mouseMoved', b, 1); await sleep(150);
  if (!stay) await m('mouseReleased', b, 0);
};
await L.mk('Lab/Bench', 'red', ['lab/1']); await sleep(2500);
await page(`${icon('All')}.click()`); await reopen();
const first = await homes(); // new ones go last

ck('workspaces are listed in bookmark order', first.at(-1) === 'Lab' && (await icons()) === `All,${first}`, [first, await icons()]);
const last = `${row('Lab')}.closest('section')`;
await carry(row(first[0]), last, 0.8);
await sleep(100); v = await icons(); ck('dragging a heading below another workspace shows it at once', v === `All,${[first[1], 'Lab', first[0]]}`, v);
await sleep(2500); v = [await homes(), await page(`document.querySelectorAll('main .fold[aria-expanded=false]').length`)]; ck('…the bookmarks have it, and it did not count as a click', eq(v, [[first[1], 'Lab', first[0]], 0]), v);
const cancel = async () => { await L.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, sessionId); await L.c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 300, y: 5, button: 'left', buttons: 0, clickCount: 1 }, sessionId); await sleep(200); };

await carry(icon('Lab'), icon(first[1]), 0.2, true); await shot('drag-space'); await cancel();
await carry(icon('Lab'), icon(first[1]), 0.2); await sleep(2500);
v = [await homes(), await page(`${icon('All')}.getAttribute('aria-pressed')`)]; ck('dragging an icon on the left', eq(v, [['Lab', first[1], first[0]], 'true']), v);
await page(`${icon('Lab')}.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true,cancelable:true}))`); await sleep(2500);
v = await homes(); ck('Alt+↓ moves a workspace down', eq(v, [first[1], 'Lab', first[0]]), v);
await reopen(); v = await icons(); ck('the order is there after opening again', v === `All,${[first[1], 'Lab', first[0]]}`, v);
// A project dropped on a project goes inside it, and what is dragged is visible on the way.
const ghost = () => page(`(()=>{const g=document.querySelector('.ghost');if(!g)return null;const r=g.getBoundingClientRect();return {text:g.innerText.replace(/\\s+/g,' ').trim(),x:r.left+r.width/2,y:r.top+r.height/2,inside:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight}})()`);
const shed = `${row('Shed')}`, beta = `${row('Beta')}`;
await carry(beta, shed, 0.5, true); const pointer = await page(`(()=>{const r=${shed}.getBoundingClientRect();return r.top+r.height/2})()`);
v = [await ghost(), await seen(), await names('Work')]; ck('the label itself is at the pointer', v[0]?.text === 'Beta' && v[0].inside && Math.abs(v[0].y - pointer) < 14, [v[0], pointer]);
ck('…the list already shows it nested, and nothing is saved yet', v[1][v[1].indexOf('-Shed') + 1] === '--Beta' && !v[1].includes('-Beta') && eq(v[2], ['Beta']), v); await shot('drag-nest');
await L.c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, sessionId); await sleep(200);
v = [await ghost(), await names('Work'), (await seen()).includes('-Beta')]; ck('Escape puts everything back', eq(v, [null, ['Beta'], true]), v);
await L.c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1, y: 1, button: 'left', buttons: 0, clickCount: 1 }, sessionId);
await page(`${shed}.querySelector('.caret').click()`); await sleep(300); // showing its tabs
await carry(beta, shed, 0.6, true); await shot('drag-into-open'); await cancel(); await carry(beta, shed, 0.6); await sleep(3000);
v = [await names('Home'), await seen(), await ghost()]; ck('a project dropped on the tabs of another is nested in it', v[0].includes('Shed/Beta') && v[1][v[1].indexOf('-Shed') + 1] === '--Beta' && v[2] === null, v); await shot('nested');
v = await L.h(async () => (await chrome.tabGroups.query({})).map((g) => g.title)); ck('…and its open group is named after it', v.some((t) => t.endsWith('Shed/Beta')), v);
await carry(icon('Lab'), icon(first[1]), 0.2, true); v = [await ghost(), await icons(), await homes()]; ck('a dragged workspace: its icon at the pointer, and the others make room', /Lab/.test(v[0]?.text) && v[1] === `All,${['Lab', first[1], first[0]]}` && v[2][0] === first[1], v); await shot('drag-icon');
await L.c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 300, y: 5, button: 'left', buttons: 0, clickCount: 1 }, sessionId); await sleep(300);
await page(`${icon('Lab')}.click()`); await sleep(300); v = await page(`document.querySelector('main h3').textContent`); ck('a plain click still opens the workspace', v.startsWith('Lab'), v);
const prob = await page(`chrome.storage.local.get('problems').then(x=>x.problems||[])`); ck('no problems were logged', !prob.length, prob);
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
