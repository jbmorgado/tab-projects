// A named tab group mirrors the bookmark folder Other Bookmarks/Projects/<Workspace>/<Project>. The browser's own sync
// carries the bookmarks to other computers, and their changes come back to the open groups from there (see merge.js).
import { COLORS, STYLE_TITLE, UNSORTED, fold, groupTitle, isDrawn, isStyle, keywords, parseGroup, parseTitle, pickOther, pinnedIn, readStyle, styleUrl, withBadges, wordsKey } from './text.js';
import { encryptOld, isRead, keepWords, saveWords } from './words.js';
import { plan } from './merge.js';
import { ARCHIVE, DELETED, TRASH, isSpace, readList } from './list.js';
import { signOf } from './signs.js';
import { draggedPlace, planStrip, ranks } from './strip.js';
import { byTitle, isFolderName, sorted, tidyName } from './tree.js';
import { baseline, checkDeleted, note } from './savedGroups.js';

const ROOT = 'Projects';
const WAIT = 1000; // a save waits for this long a pause in the changes
const LATEST = 5000; // but not longer than this: some pages change their address every second, for as long as they are open
const DAY = 864e5;

const { bookmarks, tabs, tabGroups, storage } = chrome;
const timers = {};
const since = {}; // groupId -> when the first change that isn't saved yet was seen
const live = {}; // groupId -> Promise<Map<tabId, {url,title}>>, for changes made just before a close
const closing = new Set(); // groups this extension is closing itself: already saved, or being deleted
const known = {}; // tabId -> groupId, so the group a tab LEFT is refreshed too

// One change at a time: overlapping bookmark edits are what corrupts other extensions' folders.
let chain = Promise.resolve();
let jobs = 0;
const serial = (job) => {
  jobs++;
  const run = chain.then(job);
  chain = run.catch((e) => console.warn(e)).finally(() => { jobs--; });
  return run;
};

const read = async (area, key) => (await storage[area].get(key))[key] || {};
const links = () => read('session', 'links'); // groupId -> folderId
const saveable = (url) => /^(https?|file|ftp):/.test(url || '');
const subfolders = async (id) => (await bookmarks.getChildren(id)).filter((b) => !b.url);
const pagesOf = async (id) => (await bookmarks.getChildren(id)).filter((b) => b.url && !isStyle(b.url));
const ensureFolder = async (parentId, title) =>
  (await subfolders(parentId)).find((b) => fold(b.title) === fold(title)) || change(bookmarks.create({ parentId, title }));

// Every call into the browser can take a second on a busy machine, so the workspace list is remembered between saves.
let cache = {};
const forget = () => { cache = {}; };
const plain = (url) => saveable(url) && !isStyle(url);
const dirty = new Set(); // folders whose links changed
const touched = new Set(); // the same, since this worker started: sync may deliver changes before the backups are looked at
let catchUpTimer;
/** A bookmark changed: by this extension, by the user, or by sync. The browser doesn't say which, so always compare. */
function noticed(node, ...folders) {
  if (!plain(node?.url)) { forget(); dirty.add('all'); stripSoon(); }
  for (const f of [...folders, node?.id]) { dirty.add(f); touched.add(f); }
  clearTimeout(catchUpTimer);
  catchUpTimer = setTimeout(async () => {
    catchUpTimer = null;
    const which = new Set(dirty);
    dirty.clear();
    for (const [g, f] of Object.entries(await links())) if (which.has('all') || which.has(f)) soon(+g);
  }, 700); // sync delivers changes in bursts
}
bookmarks.onCreated.addListener((_, node) => noticed(node, node.parentId));
bookmarks.onChanged.addListener((id, node) => bookmarks.get(id).then(([b]) => noticed(node, b.parentId), () => {}));
bookmarks.onRemoved.addListener((id, info) => noticed({ ...info.node, id }, info.parentId));
bookmarks.onMoved.addListener((id, m) => bookmarks.get(id).then(([b]) => noticed(b, m.parentId, m.oldParentId), () => {}));
/** Run a folder change, then drop what was remembered: the event may arrive later than the result. */
const change = async (promise) => { const r = await promise; forget(); return r; };

/** Remember a result, but never a failure. */
function remembered(key, load) {
  const box = cache;
  return (box[key] ??= load().catch((e) => { delete box[key]; throw e; }));
}
const root = () => remembered('root', findRoot);
async function findRoot() {
  const top = await bookmarks.getChildren('0');
  const others = await Promise.all(top.filter((n) => n.folderType === 'other').map(async (n) => [n.id, await subfolders(n.id)]));
  const holding = others.filter(([, kids]) => kids.some((b) => b.title === ROOT)).map(([id]) => id);
  return ensureFolder(pickOther(top, holding).id, ROOT);
}
const openGroupOf = (l, folderId) => {
  const e = Object.entries(l).find(([, f]) => f === folderId);
  return e ? +e[0] : null;
};

const archiveRoot = async () => ensureFolder((await root()).id, ARCHIVE);
const deletedRoot = async () => ensureFolder((await root()).id, DELETED);
/** The project folder, its workspace folder, and whether it sits in the archive. */
async function locate(id) {
  const [project] = await bookmarks.get(id);
  const [space] = await bookmarks.get(project.parentId);
  return { project, space, archived: space.parentId === (await archiveRoot()).id };
}

// ---- Workspaces: a folder plus one colour and an optional icon ----

const listSpaces = () => remembered('spaces', readSpaces);
async function readSpaces() {
  const folders = (await subfolders((await root()).id)).filter(isSpace);
  return withBadges(await Promise.all(folders.map(async (f) => {
    const style = (await bookmarks.getChildren(f.id)).find((b) => isStyle(b.url));
    const look = readStyle(style?.url, f.title);
    return { id: f.id, name: f.title, fixed: f.title === UNSORTED, ...look, sign: isDrawn(look.icon) ? signOf(look.icon) : '' };
  })));
}
async function saveStyle(id, style) {
  const [first, ...extra] = (await bookmarks.getChildren(id)).filter((b) => isStyle(b.url));
  const url = styleUrl(style);
  if (!first) await bookmarks.create({ parentId: id, title: STYLE_TITLE, url });
  else if (first.url !== url) await bookmarks.update(first.id, { url });
  for (const b of extra) await bookmarks.remove(b.id);
  forget();
}
/** Up to 0.3 colours and icons were kept in this browser only. */
async function moveOldStyles() {
  const old = await read('local', 'spaces');
  for (const s of await listSpaces()) {
    const m = old[s.id] || Object.values(old).find((x) => x.name === s.name);
    const has = (await bookmarks.getChildren(s.id)).some((b) => isStyle(b.url));
    if (m && !has) await saveStyle(s.id, m);
  }
  await storage.local.remove('spaces');
}

async function ensureSpace(name) {
  const spaces = await listSpaces();
  const found = spaces.find((s) => fold(s.name) === fold(name));
  if (found) return found;
  const f = await ensureFolder((await root()).id, name);
  if (name !== UNSORTED) {
    const used = new Set(spaces.map((s) => s.color));
    await saveStyle(f.id, { color: COLORS.find((c) => !used.has(c)) || 'blue', icon: '' });
  }
  return (await listSpaces()).find((s) => s.id === f.id);
}

