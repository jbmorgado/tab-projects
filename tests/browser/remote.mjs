// Plays the other computer: edits the bookmarks under open groups, as browser sync does, and watches the tabs follow.
import { start, sleep as pause, quiet as sleep } from './lib.mjs';
import { evalIn, targets } from './cdp.mjs';
const L = await start();
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const S = (s) => s.split(' ');
const until = async (f, ok, max = 12000) => { let v; for (const t = Date.now(); Date.now() - t < max * (process.env.SLOW || 1); ) { v = await f(); if (ok(v)) return v; await sleep(250); } return v; };
const U = (p) => 'http://localhost:8799/' + p;

const links = (name) => L.h(async (name) => { const f = (await chrome.bookmarks.search({ title: name })).find((b) => !b.url); return f ? (await chrome.bookmarks.getChildren(f.id)).map((b) => b.url.replace(/.*8799\//, '')) : null; }, name);
const group = (end) => L.h(async (end) => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith(end)); return g ? { title: g.title, color: g.color, tabs: (await chrome.tabs.query({ groupId: g.id })).map((t) => (t.url || t.pendingUrl).replace(/.*8799\//, '')) } : null; }, end);
const tabsOf = async (end) => (await group(end))?.tabs;
const trash = () => links('_Removed');
const mark = (name, path) => L.h(async (name, url) => { const f = (await chrome.bookmarks.search({ title: name })).find((b) => !b.url); return (await chrome.bookmarks.getChildren(f.id)).find((b) => b.url === url)?.id; }, name, U(path));
const folder = (name) => L.h(async (name) => (await chrome.bookmarks.search({ title: name })).find((b) => !b.url)?.id, name);
const bm = (method, ...a) => L.h((m, a) => chrome.bookmarks[m](...a).then(() => 1), method, a);
const tab = (method, ...a) => L.h((m, a) => chrome.tabs[m](...a).then(() => 1), method, a);
const pop = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true });
await sleep(2000);
await L.presence('active');
const cmd = (cmd, args = {}) => evalIn(L.c, pop.targetId, `chrome.runtime.sendMessage(${JSON.stringify({ cmd, args })})`);

const R = await L.mk('Work/Relay', 'blue', S('r/a r/b r/c'));
await until(() => links('Relay'), (v) => v?.length === 3);
await sleep(2500);

await bm('update', await mark('Relay', 'r/a'), { url: U('r/a2') });
let v = await until(() => tabsOf('Relay'), (v) => v[0] === 'r/a2');
await sleep(4000);
ck('a link changed elsewhere: the tab follows and it stays that way', eq(v, S('r/a2 r/b r/c')) && eq(await links('Relay'), S('r/a2 r/b r/c')), [v, await links('Relay')]);

await bm('create', { parentId: await folder('Relay'), index: 1, url: U('r/new'), title: 'new' });
v = await until(() => tabsOf('Relay'), (v) => v.length === 4 && v[1] === 'r/new');
await sleep(4000);
ck('a link added elsewhere opens in its place, once', eq(await tabsOf('Relay'), S('r/a2 r/new r/b r/c')) && eq(await links('Relay'), S('r/a2 r/new r/b r/c')), [await tabsOf('Relay'), await links('Relay')]);

await bm('remove', await mark('Relay', 'r/b'));
v = await until(() => tabsOf('Relay'), (v) => v.length === 3);
await sleep(3000);
ck('a link removed elsewhere closes its tab', eq(await tabsOf('Relay'), S('r/a2 r/new r/c')) && (await links('Relay')).length === 3, [await tabsOf('Relay'), await links('Relay')]);

await bm('move', await mark('Relay', 'r/c'), { parentId: await folder('Relay'), index: 0 });
v = await until(() => tabsOf('Relay'), (v) => v[0] === 'r/c');
await sleep(3000);
ck('reordered elsewhere: the tabs follow', eq(await tabsOf('Relay'), S('r/c r/a2 r/new')) && eq(await links('Relay'), S('r/c r/a2 r/new')), [await tabsOf('Relay'), await links('Relay')]);

await Promise.all([bm('create', { parentId: await folder('Relay'), url: U('r/there'), title: 'there' }), L.h(async (url) => { const g = (await chrome.tabGroups.query({}))[0]; const t = await chrome.tabs.create({ url, active: false }); await chrome.tabs.group({ groupId: g.id, tabIds: t.id }); }, U('r/here'))]);
v = await until(() => tabsOf('Relay'), (v) => v.length === 5);
await sleep(3000);
ck('a tab added on both at once: both are kept', [await tabsOf('Relay'), await links('Relay')].every((x) => x.length === 5 && x.includes('r/here') && x.includes('r/there')), [await tabsOf('Relay'), await links('Relay')]);

await tab('update', R.ids[2], { url: U('r/mine') }); // r/c
await until(() => links('Relay'), (v) => v.includes('r/mine'));
await sleep(1500);
await bm('update', await mark('Relay', 'r/mine'), { url: U('r/theirs') });
await until(() => tabsOf('Relay'), (v) => v[0] === 'r/theirs');
await sleep(2000);
ck('the same tab changed on both: one wins, ours is in _Removed', (await tabsOf('Relay'))[0] === 'r/theirs' && (await links('Relay'))[0] === 'r/theirs' && (await trash())?.includes('r/mine'), [await tabsOf('Relay'), await links('Relay'), await trash()]);

await tab('update', R.ids[0], { active: true }); // r/a2
await sleep(2500);
await bm('update', await mark('Relay', 'r/a2'), { url: U('r/a3') });
await sleep(6000);
v = await tabsOf('Relay');
ck('the tab being looked at does not move, and does not undo the change', v.includes('r/a2') && (await links('Relay')).includes('r/a3'), [v, await links('Relay')]);
await tab('update', R.ids[2], { active: true });
v = await until(() => tabsOf('Relay'), (v) => v.includes('r/a3'));
ck('…and it catches up once left', v.includes('r/a3') && !v.includes('r/a2'), v);
await L.h(async () => { const t = (await chrome.tabs.query({})).find((t) => t.groupId < 0); await chrome.tabs.update(t.id, { active: true }); });

await bm('create', { parentId: await folder('Relay'), url: U('go/x'), title: 'go' });
await bm('create', { parentId: await folder('Relay'), url: U('drift/x'), title: 'drift' });
await until(() => tabsOf('Relay'), (v) => v.includes('login/x'));
await pause(5000);
v = await links('Relay');
ck('a page that redirects here keeps its original link', v.includes('go/x') && !v.includes('login/x'), v);
ck('a page that keeps changing its own address does not keep changing the link', v.includes('drift/x'), v);

const quick = await L.h(async (u) => { const t = (await chrome.tabs.query({ url: u + 'r/new' }))[0]; await chrome.tabs.update(t.id, { active: true }); return t.id; }, U(''));
await sleep(400);
{ // a real click on a link in it
  const page = (await targets(L.c)).find((t) => t.type === 'page' && t.url === U('r/new'));
  const { sessionId } = await L.c.send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
  await L.c.send('Runtime.evaluate', { expression: `document.body.innerHTML='<a href="/r/clicked" style="position:fixed;inset:0">go</a>'` }, sessionId);
  for (const type of ['mousePressed', 'mouseReleased']) await L.c.send('Input.dispatchMouseEvent', { type, x: 100, y: 100, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
}
v = await until(() => links('Relay'), (v) => v.includes('r/clicked'));
ck('a link clicked right after switching to a tab opened by sync is saved', quick && v.includes('r/clicked') && !v.includes('r/new'), v);
await L.h(async () => { const t = (await chrome.tabs.query({})).find((t) => t.groupId < 0); await chrome.tabs.update(t.id, { active: true }); });

await bm('update', await folder('Relay'), { title: 'Relay two' });
v = await until(() => group('Relay two'), Boolean);
await sleep(2500);
ck('renamed elsewhere: the group follows', v?.title === 'Work · Relay two' && !(await folder('Relay')), v);
await cmd('saveSpace', { name: 'Play', color: 'pink', icon: '🎲' });
await bm('move', await folder('Relay two'), { parentId: await folder('Play') });
v = await until(() => group('Relay two'), (v) => v?.title.startsWith('🎲'));
await sleep(2500);
ck('moved to another workspace elsewhere: name and colour follow', v?.title === '🎲 Play · Relay two' && v.color === 'pink' && (await folder('Work')) !== undefined, v);
await L.h(async () => { const b = (await chrome.bookmarks.search({})).find((b) => b.url?.startsWith('about:blank#tab-projects') && b.url.includes('pink')); await chrome.bookmarks.update(b.id, { url: b.url.replace('pink', 'red') }); });
v = await until(() => group('Relay two'), (v) => v?.color === 'red');
ck('workspace recoloured elsewhere: open groups follow', v?.color === 'red', v);
ck('colours are not listed as pages', !(await cmd('list')).projects.some((p) => p.pages.some((b) => b.url.startsWith('about:'))), 0);

await L.mk('Work/Twin', 'blue', S('t/1 t/2'));
await until(() => links('Twin'), (v) => v?.length === 2);
await sleep(2500);
await L.h(async (u) => { const w = (await chrome.bookmarks.search({ title: 'Work' })).find((b) => !b.url); const f = await chrome.bookmarks.create({ parentId: w.id, title: 'Twin' }); for (const x of ['t/2', 't/3']) await chrome.bookmarks.create({ parentId: f.id, title: x, url: u + x }); }, U(''));
v = await until(() => tabsOf('Twin'), (v) => v?.length === 3, 80000);
await sleep(3000);
const n = await L.h(async () => (await chrome.bookmarks.search({ title: 'Twin' })).filter((b) => !b.url).length);
ck('the same project created on both becomes one, with every tab once', eq([...v].sort(), S('t/1 t/2 t/3')) && n === 1, [v, n, await links('Twin')]);

await L.h(async () => { const r = (await chrome.bookmarks.search({ title: '_Archive' })).find((b) => !b.url); const f = (await chrome.bookmarks.search({ title: 'Twin' })).find((b) => !b.url); const w = await chrome.bookmarks.create({ parentId: r.id, title: 'Work' }); await chrome.bookmarks.move(f.id, { parentId: w.id }); });
v = await until(() => group('Twin'), (v) => !v);
ck('archived elsewhere: its group closes, links intact', !v && (await links('Twin')).length === 3, [v, await links('Twin')]);

// A stored project of three, then a new group of just one of its pages under the same name.
await L.mk('Work/Trio', 'blue', S('q/1 q/2 q/3'));
await until(() => links('Trio'), (v) => v?.length === 3);
await sleep(2500);
await L.h(async () => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('Trio')); await chrome.tabs.remove((await chrome.tabs.query({ groupId: g.id })).map((t) => t.id)); });
await sleep(3500);
await L.mk('Work/Trio', 'blue', ['q/2']);
await until(() => tabsOf('Trio'), (v) => v?.length === 3);
await sleep(3000);
ck('regrouping one page of a stored project does not empty it', eq(await links('Trio'), S('q/1 q/2 q/3')) && eq(await tabsOf('Trio'), S('q/1 q/2 q/3')), [await links('Trio'), await tabsOf('Trio')]);
await L.h(async () => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('Trio')); const t = await chrome.tabs.create({ url: 'chrome://version', active: false }); await chrome.tabs.group({ groupId: g.id, tabIds: t.id }); });
await sleep(2000);
await bm('move', await mark('Trio', 'q/3'), { parentId: await folder('Trio'), index: 0 });
await sleep(6000);
ck('reordered elsewhere while the group holds an unsaveable page: not undone', eq(await links('Trio'), S('q/3 q/1 q/2')) && eq((await tabsOf('Trio')).filter((x) => x.startsWith('q/')), S('q/3 q/1 q/2')), [await links('Trio'), await tabsOf('Trio')]);

const last = (await links('Relay two')).length;
await L.h(async () => { const f = (await chrome.bookmarks.search({ title: 'Relay two' })).find((b) => !b.url); for (const b of await chrome.bookmarks.getChildren(f.id)) await chrome.bookmarks.remove(b.id); await new Promise((r) => setTimeout(r, 1500)); await chrome.bookmarks.remove(f.id); });
v = await until(() => group('Relay two'), (v) => !v);
await sleep(2500);
const d = await cmd('list');
ck('deleted elsewhere: its group closes and Undo is offered', !v && !(await folder('Relay two')) && d.undo === 'Relay two', [v, d.undo]);
await cmd('undo');
ck('…and Undo brings every link back', (await links('Relay two'))?.length === last, [last, await links('Relay two')]);
const prob = await evalIn(L.c, pop.targetId, `chrome.storage.local.get('problems').then(x=>x.problems||[])`);
ck('no problems were logged', !prob.length, prob);
console.log(bad ? `\n${bad} FAILED` : '\nALL PASSED');
L.c.close();
process.exit(bad ? 1 : 0);
