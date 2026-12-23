// A named tab group mirrors the bookmark folder Other Bookmarks/Projects/<Workspace>/<Project>.
import { COLORS, UNSORTED, fold, groupTitle, keywords, parseTitle, pickOther, wordsKey } from './text.js';
import { allowed, checkDeleted, note } from './savedGroups.js';

const ROOT = 'Projects';
const TRASH = '_Removed';
const ARCHIVE = '_Archive'; // holds <Workspace>/<Project>, like the root
const WAIT = 1000;
const DAY = 864e5;

const { bookmarks, tabs, tabGroups, storage } = chrome;
const timers = {};
const live = {}; // groupId -> Promise<Map<tabId, {url,title}>>, for changes made just before a close
const closing = new Set(); // groups this extension is closing itself: already saved, or being deleted
const known = {}; // tabId -> groupId, so the group a tab LEFT is refreshed too

// One change at a time: overlapping bookmark edits are what corrupts other extensions' folders.
let chain = Promise.resolve();
const serial = (job) => {
  const run = chain.then(job);
  chain = run.catch((e) => console.warn(e));
  return run;
};

const read = async (area, key) => (await storage[area].get(key))[key] || {};
const links = () => read('session', 'links'); // groupId -> folderId
const saveable = (url) => /^(https?|file|ftp):/.test(url || '');
const subfolders = async (id) => (await bookmarks.getChildren(id)).filter((b) => !b.url);
const pagesOf = async (id) => (await bookmarks.getChildren(id)).filter((b) => b.url);
const ensureFolder = async (parentId, title) =>
  (await subfolders(parentId)).find((b) => fold(b.title) === fold(title)) || change(bookmarks.create({ parentId, title }));

// Every call into the browser can take a second on a busy machine, so the workspace list is remembered between saves.
let cache = {};
const forget = () => { cache = {}; };
const folderEvent = (node) => { if (!node?.url) forget(); };
bookmarks.onCreated.addListener((_, node) => folderEvent(node));
bookmarks.onChanged.addListener((_, change) => folderEvent(change));
bookmarks.onRemoved.addListener((_, info) => folderEvent(info.node));
bookmarks.onMoved.addListener(forget);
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
/** The project folder, its workspace folder, and whether it sits in the archive. */
async function locate(id) {
  const [project] = await bookmarks.get(id);
  const [space] = await bookmarks.get(project.parentId);
  return { project, space, archived: space.parentId === (await archiveRoot()).id };
}

// ---- Workspaces: a folder plus one colour and an optional icon ----

const listSpaces = () => remembered('spaces', readSpaces);
async function readSpaces() {
  const meta = await read('local', 'spaces');
  const folders = (await subfolders((await root()).id)).filter((f) => f.title !== TRASH && f.title !== ARCHIVE);
  let changed = false;
  for (const f of folders) {
    if (meta[f.id]?.name === f.title) continue;
    changed = true;
    if (meta[f.id]) { meta[f.id].name = f.title; continue; }
    // Chrome may give folders new ids when bookmarks move into an account: find the old settings by name.
    const old = Object.keys(meta).find((id) => meta[id].name === f.title && !folders.some((x) => x.id === id));
    if (old) { meta[f.id] = meta[old]; delete meta[old]; continue; }
    const used = new Set(folders.map((x) => meta[x.id]?.color));
    meta[f.id] = { color: f.title === UNSORTED ? 'grey' : COLORS.find((c) => !used.has(c)) || 'blue', icon: '', name: f.title };
  }
  if (changed) await storage.local.set({ spaces: meta });
  return folders.map((f) => ({ id: f.id, name: f.title, fixed: f.title === UNSORTED, color: meta[f.id].color, icon: meta[f.id].icon }));
}

async function ensureSpace(name) {
  const f = await ensureFolder((await root()).id, name);
  return (await listSpaces()).find((s) => s.id === f.id);
}

