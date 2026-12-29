import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { start, sleep as pause, quiet as sleep } from './lib.mjs';
import { evalIn } from './cdp.mjs';
const L = await start();
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
const short = (u) => u.replace(/.*8799\//, '');
const tree = () => L.h(async () => {
  const f = (await chrome.bookmarks.getChildren('2')).find((b) => b.title === 'Projects'); const o = {};
  for (const a of (await chrome.bookmarks.getSubTree(f.id))[0].children) { if (a.title === '_Deleted') continue; const add = (pre, a) => { o[pre + a.title] = null; for (const p of a.children) if (!p.url) o[pre + a.title + '/' + p.title] = p.children.map((b) => b.url.replace(/.*8799\//, '')); }; if (a.title === '_Archive') a.children.forEach((x) => add('_Archive/', x)); else add('', a); }
  return o;
});
const groups = () => L.h(async () => Object.fromEntries((await chrome.tabGroups.query({})).map((g) => [g.title, g.color])));
let pop = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true });
await sleep(2000);
const page = (expr) => evalIn(L.c, pop.targetId, expr);
const reload = async () => { await page('location.reload()').catch(() => {}); for (let i = 0; i < 20; i++) { await sleep(500); if (await page(`performance.getEntriesByName('ready').length>0`).catch(() => 0)) break; } await sleep(500); };
const cmd = (cmd, args) => page(`chrome.runtime.sendMessage(${JSON.stringify({ cmd, args })})`);
const project = async (n) => (await cmd('list')).projects.find((p) => p.name === n);
const space = async (n) => (await cmd('list')).spaces.find((s) => s.name === n);
// Clicks and typing go through the real popup page.
const click = async (label, within = 'body') => {
  const r = await page(`(()=>{const L=${JSON.stringify(label)};for(const w of document.querySelectorAll(${JSON.stringify(within)}))for(const b of w.querySelectorAll('button'))if([b.textContent,b.ariaLabel,b.title].includes(L)){b.click();return true}return false})()`);
  if (!r) console.log('   (no button', label, 'in', within + ')'); await sleep(900); return r;
};
const more = async (name, item) => { await click(`More for ${name}`); await click(item, '.menu'); };
const go = (name) => click(name, 'nav');
const type = async (sel, v) => { await page(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(v)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`); await sleep(400); };
const text = () => page('document.body.innerText');
const ax = (...a) => { try { return execFileSync(process.env.AX, [process.env.BPID, ...a], { timeout: 8000 }).toString(); } catch (e) { return String(e.stdout || e); } };
// Presses the browser's own menu item. The accessibility tree is sometimes slow to appear, so try until the group is gone.
// Without a window there is no such menu: the group is ended another way, and the checks about the menu say SKIP.
const menu = !!process.env.WINDOW;
const ckMenu = (n, ...a) => (menu ? ck(n, ...a) : console.log('SKIP', n, '(needs WINDOW=1)'));
const native = async (group, item) => {
  if (!menu) {
    if (item === 'Delete group') return cmd('remove', { id: (await project(group.replace(/^\S+ /, ''))).id });
    return L.h(async (title) => { const g = (await chrome.tabGroups.query({ title }))[0]; await chrome.tabs.remove((await chrome.tabs.query({ groupId: g.id })).map((t) => t.id)); }, group);
  }
  for (let i = 0; i < 15 && !ax('dump', `group ${group} - `).includes('AXTabGroup'); i++) await sleep(2000);
  for (let i = 0; i < 6 && group in (await groups()); i++) {
    ax('act', `group ${group} - `, process.env.TABS === 'vertical' ? 'rightclick' : 'AXShowMenu', 'AXTabGroup'); await sleep(1500);
    ax('act', item, 'AXPress', 'AXButton'); await sleep(1500);
    if (item === 'Delete group') { ax('act', 'Delete Group', 'AXPress', 'AXButton'); await sleep(1000); }
  }
};


// "Allow access to file URLs" is on, as the setup asks. Turning it on reloads the extension.
const fold = 'file://' + encodeURI(process.env.PROFILE) + '/';
{ const m = await L.c.send('Target.createTarget', { url: 'chrome://extensions', background: true }); await sleep(2500);
  await evalIn(L.c, m.targetId, `chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode:true}).then(()=>chrome.developerPrivate.updateExtensionConfiguration({extensionId:'${L.tgm}',fileAccess:true}))`); await sleep(2500);
  await L.c.send('Target.closeTarget', { targetId: m.targetId }); }
if (!(await page('1').catch(() => 0))) { const r = await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true }); pop.targetId = r.targetId; await sleep(2000); }
await page(`chrome.storage.local.set({browserFolders:[${JSON.stringify(fold)}]}).then(()=>chrome.storage.session.remove('searched'))`);

let A = await L.mk('Work/Apollo', 'red', ['apollo/a', 'apollo/b']); await sleep(3500);
await L.mk('Work/Borealis', 'yellow', ['bor/a']);
let g; const until = async (title) => { for (let i = 0; i < 20; i++) { await sleep(500); g = await groups(); if (g[title]) return; } }; // a busy machine can take a few seconds
await until('Work · Borealis'); ck('all projects of a workspace share its colour', g['Work · Apollo'] && g['Work · Apollo'] === g['Work · Borealis'], g);
await reload(); ck('open projects are listed with their tab count', /Work[\s\S]*Apollo\s+2\s[\s\S]*Borealis\s+1/.test(await text()), await text());
await click('Show tabs of Apollo'); ck('a group unfolds to show its tabs', /apollo – a[\s\S]*apollo – b/.test(await text()), await text());

await go('Work'); await click('Edit Work'); await click('Emoji'); await click('🔬'); await click('purple'); await click('Save'); await sleep(800);
g = await groups(); ck('editing colour and emoji restyles the open groups', g['🔬 Apollo'] === 'purple' && g['🔬 Borealis'] === 'purple', g);
await L.h((g) => chrome.tabGroups.update(g, { color: 'green' }).then(() => 1), A.g); await sleep(2500);
g = await groups(); ck('a recoloured group returns to the workspace colour', g['🔬 Apollo'] === 'purple', g);
await L.h((g) => chrome.tabGroups.update(g, { title: 'trips/Apollo' }).then(() => 1), A.g); await sleep(3000);
g = [await groups(), await tree()]; ck('a new name typed over it, icon and all, stays in the workspace', '🔬 trips/Apollo' in g[0] && !!g[1]['Work/trips/Apollo'], g);
await L.h((g) => chrome.tabGroups.update(g, { title: '🔬 Apollo' }).then(() => 1), A.g); await sleep(3000);
await click('Edit Work'); await click('Icons'); await click('rocket'); await click('Save');
g = await groups(); ck('a drawn icon shows in the plugin, and as an emoji in group titles', Object.keys(g).some((k) => /^\p{Extended_Pictographic}\ufe0f? Apollo$/u.test(k)) && (await page(`!!document.querySelector('nav [title=Work] svg')`)), g);
await click('Edit Work'); await type('.editor input', 'Job'); await click('Save'); await sleep(2500);
let t = await tree(); g = await groups(); ck('renaming a workspace keeps its projects', !!t['Job/Apollo'] && !('Work' in t) && !!g['🚀 Apollo'], [t, g]);

await click('New workspace', 'nav'); await type('.editor input', 'job'); await click('Create');
ck('a duplicate workspace name is refused with a message', /already exists/.test(await text()), await text());
await type('.editor input', 'AI'); await click('Emoji'); await click('🤖'); await click('cyan'); await click('Create'); await go('AI');
ck('a new, empty workspace explains how to fill it', 'AI' in (await tree()) && /Name a tab group “AI\/Something”/.test(await text()), await text());
await L.mk('ai/Tests', 'red', ['ai/x', 'ai/y']);
await until('🤖 Tests');
ck('typing the workspace in lower case still finds it', g['🤖 Tests'] === 'cyan', g);

// Every way to end a group in the browser itself.
await sleep(3000);
ck('it found its own profile folder', (await page(`chrome.storage.local.get('profileDir').then(x=>x.profileDir)`)) === fold + 'Default/', await page(`chrome.storage.local.get(['profileDir','browserFolders'])`));
await native('🚀 Apollo', 'Close group'); await sleep(3500); t = await tree(); g = await groups();
ckMenu('“Close group” closes and keeps the project', !g['🚀 Apollo'] && t['Job/Apollo']?.length === 2, [g, t]);
await reload(); await go('Job'); ck('…and the popup says so', /Closed “Apollo”/.test(await text()), await text());
await cmd('open', { id: (await project('Apollo')).id }); await sleep(3000); g = await groups();
ck('reopening restores title and colour', g['🚀 Apollo'] === 'purple', g);
await native('🤖 Tests', 'Delete group'); await sleep(4000); g = await groups(); t = await tree();
ckMenu('“Delete group” deletes the project', !g['🤖 Tests'] && !('AI/Tests' in t), [g, t]);
await reload(); ckMenu('…and the popup offers Undo', /Deleted “Tests”/.test(await text()), await text());
const make = async (n, k) => { const m = await L.mk('Job/' + n, 'red', Array.from({ length: k }, (_, i) => `${n}/${i}`)); await sleep(5500); return m; };
const endOne = async (n, k, how, keep) => { const m = await make(n, k); await how(m); await sleep(4000); t = await tree(); ck(`${keep ? 'kept' : 'deleted'}: ${n}`, !!t['Job/' + n] === keep && !(await groups())['🚀 ' + n], t); };
await endOne('its only tab closed', 1, (m) => L.h((i) => chrome.tabs.remove(i).then(() => 1), m.ids[0]), true);
await endOne('tabs closed one by one', 3, async (m) => { for (const i of m.ids) { await L.h((i) => chrome.tabs.remove(i).then(() => 1), i); await sleep(300); } }, true);
await endOne('all tabs closed together', 3, (m) => L.h((i) => chrome.tabs.remove(i).then(() => 1), m.ids), true);
await endOne('tabs ungrouped', 2, (m) => L.h((i) => chrome.tabs.ungroup(i).then(() => 1), m.ids), true);
if (menu) await endOne('lone tab', 1, async () => { await native('🚀 lone tab', 'Delete group'); }, false); else ckMenu('deleted: lone tab');
await page(`chrome.runtime.sendMessage({cmd:'list'}).then(async d=>{for(const p of d.projects)if(/closed|ungrouped/.test(p.name))await chrome.runtime.sendMessage({cmd:'remove',args:{id:p.id}})})`);

// Browse on, then close before the 1 s save.
await L.h(async () => { const x = (await chrome.tabGroups.query({})).find((g) => g.title.endsWith('Apollo')); const ts = await chrome.tabs.query({ groupId: x.id }); await chrome.tabs.update(ts[0].id, { url: 'http://localhost:8799/apollo/last-second' }); await new Promise((r) => setTimeout(r, 350)); await chrome.tabs.remove(ts.map((t) => t.id)); });
await sleep(2500); t = await tree(); ck('a page opened just before closing is saved', t['Job/Apollo']?.includes('apollo/last-second') && t['Job/Apollo'].length === 2, t);
await L.h(async () => { const ids = []; for (const p of ['q/1', 'q/2']) ids.push((await chrome.tabs.create({ url: 'http://localhost:8799/' + p, active: false })).id); await new Promise((r) => setTimeout(r, 800)); const g = await chrome.tabs.group({ tabIds: ids }); await chrome.tabGroups.update(g, { title: 'Job/Quick' }); await new Promise((r) => setTimeout(r, 200)); await chrome.tabs.remove(ids); });
await sleep(2500); t = await tree(); ck('a group named and closed within a second is saved', t['Job/Quick']?.length === 2, t);

await reload(); await go('Job'); await more('Borealis', 'Delete'); await sleep(1500); t = await tree(); g = await groups();
ck('Delete in the popup closes the group and takes it out of the workspace', !('Job/Borealis' in t) && !g['🚀 Borealis'] && !JSON.stringify(t).includes('bor/a'), [t, g]);
await click('Undo'); await sleep(800); t = await tree(); ck('Undo brings it back', t['Job/Borealis']?.length === 1, t);
await click('More for Borealis'); await click('Rename or move', '.menu'); await type('.menu input', 'Aurora'); await click('Save', '.menu'); t = await tree();
ck('a closed project can be renamed', !!t['Job/Aurora'] && !t['Job/Borealis'], t);
await cmd('editProject', { id: (await project('Aurora')).id, name: 'Borealis', spaceId: (await space('AI')).id }); t = await tree(); ck('…and moved to another workspace', !!t['AI/Borealis'], t);
await cmd('editProject', { id: (await project('Borealis')).id, name: 'Borealis', spaceId: (await space('Job')).id });

await cmd('open', { id: (await project('Quick')).id, url: 'http://localhost:8799/q/2' }); await sleep(2500);
ck('clicking a tab in the list opens the group at that tab', (await L.h(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]?.url || (await chrome.tabs.query({ active: true }))[0].url)).endsWith('q/2'));
await reload(); await go('Job'); await more('Quick', 'Archive'); await sleep(1500); t = await tree(); g = await groups();
ck('Archive closes an open project and moves it out', t['_Archive/Job/Quick']?.length === 2 && !('Job/Quick' in t) && !g['🚀 Quick'], [t, g]);
ck('archived projects are not in the workspace', !/Quick/.test(await text()), await text());
await type('.find input', 'quick'); ck('a search only mentions that the archive has matches', /1 more in the archive/.test(await text()), await text());
await click('1 more in the archive'); ck('…and leads there', /Quick/.test(await text()) && !/more in the archive/.test(await text()), await text()); await type('.find input', '');
await more('Quick', 'Restore'); t = await tree(); ck('Restore puts it back in its workspace', t['Job/Quick']?.length === 2, t);
await go('Job'); await more('Quick', 'Archive'); await cmd('open', { id: (await project('Quick')).id }); await sleep(3000); t = await tree(); g = await groups();
ck('opening an archived project restores it', t['Job/Quick']?.length === 2 && g['🚀 Quick'] === 'purple', [t, g]);
await reload(); await go('Job'); await click('Edit Job'); await click('Delete, move 3 to Unsorted'); await sleep(1000); t = await tree();
ck('deleting a workspace moves its projects to Unsorted', !('Job' in t) && t['Unsorted/Apollo'] && t['Unsorted/Borealis'] && t['Unsorted/Quick'], t);

// Page text: a word that appears only in the body of the page.
await L.mk('AI/Reading', 'red', ['words/zeppelin', 'words/other']); await sleep(4500);
const kept = () => page(`chrome.storage.local.get(null).then(o=>Object.entries(o).filter(([k])=>/^[wx]:/.test(k)))`);
const words = await kept(); ck('the words of pages are stored encrypted', words.length >= 2 && words.every(([k]) => k.startsWith('x:')) && !/zeppelin|reading|made-up|localhost/i.test(JSON.stringify(words)), words);
await reload(); await type('.find input', 'reading made-up'); ck('search finds words inside a page', /In the text of/.test(await text()) && /Reading/.test(await text()), [await text(), words]);
// Words as they were stored up to 0.13 are encrypted at the start.
await page(`chrome.storage.local.get(null).then(o=>chrome.storage.local.remove(Object.keys(o).filter(k=>k.startsWith('x:')))).then(()=>chrome.storage.local.set({'w:http://localhost:8799/words/other':{at:Date.now(),words:'oldfashioned '.repeat(30)}})).then(()=>chrome.storage.session.remove('started')).then(()=>chrome.runtime.sendMessage({cmd:'list'}))`);
let o; for (let i = 0; i < 160; i++) { await sleep(500); o = await kept(); if (o.length && !o.some(([k]) => k.startsWith('w:'))) break; }
const box = `${process.env.PROFILE}/Default/Local Extension Settings/${L.tgm}`; const files = readdirSync(box).map((f) => readFileSync(`${box}/${f}`, 'latin1')).join('');
ck('…and nothing of them is left in the files, but all else is', !/oldfashioned|w:http/.test(files) && files.includes('x:') && await page(`chrome.storage.local.get(null).then((o) => !!o.browserFolders && Object.keys(o).some((k) => k.startsWith('b:')))`), files.length);
await reload(); await type('.find input', 'oldfashioned'); ck('words from an older version are encrypted, and still found', !/oldfashioned|localhost/.test(JSON.stringify(o)) && o.length > 0 && /Reading/.test(await text()), [o, await text()]);
const id = (await project('Reading')).id; await cmd('remove', { id }); await sleep(500);
const mine = o.find(([, v]) => v.long)?.[0]; const left = await kept(); ck('deleting a project forgets its page words', mine && !left.some(([k]) => k === mine), [mine, left]);
await L.c.send('Target.closeTarget', { targetId: pop.targetId });
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exitCode = bad ? 1 : 0;
