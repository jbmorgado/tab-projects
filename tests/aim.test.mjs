import test from 'node:test';
import assert from 'node:assert/strict';
import { aim, aimHome } from '../src/popup/aim.js';
import { applied, drop, isSlot, tree } from '../src/tree.js';

/** A list as drawn: rows of 20 px, 10 px further in per level. `open` groups show 60 px of tabs. */
function draw(projects, slot, open = []) {
  const rows = [];
  let y = 0;
  const add = (spaceId, node, depth) => {
    const mine = slot && isSlot(node, spaceId, slot);
    const h = open.includes(node.path) && !mine ? 80 : 20;
    rows.push({ top: y, bottom: (y += h), head: 20, left: depth * 10, spaceId, path: node.path, slot: !!mine });
    if (!mine) node.kids.forEach((k) => add(spaceId, k, depth + 1));
  };
  for (const s of ['w', 'h']) {
    rows.push({ top: y, bottom: (y += 20), head: 20, left: 0, spaceId: s, path: '', slot: false });
    tree(projects.filter((p) => p.spaceId === s)).forEach((n) => add(s, n, 1));
  }
  return rows;
}
const P = (w, h = []) => [...w.map((n) => ['w', n]), ...h.map((n) => ['h', n])].map(([s, name]) => ({ id: `${s}:${name}`, name, spaceId: s, space: s }));
const text = (rows) => rows.map((r) => `${'-'.repeat(r.left / 10)}${r.path.split('/').at(-1) || r.spaceId}${r.slot ? '*' : ''}`).join(' ');

/** Drag along a line of points [y, sideways], a pixel at a time, always looking at the list as it is then. */
function carry(projects, spaceId, path, points, open) {
  let node; const walk = (ns) => ns.forEach((n) => { if (n.path === path) node = n; walk(n.kids); });
  walk(tree(projects.filter((p) => p.spaceId === spaceId)));
  let slot = { ids: new Set(projects.filter((p) => p.spaceId === spaceId && `${p.name}/`.startsWith(`${path}/`)).map((p) => p.id)), spaceId, path };
  let now = projects;
  let rows = draw(now, slot, open);
  const from = rows.find((r) => r.slot);
  let y = from.top + 10;
  let changes = 0;
  let last = null;
  const step = (side) => {
    const target = aim(rows, y, from.left + side, last);
    last = target || last;
    const m = target && drop(projects, { spaceId, node }, target);
    if (!m) return;
    const before = text(rows);
    now = applied(projects, m); slot = { ...slot, spaceId: m.spaceId, path: m.path }; rows = draw(now, slot, open);
    if (text(rows) !== before) changes++;
  };
  for (const [to, side = 0] of points) while (y !== to) { y += Math.sign(to - y); step(side); }
  const settled = changes;
  for (let i = 0; i < 5; i++) step(points.at(-1)[1] || 0); // holding still
  assert.equal(changes, settled, 'the list must not move while the pointer is still');
  return text(rows);
}

const L = P(['A', 'B', 'C'], ['D']); // w 0, A 20, B 40, C 60, h 80, D 100
test('dragging down and up shuffles the others around it', () => {
  assert.equal(carry(L, 'w', 'A', [[55 + 1]]), 'w -B -A* -C h -D'); // past B
  assert.equal(carry(L, 'w', 'C', [[42]]), 'w -A -C* -B h -D');
  assert.equal(carry(L, 'w', 'C', [[24]]), 'w -C* -A -B h -D');
  assert.equal(carry(L, 'w', 'A', [[56], [22]]), 'w -A* -B -C h -D'); // and back
});
test('over the middle of a group it nests there, from above and from below', () => {
  assert.equal(carry(L, 'w', 'A', [[50]]), 'w -B --A* -C h -D');
  assert.equal(carry(L, 'w', 'C', [[50]]), 'w -A -B --C* h -D');
  assert.equal(carry(L, 'w', 'A', [[110]]), 'w -B -C h -D --A*');
});
test('a group that is showing its tabs takes it too, over its name and over its tabs', () => {
  for (const y of [50, 70, 100]) assert.equal(carry(L, 'w', 'C', [[y]], ['B']), 'w -A -B --C* h -D', `at ${y}`);
  for (const y of [50, 60, 85]) assert.equal(carry(L, 'w', 'A', [[y]], ['B']), 'w -B --A* -C h -D', `at ${y}`);
  assert.equal(carry(P(['A', 'B', 'B/x']), 'w', 'A', [[50]], ['B']), 'w -B --A* --x h');
});
test('to another workspace, also an empty one, and under the list', () => {
  assert.equal(carry(L, 'w', 'C', [[84]]), 'w -A -B h -C* -D');
  assert.equal(carry(P(['A']), 'w', 'A', [[50]]), 'w h -A*');
  assert.equal(carry(L, 'w', 'A', [[200]]), 'w -B -C h -D -A*');
});
test('at the end of a folder, holding it to the left takes it out', () => {
  const N = P(['F/x', 'F/y', 'B']); // w 0, F 20, x 40, y 60, B 80
  assert.equal(carry(N, 'w', 'F/x', [[76]]), 'w -F --y --x* -B h');
  assert.equal(carry(N, 'w', 'F/x', [[76, -10]]), 'w -F --y -x* -B h');
});
test('a folder travels as one row and can not go into itself', () => {
  assert.equal(carry(P(['F/x', 'F/y', 'B']), 'w', 'F', [[50]]), 'w -B --F* h');
  assert.equal(carry(P(['F', 'F/x', 'B']), 'w', 'F/x', [[72]]), 'w -F -B --x* h');
});
test('workspaces change places at the middle of a neighbour', () => {
  const rows = [{ home: 'a', top: 0, bottom: 100 }, { home: 'b', top: 100, bottom: 120, slot: true }, { home: 'c', top: 120, bottom: 160 }];
  assert.equal(aimHome(rows, 110), null);
  assert.deepEqual([40, 60, 130, 150, 300].map((y) => { const t = aimHome(rows, y); return t.home + t.where; }), ['abefore', 'aafter', 'cbefore', 'cafter', 'cafter']);
});
