// How soon the real popup shows the list after asking for it, step by step. A test browser without a window gives the
// extension more processor time than a real one does: macOS keeps a process with nothing on screen at its lowest
// priority. So this is measured as is, at that priority, and at that priority while the computer is busy.
import { execSync, spawn } from 'node:child_process';
import { cpus } from 'node:os';
import { start, sleep } from './lib.mjs';
import { evalIn, targets } from './cdp.mjs';
const L = await start();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 8; i++) await L.mk(`${['Work', 'Home'][i % 2]}/P${i}`, 'blue', [`s${i}/a`, `s${i}/b`, `s${i}/c`]);
await sleep(8000);
const find = async (type, part) => (await targets(L.c)).find((t) => t.type === type && t.url.includes(L.tgm + part));
// As many projects as someone has after a while.
await evalIn(L.c, (await find('service_worker', '')).targetId, `(async()=>{const [r]=await chrome.bookmarks.search({title:'Projects'});
  for(const s of await chrome.bookmarks.getChildren(r.id)) for(let i=0;i<15;i++){const f=await chrome.bookmarks.create({parentId:s.id,title:'Stored '+i});for(let k=0;k<6;k++)await chrome.bookmarks.create({parentId:f.id,title:'Page '+k,url:'http://localhost:8799/x'+i+'/'+k})}})()`);
await sleep(2000);
const pids = () => execSync(`ps -A -o pid,pri,args | grep -- '${process.env.PROFILE}' | grep -- --extension-process | grep -v grep | awk '{print $1,$2}'`).toString().trim().split('\n').map((l) => l.split(' '));
const low = () => { for (const [pid] of pids()) execSync(`taskpolicy -b -p ${pid}`); };
const time = async () => {
  const t0 = await evalIn(L.c, (await find('service_worker', '')).targetId, `chrome.windows.getLastFocused().then(w=>{const t=Date.now();chrome.action.openPopup({windowId:w.id});return t})`);
  let p; while (!(p = await find('page', '/popup'))) await wait(20);
  let at; while (!(at = await evalIn(L.c, p.targetId, `document.querySelector('.group') ? Date.now() : 0`).catch(() => 0))) await wait(20);
  await wait(700);
  const v = await evalIn(L.c, p.targetId, `(()=>{const o=performance.timeOrigin,n=performance.getEntriesByType('navigation')[0],p=performance.getEntriesByName('first-contentful-paint')[0],m=(x)=>performance.getEntriesByName(x)[0]?.startTime;
    return{page:o,html:o+n.responseEnd,window:o+n.loadEventEnd,paint:p&&o+p.startTime,list:o+m('list'),ready:o+m('ready')}})()`);
  await evalIn(L.c, p.targetId, 'window.close()').catch(() => {}); await sleep(1000);
  return Object.fromEntries(Object.entries({ ...v, seen: at }).map(([k, x]) => [k, x ? Math.round(x - t0) : NaN]));
};
const report = async (name, n = 10) => {
  const r = []; for (let i = 0; i < n; i++) r.push(await time());
  console.log(name.padEnd(28), Object.keys(r[0]).map((k) => { const a = r.map((x) => x[k]).sort((x, y) => x - y); return `${k} ${a[a.length >> 1]} (${a.at(-1)})`; }).join(' | '), `| priority ${pids().map((x) => x[1])}`);
};
console.log('median (slowest), in ms since asking for it');
await time();
await report('as is');
low(); await report('low priority');
const load = cpus().map(() => spawn(process.execPath, ['-e', 'for(;;);'], { stdio: 'ignore' }));
try { await report('low priority, busy computer'); } finally { for (const l of load) l.kill(); }
L.c.close(); process.exit(0);
