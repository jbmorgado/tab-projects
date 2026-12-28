// The tab strip in the same order as the plugin: projects first, then groups that aren't saved, then loose tabs.
import { drop, inside, ordered, tree } from './tree.js';

/** {projectId: position}, as the "All" view lists them. */
export function ranks(spaces, projects) {
  const ids = ordered(spaces).flatMap((s) => tree(projects.filter((p) => p.spaceId === s.id)).flatMap(inside)).map((p) => p.id);
  return Object.fromEntries(ids.map((id, i) => [id, i]));
}

/**
 * What to move in one window. tabs: [{id, groupId, pinned}] in order; rank(groupId): Infinity for a group without a project.
 * Gives {loose: ids of the tabs that go to the end, groups: [{id, index}]}, to be done in that order.
 */
export function planStrip(tabs, rank) {
  const free = tabs.filter((t) => !t.pinned);
  const grouped = free.filter((t) => t.groupId >= 0);
  const loose = free.slice(0, free.lastIndexOf(grouped.at(-1)) + 1).filter((t) => !grouped.includes(t)).map((t) => t.id);
  const now = [...new Set(grouped.map((t) => t.groupId))];
  const order = (a, b) => (rank(a) === rank(b) ? 0 : rank(a) < rank(b) ? -1 : 1);
  const groups = [];
  let index = tabs.length - free.length;
  for (const id of [...now].sort(order)) {
    if (now[0] !== id) groups.push({ id, index }); // always to the left, so the index means the same before and after
    now.splice(now.indexOf(id), 1);
    index += grouped.filter((t) => t.groupId === id).length;
  }
  return { loose, groups };
}

const parent = (name) => name.split('/').slice(0, -1).join('/');
const nodeOf = (nodes, id) => { for (const n of nodes) { const hit = n.project?.id === id ? n : nodeOf(n.kids, id); if (hit) return hit; } return null; };
/**
 * A group was dragged in the tab strip: {before, items} for the plugin to follow, or null. Only its order among the projects next
 * to it in the same folder can change that way. strip: the ids of the open projects as they stand now.
 */
export function draggedPlace(projects, id, strip) {
  const p = projects.find((x) => x.id === id);
  if (!p) return null;
  const all = tree(projects.filter((x) => x.spaceId === p.spaceId)).flatMap(inside).map((x) => x.id);
  const siblings = strip.map((s) => projects.find((x) => x.id === s)).filter((x) => x?.spaceId === p.spaceId && parent(x.name) === parent(p.name));
  if (siblings.every((x, i) => !i || all.indexOf(siblings[i - 1].id) < all.indexOf(x.id))) return null;
  const at = siblings.indexOf(p);
  const [next, where] = at ? [siblings[at - 1], 'after'] : [siblings[1], 'before'];
  const node = nodeOf(tree(projects.filter((x) => x.spaceId === p.spaceId)), id);
  const m = drop(projects, { spaceId: p.spaceId, node }, { spaceId: p.spaceId, path: next.name, where });
  return m && { before: m.before, items: m.items };
}
