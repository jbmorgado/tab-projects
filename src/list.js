// Everything the popup shows, read straight from the bookmarks. The popup calls this itself: asking the background
// worker means waiting for it to wake up and to finish what it is saving.
import { isFolderName } from './tree.js';
import { UNSORTED, isStyle, parseTitle, pinnedIn, readStyle } from './text.js';

export const TRASH = '_Removed'; // links taken out of projects
export const DELETED = '_Deleted'; // deleted projects, the latest first, as "<Workspace> · <Project>"
export const ARCHIVE = '_Archive'; // holds <Workspace>/<Project>, like the root
export const isSpace = (folder) => ![TRASH, DELETED, ARCHIVE].includes(folder.title);

export async function readList(rootId) {
  const [[top], { links = {}, closed, sorted, pairs = {} }, { lastDeleted: last }, fileAccess, groups, tabs] = await Promise.all([
    chrome.bookmarks.getSubTree(rootId), chrome.storage.session.get(['links', 'closed', 'sorted', 'pairs']), chrome.storage.local.get('lastDeleted'),
    chrome.extension.isAllowedFileSchemeAccess(), chrome.tabGroups.query({}), chrome.tabs.query({}),
  ]);
  const folders = (n) => (n?.children || []).filter((b) => !b.url);
  const pages = (n) => n.children.filter((b) => b.url && !isStyle(b.url)).map(({ id, title, url }) => ({ id, title, url }));
  // Closing a group in the tab strip is seen here at once; the links are only brought up to date after saving it.
  const alive = new Set(groups.map((g) => g.id));
  const group = Object.fromEntries(Object.entries(links).filter(([g]) => alive.has(+g)).map(([g, f]) => [f, +g]));
  const special = (title) => folders(top).find((f) => f.title === title);
  const projects = [];
  // A link that is open as a pinned tab isn't shown in its project, unless the group has a tab for it as well.
  const isPinned = pinnedIn(tabs);
  const inGroup = new Set(tabs.filter((t) => t.groupId >= 0).map((t) => pairs[t.id]));
  const add = (s, archived) => {
    for (const p of folders(s)) {
      const project = { id: p.id, spaceId: s.id, space: s.title, archived, name: p.title, groupId: group[p.id] ?? null, pages: pages(p) }; // for now with the pinned ones
      projects.push({ ...project, folder: isFolderName(p.title) && !project.pages.length && project.groupId == null });
    }
  };
  const spaces = folders(top).filter(isSpace).map((f) => {
    add(f, false);
    return { id: f.id, name: f.title, fixed: f.title === UNSORTED, ...readStyle(f.children.find((b) => isStyle(b.url))?.url, f.title) };
  });
  for (const s of folders(special(ARCHIVE))) add(s, true);
  const trash = special(TRASH);
  // Every link taken out of a project is kept there. One that is open, or in a project, was only moved.
  const seen = new Set([...tabs.map((t) => t.url), ...projects.flatMap((p) => p.pages.map((b) => b.url))]);
  const removed = trash ? pages(trash).filter((b) => !seen.has(b.url) && seen.add(b.url)) : [];
  for (const p of projects) if (!p.archived) p.pages = p.pages.filter((b) => inGroup.has(b.id) || !isPinned(b.url));
  const loose = tabs.filter((t) => t.groupId < 0 && !(t.url || '').startsWith(chrome.runtime.getURL('')))
    .map((t) => ({ id: t.id, title: t.title || t.url || t.pendingUrl || '', url: t.url || t.pendingUrl || '', pinned: t.pinned, active: t.active }));
  const deleted = folders(special(DELETED)).map((f) => ({ id: f.id, ...parseTitle(f.title, spaces), deleted: true, groupId: null, pages: pages(f) }));
  return {
    rootId, spaces, projects, removed, deleted, loose, fileAccess,
    // Only the most recent of these is offered.
    closed: closed && Date.now() - closed.at < 120000 && !(last?.at > closed.at) && !(sorted?.at > closed.at) ? closed.id : null,
    sorted: !!sorted && Date.now() - sorted.at < 600000 && !(last?.at > sorted.at) && !(closed?.at > sorted.at),
    undo: last && Date.now() - last.at < 600000 && !(sorted?.at > last.at) ? deleted.find((p) => p.id === last.id)?.name ?? null : null,
  };
}