async function saveSpace({ id, name, color, icon }) {
  name = name.trim();
  if (!name) throw new Error('Give the workspace a name.');
  if (/[/·]/.test(name) || !isSpace({ title: name })) throw new Error('That name can’t be used. Avoid “/” and “·”.');
  const spaces = await listSpaces();
  if (spaces.some((s) => s.id !== id && fold(s.name) === fold(name))) throw new Error(`“${name}” already exists.`);
  const current = spaces.find((s) => s.id === id);
  if (!current) id = (await change(bookmarks.create({ parentId: (await root()).id, title: name }))).id;
  else if (!current.fixed && current.name !== name) {
    await change(bookmarks.update(id, { title: name }));
    for (const p of await subfolders(id)) await storage.local.remove(BACKUP + p.id);
    // Archived projects follow the new name, so they still restore to this workspace.
    const archived = (await subfolders((await archiveRoot()).id)).find((f) => f.title === current.name);
    if (archived) await bookmarks.update(archived.id, { title: name });
    for (const f of await subfolders((await deletedRoot()).id)) {
      const was = parseTitle(f.title, spaces);
      if (was.space === current.name) await bookmarks.update(f.id, { title: groupTitle({ name }, was.name) });
    }
  }
  await saveStyle(id, { color: COLORS.includes(color) ? color : 'blue', icon: (icon || '').trim() });
  await refreshGroups();
}

/** Projects in a deleted workspace are kept: they move to Unsorted. */
async function removeSpace(id) {
  const space = (await listSpaces()).find((s) => s.id === id);
  if (!space || space.fixed) return;
  const projects = [];
  for (const p of await subfolders(id)) if (!(await isEmptyFolder(p))) projects.push(p);
  if (projects.length) {
    const target = await ensureSpace(UNSORTED);
    for (const p of projects) await moveProject(p, target.id);
  }
  await change(bookmarks.removeTree(id));
  await refreshGroups();
}

/** A folder made by hand (see tree.js), and not a project whose name happens to end that way. */
const isEmptyFolder = async (node) => isFolderName(node.title) && !(await bookmarks.getChildren(node.id)).length;
const folderAt = async (parentId, path) => {
  for (const f of await subfolders(parentId)) if (tidyName(f.title) === tidyName(path) && (await isEmptyFolder(f))) return f;
  return null;
};

async function moveProject(p, parentId, name = p.title) {
  await storage.local.remove(BACKUP + p.id);
  const title = await freeName(parentId, name);
  if (title !== p.title) await bookmarks.update(p.id, { title });
  await bookmarks.move(p.id, { parentId });
}

async function freeName(parentId, name, ignoreId) {
  const used = (await subfolders(parentId)).filter((b) => b.id !== ignoreId).map((b) => b.title);
  let n = name;
  for (let i = 2; used.includes(n); i++) n = `${name} (${i})`;
  return n;
}

/** Make a group's title and colour say what its folder and workspace say. */
async function dress(groupId, folderId) {
  const [[f], g, spaces] = await Promise.all([bookmarks.get(folderId), tabGroups.get(groupId).catch(() => null), listSpaces()]);
  const space = spaces.find((s) => s.id === f.parentId);
  if (g && space) await restyle(g, space, f.title);
}
async function restyle(g, space, name) {
  const title = groupTitle(space, name);
  if (g.title !== title || g.color !== space.color) await tabGroups.update(g.id, { title, color: space.color }).catch(() => {});
}
async function refreshGroups() {
  for (const [g, f] of Object.entries(await links())) await dress(+g, f);
}

// ---- Saving ----

// What an open group and its folder last agreed on, kept across restarts: {title, items: [{b, u, shown, at}]}.
const RECORD = 'b:'; // + folderId
const sameTabs = (rec, list, all) => {
  const known = new Set((rec?.items || []).flatMap((x) => [x.u, x.shown]));
  return list.length > 0 && list[all ? 'every' : 'some']((t) => known.has(t.url));
};

/**
 * Find or create the folder of a named group. A name changed here goes to the folder; one changed on another computer
 * comes back to the group. Returns {id, name, space, rec, pages}, or null when there is nothing to save.
 */
async function linkGroup(g, list) {
  const [spaces, l] = await Promise.all([listSpaces(), links()]);
  const spaceOf = (parentId) => spaces.find((s) => s.id === parentId);
  const find = async (f) => (await bookmarks.get(f).catch(() => []))[0];
  let id = l[g.id];
  let node = id && (await find(id));
  const home = spaceOf(node?.parentId)?.name;
  const parsed = parseGroup(g.title, spaces, home === UNSORTED ? undefined : home);
  if (!parsed.name) return null; // "Work/" is still being typed
  const within = isFolderName(parsed.name) && spaces.find((s) => s.name === parsed.space);
  if (within && (await folderAt(within.id, parsed.name))) return null; // and so is "Work/Trips/", when there is a folder "Trips"
  const taken = Object.entries(l).filter(([k]) => +k !== g.id).map(([, f]) => f);
  let rec = null;
  const adopted = !id;
  if (id) rec = await read('local', RECORD + id);
  else {
    // After a restart: by the title it had, because another computer may have renamed the project since.
    const records = Object.entries(await storage.local.get(null)).filter(([k, r]) => k.startsWith(RECORD) && r.title === g.title);
    const hit = records.find(([k, r]) => !taken.includes(k.slice(RECORD.length)) && sameTabs(r, list));
    if (hit) { id = hit[0].slice(RECORD.length); rec = hit[1]; node = await find(id); }
  }
  if (!rec?.items) rec = null;
  if (node?.url) node = null; // the id was handed to something else

  if (node && !spaceOf(node.parentId)) {
    const [parent] = await bookmarks.get(node.parentId).catch(() => []);
    const deleted = parent?.title === DELETED && parent.parentId === (await root()).id;
    if (deleted || parent?.parentId === (await archiveRoot()).id) { // on another computer
      await reconcile({ id, rec, list, pages: await pagesOf(id), group: null });
      if (deleted) await justDeleted(id);
      await closeGroup(g.id);
      return null;
    }
  }
  if (!node) {
    const space = spaces.find((s) => s.name === parsed.space);
    const twin = space && (await subfolders(space.id)).find((b) => b.title === parsed.name && !taken.includes(b.id));
    if (!twin && rec && sameTabs(rec, list, true)) { // its folder was deleted for good, on another computer or by hand
      await justDeleted(await keepDeleted({ name: parsed.name, space: parsed.space, pages: list }));
      await storage.local.remove([RECORD + id, BACKUP + id]);
      await closeGroup(g.id);
      return null;
    }
    const target = space || (await ensureSpace(parsed.space));
    node = twin || (await bookmarks.create({ parentId: target.id, title: await freeName(target.id, parsed.name) }));
    rec = twin && !id ? await read('local', RECORD + twin.id) : null;
    if (!sameTabs(rec, list)) rec = null; // a new group that happens to have a stored project's name: keep both sets
  } else if (!spaceOf(node.parentId) || (rec && rec.title !== g.title)) { // renamed or moved here, or its folder was misplaced
    const target = spaces.find((s) => s.name === parsed.space) || (await ensureSpace(parsed.space));
    if (node.title !== parsed.name || node.parentId !== target.id) {
      const title = await freeName(target.id, parsed.name, node.id);
      if (node.title !== title) await bookmarks.update(node.id, { title });
      if (node.parentId !== target.id) await bookmarks.move(node.id, { parentId: target.id });
      node = { ...node, title, parentId: target.id };
    }
  }
  if (l[g.id] !== node.id) {
    l[g.id] = node.id;
    await storage.session.set({ links: l });
  }
  const space = (await listSpaces()).find((s) => s.id === node.parentId);
  await restyle(g, space, node.title);
  return { id: node.id, name: node.title, space: space.name, title: groupTitle(space, node.title), rec, adopted, ...(await shownPages(node.id, rec)) };
}

