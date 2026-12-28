// The tab strip follows the order of the plugin and the other way round, and opened tabs stay unloaded until they are looked at.
import { writeFileSync } from 'node:fs';
import { start, sleep as pause, quiet as sleep } from './lib.mjs';
import { evalIn } from './cdp.mjs';
const L = await start();
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Groups by name and loose tabs as ".", from first to last. */
const strip = () => L.h(async () => {
  const names = Object.fromEntries((await chrome.tabGroups.query({})).map((g) => [g.id, g.title || '?']));
  return (await chrome.tabs.query({})).map((t) => (t.pinned ? 'pin' : names[t.groupId]?.split(' · ').at(-1) || '.')).filter((x, i, a) => x !== a[i - 1]).join(' ');
});
const names = (space) => L.h(async (s) => { const f = (await chrome.bookmarks.search({ title: s })).find((b) => !b.url); return (await chrome.bookmarks.getChildren(f.id)).filter((b) => !b.url).map((b) => b.title).join(' '); }, space);
const until = async (f, want) => { let v; for (let i = 0; i < 30; i++) { v = await f(); if (typeof want === 'function' ? want(v) : v === want) break; await sleep(300); } return v; };
const move = (name, index) => L.h(async (n, index) => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith(n)); await chrome.tabGroups.move(g.id, { index }); }, name, index);
const loose = (n) => L.h(async (n) => (await chrome.tabs.create({ url: 'http://localhost:8799/loose' + n, active: false })).id, n);

await L.mk('Work/A', 'blue', ['a/1', 'a/2']); await sleep(1500);
await loose(1);
await L.mk('Home/Shed', 'green', ['shed/1']); await sleep(1500);
await L.mk('Work/B', 'blue', ['b/1', 'b/2']); await sleep(1500);
await L.mk('Work/C', 'blue', ['c/1']);
let v = await until(strip, 'A B C Shed .'); ck('groups stand in the order of the plugin, loose tabs at the bottom', v === 'A B C Shed .', v);
await sleep(1500); v = [await names('Work'), await names('Home')]; ck('…and that changed nothing in the plugin', eq(v, ['A B C', 'Shed']), v);
await L.h(async () => { const id = (await chrome.tabs.create({ url: 'http://localhost:8799/pinned', active: false, index: 2 })).id; await chrome.tabs.update(id, { pinned: true }); await chrome.tabs.create({ url: 'http://localhost:8799/between', active: false, index: 3 }); });
v = await until(strip, 'pin A B C Shed .'); ck('a pinned tab stays first; a loose one opened between groups goes to the bottom', v === 'pin A B C Shed .', v);
await L.h(async () => { const id = (await chrome.tabs.create({ url: 'http://localhost:8799/scratch', active: false })).id; await chrome.tabs.group({ tabIds: id }); });
v = await until(strip, 'pin A B C Shed ? .'); ck('a group without a name comes after the projects', v === 'pin A B C Shed ? .', v);

