// Folders inside a workspace come from the project names: "Trip/ferry" is the project "ferry" in the folder "Trip".
// The order is that of the bookmark folders, so browser sync carries both. A folder made by hand is an empty bookmark folder
// called "Trip/" (`folder: true` in the lists), so that it is there without projects, has a place in the order, and syncs too.
const parts = (name) => name.split('/').map((s) => s.trim()).filter(Boolean);
export const tidyName = (name) => parts(name).join('/');
export const isFolderName = (name) => /\/\s*$/.test(name) && parts(name).length > 0;

/** Projects of one workspace, in order -> [{path, name, project or null, folder: what stands for one made by hand, kids}]. */
export function tree(projects) {
  const top = { path: '', kids: [] };
  for (const project of projects) {
    let node = top;
    let parent;
    for (const name of parts(project.name).length ? parts(project.name) : [project.name]) {
      const path = node.path ? `${node.path}/${name}` : name;
      parent = node;
      node = parent.kids.find((k) => k.path === path);
      if (!node) parent.kids.push((node = { path, name, project: null, kids: [] }));
    }
    if (project.folder) node.folder = project;
    else if (node.project) parent.kids.push({ ...node, project, kids: [] }); // "a/b" and "a / b"
    else node.project = project;
  }
  return top.kids;
}

/** Everything in a node that has a bookmark folder, itself first: projects, and folders made by hand. */
export const inside = (node) => [...(node.folder ? [node.folder] : []), ...(node.project ? [node.project] : []), ...node.kids.flatMap(inside)];
export const count = (nodes) => nodes.flatMap(inside).filter((p) => !p.folder).length;

/** New names for everything in a node when it is called `path` from now on. */
export const renamed = (node, path) =>
  inside(node).map((p) => ({ id: p.id, name: tidyName(path) + tidyName(p.name).slice(node.path.length) + (p.folder ? '/' : '') }));

/**
 * What dropping a node does: {spaceId, path, before, items: [{id, name}]}, or null if it can't go there.
 * target: {spaceId, path, where: 'before' | 'after' | 'into'}; an empty path is the workspace itself.
 * The items end up in front of the project `before`, or last when that is null; `path` is what the node is called then.
 * Into means as the first one inside, so that it appears right where it is held.
 */
export function drop(projects, dragged, target) {
  const { node } = dragged;
  if (dragged.spaceId === target.spaceId && `${target.path}/`.startsWith(`${node.path}/`)) return null;
  const all = projects.filter((p) => p.spaceId === target.spaceId);
  const moving = new Set(inside(node).map((p) => p.id));
  const folder = target.where === 'into' ? target.path : target.path.split('/').slice(0, -1).join('/');
  let before = null;
  let siblings = tree(all);
  for (const name of parts(folder)) siblings = siblings.find((n) => n.name === name)?.kids || [];
  const i = target.where === 'into' ? -1 : siblings.findIndex((n) => n.path === target.path);
  // A folder stands where its first project is. Scattered ones can be listed in another order than they are stored.
  for (const n of siblings.slice(target.where === 'before' ? i : i + 1)) {
    const ids = new Set(inside(n).map((p) => p.id));
    before = all.find((p) => ids.has(p.id) && !moving.has(p.id))?.id ?? null;
    if (before) break;
  }
  const path = folder ? `${folder}/${node.name}` : node.name;
  return { spaceId: target.spaceId, path, before, items: renamed(node, path) };
}

/** Is this node the dragged one, in a list that shows it at its new place? slot: {ids, spaceId, path}. */
export const isSlot = (node, spaceId, slot) => spaceId === slot.spaceId && inside(node).every((p) => slot.ids.has(p.id))
  && !slot.path.startsWith(`${node.path}/`); // a folder with nothing else in it

/** The same change made to the list being shown, so it doesn't have to wait for the bookmarks. */
export function applied(projects, { spaceId, before, items }) {
  const rest = projects.filter((p) => !items.some((i) => i.id === p.id));
  const space = projects.find((p) => p.spaceId === spaceId)?.space;
  const moved = items.map(({ id, name }) => { const p = projects.find((x) => x.id === id); return { ...p, name, spaceId, space: space ?? p.space }; });
  const at = rest.findIndex((p) => p.id === before);
  rest.splice(at < 0 ? rest.length : at, 0, ...moved);
  return rest;
}

/** Workspaces as listed: in bookmark order, Unsorted last wherever it is stored. With a move: as they will be after it. */
export function ordered(spaces, move) {
  const all = spaces.filter((s) => s.id !== move?.id);
  if (move) {
    const at = all.findIndex((s) => s.id === move.before);
    all.splice(at < 0 ? all.length : at, 0, spaces.find((s) => s.id === move.id));
  }
  return [...all.filter((s) => !s.fixed), ...all.filter((s) => s.fixed)];
}

/** What dropping a workspace does: {id, before}, last when that is null. Or null if nothing changes. */
export function dropSpace(spaces, id, { home, where }) {
  const list = ordered(spaces);
  const rest = list.filter((s) => s.id !== id);
  const at = rest.findIndex((s) => s.id === home);
  if (at < 0 || list.find((s) => s.id === id)?.fixed) return null;
  const next = rest[where === 'before' ? at : at + 1];
  // Unsorted may be stored in the middle, so "in front of Unsorted" has to be "last".
  const move = { id, before: next && !next.fixed ? next.id : null };
  return ordered(spaces, move).every((s, i) => s === list[i]) ? null : move;
}

// "ST-245" before "ST-3105", and capitals and accents make no difference.
const { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const heading = (b) => (b.title || b.url || '').replace(/^\s*\(\d+\+?\)\s*/, ''); // "(3) Inbox" is under I
export const byTitle = (a, b) => compare(heading(a), heading(b));
/**
 * The ids of one workspace's projects and empty folders, in the order that shows what is directly in `path` sorted by name.
 * What is deeper, and everything elsewhere, keeps its order. An empty path is the workspace itself.
 */
export function sorted(projects, path = '') {
  const sort = (n) => ({ ...n, kids: n.path === path ? [...n.kids].sort((a, b) => compare(a.name, b.name)) : n.kids.map(sort) });
  return inside(sort({ path: '', kids: tree(projects) })).map((p) => p.id);
}