/** The links of a project, without those open as a pinned tab (`hidden`): they get no tab in the group, and stay saved. */
async function shownPages(id, rec) {
  const [all, pins] = await Promise.all([pagesOf(id), tabs.query({ pinned: true })]);
  const isPinned = pinnedIn(pins);
  const hidden = all.filter((b) => isPinned(b.url) && !rec?.items?.some((i) => i.b === b.id)); // one that had a tab here was taken out by pinning it
  return { pages: all.filter((b) => !hidden.includes(b)), hidden };
}

async function toTrash(ids, copies) {
  const trash = await ensureFolder((await root()).id, TRASH);
  for (const id of ids) await bookmarks.move(id, { parentId: trash.id, index: 0 });
  for (const { url, title } of copies) await bookmarks.create({ parentId: trash.id, index: 0, url, title: title || url });
  for (const b of (await bookmarks.getChildren(trash.id)).slice(200)) await bookmarks.remove(b.id);
}

// Pages this extension is opening: {tabId: {to, from, at, settled, seen}}. Where they redirect to is not the user
// browsing on, and neither is a page changing its own address before the user has looked at it.
const nav = () => read('session', 'nav');
const SETTLE = 2000;
const landed = {}; // tabId -> its address when the user switched to it

/** Give each tab the address it stands for. Returns {tabs, busy: true if some page is still arriving}. */
async function settle(list) {
  const n = await nav();
  let arriving = false;
  let edited = false;
  const now = Date.now();
  const tabsNow = list.map((t) => {
    const x = n[t.id];
    if (!x) return t;
    if (t.status === 'unloaded') { // wherever it got to before it was unloaded, it still stands for its link
      if (!x.asleep) { x.asleep = true; x.settled = false; edited = true; }
      return { ...t, url: x.to, shown: t.url };
    }
    if (x.asleep) { delete x.asleep; delete x.seen; x.at = now; x.woke = true; edited = true; }
    if (!x.settled) {
      const there = t.url !== x.from && t.status === 'complete' && !t.pendingUrl;
      if (!there) delete x.seen;
      else if (x.seen?.url !== t.url) x.seen = { url: t.url, at: now };
      edited = true;
      if (now - x.at > 60000 || (there && now - x.seen.at >= SETTLE)) {
        x.settled = true;
        if (x.woke) landed[t.id] = t.url; // it only started loading when the user came: where that led is not their doing either
      } else arriving = true;
    }
    if (!x.settled || !t.active) return { ...t, url: x.to, shown: x.settled ? t.url : undefined };
    // The user is on it now. Anything after the address it had when they arrived is theirs.
    delete n[t.id];
    edited = true;
    const shown = landed[t.id] || t.url;
    return shown === t.url ? { ...t, url: x.to, shown } : t;
  });
  if (edited) await storage.session.set({ nav: n });
  return { tabs: tabsNow, arriving };
}
// The user may browse on before the page has settled. What a page does before anyone touches it is its own doing; the browser
// labels only what is typed in the address bar, so ask the page to tell about the first click or key.
async function watch(tabId) {
  if (!(await nav())[tabId]) return;
  await chrome.scripting.executeScript({
    target: { tabId }, injectImmediately: true,
    func: () => {
      const stop = new AbortController();
      const on = (e) => { if (e.isTrusted) { stop.abort(); chrome.runtime.sendMessage({ cmd: 'touched', url: location.href }); } };
      for (const type of ['pointerdown', 'keydown']) addEventListener(type, on, { capture: true, signal: stop.signal });
    },
  }).catch(() => {}); // pages the browser protects
}
/** Settled by hand: any other address than this one is the user's. */
function userTouched(tabId, url) {
  landed[tabId] = url;
  return serial(async () => {
    const n = await nav();
    if (!n[tabId]) return;
    n[tabId].settled = true;
    delete n[tabId].asleep;
    await storage.session.set({ nav: n });
  });
}
chrome.webNavigation.onCommitted.addListener(({ tabId, frameId, transitionQualifiers }) => {
  if (frameId) return;
  if (!transitionQualifiers.includes('from_address_bar')) return watch(tabId);
  serial(async () => {
    const n = await nav();
    if (!n[tabId]) return;
    delete n[tabId];
    await storage.session.set({ nav: n });
  });
});

/**
 * Opened tabs are unloaded until someone looks at them. The browser can't open one that way, so let it get just far
 * enough to have a title and an icon to show: at once for a page seen before, otherwise when it has loaded.
 */
const fetching = {}; // tabId -> looks at a change of that tab
function unload(tabId) {
  const seen = {};
  const stop = () => { clearTimeout(timer); delete fetching[tabId]; };
  const now = () => { stop(); serial(() => discard(tabId)); };
  let timer = setTimeout(now, 15000); // a page that never finishes
  fetching[tabId] = (c, t) => {
    if (t.active) return stop();
    if (c.url) delete seen.title; // redirected
    if (t.title && !t.url.replace(/\/$/, '').endsWith(t.title)) seen.title = true; // until it has one, the address is given
    if (t.favIconUrl) seen.icon = true;
    if (seen.title && seen.icon) now();
    else if (c.status === 'complete') { clearTimeout(timer); timer = setTimeout(now, 500); } // the icon comes last, if at all
  };
  tabs.get(tabId).then((t) => fetching[tabId]?.({ status: t.status }, t), stop);
}
async function discard(tabId) {
  const t = await tabs.get(tabId).catch(() => null);
  if (!t || t.active || t.audible || t.discarded || !saveable(t.url)) return;
  const d = await tabs.discard(tabId).catch(() => null);
  if (d) { renumber(tabId, d.id); await renumberStored(tabId, d.id); }
}
/** Unloading gives a tab a new id, also when the browser does it to save memory. */
function renumber(from, to) {
  if (from === to) return;
  for (const map of [known, landed]) if (from in map) { map[to] = map[from]; delete map[from]; }
  for (const g of Object.keys(live)) live[g] = live[g].then((m) => new Map([...m].map(([id, t]) => (id === from ? [to, { ...t, id: to }] : [id, t]))));
}
async function renumberStored(from, to) {
  const { pairs = {}, nav: n = {} } = await storage.session.get(['pairs', 'nav']);
  if (!(from in pairs) && !(from in n)) return;
  for (const map of from === to ? [] : [pairs, n]) if (from in map) { map[to] = map[from]; delete map[from]; }
  if (n[to]) Object.assign(n[to], { asleep: true, settled: false }); // see settle
  await storage.session.set({ pairs, nav: n });
}
tabs.onReplaced.addListener((to, from) => { renumber(from, to); serial(() => renumberStored(from, to)); });

async function going(tabId, from, to) {
  const n = await nav();
  n[tabId] = { from, to, at: Date.now() };
  await storage.session.set({ nav: n });
}