const q = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/panel.html`, background: true });
const page = (x) => evalIn(L.c, q.targetId, x);
await until(() => page(`!!document.querySelector('.row')`).catch(() => false), true);
const id = (n) => L.fid(n);
const send = (cmd, args) => page(`chrome.runtime.sendMessage(${JSON.stringify({ cmd, args })}).then(r=>r.error||'ok')`);
await send('place', { items: [{ id: await id('C'), name: 'C' }], before: await id('A') });
v = await until(strip, 'pin C A B Shed ? .'); ck('reordered in the plugin: the strip follows', v === 'pin C A B Shed ? .', v);
await send('placeSpace', { id: await id('Home'), before: await id('Work') });
v = await until(strip, 'pin Shed C A B ? .'); ck('…also for a whole workspace', v === 'pin Shed C A B ? .', v);

await move('C', 4); // to after A
v = await until(() => names('Work'), 'A C B'); await sleep(1500);
v = [v, await strip()]; ck('dragged in the strip: the plugin follows', eq(v, ['A C B', 'pin Shed A C B ? .']), v);
await move('B', 1); // in front of another workspace's group: first of its own is as far as it can go
v = await until(strip, 'pin Shed B A C ? .'); v = [v, await names('Work')]; ck('…as far as its own workspace goes', eq(v, ['pin Shed B A C ? .', 'B A C']), v);

// Closing one and opening it again.
await send('store', { id: await id('A') }); await until(strip, 'pin Shed B C ? .');
await send('open', { id: await id('A'), stay: true });
v = await strip(); ck('an opened project appears at its own place at once', v === 'pin Shed B A C ? .', v);
const tabsOf = (n) => L.h(async (n) => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith(n)); return (await chrome.tabs.query({ groupId: g.id })).map((t) => ({ id: t.id, url: t.url.replace('http://localhost:8799/', ''), title: t.title, status: t.status })); }, n);
const pages = (n) => L.h(async (n) => { const f = (await chrome.bookmarks.search({ title: n })).find((b) => !b.url); return (await chrome.bookmarks.getChildren(f.id)).map((b) => b.url.replace('http://localhost:8799/', '')); }, n);
const asleep = (ts) => ts.every((t) => t.status === 'unloaded');
v = await until(() => tabsOf('A'), asleep); ck('its tabs are unloaded, with their titles', v.length === 2 && asleep(v) && v.every((t) => !/localhost/.test(t.title)), v);
await sleep(4000); v = [await pages('A'), await names('Work'), await strip()]; ck('…and nothing about it has changed', eq(v, [['a/1', 'a/2'], 'B A C', 'pin Shed B A C ? .']), v);

// A page that goes somewhere else by itself, but only once it runs.
await L.mk('Work/D', 'blue', ['spa/x', 'd/2']); await pause(2000); await sleep(4000);
const saved = await pages('D');
await send('store', { id: await id('D') }); await sleep(800);
await L.h(async (id) => { const [b] = await chrome.bookmarks.getChildren(id); await chrome.bookmarks.update(b.id, { url: 'http://localhost:8799/spa/x' }); }, await id('D')); await sleep(1500);
await send('open', { id: await id('D'), stay: true });
v = await until(() => tabsOf('D'), asleep); ck('unloaded before it could go elsewhere', asleep(v) && v[0].url === 'spa/x', [v, saved]);
await L.h((id) => chrome.tabs.update(id, { active: true }), v[0].id); await pause(2500); await sleep(3000);
v = [(await tabsOf('D'))[0], await pages('D')]; ck('woken: where it takes itself is not the user browsing on', v[0].url === 'spa/x/landed' && eq(v[1], ['spa/x', 'd/2']), v);
await L.h((id) => chrome.tabs.update(id, { url: 'http://localhost:8799/further' }), v[0].id); await sleep(4000);
v = await pages('D'); ck('…but what the user does next is', eq(v, ['further', 'd/2']), v);
await L.h(async (id) => { const [b] = await chrome.bookmarks.getChildren(id); await chrome.bookmarks.update(b.id, { url: 'http://localhost:8799/jump/x' }); }, await id('D')); await sleep(1000);
await send('store', { id: await id('D') }); await sleep(800);
await L.h(async (id) => { const [b] = await chrome.bookmarks.getChildren(id); await chrome.bookmarks.update(b.id, { url: 'http://localhost:8799/jump/x' }); }, await id('D')); await sleep(1500);
await send('open', { id: await id('D'), stay: true }); v = await until(() => tabsOf('D'), asleep);
await L.h((id) => chrome.tabs.update(id, { active: true }), v[0].id); await pause(2500); await sleep(3000);
v = [(await tabsOf('D'))[0].url, await pages('D')]; ck('the same for a page that loads another one', eq(v, ['landing', ['jump/x', 'd/2']]), v);
await L.h(() => chrome.tabs.query({ active: true }).then(async () => { const t = (await chrome.tabs.query({ url: 'http://localhost:8799/loose1' }))[0]; await chrome.tabs.update(t.id, { active: true }); }));
v = (await tabsOf('D'))[1]; await L.h((id) => chrome.tabs.remove(id), v.id); await sleep(3000);
v = await pages('D'); ck('closing a tab that never woke takes its link out', eq(v, ['jump/x']), v);

// The browser unloading a tab by itself, to save memory.
v = (await tabsOf('B'))[1]; await L.h((id) => chrome.tabs.discard(id), v.id); await sleep(3000);
v = [await pages('B'), asleep([(await tabsOf('B'))[1]])]; ck('a tab the browser unloads keeps its link', eq(v, [['b/1', 'b/2'], true]), v);

// Opening it to go there: that one loads.
await send('store', { id: await id('A') }); await sleep(800); await send('open', { id: await id('A'), url: 'http://localhost:8799/a/2' });
v = await until(() => tabsOf('A'), (ts) => ts[0].status === 'unloaded' && ts[1].status === 'complete'); ck('“Go to it” loads only the tab it shows', v[0].status === 'unloaded' && v[1].status === 'complete', v);

const { sessionId } = await L.c.send('Target.attachToTarget', { targetId: q.targetId, flatten: true });
await L.c.send('Page.bringToFront', {}, sessionId);
for (const [w, h] of [[340, 560], [300, 700], [520, 700]]) {
  await L.c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: false }, sessionId); await sleep(500);
  v = await page(`[document.querySelector('.popup').offsetWidth,document.querySelector('.popup').offsetHeight,[...document.querySelectorAll('main,main .head,nav')].some(e=>e.scrollWidth>e.clientWidth+1)]`); ck(`the panel fills ${w}×${h}`, eq(v, [w, h, false]), v);
  if (process.env.SHOTS) writeFileSync(`${process.env.SHOTS}/panel-${w}.png`, Buffer.from((await L.c.send('Page.captureScreenshot', {}, sessionId)).data, 'base64'));
}
v = await page(`chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']}).then(x=>x.length)`); ck('one hidden page watches for a dark toolbar', v === 1, v);
const prob = await page(`chrome.storage.local.get('problems').then(x=>x.problems||[])`); ck('no problems were logged', !prob.length, prob);
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
