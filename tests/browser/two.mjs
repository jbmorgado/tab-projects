import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const { BIN, W } = process.env;
const root = import.meta.dirname + '/../..';
const { sleep } = await import('./cdp.mjs');
let bad = 0;
const stamp = () => new Date().toISOString().slice(11, 19);
const ck = (n, ok, x) => { if (!ok) bad++; console.log(stamp(), ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
const U = (p) => 'http://localhost:8799/' + p;

/** Start (or restart) one of the two browsers. */
async function boot(name, port, early) {
  const p = spawn('node', [root + '/tests/browser/launch.mjs', BIN, `${W}/${name}`, ...(early ? [] : [root + '/dist', root + '/tests/browser/helper'])], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: port, ...(early && { LOAD: `${root}/dist,${root}/tests/browser/helper` }) } });
  const pid = await new Promise((r) => p.stdout.on('data', (d) => { const m = String(d).match(/READY (\d+)/); if (m) r(+m[1]); }));
  await sleep(4000);
  process.env.PORT = port; // cdp.mjs reads the port when it loads, so each browser gets its own copy
  const cdp = await import('./cdp.mjs?' + port);
  const c = await cdp.connect();
  const { createHash } = await import('node:crypto');
  const { realpathSync } = await import('node:fs');
  const id = (d) => [...createHash('sha256').update(realpathSync(d)).digest('hex').slice(0, 32)].map((h) => String.fromCharCode(97 + parseInt(h, 16))).join('');
  const open = async (url) => (await c.send('Target.createTarget', { url, background: true })).targetId;
  const helper = await open(`chrome-extension://${id(root + '/tests/browser/helper')}/o.html`);
  const popup = await open(`chrome-extension://${id(root + '/dist')}/popup.html`);
  await sleep(2500);
  const B = {
    name, c, pid, p,
    h: (f, ...a) => cdp.evalIn(c, helper, `(${f})(...${JSON.stringify(a)})`),
    cmd: (cmd, args = {}) => cdp.evalIn(c, popup, `chrome.runtime.sendMessage(${JSON.stringify({ cmd, args })})`),
    local: (k) => cdp.evalIn(c, popup, `chrome.storage.local.get(${JSON.stringify(k)})`),
    async sync(call) {
      const t = await open('chrome://settings/braveSync/setup');
      try {
        await sleep(9000);
        return await cdp.evalIn(c, t, `(async()=>{const all=(r=document,o=[])=>{for(const e of r.querySelectorAll('*')){o.push(e);if(e.shadowRoot)all(e.shadowRoot,o)}return o};const x=all().flatMap(e=>Object.getOwnPropertyNames(e).filter(k=>/proxy/i.test(k)).map(k=>e[k])).find(x=>x?.permanentlyDeleteSyncAccount);if(!x)throw new Error('no sync page: '+location.href);return await (${call})(x)})()`);
      } finally { await c.send('Target.closeTarget', { targetId: t }); }
    },
    group: (end) => B.h(async (end) => { const g = (await chrome.tabGroups.query({})).filter((g) => g.title.endsWith(end)); if (!g.length) return null; return { n: g.length, id: g[0].id, title: g[0].title, color: g[0].color, tabs: (await chrome.tabs.query({ groupId: g[0].id })).map((t) => (t.url || t.pendingUrl).replace(/.*8799\//, '')) }; }, end),
    links: (name) => B.h(async (name) => { const f = (await chrome.bookmarks.search({ title: name })).find((b) => !b.url); return f ? (await chrome.bookmarks.getChildren(f.id)).map((b) => (b.url || '').replace(/.*8799\//, '')) : null; }, name),
    go: (end, from, to) => B.h(async (end, from, to) => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith(end)); const t = (await chrome.tabs.query({ groupId: g.id })).find((t) => t.url === from); await chrome.tabs.update(t.id, { active: true }); await new Promise((r) => setTimeout(r, 300)); await chrome.tabs.update(t.id, { url: to }); await new Promise((r) => setTimeout(r, 2500)); const o = (await chrome.tabs.query({})).find((t) => t.groupId < 0); await chrome.tabs.update(o.id, { active: true }); }, end, U(from), U(to)),
    add: (end, path) => B.h(async (end, url) => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith(end)); const t = await chrome.tabs.create({ url, active: false }); await chrome.tabs.group({ groupId: g.id, tabIds: t.id }); }, end, U(path)),
    async quit() { c.send('Browser.close').catch(() => {}); await new Promise((r) => p.on('exit', r)); await sleep(1500); },
  };
  return B;
}
const until = async (f, ok, max = 100000) => { const t = Date.now(); let v; while (Date.now() - t < max) { v = await f().catch((e) => String(e)); if (ok(v)) return [v, ((Date.now() - t) / 1000).toFixed(0) + ' s']; await sleep(500); } return [v, 'not in ' + max / 1000 + ' s']; };
const has = (...p) => (v) => p.every((x) => v?.tabs?.includes(x));

// Interrupted: say so. two.sh keeps the profiles, because only they can still delete the account.
let A = await boot('A', 9381);
let B = await boot('B', 9382);
try {
  const code = await A.sync(`async p=>{const c=await p.getSyncCode();return typeof c==='string'?c:c.code||c.message}`);
  const hide = (e) => { throw new Error(String(e.message || e).replaceAll(code, '[code]')); };
  await A.sync(`async p=>{await p.setSyncCode(${JSON.stringify(code)});return 1}`).catch(hide);
  // Each has a project before they are linked, as two real computers would.
  await A.h(async (u) => { const ids = []; for (const p of ['a/1', 'a/2', 'a/3']) ids.push((await chrome.tabs.create({ url: u + p, active: false })).id); const g = await chrome.tabs.group({ tabIds: ids }); await chrome.tabGroups.update(g, { title: 'Work/Shared' }); }, U(''));
  await B.h(async (u) => { const ids = []; for (const p of ['b/1', 'b/2']) ids.push((await chrome.tabs.create({ url: u + p, active: false })).id); const g = await chrome.tabs.group({ tabIds: ids }); await chrome.tabGroups.update(g, { title: 'Work/OnlyB' }); }, U(''));
  await sleep(12000);
  await B.sync(`async p=>{await p.setSyncCode(${JSON.stringify(code)});return 1}`).catch(hide);
  let [v, s] = await until(() => B.links('Shared'), (v) => v?.length === 3);
  ck(`a project from A reaches B (${s})`, v?.length === 3, v);
  [v, s] = await until(() => A.links('OnlyB'), (v) => v?.length === 2);
  ck(`and one from B reaches A (${s})`, v?.length === 2, v);
  const works = await A.h(async () => (await chrome.bookmarks.search({ title: 'Work' })).filter((b) => !b.url).length);
  const list = await B.cmd('list');
  ck('one Work workspace, not two', works === 1 && list.spaces.filter((x) => x.name === 'Work').length === 1, [works, list.spaces]);

  await B.cmd('open', { id: list.projects.find((p) => p.name === 'Shared').id });
  await B.h(async () => { const t = (await chrome.tabs.query({})).find((t) => t.groupId < 0); await chrome.tabs.update(t.id, { active: true }); });
  await sleep(6000);
  await A.go('Shared', 'a/1', 'a/1-next');
  [v, s] = await until(() => B.group('Shared'), has('a/1-next'));
  ck(`open on both: browsing on A moves the tab on B (${s})`, has('a/1-next')(v) && v.tabs.length === 3, v);
  await B.add('Shared', 'a/from-b');
  [v, s] = await until(() => A.group('Shared'), has('a/from-b'));
  ck(`open on both: a new tab on B opens on A (${s})`, has('a/from-b')(v) && v.tabs.length === 4, v);
  await Promise.all([A.add('Shared', 'both/A'), B.add('Shared', 'both/B')]);
  [v, s] = await until(async () => [await A.group('Shared'), await B.group('Shared')], (v) => v.every?.(has('both/A', 'both/B')));
  ck(`tabs added on both at once are kept on both (${s})`, v.every?.((x) => has('both/A', 'both/B')(x) && x.tabs.length === 6), v);
  await Promise.all([A.go('Shared', 'a/2', 'a/2-A'), B.go('Shared', 'a/2', 'a/2-B')]);
  await sleep(75000);
  v = [await A.group('Shared'), await B.group('Shared'), await A.links('_Removed'), await B.links('_Removed')];
  const win = ['a/2-A', 'a/2-B'].filter((x) => v[0]?.tabs.includes(x));
  const lose = win[0] === 'a/2-A' ? 'a/2-B' : 'a/2-A';
  ck('same tab changed on both at once: both agree, the other is in _Removed', win.length === 1 && v[1].tabs.includes(win[0]) && v[1].tabs.length === 6 && v[0].tabs.length === 6 && v[3]?.includes(lose), v);

  // The headline risk: B sleeps with old tabs while A moves on.
  await sleep(5000);
  await B.quit();
  await A.go('Shared', 'a/3', 'a/3-newer');
  await A.add('Shared', 'a/while-away');
  await A.h(async (u) => { const t = (await chrome.tabs.query({ url: u }))[0]; await chrome.tabs.remove(t.id); }, U('a/from-b'));
  await sleep(40000);
  // EARLY=1: the extension is there before sync connects, as in normal use. Otherwise it is loaded after sync.
  B = await boot('B', 9382, process.env.EARLY);
  [v, s] = await until(() => B.group('Shared'), (v) => has('a/3-newer', 'a/while-away')(v) && !has('a/from-b')(v), 120000);
  await sleep(35000);
  const both = [await A.group('Shared'), await B.group('Shared'), await A.links('Shared')];
  ck(`B restarts with old tabs: it catches up and overwrites nothing (${s})`, both.every((x) => { const t = x?.tabs || x; return t?.length === 6 && t.includes('a/3-newer') && t.includes('a/while-away') && !t.includes('a/3') && !t.includes('a/from-b'); }), both);

  const sp = (await A.cmd('list')).spaces.find((x) => x.name === 'Work');
  await A.cmd('saveSpace', { ...sp, color: 'pink', icon: '🚀' });
  [v, s] = await until(() => B.group('Shared'), (v) => v?.color === 'pink' && v.title.startsWith('🚀'));
  ck(`a workspace's colour and icon reach the other computer (${s})`, v?.color === 'pink' && v.title.startsWith('🚀'), v);
  // Order: of workspaces, and of the projects in one.
  await A.h(async (u) => { const t = await chrome.tabs.create({ url: u, active: false }); const g = await chrome.tabs.group({ tabIds: t.id }); await chrome.tabGroups.update(g, { title: 'Home/Shed' }); }, U('home/1'));
  const order = async (X) => { const l = await X.cmd('list'); return [l.spaces.filter((x) => !x.fixed).map((x) => x.name), l.projects.filter((p) => p.space === 'Work').map((p) => p.name)].join(' | '); };
  const reaches = async (what, X, Y, want) => { const [v, s] = await until(() => order(Y), (v) => v === want); await sleep(5000); const both = [await order(X), await order(Y)]; ck(`${what} (${s})`, v === want && both.every((x) => x === want), both); };
  [v, s] = await until(() => B.links('Shed'), (v) => v?.length === 1);
  const l = await A.cmd('list'), id = (xs, name) => xs.find((x) => x.name === name).id;
  const [w0, p0] = (await order(A)).split(' | ').map((x) => x.split(','));
  ck('both start with the same order', w0.length === 2 && p0.length === 2 && (await order(B)) === (await order(A)), [await order(A), await order(B)]);
  await A.cmd('placeSpace', { id: id(l.spaces, w0[1]), before: id(l.spaces, w0[0]) });
  await reaches('a new order of workspaces reaches the other computer', A, B, `${[w0[1], w0[0]]} | ${p0}`);
  await A.cmd('place', { items: [{ id: id(l.projects, p0[1]), name: p0[1] }], spaceId: id(l.spaces, 'Work'), before: id(l.projects, p0[0]) });
  await reaches('a new order of projects too', A, B, `${[w0[1], w0[0]]} | ${[p0[1], p0[0]]}`);
  const lb = await B.cmd('list');
  await B.cmd('placeSpace', { id: id(lb.spaces, w0[1]), before: null });
  await reaches('and back, from B to A', B, A, `${w0} | ${[p0[1], p0[0]]}`);
  const cur = (await B.group('Shared')).id;
  await B.h(async (g) => chrome.tabs.remove((await chrome.tabs.query({ groupId: g })).map((t) => t.id)), cur);
  await sleep(40000);
  v = await A.group('Shared');
  ck('closing the group on B leaves it open on A', v?.tabs.length === 6, v);
  await B.cmd('open', { id: (await B.cmd('list')).projects.find((p) => p.name === 'Shared').id });
  await sleep(5000);
  await A.cmd('remove', { id: (await A.cmd('list')).projects.find((p) => p.name === 'Shared').id });
  [v, s] = await until(() => B.group('Shared'), (v) => v === null);
  ck(`deleting on A closes and deletes it on B (${s}), with Undo`, v === null && !(await B.links('Shared')) && (await B.cmd('list')).undo === 'Shared', [v, await B.links('Shared')]);
  for (const x of [A, B]) { const { problems = [] } = await x.local('problems'); ck(`no problems logged on ${x.name}`, !problems.length, problems); }
} catch (e) { bad++; console.log(stamp(), 'STOPPED', String(e.message).slice(0, 400)); }

// Delete the temporary account, and only believe it once the device list says so.
try {
  await Promise.race([A.sync(`async p=>{await p.permanentlyDeleteSyncAccount();return 1}`), sleep(40000).then(() => { throw new Error('no answer'); })]);
  await sleep(4000);
  const left = await A.sync(`async p=>{try{return (await p.getDeviceList()).length}catch{return 0}}`);
  console.log(stamp(), 'sync account deleted, devices left:', left);
  if (left === 0) writeFileSync(W + '/account-deleted', '');
} catch (e) { console.log(stamp(), 'account deletion failed:', String(e.message).slice(0, 300)); }
await Promise.all([A.quit(), B.quit()]).catch(() => {});
console.log(bad ? `\n${bad} FAILED` : '\nALL PASSED');
process.exit(bad ? 1 : 0);
