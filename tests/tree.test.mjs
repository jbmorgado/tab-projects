import test from 'node:test';
import assert from 'node:assert/strict';
import { applied, byTitle, drop, dropSpace, inside, isFolderName, ordered, renamed, sorted, tree } from '../src/tree.js';
import { groupTitle, parseTitle } from '../src/text.js';

const P = (...names) => names.map((name) => ({ id: name.toLowerCase(), name, spaceId: 'w', space: 'Work' }));
const show = (nodes) => nodes.map((n) => (n.kids.length ? [n.name + (n.project ? '*' : ''), show(n.kids)] : n.name));
const at = (ps, path) => { let hit; const walk = (ns) => ns.forEach((n) => { if (n.path === path) hit = n; walk(n.kids); }); walk(tree(ps)); return hit; };
const after = (ps, from, to) => show(tree(applied(ps, drop(ps, { spaceId: 'w', node: at(ps, from) }, { spaceId: 'w', ...to })).filter((p) => p.spaceId === 'w')));

test('names with a slash become folders, in the order of their first project', () => {
  assert.deepEqual(show(tree(P('B/two', 'A', 'B/one', 'C/x/y'))), [['B', ['two', 'one']], 'A', ['C', [['x', ['y']]]]]);
  assert.deepEqual(show(tree(P('B/one', 'B'))), [['B*', ['one']]]);
  assert.deepEqual(show(tree(P('B / one', 'B/one', '/'))), [['B', ['one', 'one']], '/']); // none may disappear
});
test('dropping before, after and into', () => {
  const ps = P('A', 'F/x', 'F/y', 'B');
  assert.deepEqual(after(ps, 'B', { path: 'A', where: 'before' }), ['B', 'A', ['F', ['x', 'y']]]);
  assert.deepEqual(after(ps, 'A', { path: 'F', where: 'after' }), [['F', ['x', 'y']], 'A', 'B']);
  assert.deepEqual(after(ps, 'A', { path: 'F/x', where: 'after' }), [['F', ['x', 'A', 'y']], 'B']);
  assert.deepEqual(after(ps, 'A', { path: 'F', where: 'into' }), [['F', ['A', 'x', 'y']], 'B']);
  assert.deepEqual(after(ps, 'F', { path: 'B', where: 'after' }), ['A', 'B', ['F', ['x', 'y']]]);
  assert.deepEqual(after(ps, 'F/x', { path: 'F', where: 'before' }), ['A', 'x', ['F', ['y']], 'B']);
});
test('the only project of a folder can be pulled out, and nothing goes into itself', () => {
  const ps = P('F/x', 'B');
  assert.deepEqual(after(ps, 'F/x', { path: 'F', where: 'after' }), ['x', 'B']);
  assert.equal(drop(ps, { spaceId: 'w', node: at(ps, 'F') }, { spaceId: 'w', path: 'F/x', where: 'after' }), null);
  assert.equal(drop(ps, { spaceId: 'w', node: at(ps, 'B') }, { spaceId: 'w', path: 'B', where: 'before' }), null);
});
test('a project dropped on a project is nested in it, with everything it holds', () => {
  assert.deepEqual(after(P('Resources', 'Summer Trip', 'B'), 'Resources', { path: 'Summer Trip', where: 'into' }), [['Summer Trip*', ['Resources']], 'B']);
  assert.deepEqual(after(P('F', 'F/x', 'B'), 'F', { path: 'B', where: 'into' }), [['B*', [['F*', ['x']]]]]);
  assert.deepEqual(after(P('B', 'B/x'), 'B/x', { path: 'B', where: 'after' }), ['B', 'x']); // and out again
});
test('scattered folders keep their visible order', () => {
  assert.deepEqual(after(P('F/a', 'X', 'F/b', 'M'), 'M', { path: 'F', where: 'after' }), [['F', ['a', 'b']], 'M', 'X']);
});
test('moving to another workspace takes a whole folder along', () => {
  const ps = [...P('F/x', 'F/y'), { id: 'h', name: 'H', spaceId: 'h', space: 'Home' }];
  const m = drop(ps, { spaceId: 'w', node: at(ps, 'F') }, { spaceId: 'h', path: '', where: 'into' });
  assert.deepEqual(m, { spaceId: 'h', path: 'F', before: 'h', items: [{ id: 'f/x', name: 'F/x' }, { id: 'f/y', name: 'F/y' }] });
});
test('renaming a folder renames everything in it', () => {
  const ps = P('F', 'F/x', 'F / y');
  assert.deepEqual(renamed(tree(ps)[0], 'G/H').map((i) => i.name), ['G/H', 'G/H/x', 'G/H/y']);
});
test('a nested name in Unsorted is not taken for a workspace', () => {
  const t = groupTitle({ name: 'Unsorted', icon: '' }, 'Trip/ferry');
  assert.deepEqual(parseTitle(t, [{ name: 'Unsorted', icon: '' }]), { space: 'Unsorted', name: 'Trip/ferry' });
});
test('workspaces: bookmark order, Unsorted always last', () => {
  const S = (...ids) => ids.map((id) => ({ id, fixed: id === 'U' }));
  const go = (ids, id, home, where) => { const m = dropSpace(S(...ids), id, { home, where }); return m && ordered(S(...ids), m).map((s) => s.id).join(''); };
  assert.equal(ordered(S('W', 'U', 'H')).map((s) => s.id).join(''), 'WHU');
  assert.equal(go('WHA', 'A', 'W', 'before'), 'AWH');
  assert.equal(go('WHA', 'W', 'H', 'after'), 'HWA');
  assert.equal(go('WUH', 'W', 'H', 'after'), 'HWU'); // stored in the middle, shown last
  assert.equal(go('WUH', 'W', 'U', 'before'), 'HWU');
  assert.equal(go('WUH', 'W', 'U', 'after'), 'HWU');
  assert.deepEqual(dropSpace(S(...'WUH'), 'W', { home: 'H', where: 'after' }), { id: 'W', before: null });
  for (const [id, home, where] of [['W', 'W', 'after'], ['W', 'H', 'before'], ['H', 'W', 'after'], ['U', 'W', 'before'], ['W', 'gone', 'after']]) assert.equal(go('WHU', id, home, where), null); // no change
});