async function saveSpace({ id, name, color, icon }) {
  name = name.trim();
  if (!name) throw new Error('Give the workspace a name.');
  if (/[/·]/.test(name) || name === TRASH || name === ARCHIVE) throw new Error('That name can’t be used. Avoid “/” and “·”.');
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
  }
  const meta = await read('local', 'spaces');
  meta[id] = { color: COLORS.includes(color) ? color : 'blue', icon: (icon || '').trim(), name: current?.fixed ? current.name : name };
  await change(storage.local.set({ spaces: meta }));
  await refreshGroups();
}

/** Projects in a deleted workspace are kept: they move to Unsorted. */
async function removeSpace(id) {
  const space = (await listSpaces()).find((s) => s.id === id);
  if (!space || space.fixed) return;
  const projects = await subfolders(id);
  if (projects.length) {
    const target = await ensureSpace(UNSORTED);
    for (const p of projects) await moveProject(p, target.id);
  }
  await change(bookmarks.removeTree(id));
  const meta = await read('local', 'spaces');
  delete meta[id];
  await change(storage.local.set({ spaces: meta }));
  await refreshGroups();
}

async function moveProject(p, parentId) {
  await storage.local.remove(BACKUP + p.id);
  const title = await freeName(parentId, p.title);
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

/** Find or create the folder of a named group, following renames. Returns {id, name, space}. */
async function linkGroup(g) {
  const [spaces, l] = await Promise.all([listSpaces(), links()]);
  const { space: spaceName, name: wanted } = parseTitle(g.title, spaces);
  if (!wanted) return null; // "Work/" is still being typed
  const space = spaces.find((s) => s.name === spaceName) || (await ensureSpace(spaceName));
  let id = l[g.id];
  let name = wanted;
  const current = id && (await bookmarks.get(id).catch(() => []))[0];
  if (current) {
    if (current.title !== name || current.parentId !== space.id) {
      name = await freeName(space.id, wanted, id);
      await bookmarks.update(id, { title: name });
      if (current.parentId !== space.id) await bookmarks.move(id, { parentId: space.id });
    }
  } else {
    const taken = Object.entries(l).filter(([k]) => +k !== g.id).map(([, f]) => f);
    const match = (await subfolders(space.id)).find((b) => b.title === name && !taken.includes(b.id));
    if (!match) name = await freeName(space.id, wanted);
    id = (match || (await bookmarks.create({ parentId: space.id, title: name }))).id;
    l[g.id] = id;
    await storage.session.set({ links: l });
  }
  await restyle(g, space, name);
  return { id, name, space: space.name };
}

/** Make the folder hold exactly these tabs, reusing bookmarks; removed links go to _Removed. */
async function writeFolder(id, list) {
  const pool = await pagesOf(id);
  const order = pool.map((b) => b.id);
  let changed = false;
  const match = list.map((t) => {
    const i = pool.findIndex((b) => b.url === t.url);
    return i < 0 ? null : pool.splice(i, 1)[0];
  });
  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    const title = t.title || t.url;
    let b = match[i];
    // As many tabs as links means this tab was browsed on: update its link in place.
    if (!b && pool.length && list.length >= match.filter(Boolean).length + pool.length) b = pool.shift();
    if (!b) {
      b = await bookmarks.create({ parentId: id, index: i, title, url: t.url });
      order.splice(i, 0, b.id);
      continue;
    }
    if (b.url !== t.url) changed = true;
    if (b.url !== t.url || (b.title !== title && t.status !== 'loading')) await bookmarks.update(b.id, { title, url: t.url });
    if (order[i] !== b.id) {
      await bookmarks.move(b.id, { parentId: id, index: i });
      order.splice(order.indexOf(b.id), 1);
      order.splice(i, 0, b.id);
    }
  }
  if (pool.length) {
    const trash = await ensureFolder((await root()).id, TRASH);
    for (const b of pool) await bookmarks.move(b.id, { parentId: trash.id, index: 0 });
    for (const b of (await bookmarks.getChildren(trash.id)).slice(200)) await bookmarks.remove(b.id);
  }
  if (changed || pool.length) pruneSoon();
}

