// A normal quit and restart while another computer changed the project: its changes arrive right after the start and must
// survive, although the crash backup still holds the old links. Then a crash, where the backup is needed.
import { spawn } from 'node:child_process';
import { start, sleep } from './lib.mjs';
import { evalIn, targets } from './cdp.mjs';
const { BIN, PROFILE, BPID, EXTS } = process.env;
let bad = 0, pid = +BPID, p;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
const stop = () => { try { process.kill(pid); } catch { /* already gone */ } };
for (const e of ['uncaughtException', 'unhandledRejection']) process.on(e, (x) => { console.log('FAIL', x); stop(); process.exit(1); });
process.on('SIGTERM', () => { stop(); process.exit(1); });
let L = await start();
// Drop the helper page, so that start() opens a working one.
const fresh = async () => { for (const t of await targets(L.c)) if (t.url.includes(L.hid)) await L.c.send('Target.closeTarget', { targetId: t.targetId }).catch(() => {}); await new Promise((r) => setTimeout(r, 700)); };
const U = 'http://localhost:8799/';
const links = () => L.h(async () => { const f = (await chrome.bookmarks.search({ title: 'Trip' })).find((b) => !b.url); return f ? (await chrome.bookmarks.getChildren(f.id)).map((b) => b.url.split('8799/')[1]) : null; });
const tabs = () => L.h(async () => { const g = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('Trip')); return g ? (await chrome.tabs.query({ groupId: g.id })).map((t) => (t.url || t.pendingUrl).split('8799/')[1]) : null; });
const again = async () => {
  for (let i = 0; i < 60; i++) { try { process.kill(pid, 0); await sleep(250); } catch { break; } } // until the old one is really gone
  await sleep(500);
  p = spawn('node', [import.meta.dirname + '/launch.mjs', BIN, PROFILE], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, SYNC: '1', LOAD: EXTS.replace(' ', ',') } });
  pid = await new Promise((r) => p.stdout.on('data', (d) => { const x = String(d).match(/READY (\d+)/); if (x) r(+x[1]); }));
};
await L.mk('Work/Trip', 'blue', ['r/1', 'r/2', 'r/3']);
await sleep(9000);
// Which pages have stored words. The names are made with this browser's key: with another key they would all be replaced.
const read = async () => {
  const { targetId } = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true }); await sleep(1500);
  try { return await evalIn(L.c, targetId, `chrome.storage.local.get(null).then((o) => Object.keys(o).filter((k) => k.startsWith('x:')))`); } finally { await L.c.send('Target.closeTarget', { targetId }); }
};
const before = await read();
await fresh();
await L.c.send('Browser.close').catch(() => {});
await sleep(4000);
await again();
const t0 = Date.now();
// The restored helper page may not answer yet, so never wait long for one attempt.
const soon = (x) => Promise.race([x, new Promise((_, no) => setTimeout(() => no(new Error('no answer')), 2500))]);
let ready = 0;
for (let i = 0; i < 20 && !ready; i++) { try { L = await soon(start()); ready = await soon(L.h(() => chrome.bookmarks.search('Trip').then((x) => x.length))); } catch { await soon(fresh()).catch(() => {}); await sleep(100); } }
if (!ready) throw new Error('the browser did not answer after the restart');
await L.h(async (U) => { const f = async (u) => (await chrome.bookmarks.search({ url: U + u }))[0].id; await chrome.bookmarks.update(await f('r/1'), { url: U + 'r/1-newer' }); await chrome.bookmarks.remove(await f('r/2')); }, U);
console.log('   changed', ((Date.now() - t0) / 1000).toFixed(1), 's after the browser was ready');
await sleep(14000);
let v = [await links(), await tabs()];
ck('restarted with old tabs: newer links win over the backup', v.every((x) => JSON.stringify(x) === '["r/1-newer","r/3"]'), v);
v = await read(); ck('the key for the words of pages survives a restart', before.length === 3 && before.some((k) => v.includes(k)), [before, v]);
await L.h(async (U) => { const t = (await chrome.tabs.query({ url: U + 'r/3' }))[0]; await chrome.tabs.update(t.id, { url: U + 'r/3-last' }); }, U);
await sleep(1600);
await fresh();
process.kill(pid, 'SIGKILL');
await sleep(3000);
await again();
await sleep(12000);
L = await start();
v = await links();
ck('after a crash the backup puts back what was not written', v?.includes('r/3-last') && v.includes('r/1-newer'), v);
console.log(bad ? `${bad} FAILED` : 'ALL PASSED');
L.c.close(); stop(); await sleep(1500); process.exit(bad ? 1 : 0);