// The tab in front counts as being looked at only while someone is there. Otherwise a computer left on overnight would
// still show yesterday's page in the morning. A page with something typed into it, or playing sound (a film or a call
// needs no mouse), is never touched.
const AWAY = 300; // seconds
async function lookedAt(t) {
  if (!t.active) return false;
  if (t.audible || (await chrome.idle.queryState(AWAY)) === 'active') return true;
  try {
    const frames = await chrome.scripting.executeScript({
      target: { tabId: t.id, allFrames: true }, // many editors live in an embedded frame
      func: () => !!document.querySelector('[contenteditable=""],[contenteditable="true"]')
        || [...document.querySelectorAll('input,textarea')].some((e) => (/^(checkbox|radio)$/.test(e.type) ? e.checked !== e.defaultChecked : e.type !== 'hidden' && e.value !== e.defaultValue)),
    });
    return frames.some((f) => f.result);
  } catch { return true; } // can't tell, so leave it alone
}
chrome.idle.setDetectionInterval(AWAY);
chrome.idle.onStateChanged.addListener(async (state) => {
  if (state !== 'active') for (const g of Object.keys(await read('session', 'waiting'))) { delete synced[g]; soon(+g); } // nothing else changed, so ask for a fresh look
});

/** Put what is in a bookmark folder in another order. now, order: the same ids. Only what is out of place moves. */
async function reorder(parentId, now, order) {
  now = [...now];
  for (let i = 0; i < order.length; i++) {
    if (now[i] === order[i]) continue;
    await bookmarks.move(order[i], { parentId, index: i });
    now.splice(now.indexOf(order[i]), 1);
    now.splice(i, 0, order[i]);
  }
}

/** Bring a project's tabs and links together. Without a group (it just closed) only the links are updated. */
async function reconcile({ id, title, rec, list, pages, hidden = [], group, adopted }) {
  const pairs = await read('session', 'pairs');
  const known = list.some((t) => pairs[t.id]);
  const byId = new Map(list.map((t) => [t.id, t]));
  const busy = new Set();
  for (const t of list) if (await lookedAt(t)) busy.add(t.id);
  const p = plan({
    tabs: list.map((t) => ({ id: t.id, url: t.url, title: t.title, busy: busy.has(t.id) })),
    marks: pages, base: rec?.items || null, pairs: known ? pairs : null, now: Date.now(), offline: !navigator.onLine, adopted,
  });
  if (!p.items) return p; // the folder is being emptied by another computer
  const titleOf = (t) => (t.status === 'loading' ? '' : t.title) || t.url;
  const made = {};
  for (const t of p.create) {
    made[t.id] = (await bookmarks.create({ parentId: id, title: titleOf(byId.get(t.id)), url: t.url })).id;
  }
  for (const { b, tab } of p.update) await bookmarks.update(b, { url: tab.url, title: titleOf(byId.get(tab.id)) });
  if (p.trash.length || p.keepCopy.length) await toTrash(p.trash, p.keepCopy);
  const order = p.order.map((k) => (k.startsWith('tab:') ? made[k.slice(4)] : k)).filter((k) => !p.trash.includes(k));
  let now = [...pages.map((b) => b.id).filter((b) => !p.trash.includes(b)), ...Object.values(made)];
  if (hidden.length) { // each stays behind the link it was behind
    now = (await pagesOf(id)).map((b) => b.id);
    now.forEach((b, i) => { if (hidden.some((h) => h.id === b)) order.splice(i ? order.indexOf(now[i - 1]) + 1 : 0, 0, b); });
  }
  await reorder(id, now, order);
  // A title is only filled in once: titles that change by themselves ("(3) Inbox") would travel back and forth forever.
  for (const it of p.items) {
    const t = byId.get(it.tab);
    const m = pages.find((b) => b.id === it.b);
    if (m && m.title === m.url && m.url === it.u && t.status !== 'loading' && t.title && t.title !== m.title) await bookmarks.update(m.id, { title: t.title });
  }
  if (p.update.length || p.trash.length) pruneSoon();

  const items = p.items.map((i) => ({ ...i, b: i.b && pages.some((m) => m.id === i.b) ? i.b : made[i.tab] || i.b }));
  if (group) {
    for (const { tab, url } of p.navigate) {
      await going(tab, byId.get(tab).real, url);
      await tabs.update(tab, { url });
      if (byId.get(tab).discarded) unload(tab);
    }
    if (p.close.length) await tabs.remove(p.close);
    for (const m of p.open) {
      const t = await tabs.create({ url: m.url, active: false, windowId: group.windowId });
      await going(t.id, '', m.url);
      await tabs.group({ groupId: group.id, tabIds: t.id });
      unload(t.id);
      items.push({ tab: t.id, b: m.id, u: m.url });
    }
    if (p.open.length || p.close.length || p.order.length) await arrange(group.id, order, items);
  }
  for (const i of items) {
    if (i.b) pairs[i.tab] = i.b;
    const shown = byId.get(i.tab)?.shown;
    if (shown && shown !== i.u) i.shown = shown;
  }
  items.sort((a, b) => order.indexOf(a.b) - order.indexOf(b.b));
  await storage.session.set({ pairs });
  const next = { title: title || rec?.title, items: items.filter((i) => i.b).map(({ b, u, shown, at, off }) => ({ b, u, shown, at, off })) };
  if (JSON.stringify(next) !== JSON.stringify(rec)) await storage.local.set({ [RECORD + id]: next });
  return p;
}

/** Put a group's tabs in the order of its links. */
async function arrange(groupId, order, items) {
  const place = new Map(items.map((i) => [i.tab, order.indexOf(i.b)]));
  const now = await tabs.query({ groupId });
  // Pages that can't be saved, or are about to close, keep their position; the others are sorted around them.
  const sorted = now.filter((t) => place.get(t.id) >= 0).sort((a, b) => place.get(a.id) - place.get(b.id));
  const want = now.map((t) => (place.get(t.id) >= 0 ? sorted.shift() : t));
  if (want.every((t, i) => t.id === now[i].id)) return;
  for (let i = 0; i < want.length; i++) await tabs.move(want[i].id, { index: now[0].index + i });
  await tabs.group({ groupId, tabIds: want.map((t) => t.id) });
}

const synced = {}; // groupId -> what was last compared, so an unchanged group costs little
const emptied = {}; // groupId -> since when its folder has been empty
async function sync(groupId) {
  if (!(await storage.session.get('started')).started) { startSoon(); return soon(groupId); }
  const [g, all, l, pins] = await Promise.all([tabGroups.get(groupId).catch(() => null), tabs.query({ groupId }), links(), tabs.query({ pinned: true })]);
  if (!g || !g.title.trim()) return; // gone = closed; unnamed = scratch
  const opening = await nav();
  if (all.some((t) => t.pendingUrl && !saveable(t.url) && !opening[t.id])) return soon(groupId); // still opening
  const settled = await settle(all.map((t) => ({ ...t, real: t.url })));
  const list = settled.tabs.filter((t) => saveable(t.url));
  if (settled.arriving) soon(groupId);
  if (!list.length) return;
  const folder = l[g.id];
  const [node, links0, spaces] = await Promise.all([folder && bookmarks.get(folder).catch(() => null), folder && pagesOf(folder).catch(() => null), listSpaces()]);
  const state = () => JSON.stringify([g.title, g.color, spaces, pins.map((t) => t.url), list.map((t) => [t.id, t.url, t.shown, t.title, t.status, t.active])]);
  const marksState = (n, ps) => JSON.stringify([n?.[0]?.title, n?.[0]?.parentId, ps?.map((b) => [b.id, b.url, b.title])]);
  if (node && synced[groupId] === state() + marksState(node, links0)) return;
  const project = await linkGroup(g, list);
  if (!project) return;
  if (!project.pages.length && project.rec) {
    emptied[groupId] ??= Date.now();
    if (Date.now() - emptied[groupId] < 45000) return; // about to be deleted, or not: look again on the next event
    project.rec = null;
  }
  delete emptied[groupId];
  const p = await reconcile({ ...project, list, group: g });
  const waiting = await read('session', 'waiting');
  if (!!waiting[groupId] !== p.waiting) {
    if (p.waiting) waiting[groupId] = 1; else delete waiting[groupId];
    await storage.session.set({ waiting });
  }
  const pages = await pagesOf(project.id);
  synced[groupId] = state() + marksState([{ title: project.name, parentId: node?.[0]?.parentId }], pages);
  live[groupId] = Promise.resolve(new Map(list.filter((t) => !p.close.includes(t.id)).map((t) => [t.id, t])));
  // Not awaited, so they don't hold up the next save.
  backUp(project, pages.map(({ id, url, title }) => ({ b: id, url, title }))).catch(() => {});
  noteSoon();
  indexPages(all.filter((t) => saveable(t.url)));
}

