import test from 'node:test';
import assert from 'node:assert/strict';
import { draggedPlace, planStrip, ranks } from '../src/strip.js';

const spaces = [{ id: 'u', name: 'Unsorted', fixed: true }, { id: 'w', name: 'Work' }, { id: 'h', name: 'Home' }];
const p = (id, spaceId, name) => ({ id, spaceId, name, space: spaces.find((s) => s.id === spaceId).name });
const projects = [p('1', 'w', 'A'), p('2', 'h', 'Shed'), p('3', 'w', 'Trips/Ferry'), p('4', 'w', 'B'), p('5', 'w', 'Trips/Boat'), p('6', 'u', 'X')];
// "P" pinned, "." loose, a letter for a tab of that group
const strip = (s) => [...s].map((c, i) => ({ id: i, pinned: c === 'P', groupId: /[a-z]/.test(c) ? c.charCodeAt() : -1 }));
/** Do the moves the way the browser does. */
const after = (s, rank) => {
  let list = strip(s).map((t) => ({ ...t, c: s[t.id] }));
  const { loose, groups } = planStrip(strip(s), rank);
  list = [...list.filter((t) => !loose.includes(t.id)), ...loose.map((id) => list.find((t) => t.id === id))];
  for (const { id, index } of groups) {
    const block = list.filter((t) => t.groupId === id);
    list = list.filter((t) => t.groupId !== id);
    list.splice(index, 0, ...block);
  }
  return list.map((t) => t.c).join('');
};
const rank = (g) => (g <= 102 ? g : Infinity); // a to f are projects

test('ranks follow the plugin: workspaces, then folders where their first project is, Unsorted last', () => {
  const r = ranks(spaces, projects);
  assert.deepEqual(Object.keys(r).sort((a, b) => r[a] - r[b]), ['1', '3', '5', '4', '2', '6']);
});
test('a strip that is right is left alone', () => assert.deepEqual(planStrip(strip('PPaabccz..'), rank), { loose: [], groups: [] }));
test('groups in order, unsaved groups after them, loose tabs last, pinned ones untouched', () => {
  assert.equal(after('PP.cc.zab.', rank), 'PPabccz...');
  assert.equal(after('baa', rank), 'aab');
  assert.equal(after('.a', rank), 'a.');
  assert.equal(after('..', rank), '..');
  assert.equal(after('zya', rank), 'azy');
});
test('a group dragged in the strip goes next to its sibling', () => {
  const m = draggedPlace(projects, '4', ['4', '1', '2']);
  assert.deepEqual(m, { before: '1', items: [{ id: '4', name: 'B' }] });
  assert.equal(draggedPlace(projects, '1', ['4', '2', '1']).before, null); // after B, which is the last one of Work
});
test('…inside a folder too', () => assert.deepEqual(draggedPlace(projects, '5', ['5', '3']), { before: '3', items: [{ id: '5', name: 'Trips/Boat' }] }));
test('a drag that says nothing about the order in its workspace changes nothing', () => {
  assert.equal(draggedPlace(projects, '2', ['2', '1', '4']), null); // the only one of Home
  assert.equal(draggedPlace(projects, '1', ['1', '2', '4']), null); // still in front of B
  assert.equal(draggedPlace(projects, '9', ['9', '1']), null); // unknown
});