const synced = {}; // groupId -> what was last saved, so an unchanged group costs nothing
async function sync(groupId) {
  const [g, all] = await Promise.all([tabGroups.get(groupId).catch(() => null), tabs.query({ groupId })]);
  if (!g || !g.title.trim()) return; // gone = closed; unnamed = scratch
  if (all.some((t) => t.pendingUrl && !saveable(t.url))) return soon(groupId); // still opening
  const list = all.filter((t) => saveable(t.url));
  if (!list.length) return;
  const state = JSON.stringify([g.title, g.color, list.map((t) => [t.id, t.url, t.title, t.status])]);
  if (synced[groupId] === state) return;
  const project = await linkGroup(g);
  if (!project) return;
  await writeFolder(project.id, list);
  synced[groupId] = state;
  live[groupId] = Promise.resolve(new Map(list.map((t) => [t.id, t])));
  // Not awaited, so they don't hold up the next save.
  backUp(project, list).catch(() => {});
  noteSoon();
  indexPages(list);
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
  timers[groupId] = setTimeout(() => {
    delete timers[groupId];
    serial(() => sync(groupId)).then(() => delete failures[groupId], (e) => {
      logProblem(`save: ${e.message}`);
      failures[groupId] = (failures[groupId] || 0) + 1;
      if (failures[groupId] < 5) soon(groupId); // the browser refuses changes while a tab is being dragged, for example
    });
  }, WAIT);
}
/** Every named group, not only the ones already saved, so a missed new group is caught too. */
const recheckAll = async () => { for (const g of await tabGroups.query({})) if (g.title.trim() && !(g.id in timers)) soon(g.id); };

/** Remember a tab's newest address at once, in case its group closes before the next save. */
function remember(t) {
  if (t.groupId < 0) return;
  live[t.groupId] ??= tabs.query({ groupId: t.groupId }).then((ts) => new Map(ts.map((x) => [x.id, x])));
  live[t.groupId] = live[t.groupId].then((m) => m.set(t.id, t));
  live[t.groupId].then(async (m) => {
    const id = (await links())[t.groupId];
    if (!id) return;
    const { project, space, archived } = await locate(id);
    if (!archived) await backUp({ id, name: project.title, space: space.title }, [...m.values()]);
  }).catch(() => {});
}

/**
 * A short-term backup of each changed project, written at once to extension storage. Bookmarks aren't safe straight
 * away: a browser that has just started was measured taking 80 s or more to write them to disk.
 */
