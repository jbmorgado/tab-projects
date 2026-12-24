// Where something dragged would go, worked out from the list on screen, which already shows it at the last place found.
// Rows are given from top to bottom: {top, bottom, head, left, spaceId, path, slot}; `slot` marks the dragged one itself.
// Null means: leave it where it is. Being over the slot has to mean that, or the list would keep jumping. One exception:
// moving down over a group nests it there, which brings it under the pointer; its lower edge lets it go again, or passing
// a group would only work by going all the way to the next one.

/** y is where the pointer is; left is where the dragged row's left side is by now; last is the place found before this. */
export function aim(rows, y, left, last) {
  const others = rows.filter((r) => !r.slot);
  let i = others.findIndex((r) => y >= r.top && y < r.bottom);
  const slot = rows.find((r) => r.slot);
  const passing = last?.where === 'into' && last.path && slot && y >= slot.bottom - 0.3 * slot.head && y < slot.bottom;
  if (passing) i = others.findIndex((r) => r.spaceId === last.spaceId && r.path === last.path);
  const below = i < 0 && others.length > 0 && y >= rows.at(-1).bottom;
  if (below) i = others.length - 1; // the empty space under the list
  const beyond = passing || below;
  if (i < 0) return null;
  const row = others[i];
  const { spaceId, path } = row;
  if (!path) return { spaceId, path, where: 'into' }; // a workspace's heading
  const at = (y - row.top) / row.head;
  if (!beyond && at < 0.3) return { spaceId, path, where: 'before' };
  const holds = others[i + 1]?.spaceId === spaceId && others[i + 1].path.startsWith(`${path}/`);
  // The middle nests. So does everything below the heading of a group that is showing its tabs, except the very end.
  if (!beyond && (at > 1 ? y < row.bottom - 6 : at < 0.7)) return { spaceId, path, where: 'into' };
  if (holds) return { spaceId, path, where: 'into' }; // right under it is its first place inside
  // After the last one in a folder may also mean after the folder: that depends on how far to the left it is held.
  const next = others[i + 1]?.spaceId === spaceId ? others[i + 1].path : '';
  let to = row;
  while (left < to.left - 8) {
    const up = to.path.split('/').slice(0, -1).join('/');
    const parent = up && !next.startsWith(`${up}/`) && others.find((r) => r.spaceId === spaceId && r.path === up);
    if (!parent) break;
    to = parent;
  }
  return { spaceId, path: to.path, where: 'after' };
}

/** The same for workspaces: {home, top, bottom, slot}. The middle of one is the border. */
export function aimHome(rows, y) {
  const others = rows.filter((r) => !r.slot);
  const row = others.find((r) => y >= r.top && y < r.bottom) || (others.length && y >= rows.at(-1).bottom ? others.at(-1) : null);
  return row && { home: row.home, where: y < (row.top + row.bottom) / 2 ? 'before' : 'after' };
}
