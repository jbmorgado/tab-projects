// The browser dies half a second after a page is opened: the next start must still save that page.
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { start, sleep } from './lib.mjs';
const { BPID, BIN, PROFILE, EXTS } = process.env;
let L = await start();
const pages = () => L.h(async () => { const f = (await chrome.bookmarks.search({ title: 'Doomed' })).find((b) => !b.url); return f ? (await chrome.bookmarks.getChildren(f.id)).map((b) => b.url.split('8799/')[1]) : null; });
const m = await L.mk('Work/Doomed', 'blue', ['d/1', 'd/2']);
await sleep(8000); // long enough for the browser to write its bookmarks file
const before = await pages();
await L.h((id) => chrome.tabs.update(id, { url: 'http://localhost:8799/d/final' }).then(() => 1), m.ids[0]);
await sleep(500);
const saved = await pages();
const disk = () => { try { return (readFileSync(PROFILE + '/Default/Bookmarks', 'utf8').match(/8799\/d\/\w+/g) || ['no pages']).join(); } catch (e) { return e.code; } };
const d1 = disk();
process.kill(+BPID, 'SIGKILL');
await sleep(3000);
const p = spawn('node', [import.meta.dirname + '/launch.mjs', BIN, PROFILE, ...EXTS.split(' ')], { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((r) => p.stdout.on('data', (d) => String(d).includes('READY') && r()));
await sleep(8000);
L = await start();
const d2 = disk();
const after = await pages();
const ok = after?.length === 2 && after.includes('d/final') && !saved.includes('d/final');
console.log(ok ? 'PASS a page opened just before a crash is saved at the next start\nALL PASSED' : 'FAIL crash ' + JSON.stringify({ before, saved, d1, d2, after }));
L.c.close(); p.kill(); await sleep(1500); process.exit(ok ? 0 : 1);
