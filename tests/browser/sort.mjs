// Sorting a folder, a workspace or a project by name: one level down only, and Undo.
import { start, quiet as sleep } from './lib.mjs';
import { evalIn } from './cdp.mjs';
const L = await start();
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
for (const [n, c, paths] of [['Work/Zinc', 'blue', ['c', 'a', 'b']], ['Work/Trips/two', 'blue', ['2']], ['Work/Alpha', 'blue', ['z', 'y']], ['Work/Trips/One', 'blue', ['1']], ['Home/Shed', 'green', ['s']], ['Home/Bath', 'green', ['q', 'p']]])
  { await L.mk(n, c, paths); await sleep(1800); }
await sleep(3000);
const q = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true });
const page = (x) => evalIn(L.c, q.targetId, x);
for (let i = 0; i < 40 && !(await page(`!!document.querySelector('.row')`).catch(() => 0)); i++) await sleep(500);
const send = (cmd, args) => page(`chrome.runtime.sendMessage(${JSON.stringify({ cmd, args })})`);
const read = async () => { const d = await send('list', {}); return { spaces: d.spaces.filter((s) => !s.fixed).map((s) => s.name), names: (s) => d.projects.filter((p) => p.space === s).map((p) => p.name), pages: (n) => d.projects.find((p) => p.name === n).pages.map((b) => b.url.split('/').pop()), d }; };
const tabsOf = (n) => L.h(async (n) => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith(n)); return (await chrome.tabs.query({ groupId: g.id })).map((t) => t.url.split('/').pop()); }, n);
const strip = () => L.h(async () => { const gs = new Map((await chrome.tabGroups.query({})).map((g) => [g.id, g.title.split(/[·/] ?/).pop()])); return [...new Set((await chrome.tabs.query({})).map((t) => gs.get(t.groupId)).filter(Boolean))]; });
const press = (label) => page(`document.querySelector('[aria-label=${JSON.stringify(label)}]').click()`);
const menu = async (name, text) => { await press(`More for ${name}`); await sleep(300); await page(`[...document.querySelectorAll('.menu button')].find((b) => b.textContent === ${JSON.stringify(text)}).click()`); await sleep(3000); };
const undo = () => page(`[...document.querySelectorAll('.notice button')].find((b) => b.textContent === 'Undo')?.click()`);

let r = await read(); let v;
const first = r;
const same = (a, b, ...but) => a.d.projects.every((p) => but.includes(p.name) || eq(p.pages.map((x) => x.id), b.d.projects.find((x) => x.id === p.id).pages.map((x) => x.id)));
await press('Sort Trips'); await sleep(3000); r = await read();
ck('a folder: the projects in it, by name', eq(r.names('Work'), ['Zinc', 'Trips/One', 'Trips/two', 'Alpha']), r.names('Work'));
ck('…and nothing else: not the tabs, not the other workspaces', same(first, r) && eq(r.names('Home'), first.names('Home')), r.d.projects);
await undo(); await sleep(3000); r = await read(); v = await page(`document.querySelectorAll('.notice').length`);
ck('Undo puts it back, and is offered once', eq(r.names('Work'), first.names('Work')) && v === 0, [r.names('Work'), v]);

await L.h(async (id) => { const [b] = (await chrome.bookmarks.getChildren(id)).slice(-1); await chrome.bookmarks.update(b.id, { title: 'Aardvark' }); }, r.d.projects.find((p) => p.name === 'Alpha').id); await sleep(1500); // was last
const other = await read();
await menu('Alpha', 'Sort tabs'); v = (await read()).d.projects.find((p) => p.name === 'Alpha').pages.map((b) => b.title);
ck('tabs go by title, not by address', v[0] === 'Aardvark', v);
await menu('Zinc', 'Sort tabs'); r = await read(); v = await tabsOf('Zinc');
ck('a project: its tabs, saved and in the tab strip', eq(r.pages('Zinc'), ['a', 'b', 'c']) && eq(v, ['a', 'b', 'c']), [r.pages('Zinc'), v]);
ck('…and nothing else', same(other, r, 'Zinc', 'Alpha') && eq(r.names('Work'), other.names('Work')), r.names('Work'));
await undo(); await sleep(3000); v = [(await read()).pages('Zinc'), await tabsOf('Zinc')]; ck('Undo puts the tabs back, open ones too', eq(v, [['c', 'a', 'b'], ['c', 'a', 'b']]), v);

await press('Sort Work'); await sleep(3000); r = await read();
ck('a workspace: what is directly in it, not what is in its folders', eq(r.names('Work'), ['Alpha', 'Trips/two', 'Trips/One', 'Zinc']) && eq(r.pages('Zinc'), ['c', 'a', 'b']), [r.names('Work'), r.pages('Zinc')]);
v = (await strip()).filter((n) => !['Shed', 'Bath'].includes(n)); ck('…and the groups in the tab strip follow', eq(v, ['Alpha', 'two', 'One', 'Zinc']), v);
ck('workspaces stay where they are', eq(r.spaces, first.spaces), r.spaces);
await L.mk('Work/Beta', 'blue', ['n']); await sleep(3000); await undo(); await sleep(3000);
r = await read(); ck('Undo keeps a project that was added since', eq(r.names('Work'), [...first.names('Work'), 'Beta']), r.names('Work'));
v = await page(`!!document.querySelector('[aria-label="More for Beta"]') && (document.querySelector('[aria-label="More for Beta"]').click(), new Promise((r) => setTimeout(() => r([...document.querySelectorAll('.menu button')].map((b) => b.textContent).join()), 300)))`); ck('one tab: nothing to sort', v && !/Sort/.test(v), v);

const idOf = (n) => r.d.projects.find((p) => p.name === n).id;
await send('place', { items: [{ id: idOf('Beta'), name: 'Zinc/Beta' }] }); await send('place', { items: [{ id: idOf('Alpha'), name: 'Zinc/Alpha' }] }); await sleep(2500);
await send('place', { items: [{ id: idOf('Beta'), name: 'Zinc/Beta' }], before: idOf('Alpha') }); await sleep(2500);
await menu('Zinc', 'Sort tabs and groups'); r = await read();
ck('a project with others inside: both', eq(r.names('Work').filter((n) => n.startsWith('Zinc')), ['Zinc', 'Zinc/Alpha', 'Zinc/Beta']) && eq(r.pages('Zinc'), ['a', 'b', 'c']), [r.names('Work'), r.pages('Zinc')]);
await send('place', { items: [{ id: idOf('Shed'), name: 'Shed' }], before: null }); v = (await read()).d.sorted; ck('moving something by hand ends the Undo', !v, v);
await send('archive', { id: idOf('Shed') }); await send('archive', { id: idOf('Bath') }); await sleep(2000);
await page(`document.querySelector('nav [title=Archive]').click()`); await sleep(500); await menu('Bath', 'Sort tabs');
v = (await read()).pages('Bath'); ck('it works in the archive as well', eq(v, ['p', 'q']), v);
const prob = await page(`chrome.storage.local.get('problems').then(x=>x.problems||[])`); ck('no problems were logged', !prob.length, prob);
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