const failures = {};
/** The last few problems, for finding out later what went wrong. */
const problems = [];
function logProblem(text) {
  problems.push(`${new Date().toISOString()} ${text}`);
  storage.local.set({ problems: problems.slice(-20) }).catch(() => {});
}

function soon(groupId) {
  if (groupId == null || groupId < 0) return;
  clearTimeout(timers[groupId]);
  since[groupId] ??= Date.now();
  timers[groupId] = setTimeout(() => {
    delete timers[groupId];
    delete since[groupId];
    serial(() => sync(groupId)).then(() => delete failures[groupId], (e) => {
      logProblem(`save: ${e.message}`);
      failures[groupId] = (failures[groupId] || 0) + 1;
      if (failures[groupId] < 5) soon(groupId); // the browser refuses changes while a tab is being dragged, for example
    });
  }, Math.max(0, Math.min(WAIT, since[groupId] + LATEST - Date.now())));
}
/** Every named group, not only the ones already saved, so a missed new group is caught too. */
const recheckAll = async () => { for (const g of await tabGroups.query({})) if (g.title.trim() && !(g.id in timers)) soon(g.id); };

/** Remember a tab's newest address at once, in case its group closes before the next save, or the browser crashes. */
function remember(t) {
  if (t.groupId < 0) return;
  live[t.groupId] ??= tabs.query({ groupId: t.groupId }).then((ts) => new Map(ts.map((x) => [x.id, x])));
  live[t.groupId] = live[t.groupId].then((m) => m.set(t.id, t));
  live[t.groupId].then(async (m) => {
    const { links: l = {}, pairs = {}, nav: n = {}, waiting = {} } = await storage.session.get(['links', 'pairs', 'nav', 'waiting']);
    const id = l[t.groupId];
    if (!id || n[t.id] || waiting[t.groupId]) return; // not the user's doing, or the links are newer than the tabs
    const { project, space, archived } = await locate(id);
    if (archived) return;
    const { items = [] } = await read('local', RECORD + id);
    const now = [...m.values()].filter((x) => saveable(x.url)).map((x) => {
      const i = items.find((i) => i.b === pairs[x.id]);
      return { b: pairs[x.id], url: i && (n[x.id] || i.shown === x.url) ? i.u : x.url, title: x.title };
    });
    await backUp({ id, name: project.title, space: space.title }, now);
  }).catch(() => {});
}

/**
 * A short-term backup of each changed project, written at once to extension storage. Bookmarks aren't safe straight
 * away: a browser that has just started was measured taking 80 s or more to write them to disk.
 */
const BACKUP = 'p:'; // + folderId -> {space, name, list: [{b, url, title}], at}
async function backUp({ id, name, space }, list) {
  if (!list.length) return;
  const old = await read('local', BACKUP + id);
  if (old.name === name && old.space === space && JSON.stringify(old.list) === JSON.stringify(list)) return;
  if (!(await bookmarks.get(id).catch(() => null))) return; // deleted meanwhile: a backup would bring it back
  await storage.local.set({ [BACKUP + id]: { space, name, list, at: Date.now() } });
}
const backups = async () => Object.entries(await storage.local.get(null)).filter(([k]) => k.startsWith(BACKUP));
async function dropOldBackups() {
  const old = (await backups()).filter(([, b]) => b.at < Date.now() - 3e5).map(([k]) => k);
  if (old.length) await storage.local.remove(old);
}
/**
 * At startup: put back whatever the browser didn't manage to write. Only adds and repairs: links that aren't in the
 * backup may be new ones from another computer. Projects that sync already changed since the start are left alone.
 */
async function restoreBackups() {
  for (const [key, { space, name, list }] of await backups()) {
    if (touched.has(key.slice(BACKUP.length))) continue;
    // Go by name, not id: after a crash the browser may hand a lost folder's id to another one.
    const parent = await ensureSpace(space);
    const folder = await ensureFolder(parent.id, name);
    const have = await pagesOf(folder.id);
    for (const [i, { b, url, title }] of list.entries()) {
      const own = have.find((m) => m.id === b);
      if (own?.url === url || (!own && have.some((m) => m.url === url))) continue;
      if (own) await bookmarks.update(b, { url, title });
      else await bookmarks.create({ parentId: folder.id, index: Math.min(i, (await bookmarks.getChildren(folder.id)).length), url, title });
    }
    await storage.local.remove(key);
  }
}

/** Two computers can create the same folder at the same moment. Both then merge them the same way: into the first. */
async function mergeTwins(parentId, only) {
  const first = {};
  for (const f of await subfolders(parentId)) {
    if (only && f.title !== only) continue;
    const keep = (first[f.title] ??= f);
    if (keep === f) continue;
    const have = new Set((await pagesOf(keep.id)).map((b) => b.url));
    for (const c of await bookmarks.getChildren(f.id)) {
      if (c.url && (have.has(c.url) || (isStyle(c.url) && [...have].some(isStyle)))) await bookmarks.remove(c.id);
      else await bookmarks.move(c.id, { parentId: keep.id });
    }
    const l = await links();
    for (const g of Object.keys(l)) if (l[g] === f.id) l[g] = keep.id;
    await storage.session.set({ links: l });
    await storage.local.remove([RECORD + f.id, BACKUP + f.id]);
    await change(bookmarks.remove(f.id)); // refuses if something arrived in it meanwhile
  }
}
async function tidy() {
  const top = await root();
  await mergeTwins((await archiveRoot()).id);
  await mergeTwins(top.parentId, ROOT);
  await mergeTwins(top.id);
  for (const s of [...(await listSpaces()), ...(await subfolders((await archiveRoot()).id))]) await mergeTwins(s.id);
  // What was remembered about folders that no longer exist, unless an open group still has to react to that.
  const linked = Object.values(await links());
  for (const k of Object.keys(await storage.local.get(null))) {
    const id = k.startsWith(RECORD) && k.slice(RECORD.length);
    if (id && !linked.includes(id) && !(await bookmarks.get(id).catch(() => null))) await storage.local.remove(k);
  }
}

let noteTimer;
function noteSoon() {
  clearTimeout(noteTimer);
  noteTimer = setTimeout(note, 1500);
}

function touch(t) {
  // Closing a grouped tab first reports it as ungrouped. If the worker just woke up, its old group is unknown.
  if (!(t.id in known)) recheckAll();
  else if (known[t.id] !== t.groupId) soon(known[t.id]);
  known[t.id] = t.groupId;
  remember(t);
  soon(t.groupId);
}

