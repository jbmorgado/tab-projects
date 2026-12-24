// How soon the real popup shows the list, from asking for it to the window and to the list: at rest, and while groups are being saved.
import { start, sleep } from './lib.mjs';
import { evalIn, targets } from './cdp.mjs';
const L = await start();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 8; i++) await L.mk(`${['Work', 'Home'][i % 2]}/P${i}`, 'blue', [`s${i}/a`, `s${i}/b`, `s${i}/c`]);
await sleep(8000);
const find = async (type, part) => (await targets(L.c)).find((t) => t.type === type && t.url.includes(L.tgm + part));
const time = async (busy) => {
  if (busy) await L.h(async () => { for (const g of await chrome.tabGroups.query({})) { const [t] = await chrome.tabs.query({ groupId: g.id }); await chrome.tabs.update(t.id, { url: `http://localhost:8799/n${Math.random()}` }); } await new Promise((r) => setTimeout(r, 1000)); });
  const t0 = await evalIn(L.c, (await find('service_worker', '')).targetId, `chrome.windows.getLastFocused().then(w=>{const t=Date.now();chrome.action.openPopup({windowId:w.id});return t})`);
  let p; while (!(p = await find('page', '/popup'))) await wait(20);
  let at; while (!(at = await evalIn(L.c, p.targetId, `document.querySelector('.group') ? Date.now() : 0`).catch(() => 0))) await wait(10);
  const shown = await evalIn(L.c, p.targetId, `(n=>performance.timeOrigin+n.loadEventEnd)(performance.getEntriesByType('navigation')[0])`).catch(() => 0);
  await evalIn(L.c, p.targetId, 'window.close()').catch(() => {}); await sleep(1500);
  return [Math.round(shown - t0), Math.round(at - t0)];
};
await time(false);
const line = (a) => { a.sort((x, y) => x - y); return `median ${a[a.length >> 1]}, slowest ${a.at(-1)}`; };
for (const busy of [false, true]) { const r = []; for (let i = 0; i < 12; i++) r.push(await time(busy)); console.log(busy ? 'while saving' : 'at rest     ', '| window can appear:', line(r.map((x) => x[0])), '| list there:', line(r.map((x) => x[1])), 'ms'); }
L.c.close(); process.exit(0);
