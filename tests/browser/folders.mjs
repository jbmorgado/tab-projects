// Folders made by hand: with the button, in the real page, and what happens to them afterwards.
import { start, sleep as pause, quiet as sleep } from './lib.mjs';
import { evalIn, targets } from './cdp.mjs';
const L = await start();
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
await L.mk('AI/Tests', 'pink', ['t/1', 't/2']); await sleep(4000); await L.mk('Home/Shed', 'green', ['s/1']); await sleep(6000);
const { targetId } = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true }); await sleep(2500);
const page = (x) => evalIn(L.c, targetId, x);
const { sessionId } = await L.c.send('Target.attachToTarget', { targetId, flatten: true });
/** {workspace: [project folders]} in the bookmarks. */
const marks = () => L.h(async () => {
  const [top] = (await chrome.bookmarks.search({ title: 'Projects' })).filter((b) => !b.url);
  const [t] = await chrome.bookmarks.getSubTree(top.id);
  return Object.fromEntries(t.children.filter((s) => !s.title.startsWith('_')).map((s) => [s.title, s.children.filter((p) => !p.url).map((p) => p.title)]));
});
const rows = () => page(`[...document.querySelectorAll('main .row')].map(e=>e.dataset.path).join()`);
const click = async (sel) => { await page(`document.querySelector(${JSON.stringify(sel)}).click()`); await pause(250); };
const type = (text) => page(`(()=>{const i=document.querySelector('.menu input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(text)});i.dispatchEvent(new Event('input',{bubbles:true}));i.form.requestSubmit()})()`);
const drag = async (from, to, at = 0.5) => {
  const spot = (path, y) => page(`(()=>{const r=document.querySelector('main .row[data-path=${JSON.stringify(path)}] .head').getBoundingClientRect();return[r.x+40,r.y+r.height*${y}]})()`);
  const m = (type, [x, y], buttons = 1) => L.c.send('Input.dispatchMouseEvent', { type, x, y, buttons, button: 'left', clickCount: 1 }, sessionId);
  const a = await spot(from, 0.5);
  await m('mouseMoved', a, 0); await m('mousePressed', a); await m('mouseMoved', [a[0] + 4, a[1] + 8]); await pause(200);
  for (let i = 0; i < 3; i++) { await m('mouseMoved', await spot(to, at).catch(() => a)); await pause(200); }
  const b = await spot(to, at).catch(() => a); await m('mouseReleased', b, 0); await sleep(2500);
};
let v = await marks();
ck('to begin with there is no folder', v.AI.join() === 'Tests', v);
await click('[aria-label="New folder in AI"]'); await type('projects'); await sleep(2000);
v = [await marks(), await rows()]; ck('the button in a workspace makes an empty folder, on top', v[0].AI.join() === 'projects/,Tests' && v[1] === 'projects,Tests,Shed', v);
v = await page(`[...document.querySelectorAll('.head.space')].map(e=>e.querySelector('.n').textContent).join()`); ck('it does not count as a project', v === '1,1', v);
v = await page(`(()=>{const f=document.querySelector('.head.folder .fold'),p=f.appendChild(document.createElement('i'));p.style.color='light-dark(var(--hue), color-mix(in srgb, var(--hue) 60%, #fff))';const c=[f.querySelectorAll('svg')[1],p,f.querySelector('svg')].map(e=>getComputedStyle(e).color);p.remove();return c})()`);
ck('its icon has the colour of the workspace', v[0] === v[1] && v[0] !== v[2], v);
await click('[aria-label="New folder in AI"]'); await type('Projects'); await pause(1200);
v = [await marks(), await page(`document.querySelector('.error')?.textContent`)]; ck('the same name again is refused, and says so', v[0].AI.length === 2 && /already/.test(v[1]), v);
await page(`document.querySelector('.menu input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`); await pause(300);
v = await page(`document.querySelectorAll('.menu').length`); ck('Escape puts the name field away', v === 0, v);