tabs.query({}).then((ts) => ts.forEach((t) => (known[t.id] ??= t.groupId)));
tabs.onUpdated.addListener((id, c, t) => {
  fetching[id]?.(c, t);
  if (c.groupId !== undefined) stripSoon();
  if (c.pinned !== undefined || (t.pinned && c.url)) recheckAll(); // its link comes back to, or leaves, an open group
  if (c.url || c.title || c.groupId !== undefined || c.status === 'complete') touch(t);
});
tabs.onActivated.addListener(async ({ tabId }) => {
  noteSoon();
  landed[tabId] = (await tabs.get(tabId).catch(() => null))?.url;
  watch(tabId);
  // The tab that was being looked at may have been waiting to catch up, or a followed page is now the user's.
  const { waiting = {}, nav: n = {} } = await storage.session.get(['waiting', 'nav']);
  Object.keys(waiting).forEach((g) => soon(+g));
  for (const id of Object.keys(n)) tabs.get(+id).then((t) => t.active && soon(t.groupId), () => serial(async () => {
    const now = await nav();
    delete now[id];
    await storage.session.set({ nav: now });
  }));
});
tabs.onMoved.addListener((id) => { stripSoon(); tabs.get(id).then(touch).catch(() => {}); });
tabs.onCreated.addListener(() => stripSoon());
tabs.onAttached.addListener(() => stripSoon());
tabs.onRemoved.addListener((id, info) => {
  const g = known[id];
  delete known[id];
  delete landed[id];
  if (info.isWindowClosing) return;
  if (g >= 0) soon(g);
  else recheckAll(); // it may have been pinned
});
tabGroups.onUpdated.addListener((g) => { soon(g.id); stripSoon(); });
tabGroups.onMoved.addListener((g) => {
  if (!moving.delete(g.id)) draggedGroup = g.id;
  stripSoon();
});

// ---- The tab strip in the order of the plugin (see strip.js) ----

const moving = new Set(); // groups this extension is moving itself
let draggedGroup = null; // moved by the user: the plugin follows, as far as that is possible
let stripTimer;
let stripFailures = 0;
function stripSoon(delay = 400) {
  clearTimeout(stripTimer);
  stripTimer = setTimeout(() => { stripTimer = null; serial(arrangeStrip).then(() => { stripFailures = 0; }, (e) => {
    if (++stripFailures < 60) stripSoon(1000); // refused for as long as the user is dragging a tab
    else { stripFailures = 0; logProblem(`order: ${e.message}`); }
  }); }, delay);
}
async function arrangeStrip() {
  if (!(await storage.session.get('started')).started) return; // it isn't known yet which group is which
  const look = async () => (await list()).projects.filter((p) => !p.archived);
  const [spaces, l, groups, all] = await Promise.all([listSpaces(), links(), tabGroups.query({}), tabs.query({ windowType: 'normal' })]);
  let projects = await look();
  // A group that was only just named or restored isn't linked yet: go by its title.
  const byTitle = new Map(projects.map((p) => [groupTitle(spaces.find((s) => s.id === p.spaceId) || {}, p.name), p.id]));
  const projectOf = Object.fromEntries(groups.map((g) => [g.id, l[g.id] || byTitle.get(g.title)]));
  const windows = Map.groupBy(all, (t) => t.windowId);

  const dragged = groups.find((g) => g.id === draggedGroup);
  draggedGroup = null;
  if (dragged) {
    const strip = [...new Set((windows.get(dragged.windowId) || []).map((t) => projectOf[t.groupId]).filter(Boolean))];
    const m = draggedPlace(projects, projectOf[dragged.id], strip);
    if (m) { await place(m); projects = await look(); }
  }
  const rank = ranks(spaces, projects);
  for (const ts of windows.values()) {
    const { loose, groups: moves } = planStrip(ts, (g) => rank[projectOf[g]] ?? Infinity);
    if (loose.length) await tabs.move(loose, { index: -1 });
    for (const { id, index } of moves) {
      moving.add(id);
      await tabGroups.move(id, { index }).catch((e) => { moving.delete(id); throw e; });
    }
  }
}

// Closing a group in the browser keeps its project; "Delete group" deletes it. The events are the same for both, so the
// browser's saved-group record decides (see savedGroups.js). Whenever that isn't clear, the project is kept and the
// popup offers "Delete instead".
tabGroups.onRemoved.addListener((g) => {
  const before = baseline();
  const unsaved = g.id in timers;
  const last = live[g.id];
  clearTimeout(timers[g.id]);
  delete timers[g.id];
  delete since[g.id];
  delete live[g.id];
  delete synced[g.id];
  if (closing.delete(g.id)) return;
  serial(async () => {
    const l = await links();
    let id = l[g.id];
    const list = unsaved && last ? [...(await last).values()].filter((t) => saveable(t.url)) : [];
    let project;
    if (!id && list.length && g.title.trim()) id = (project = await linkGroup(g, list))?.id; // named and closed within a second
    if (!id) return;
    if (list.length) {
      const { tabs: settled } = await settle(list);
      project ??= { id, rec: await read('local', RECORD + id), pages: await pagesOf(id).catch(() => null) };
      if (project.pages) await reconcile({ ...project, list: settled, group: null });
    }
    const now = await links();
    delete now[g.id];
    await storage.session.set({ links: now, closed: { id, at: Date.now() } });
    return id;
  }).then(async (id) => {
    if (!id || !(await checkDeleted(g.title, await before))) return;
    const ids = last ? [...(await last).keys()] : [];
    const alive = await Promise.all(ids.map((t) => tabs.get(t).catch(() => null)));
    if (alive.some(Boolean)) return; // ungrouped, not deleted
    await serial(async () => {
      if (openGroupOf(await links(), id) == null) await remove({ id });
    });
  }).catch(() => {});
});

// ---- Page keywords ----

async function indexPages(list) {
  for (const t of list) {
    if (!/^https?:/.test(t.url) || t.status !== 'complete' || t.discarded) continue;
    try {
      if (await isRead(t.url, DAY)) continue;
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: t.id },
        func: () => ({ url: location.href, text: (document.body?.innerText || '').slice(0, 200000) }),
      });
      if (wordsKey(result.url) === wordsKey(t.url)) await saveWords(t.url, keywords(result.text));
    } catch { /* pages the browser protects can't be read */ }
  }
}

let pruneTimer;
function pruneSoon() {
  clearTimeout(pruneTimer);
  pruneTimer = setTimeout(() => pruneWords().catch(() => {}), 5000);
}

/** Forget the words of pages that are no longer in a project. */
async function pruneWords() {
  const keep = [];
  for (const s of [...(await listSpaces()), ...(await subfolders((await archiveRoot()).id))]) for (const p of await subfolders(s.id)) for (const b of await pagesOf(p.id)) keep.push(b.url);
  await keepWords(keep);
}

// ---- Commands from the popup ----

const list = async () => readList((await root()).id);