const BACKUP = 'p:'; // + folderId -> {space, name, list, at}
async function backUp({ id, name, space }, all) {
  const list = all.filter((t) => saveable(t.url)).map(({ url, title }) => ({ url, title }));
  if (!list.length) return;
  const old = await read('local', BACKUP + id);
  if (old.name === name && old.space === space && JSON.stringify(old.list) === JSON.stringify(list)) return;
  await storage.local.set({ [BACKUP + id]: { space, name, list, at: Date.now() } });
}
const backups = async () => Object.entries(await storage.local.get(null)).filter(([k]) => k.startsWith(BACKUP));
async function dropOldBackups() {
  const old = (await backups()).filter(([, b]) => b.at < Date.now() - 3e5).map(([k]) => k);
  if (old.length) await storage.local.remove(old);
}
/** At startup: put back whatever the browser didn't manage to write. */
async function restoreBackups() {
  for (const [key, { space, name, list }] of await backups()) {
    // Go by name, not id: after a crash the browser may hand a lost folder's id to another one.
    const folder = await ensureFolder((await ensureSpace(space)).id, name);
    await writeFolder(folder.id, list);
    await storage.local.remove(key);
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
tabs.onUpdated.addListener((_, c, t) => {
  if (c.url || c.title || c.groupId !== undefined || c.status === 'complete') touch(t);
});
tabs.onActivated.addListener(noteSoon);
tabs.onMoved.addListener((id) => tabs.get(id).then(touch).catch(() => {}));
tabs.onRemoved.addListener((id, info) => {
  const g = known[id];
  delete known[id];
  if (info.isWindowClosing) return;
  if (g !== undefined) soon(g);
  else recheckAll();
});
tabGroups.onUpdated.addListener((g) => soon(g.id));

// Closing a group in the browser keeps its project; "Delete group" deletes it. The events are the same for both, so the
// browser's saved-group record decides (see savedGroups.js). Whenever that isn't clear, the project is kept and the
// popup offers "Delete instead".
tabGroups.onRemoved.addListener((g) => {
  const unsaved = g.id in timers;
  const last = live[g.id];
  clearTimeout(timers[g.id]);
  delete timers[g.id];
  delete live[g.id];
  delete synced[g.id];
  if (closing.delete(g.id)) return;
  serial(async () => {
    const l = await links();
    let id = l[g.id];
    const list = unsaved && last ? [...(await last).values()].filter((t) => saveable(t.url)) : [];
    if (!id && list.length && g.title.trim()) id = (await linkGroup(g))?.id; // named and closed within a second
    if (!id) return;
    if (list.length) await writeFolder(id, list);
    const now = await links();
    delete now[g.id];
    await storage.session.set({ links: now, closed: { id, at: Date.now() } });
    return id;
  }).then(async (id) => {
    if (!id || !(await checkDeleted(g.title))) return;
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
    const key = wordsKey(t.url);
    const old = await read('local', key);
    if (old.at > Date.now() - DAY && old.words.length > 200) continue; // short entries were probably still loading
    try {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: t.id },
        func: () => ({ url: location.href, text: (document.body?.innerText || '').slice(0, 200000) }),
      });
      if (wordsKey(result.url) === key) await storage.local.set({ [key]: { at: Date.now(), words: keywords(result.text) } });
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
  const keep = new Set();
  for (const s of [...(await listSpaces()), ...(await subfolders((await archiveRoot()).id))]) for (const p of await subfolders(s.id)) for (const b of await pagesOf(p.id)) keep.add(wordsKey(b.url));
  const stale = Object.keys(await storage.local.get(null)).filter((k) => k.startsWith('w:') && !keep.has(k));
  if (stale.length) await storage.local.remove(stale);
}

// ---- Commands from the popup ----

async function list() {
  const l = await links();
  const spaces = await listSpaces();
  const projects = [];
  const archived = await subfolders((await archiveRoot()).id);
  for (const s of [...spaces, ...archived])
    for (const p of await subfolders(s.id))
      projects.push({
        id: p.id, spaceId: s.id, space: s.name || s.title, archived: archived.includes(s),
        name: p.title, groupId: openGroupOf(l, p.id),
        pages: (await pagesOf(p.id)).map(({ title, url }) => ({ title, url })),
      });
  const { closed } = await storage.session.get('closed');
  const { deleted = [] } = await storage.local.get('deleted');
  return {
    spaces, projects, fileAccess: await allowed(),
    // Only the most recent of the two is offered.
    closed: closed && Date.now() - closed.at < 120000 && !(deleted[0]?.at > closed.at) ? closed.id : null,
    undo: deleted[0] && Date.now() - deleted[0].at < 600000 ? deleted[0].name : null,
  };
}

async function open({ id, url }) {
  await restore({ id }); // opening an archived project makes it a normal one again
  const l = await links();
  let g = openGroupOf(l, id);
  let ts = g == null ? [] : await tabs.query({ groupId: g });
  if (ts.length) {
    await tabGroups.update(g, { collapsed: false });
  } else {
    ts = [];
    for (const b of await pagesOf(id)) ts.push({ ...(await tabs.create({ url: b.url, active: false })), url: b.url });
    if (!ts.length) return;
    g = await tabs.group({ tabIds: ts.map((t) => t.id) });
    l[g] = id;
    await storage.session.set({ links: l });
    await dress(g, id);
  }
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
  const ts = await tabs.query({ groupId });
  if ((await tabs.query({})).length === ts.length) await tabs.create({}); // keep the window alive
  closing.add(groupId);
  await tabs.remove(ts.map((t) => t.id));
}

async function store({ id }) {
  const g = openGroupOf(await links(), id);
  if (g == null) return;
  await sync(g);
  await closeGroup(g);
}

async function archive({ id }) {
  const { project, space, archived } = await locate(id);
  if (archived) return;
  await store({ id });
  await storage.local.remove(BACKUP + id);
  await moveProject(project, (await ensureFolder((await archiveRoot()).id, space.title)).id);
}

async function restore({ id }) {
  const { project, space, archived } = await locate(id);
  if (!archived) return;
  await moveProject(project, (await ensureSpace(space.title)).id);
  if (!(await bookmarks.getChildren(space.id)).length) await change(bookmarks.remove(space.id));
}

/** Delete for good, from the bookmarks too. The last 10 are kept in extension storage for Undo. */
async function remove({ id }) {
  const { project: p, space, archived } = await locate(id);
  const g = openGroupOf(await links(), id);
  if (g != null) await sync(g);
  const pages = (await pagesOf(id)).map(({ title, url }) => ({ title, url }));
  const { deleted = [] } = await storage.local.get('deleted');
  await storage.local.set({ deleted: [{ at: Date.now(), name: p.title, space: space.title, archived, pages }, ...deleted].slice(0, 10) });
  if (g != null) await closeGroup(g);
  await bookmarks.removeTree(id);
  await storage.local.remove(BACKUP + id);
  await pruneWords();
}

async function undo() {
  const { deleted = [] } = await storage.local.get('deleted');
  const [d, ...rest] = deleted;
  if (!d) return;
  const space = d.archived ? await ensureFolder((await archiveRoot()).id, d.space) : await ensureSpace(d.space);
  const f = await bookmarks.create({ parentId: space.id, title: await freeName(space.id, d.name) });
  for (const b of d.pages) await bookmarks.create({ parentId: f.id, ...b });
  await storage.local.set({ deleted: rest });
}

async function editProject({ id, name, spaceId }) {
  name = name.trim();
  if (!name) throw new Error('Give the project a name.');
  const { project, archived } = await locate(id);
  if (archived) return;
  const parentId = spaceId || project.parentId;
  await storage.local.remove(BACKUP + id);
  await bookmarks.update(id, { title: await freeName(parentId, name, id) });
  if (parentId !== project.parentId) await bookmarks.move(id, { parentId });
  const g = openGroupOf(await links(), id);
  if (g != null) await dress(g, id);
}

const commands = { list: () => {}, open, store, archive, restore, remove, undo, editProject, saveSpace, removeSpace: ({ id }) => removeSpace(id) };
chrome.runtime.onMessage.addListener((m, _, reply) => {
  serial(async () => {
    await commands[m.cmd](m.args || {});
    return list();
  }).then(reply, (e) => reply({ error: e.message }));
  return true;
});

// Group ids change on a browser restart, and links are lost on an update: reconnect by name.
const relink = (delay) => setTimeout(() => serial(async () => {
  await restoreBackups();
  for (const g of await tabGroups.query({})) if (g.title.trim()) await linkGroup(g);
  await pruneWords();
}).catch(() => {}), delay);
chrome.runtime.onStartup.addListener(() => relink(3000));
chrome.runtime.onInstalled.addListener(() => relink(500));

// A safety net under the change events: look at every open project once a minute.
chrome.alarms.create('save', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(() => { recheckAll(); dropOldBackups(); });
