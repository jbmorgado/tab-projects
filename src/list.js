// Everything the popup shows, read straight from the bookmarks. The popup calls this itself: asking the background
// worker means waiting for it to wake up and to finish what it is saving.
import { UNSORTED, isStyle, readStyle } from './text.js';

export const TRASH = '_Removed';
export const ARCHIVE = '_Archive'; // holds <Workspace>/<Project>, like the root

export async function readList(rootId) {
  const [[top], { links = {}, closed }, { deleted = [] }, fileAccess, groups] = await Promise.all([
    chrome.bookmarks.getSubTree(rootId), chrome.storage.session.get(['links', 'closed']), chrome.storage.local.get('deleted'),
    chrome.extension.isAllowedFileSchemeAccess(), chrome.tabGroups.query({}),
  ]);
  const folders = (n) => (n?.children || []).filter((b) => !b.url);
  const pages = (n) => n.children.filter((b) => b.url && !isStyle(b.url)).map(({ title, url }) => ({ title, url }));
  // Closing a group in the tab strip is seen here at once; the links are only brought up to date after saving it.
  const alive = new Set(groups.map((g) => g.id));
  const group = Object.fromEntries(Object.entries(links).filter(([g]) => alive.has(+g)).map(([g, f]) => [f, +g]));
  const special = (title) => folders(top).find((f) => f.title === title);
  const projects = [];
  const add = (s, archived) => {
    for (const p of folders(s)) projects.push({ id: p.id, spaceId: s.id, space: s.title, archived, name: p.title, groupId: group[p.id] ?? null, pages: pages(p) });
  };
  const spaces = folders(top).filter((f) => f.title !== TRASH && f.title !== ARCHIVE).map((f) => {
    add(f, false);
    return { id: f.id, name: f.title, fixed: f.title === UNSORTED, ...readStyle(f.children.find((b) => isStyle(b.url))?.url, f.title) };
  });
  for (const s of folders(special(ARCHIVE))) add(s, true);
  const trash = special(TRASH);
  return {
    rootId, spaces, projects, removed: trash ? pages(trash).slice(0, 50) : [], fileAccess,
    // Only the most recent of the two is offered.
    closed: closed && Date.now() - closed.at < 120000 && !(deleted[0]?.at > closed.at) ? closed.id : null,
    undo: deleted[0] && Date.now() - deleted[0].at < 600000 ? deleted[0].name : null,
  };
}
