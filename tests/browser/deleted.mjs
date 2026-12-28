// Deleted projects and tabs: listed together, put back, or deleted for good.
import { writeFileSync } from 'node:fs';
import { start, sleep as pause, quiet as sleep } from './lib.mjs';
import { evalIn } from './cdp.mjs';
const L = await start();
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
const m = await L.mk('Work/Paper', 'blue', ['paper/draft', 'paper/figures', 'paper/reviews']);
await L.mk('Work/Trips/Ferry', 'blue', ['ferry/1', 'ferry/2']);
await L.mk('Loose', 'grey', ['loose/1']);
await L.mk('Home/Garden', 'green', ['garden/1']);
await sleep(6000);
await L.h((i) => chrome.tabs.remove(i).then(() => 1), m.ids[1]);
await sleep(4000);
const q = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true });
await sleep(2500);
const page = (x) => evalIn(L.c, q.targetId, x);
const text = () => page('document.body.innerText');
const cmd = (cmd, args) => page(`chrome.runtime.sendMessage(${JSON.stringify({ cmd, args })})`);
const list = () => cmd('list');
const id = async (name) => (await list()).projects.find((p) => p.name === name)?.id;
const names = (d) => d.projects.map((p) => `${p.space}/${p.name}${p.archived ? ' (archived)' : ''}`).sort();
const click = async (label, within = 'body') => {
  const ok = await page(`(()=>{for(const w of document.querySelectorAll(${JSON.stringify(within)}))for(const b of w.querySelectorAll('button'))if([b.textContent,b.ariaLabel,b.title].includes(${JSON.stringify(label)})){b.click();return 1}})()`);
  if (!ok) console.log('   (no button', label + ')'); await sleep(1200);
};
const urls = () => L.h(async () => (await chrome.tabs.query({})).map((t) => t.url.replace(/.*8799\//, '')));
/** What is really in the bookmarks: {folder title: [paths]} of one of the special folders. */
const stored = (title) => L.h(async (title) => {
  const [r] = (await chrome.bookmarks.search({ title: 'Projects' })).filter((b) => !b.url);
  const f = (await chrome.bookmarks.getSubTree(r.id))[0].children.find((b) => b.title === title);
  return Object.fromEntries((f?.children || []).map((b) => [b.title, (b.children || []).map((x) => x.url.replace(/.*8799\//, ''))]));
}, title);
const shot = async (n) => { if (!process.env.SHOTS) return; const { sessionId } = await L.c.send('Target.attachToTarget', { targetId: q.targetId, flatten: true }); await L.c.send('Emulation.setDeviceMetricsOverride', { width: 480, height: 560, deviceScaleFactor: 2, mobile: false }, sessionId); await sleep(500); writeFileSync(`${process.env.SHOTS}/${n}.png`, Buffer.from((await L.c.send('Page.captureScreenshot', {}, sessionId)).data, 'base64')); };

let v = await text(); ck('a closed tab is not shown among the projects', !v.includes('figures'), v);
await click('Archive', 'nav'); v = await text(); ck('…nor in the archive', !v.includes('figures'), v);
await click('Deleted', 'nav'); v = await text(); ck('…but under Deleted', /Tabs[\s\S]*paper – figures/.test(v), v);
await page(`document.querySelector('.removed li button').click()`); await sleep(2500);
ck('clicking it opens the page again', (await urls()).includes('paper/figures'));
const removed = async () => (await list()).removed.map((b) => b.url.replace(/.*8799\//, '')).join();
ck('…and it is no longer listed, being open', (await removed()) === '', await removed());
const shut = (path) => L.h(async (path) => chrome.tabs.remove((await chrome.tabs.query({})).filter((t) => t.url.endsWith(path)).map((t) => t.id)).then(() => 1), path);
await shut('paper/figures'); await sleep(500); ck('…until it is closed again', (await removed()) === 'paper/figures', await removed());
await L.h(async (id) => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('Garden')); await chrome.tabs.group({ groupId: g.id, tabIds: id }); }, m.ids[2]); await sleep(4000);
let d = await list(); ck('a tab moved to another group is not a deleted one', d.projects.find((p) => p.name === 'Garden').pages.length === 2 && (await removed()) === 'paper/figures', [names(d), await removed()]);
await L.h(async (id) => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('Paper')); await chrome.tabs.group({ groupId: g.id, tabIds: id }); }, m.ids[2]); await sleep(4000);

for (const n of ['Garden', 'Loose', 'Trips/Ferry', 'Paper']) await cmd('remove', { id: await id(n) });
await sleep(1500); d = await list(); let s = await stored('_Deleted'), u = await urls();
ck('deleted projects leave the list and close their groups', d.projects.length === 0 && !u.some((x) => /^(garden|loose|ferry|paper\/draft)/.test(x)), [names(d), u]);
ck('…and are kept, the latest first', JSON.stringify(Object.keys(s)) === '["Work · Paper","Work · Trips/Ferry","Loose","Home · Garden"]' && s['Work · Paper'].join() === 'paper/draft,paper/reviews', s);
ck('…and read back with their workspace', d.deleted.map((p) => `${p.space}/${p.name}`).join() === 'Work/Paper,Work/Trips/Ferry,Unsorted/Loose,Home/Garden', d.deleted);
ck('“_Deleted” is not a workspace', !d.spaces.some((x) => x.name.startsWith('_')), d.spaces);
await page('location.reload()'); await sleep(2500); v = await text(); ck('the Deleted view lists them', /Paper[\s\S]*Ferry[\s\S]*Loose[\s\S]*Garden[\s\S]*Tabs/.test(v), v); await shot('deleted');
await click('More for Paper'); await shot('deleted-menu');
await click('Restore', '.menu'); d = await list(); ck('Restore puts one back, closed', names(d).join() === 'Work/Paper' && d.projects[0].groupId == null && d.projects[0].pages.length === 2 && d.deleted.length === 3, [names(d), d.deleted]);
await click('Restore it and open it in the tab strip', '.group'); await sleep(3000); d = await list(); u = await urls();
ck('clicking one restores and opens it', names(d).includes('Work/Trips/Ferry') && u.includes('ferry/1') && u.includes('ferry/2'), [names(d), u]);
await cmd('removeSpace', { id: d.spaces.find((x) => x.name === 'Home').id });
await cmd('restore', { id: (await list()).deleted.find((p) => p.name === 'Garden').id }); d = await list();
ck('its workspace comes back too if that is gone', names(d).includes('Home/Garden'), names(d));
await cmd('restore', { id: d.deleted.find((p) => p.name === 'Loose').id }); d = await list(); ck('an unsorted one returns to Unsorted', names(d).includes('Unsorted/Loose') && !d.deleted.length, names(d));

await cmd('archive', { id: await id('Garden') }); await cmd('remove', { id: await id('Garden') }); await cmd('undo'); d = await list();
ck('Undo returns an archived project to the archive', names(d).includes('Home/Garden (archived)') && !d.deleted.length && !d.undo, [names(d), d.undo]);
await cmd('remove', { id: await id('Paper') }); await cmd('saveSpace', { ...d.spaces.find((x) => x.name === 'Work'), name: 'Job' }); d = await list();
ck('a deleted project follows its workspace’s new name', d.deleted[0]?.space === 'Job', d.deleted);
await page('location.reload()'); await sleep(2500);
await page(`(()=>{const e=document.querySelector('.find input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'reviews');e.dispatchEvent(new Event('input',{bubbles:true}))})()`); await sleep(500);
v = await text(); ck('searching there finds deleted projects by their pages', /Paper/.test(v) && !/figures/.test(v), v);
await page('location.reload()'); await sleep(2500);
await click('More for Paper'); await click('Delete for good', '.menu'); d = await list(); s = await stored('_Deleted');
ck('“Delete for good” removes it from the bookmarks', !d.deleted.length && !Object.keys(s).length && d.undo === null && (await L.h(() => chrome.bookmarks.search('paper/draft'))).length === 0, [d.deleted, s, d.undo]);
v = await cmd('purge', { id: await id('Loose') }); d = await list(); ck('…and only what was deleted before', names(d).includes('Unsorted/Loose'), [v, names(d)]);
await cmd('remove', { id: await id('Loose') }); await page('location.reload()'); await sleep(2500);
await click('Empty'); d = await list(); ck('Empty asks first', d.deleted.length === 1 && d.removed.length > 0, d.deleted); await shot('deleted-empty');
await click('Delete all for good'); d = await list(); ck('…and then deletes everything', !d.deleted.length && !d.removed.length && !Object.keys(await stored('_Removed')).length, [d.deleted, d.removed]);
v = await text(); ck('…and says so', /Nothing deleted/.test(v), v);
for (let i = 0; i < 52; i++) await L.h(async (i) => { const [r] = (await chrome.bookmarks.search({ title: 'Projects' })).filter((b) => !b.url); const f = (await chrome.bookmarks.getChildren(r.id)).find((b) => b.title === '_Deleted'); await chrome.bookmarks.create({ parentId: f.id, title: 'Job · Old ' + i }); }, i);
await cmd('remove', { id: await id('Trips/Ferry') }); d = await list(); ck('only the last 50 are kept', d.deleted.length === 50 && d.deleted[0].name === 'Trips/Ferry', d.deleted.length);

// Up to 0.9 the last 10 were kept in extension storage, for Undo only.
await page(`chrome.storage.local.set({deleted:[{at:2,name:'Newer',space:'Job',archived:false,pages:[{title:'n',url:'http://localhost:8799/n'}]},{at:1,name:'Older',space:'Home',archived:false,pages:[]}]}).then(()=>chrome.storage.session.remove('started')).then(()=>chrome.runtime.sendMessage({cmd:'list'}))`);
for (let i = 0; i < 20; i++) { await sleep(500); d = await list(); if (d.deleted[0]?.name === 'Newer') break; await page(`chrome.alarms.create('save',{when:Date.now()})`); }
ck('what an older version kept for Undo moves here', d.deleted[0]?.name === 'Newer' && d.deleted[0].pages.length === 1, d.deleted.slice(0, 2));
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