/** With `stay` the browser stays on the tab it is on. Showing another one would close the popup. */
async function open({ id, url, stay }) {
  await restore({ id }); // opening an archived project makes it a normal one again
  const l = await links();
  let g = openGroupOf(l, id);
  let ts = g == null ? [] : await tabs.query({ groupId: g });
  if (ts.length) {
    await tabGroups.update(g, { collapsed: false });
  } else {
    ts = [];
    const { pages, hidden } = await shownPages(id);
    if (!pages.length && hidden.length && !stay) { // all of it is pinned: go there
      const isIt = (t) => pinnedIn([t])((hidden.find((b) => b.url === url) || hidden[0]).url);
      const t = (await tabs.query({ pinned: true })).find(isIt);
      await tabs.update(t.id, { active: true });
      await chrome.windows.update(t.windowId, { focused: true });
      return;
    }
    const pairs = await read('session', 'pairs');
    for (const b of pages) {
      const t = await tabs.create({ url: b.url, active: false });
      await going(t.id, '', b.url);
      pairs[t.id] = b.id;
      ts.push({ ...t, url: b.url });
    }
    if (!ts.length) return;
    g = await tabs.group({ tabIds: ts.map((t) => t.id) });
    l[g] = id;
    await storage.session.set({ links: l, pairs });
    await dress(g, id);
    await arrangeStrip().catch(() => stripSoon());
    const { title } = await tabGroups.get(g);
    await storage.local.set({ [RECORD + id]: { title, items: pages.map((b) => ({ b: b.id, u: b.url })) } });
    const first = stay ? null : (ts.find((t) => t.url === url) || ts[0]).id;
    for (const t of ts) if (t.id !== first) unload(t.id);
  }
  if (stay) return;
  const target = ts.find((t) => t.url === url) || ts[0];
  const { windowId } = await tabs.update(target.id, { active: true });
  await chrome.windows.update(windowId, { focused: true });
}

async function closeGroup(groupId) {
  const l = await links();
  delete l[groupId]; // unlink first, so onRemoved leaves the folder alone
  await storage.session.set({ links: l });
  await storage.session.remove('closed'); // the "just closed" notice is only for groups closed in the browser
  clearTimeout(timers[groupId]);
  delete timers[groupId];
  delete since[groupId];
  const ts = await tabs.query({ groupId });
  if ((await tabs.query({})).length === ts.length) await tabs.create({}); // keep the window alive
  closing.add(groupId);
  await tabs.remove(ts.map((t) => t.id));
}

async function store({ id, stay }) {
  const g = openGroupOf(await links(), id);
  if (g == null) return;
  await sync(g);
  const showing = stay && (await tabs.query({ groupId: g, active: true })).length > 0;
  await closeGroup(g);
  if (showing) reopenPopup();
}
/** Closing the tab that is showing makes the browser show another, and close the popup. Bring it back. */
async function reopenPopup(after = 'POPUP') {
  const there = async (type) => (await chrome.runtime.getContexts({ contextTypes: [type] })).length > 0;
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 20 && (await there(after)); i++) await pause(25);
  // The panel gives the focus back to the page when it goes, which can close a popup that is there already.
  for (let i = 0; i < (after === 'POPUP' ? 1 : 3) && !(await there('POPUP')); i++) {
    await chrome.action.openPopup().catch(() => {}); // older browsers can't
    if (after !== 'POPUP') await pause(400);
  }
}

async function archive({ id }) {
  const { project, space, archived } = await locate(id);
  if (archived) return;
  await store({ id });
  await storage.local.remove(BACKUP + id);
  await moveProject(project, (await ensureFolder((await archiveRoot()).id, space.title)).id);
}

/** Back from the archive, or from the deleted projects. */
async function restore({ id, toArchive }) {
  const { project, space, archived } = await locate(id);
  if (await isDeleted(project)) {
    const was = parseTitle(project.title, await listSpaces());
    const home = toArchive ? await ensureFolder((await archiveRoot()).id, was.space) : await ensureSpace(was.space);
    await moveProject(project, home.id, was.name);
    return;
  }
  if (!archived) return;
  await moveProject(project, (await ensureSpace(space.title)).id);
  if (!(await bookmarks.getChildren(space.id)).length) await change(bookmarks.remove(space.id));
}

// Deleted projects are kept in a folder of their own, so they reach the other computers too: the last 50.
const isDeleted = async (node) => node.parentId === (await deletedRoot()).id;
/** Offer Undo for it, for ten minutes (see list.js). */
const justDeleted = (id, archived = false) => storage.local.set({ lastDeleted: { id, archived, at: Date.now() } });

async function remove({ id }) {
  const { project, space, archived } = await locate(id);
  if (await isDeleted(project)) return;
  const g = openGroupOf(await links(), id);
  if (g != null) { await sync(g); await closeGroup(g); }
  const { id: parentId } = await deletedRoot();
  const [{ title }] = await bookmarks.get(id); // saving may just have renamed it
  await bookmarks.update(id, { title: groupTitle({ name: space.title }, title) });
  await bookmarks.move(id, { parentId, index: 0 });
  await storage.local.remove([BACKUP + id, RECORD + id]);
  await justDeleted(id, archived);
  await dropOldest(parentId);
  await pruneWords();
}
async function dropOldest(parentId) {
  for (const f of (await subfolders(parentId)).slice(50)) await bookmarks.removeTree(f.id);
}
/** Add a project to the deleted ones when only its tabs are left. */
async function keepDeleted({ name, space, pages }) {
  const { id: parentId } = await deletedRoot();
  const f = await bookmarks.create({ parentId, index: 0, title: groupTitle({ name: space }, name) });
  for (const { title, url } of pages) await bookmarks.create({ parentId: f.id, title: title || url, url });
  await dropOldest(parentId);
  return f.id;
}

async function undo() {
  const { lastDeleted: d } = await storage.local.get('lastDeleted');
  await storage.local.remove('lastDeleted');
  const [f] = d ? await bookmarks.get(d.id).catch(() => []) : [];
  if (f && (await isDeleted(f))) await restore({ id: d.id, toArchive: d.archived });
}

/** Delete for good: one deleted project or tab, or without an id all of them. Never anything that wasn't deleted before. */
async function purge({ id }) {
  const top = (await root()).id;
  const bins = (await subfolders(top)).filter((f) => f.title === TRASH || f.title === DELETED).map((f) => f.id);
  const nodes = id ? await bookmarks.get(id) : (await Promise.all(bins.map((b) => bookmarks.getChildren(b)))).flat();
  for (const n of nodes) if (bins.includes(n.parentId)) await (n.url ? bookmarks.remove(n.id) : bookmarks.removeTree(n.id));
}
/** Up to 0.9 the last 10 were kept in this browser only. */
async function moveOldDeleted() {
  const { deleted } = await storage.local.get('deleted');
  for (const d of [...(deleted || [])].reverse()) await keepDeleted(d);
  await storage.local.remove('deleted');
}

/**
 * Rename projects and/or put them somewhere else: in front of the project `before`, or last when that is null. Without
 * `before` they keep their position. A name with a slash shows as a folder.
 */