await drag('Tests', 'projects');
v = [await marks(), Object.keys(await L.groups()).map((k) => k.split('|')[0])]; ck('a project can be dragged into it, and its tab group follows', v[0].AI.join() === 'projects/,projects/Tests' && v[1].some((t) => t.endsWith('AI · projects/Tests')), v);
v = await page(`document.querySelectorAll('[aria-label="Delete folder projects"]').length`); ck('a folder with something in it has no delete button', v === 0, v);
await L.mk('AI/projects/New one', 'pink', ['n/1']); await sleep(4000);
v = [await marks(), await rows()]; ck('a tab group named into it arrives there', v[0].AI.includes('projects/New one') && v[1].includes('projects/New one'), v);

await click('[aria-label="New folder in projects"]'); await type('old'); await sleep(2000);
v = await rows(); ck('a folder can be made inside a folder', v === 'projects,projects/old,projects/Tests,projects/New one,Shed', v);
await click('[aria-label="Rename folder projects"]'); await type('work'); await sleep(3000);
v = [await marks(), Object.keys(await L.groups()).map((k) => k.split('|')[0])];
ck('renaming takes everything along, empty folders too', v[0].AI.slice().sort().join() === 'work/,work/New one,work/Tests,work/old/' && v[1].filter((t) => t.includes('AI · work/')).length === 2, v);
await click('[aria-label="Delete folder work/old"]'); await sleep(2000);
v = await marks(); ck('an empty folder can be deleted', v.AI.slice().sort().join() === 'work/,work/New one,work/Tests', v);

// Half a name: someone typing "AI/work/…" in the tab strip must not turn the folder into a project.
const half = await L.h(async () => { const t = await chrome.tabs.create({ url: 'http://localhost:8799/h/1', active: false }); const g = await chrome.tabs.group({ tabIds: [t.id] }); await chrome.tabGroups.update(g, { title: 'AI/work/' }); return g; });
await sleep(4000);
v = [await marks(), await L.h(async (g) => (await chrome.tabGroups.get(g)).title, half)]; ck('a name that stops at the folder waits', v[0].AI.length === 3 && v[1] === 'AI/work/', v);
await L.h(async (g) => { await chrome.tabGroups.update(g, { title: 'AI/work/Late' }); }, half); await sleep(4000);
v = await marks(); ck('…and is saved in the folder once it is finished', v.AI.includes('work/Late') && v.AI.includes('work/'), v);

// The last ones leave: the folder stays. Into a workspace that has one of that name: they become one.
const send = (cmd, args) => page(`chrome.runtime.sendMessage(${JSON.stringify({ cmd, args })})`);
let d = await send('list', {});
const homeId = d.spaces.find((s) => s.name === 'Home').id;
for (const p of d.projects.filter((p) => p.space === 'AI' && !p.folder)) await send('archive', { id: p.id });
await sleep(2500); v = [await marks(), await rows()]; ck('it stays when the last project is archived', v[0].AI.join() === 'work/' && v[1].startsWith('work,') , v);
v = await send('addFolder', { spaceId: homeId, name: 'work' }); ck('another workspace can have the same folder', !v.error, v);
d = await send('list', {}); const f = d.projects.find((p) => p.folder && p.space === 'AI');
await send('place', { spaceId: homeId, before: null, items: [{ id: f.id, name: 'work/' }] }); await sleep(1500);
v = await marks(); ck('moved to where there is one already, they become one', v.AI.length === 0 && v.Home.filter((n) => n.startsWith('work')).join() === 'work/', v);
v = await send('removeFolder', { id: d.projects.find((p) => p.name === 'Shed').id }); ck('a project is never removed as a folder', !!v.error && (await marks()).Home.includes('Shed'), v);
await send('removeSpace', { id: homeId }); await sleep(2000);
v = await marks(); ck('deleting a workspace keeps its projects and drops empty folders', !v.Home && v.Unsorted.join() === 'Shed', v);
ck('no problems were logged', !(await page(`chrome.storage.local.get('problems').then(r=>r.problems?.length)`)), await page(`chrome.storage.local.get('problems')`));
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
