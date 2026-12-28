// The same list as a popup or as a panel at the side. With WINDOW=1 also with the real shortcut.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { start, sleep as pause, quiet as sleep } from './lib.mjs';
import { evalIn, targets } from './cdp.mjs';
const L = await start();
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
await L.mk('Work/A', 'blue', ['a/1', 'a/2']); await L.mk('Home/Shed', 'green', ['shed/1']); await sleep(5000);
const shown = async () => [...new Set((await targets(L.c)).filter((t) => t.url.startsWith(`chrome-extension://${L.tgm}/p`)).map((t) => t.url.split('/').pop()))].sort().join();
const until = async (want) => { let v; for (let i = 0; i < 20; i++) { v = await shown(); if (v === want) break; await sleep(250); } return v; };
const real = !!process.env.WINDOW;
const worker = async (x) => evalIn(L.c, (await targets(L.c)).find((t) => t.type === 'service_worker' && t.url.includes(L.tgm)).targetId, x);
const key = () => (real ? execFileSync(process.env.AX, [process.env.BPID, 'shortcut']) : worker('chrome.action.openPopup()'));
const target = async (name) => (await targets(L.c)).find((t) => t.type === 'page' && t.url.endsWith(name)).targetId;
const click = async (name, what) => { // counts as a click by the user: the browser only opens the panel after one
  const { sessionId } = await L.c.send('Target.attachToTarget', { targetId: await target(name), flatten: true });
  await L.c.send('Runtime.evaluate', { userGesture: true, expression: `document.querySelector(${JSON.stringify(what)}).click()` }, sessionId).catch(() => {});
};
const shot = async (n) => { if (process.env.SHOTS && real) { await sleep(700); const id = execFileSync(process.env.AX, [process.env.BPID, 'window']).toString().trim(); execFileSync('screencapture', ['-x', '-o', '-l', id, `${process.env.SHOTS}/${process.env.BROWSER || 'brave'}-${n}.png`]); } };
await key(); let v = await until('popup.html'); ck('the shortcut opens the popup', v === 'popup.html', v);
// In a real window the panel takes the focus, which closes the popup at once: nothing after that runs.
await sleep(1200); await evalIn(L.c, await target('popup.html'), `chrome.sidePanel.open = () => new Promise(() => {})`);
await click('popup.html', '[data-key="move over"]'); await sleep(800);
v = await worker('Promise.all([chrome.sidePanel.getPanelBehavior(),chrome.storage.local.get("panel")]).then(([b,s])=>[b.openPanelOnActionClick,s.panel])');
ck('the choice for the side is kept, even if the popup goes before the panel is there', v[0] === true && v[1] === true, v);
await worker('Promise.all([chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:false}),chrome.storage.local.set({panel:false})])');
await evalIn(L.c, await target('popup.html'), 'location.reload()').catch(() => {}); await sleep(1500);
await sleep(1200); await shot('popup');
await click('popup.html', '[data-key="move over"]');
v = await until('panel.html'); ck('one click moves it to the side, and the popup goes', v === 'panel.html', v);
await sleep(1200); await shot('panel');
const page = async (x) => evalIn(L.c, await target('panel.html'), x);
await click('panel.html', '[data-key^="close "]'); await sleep(2500);
v = [await shown(), await page(`document.querySelectorAll('.group.open').length`)]; ck('closing a project there leaves the panel, and opens no popup', v[0] === 'panel.html' && v[1] === 1, v);
await L.h(async () => { const [g] = await chrome.tabGroups.query({}); await chrome.tabs.remove((await chrome.tabs.query({ groupId: g.id })).map((t) => t.id)); }); await sleep(2500);
v = await page(`document.querySelectorAll('.group.open').length`); ck('it follows the tab strip while it is open', v === 0, v);
await click('panel.html', '[data-key^="more "]'); await sleep(300); await click('panel.html', '.menu button'); await sleep(2500);
v = [await shown(), await page(`document.querySelectorAll('.group.open').length`)]; ck('“Open and go to it” leaves the panel open too', v[0] === 'panel.html' && v[1] === 1, v);
v = await worker('chrome.sidePanel.getPanelBehavior().then(b=>b.openPanelOnActionClick)'); ck('the icon and the shortcut now stand for the panel', v === true, v);
if (real) {
  await key(); v = await until(''); ck('the shortcut closes the panel', v === '', v);
  await sleep(500); await key(); v = await until('panel.html'); ck('…and opens it again', v === 'panel.html', v);
}
await sleep(1200); await click('panel.html', '[data-key="move over"]');
v = await until('popup.html'); ck('one click makes it a popup again', v === 'popup.html', v);
v = await worker('chrome.sidePanel.getPanelBehavior().then(b=>b.openPanelOnActionClick)'); ck('…and they stand for that from now on', v === false, v);
if (real) {
  await sleep(800); await key(); v = await until(''); ck('the shortcut closes it', v === '', v); await sleep(500); await key(); v = await until('popup.html'); ck('…and the shortcut opens that from now on', v === 'popup.html', v);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
