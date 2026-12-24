// How long until a newly named group is saved? Awake, then with the worker asleep.
import { start, sleep } from './lib.mjs';
import { evalIn, targets } from './cdp.mjs';
const L = await start();
const N = +(process.env.N || 12);
const one = async (i, k) => {
  const t0 = Date.now();
  await L.mk(`Load/P${i}`, 'red', Array.from({ length: k }, (_, j) => `p${i}/${j}`));
  while (Date.now() - t0 < 30000) {
    const n = await L.h(async (n) => { const f = (await chrome.bookmarks.search({ title: n })).find((b) => !b.url); return f ? (await chrome.bookmarks.getChildren(f.id)).length : 0; }, `P${i}`);
    if (n === k) return Date.now() - t0;
    await sleep(100);
  }
  console.log(`   P${i} (${k} tabs) not saved in 30 s:`, JSON.stringify(await L.h(async () => ({ groups: (await chrome.tabGroups.query({})).slice(-2).map((g) => g.title), tabs: (await chrome.tabs.query({})).slice(-3).map((t) => [t.url, t.pendingUrl, t.status, t.groupId]) }))), 'worker alive:', await L.swAlive());
  const w = (await targets(L.c)).find((t) => t.type === 'service_worker' && t.url.includes(L.tgm));
  if (w) console.log('   problems:', JSON.stringify(await evalIn(L.c, w.targetId, `chrome.storage.local.get('problems')`)));
  return Infinity;
};
const report = (n, a) => { a.sort((x, y) => x - y); const ok = a.at(-1) < 30000; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}: ${a.length} groups, median ${a[a.length >> 1]} ms, slowest ${a.at(-1)} ms`); return ok; };
const awake = []; for (let i = 0; i < N; i++) awake.push(await one(i, 1 + (i % 3)));
let ok = report('new groups are saved', awake);
const asleep = [];
for (let i = 0; i < +(process.env.ASLEEP || 3); i++) { await L.letSleep(); for (let k = 0; k < 20 && (await L.swAlive()); k++) await sleep(3000); asleep.push(await one(100 + i, 2)); }
ok = report('…also when the extension was asleep', asleep) && ok;
console.log(ok ? 'ALL PASSED' : 'FAILED'); L.c.close(); process.exitCode = ok ? 0 : 1;