const PF = (...names) => P(...names).map((p) => ({ ...p, folder: isFolderName(p.name) }));
test('a folder made by hand is there without projects, and stays when the last one leaves', () => {
  assert.deepEqual([isFolderName('F/'), isFolderName('F/x'), isFolderName('/'), isFolderName('F')], [true, false, false, false]);
  const [f] = tree(PF('F/', 'B'));
  assert.deepEqual([f.name, f.project, f.kids, inside(f).map((p) => p.name)], ['F', null, [], ['F/']]);
  assert.deepEqual(after(PF('F/', 'B'), 'B', { path: 'F', where: 'into' }), [['F', ['B']]]);
  assert.deepEqual(after(PF('F/', 'F/x', 'B'), 'F/x', { path: 'B', where: 'after' }), ['F', 'B', 'x']);
});
test('a folder made by hand is moved and renamed as a folder, with what is in it', () => {
  const ps = PF('F/', 'F/x', 'F/G/', 'B');
  assert.deepEqual(renamed(at(ps, 'F'), 'H').map((i) => i.name), ['H/', 'H/x', 'H/G/']);
  assert.deepEqual(after(ps, 'F', { path: 'B', where: 'after' }), ['B', ['F', ['x', 'G']]]);
  assert.deepEqual(after(PF('E/', 'F/', 'F/x'), 'E', { path: 'F', where: 'into' }), [['F', ['E', 'x']]]);
});

test('sorting goes one level down: deeper and elsewhere everything stays', () => {
  const ps = P('Zoo', 'b/two', 'élan', 'ST-3105', 'b/One', 'ST-245', 'b/deep/y', 'b/deep/X', 'Fox');
  const by = (path) => show(tree(sorted(ps, path).map((id) => ps.find((p) => p.id === id))));
  assert.deepEqual(by(''), [['b', ['two', 'One', ['deep', ['y', 'X']]]], 'élan', 'Fox', 'ST-245', 'ST-3105', 'Zoo']);
  assert.deepEqual(by('b'), ['Zoo', ['b', [['deep', ['y', 'X']], 'One', 'two']], 'élan', 'ST-3105', 'ST-245', 'Fox']);
  assert.deepEqual(by('b/deep'), ['Zoo', ['b', ['two', 'One', ['deep', ['X', 'y']]]], 'élan', 'ST-3105', 'ST-245', 'Fox']);
  assert.equal(sorted(ps, 'gone').length, ps.length);
});
test('sorting keeps what belongs together: a project with others inside, and a folder made by hand', () => {
  const ps = [...P('Trip/b', 'Trip', 'Trip/a', 'Car'), { id: 'hand', name: 'Boat/', folder: true, spaceId: 'w' }];
  assert.deepEqual(sorted(ps), ['hand', 'car', 'trip', 'trip/b', 'trip/a']);
  assert.deepEqual(sorted(ps, 'Trip'), ['trip', 'trip/a', 'trip/b', 'car', 'hand']);
});
test('tabs are sorted by title, without the number of unread messages', () => {
  const t = (...titles) => titles.map((title) => ({ title })).sort(byTitle).map((b) => b.title);
  assert.deepEqual(t('(3) Mail', 'news 10', 'News 9', 'Zebra', 'apple'), ['apple', '(3) Mail', 'News 9', 'news 10', 'Zebra']);
});