async function place({ items, spaceId, before }) {
  await storage.session.remove('sorted'); // going back would undo this too
  for (const { id, name } of items) {
    const title = tidyName(name);
    if (!title) throw new Error('Give it a name.');
    const { project, archived } = await locate(id);
    if (archived) return;
    const parentId = spaceId || project.parentId;
    if (await isEmptyFolder(project)) {
      const same = await folderAt(parentId, title);
      if (same && same.id !== id) { await change(bookmarks.remove(id)); continue; } // the two become one
      if (project.title !== `${title}/`) await bookmarks.update(id, { title: `${title}/` });
      await putBefore(id, project.parentId, parentId, before);
      continue;
    }
    await storage.local.remove(BACKUP + id);
    const free = await freeName(parentId, title, id);
    if (free !== project.title) await bookmarks.update(id, { title: free });
    await putBefore(id, project.parentId, parentId, before);
    const g = openGroupOf(await links(), id);
    if (g != null) await dress(g, id);
  }
}
async function putBefore(id, from, parentId, before) {
  if (before === undefined && parentId === from) return;
  const kids = await bookmarks.getChildren(parentId);
  const at = before ? kids.findIndex((b) => b.id === before) : -1;
  await bookmarks.move(id, { parentId, index: at < 0 ? kids.length : at });
}
/** An empty folder in a workspace, or in its folder `path`: as the first one there, where its name was typed. */
async function addFolder({ spaceId, path = '', name }) {
  if (!tidyName(name)) throw new Error('Give the folder a name.');
  if (!(await listSpaces()).some((s) => s.id === spaceId)) throw new Error('That workspace is gone.');
  const full = tidyName(`${path}/${name}`);
  const kids = await bookmarks.getChildren(spaceId);
  const under = (title, at) => fold(`${tidyName(title)}/`).startsWith(fold(`${at}/`));
  if (kids.some((b) => !b.url && under(b.title, full))) throw new Error(`There is already a “${full}” here.`);
  const own = path ? kids.findIndex((b) => !b.url && isFolderName(b.title) && tidyName(b.title) === path) : -1;
  const first = kids.findIndex((b) => !b.url && (!path || under(b.title, path)));
  const index = own >= 0 ? own + 1 : first >= 0 ? first : kids.length;
  await change(bookmarks.create({ parentId: spaceId, index, title: `${full}/` }));
}
async function removeFolder({ id }) {
  const [f] = await bookmarks.get(id);
  if (!(await isEmptyFolder(f))) throw new Error('That is not an empty folder.');
  await change(bookmarks.remove(id));
}
/** Put a workspace in front of the workspace `before`, or last when that is null. */
async function placeSpace({ id, before }) {
  const spaces = await listSpaces();
  if (!spaces.some((s) => s.id === id && !s.fixed)) return;
  const parentId = (await root()).id;
  const kids = await bookmarks.getChildren(parentId);
  const at = before ? kids.findIndex((b) => b.id === before) : -1;
  await change(bookmarks.move(id, { parentId, index: at < 0 ? kids.length : at }));
}
/**
 * Sort one thing by name, one level down: the tabs of the project `id`, and/or the projects and folders directly in `path` of a
 * workspace (or of its folder in the archive). An open group follows the bookmarks, as after a change on another computer.
 */
async function sort({ id, spaceId, path }) {
  const before = {};
  const put = async (parentId, order) => { // what isn't listed, like the workspace's colour, goes first
    const now = (await bookmarks.getChildren(parentId)).map((b) => b.id);
    const next = [...now.filter((b) => !order.includes(b)), ...order];
    if (now.join() === next.join()) return;
    before[parentId] = now;
    await reorder(parentId, now, next);
  };
  if (id) {
    const g = openGroupOf(await links(), id);
    if (g != null) await sync(g); // tabs moved a moment ago would otherwise win from the new order
    await put(id, (await pagesOf(id)).sort(byTitle).map((b) => b.id));
  }
  if (spaceId) await put(spaceId, sorted((await list()).projects.filter((p) => p.spaceId === spaceId), path));
  forget();
  if (Object.keys(before).length) await storage.session.set({ sorted: { at: Date.now(), before } });
}
/** Back to the order before sorting. What was added since goes last, and what is gone stays gone. */
async function unsort() {
  const { sorted: last } = await storage.session.get('sorted');
  await storage.session.remove('sorted');
  for (const [id, order] of Object.entries(last?.before || {})) {
    const g = openGroupOf(await links(), id);
    if (g != null) await sync(g);
    const now = (await bookmarks.getChildren(id).catch(() => [])).map((b) => b.id);
    await reorder(id, now, [...order.filter((b) => now.includes(b)), ...now.filter((b) => !order.includes(b))]);
  }
  forget();
}
const editProject = ({ id, name, spaceId }) => place({ items: [{ id, name }], spaceId });

// Opening the popup also looks for groups that were missed, instead of leaving them to the next minute's check.
const commands = { list: () => { recheckAll(); }, open, store, archive, restore, remove, purge, undo, editProject, place, addFolder, removeFolder, sort, unsort, placeSpace, saveSpace, removeSpace: ({ id }) => removeSpace(id) };
chrome.runtime.onMessage.addListener((m, from, reply) => {
  if (m.cmd === 'dark') { paint(m.dark); return; }
  if (m.cmd === 'touched') { userTouched(from.tab.id, m.url); return; }
  if (m.cmd === 'popup') { reopenPopup('SIDE_PANEL'); return; }
  serial(async () => {
    await commands[m.cmd](m.args || {});
    return list();
  }).then(reply, (e) => reply({ error: e.message }));
  return true;
});

// Group ids change on a browser restart, and links are lost on an update. Nothing is compared until this has run.
let starting;
let reloaded = false; // updated or reloaded while running: the browser itself didn't crash, so its bookmarks are right
function startSoon(delay = 500) {
  starting ??= setTimeout(() => serial(async () => {
    if ((await storage.session.get('started')).started) return;
    await moveOldStyles();
    await moveOldDeleted();
    await encryptOld().catch((e) => logProblem(`words: ${e.message}`));
    if (!reloaded) await restoreBackups();
    await storage.session.set({ started: true });
    draggedGroup = null; // restoring the last session isn't dragging
    await recheckAll();
    stripSoon();
    pruneSoon();
  }).catch((e) => logProblem(`start: ${e.message}`)).finally(() => { starting = null; }), delay);
}
chrome.runtime.onStartup.addListener(() => startSoon());
// "install" with backups present means a crash also lost the browser's note that this extension was installed.
chrome.runtime.onInstalled.addListener(({ reason }) => { reloaded = reason !== 'install'; startSoon(); });

/** What is left to save or to move, or ''. The tests wait for this instead of for a number of seconds. */
globalThis.busy = () => Object.entries({
  jobs, catchUpTimer, stripTimer, starting, saves: Object.keys(timers).length, fetching: Object.keys(fetching).length,
}).filter(([, v]) => v).map(([k]) => k).join();

// Stay awake: starting the extension's process again made the popup open several times slower, and the check below woke
// it every minute anyway. Any browser call counts as activity.
globalThis.awake = setInterval(() => chrome.runtime.getPlatformInfo(), 20000);

// A safety net under the change events: look at every open project once a minute.
chrome.alarms.create('save', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(async () => {
  if (!(await storage.session.get('started')).started) return startSoon();
  recheckAll();
  dropOldBackups();
  serial(tidy).catch((e) => logProblem(`tidy: ${e.message}`));
});

// ---- The icon, and what it opens ----

/** Toolbar icons are drawn in one colour that fits the toolbar, which the browser only does for its own. */
const paint = (dark) => chrome.action.setIcon({ path: Object.fromEntries([16, 32, 48].map((n) => [n, `icons/${dark ? 'dark' : 'light'}-${n}.png`])) }).catch(() => {});
// Only a page can tell which one it is, and when that changes: a hidden one next to this worker, in the same process.
chrome.offscreen.createDocument({ url: 'theme.html', reasons: ['MATCH_MEDIA'], justification: 'Match the icon to a light or dark toolbar.' }).catch(() => {}); // there already

/** The popup, or the panel at the side: whichever was chosen in the popup last. */
storage.local.get('panel').then(({ panel }) => chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: !!panel })).catch(() => {});
