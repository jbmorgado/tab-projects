import test from 'node:test';
import assert from 'node:assert/strict';
import { plan } from '../src/merge.js';

const T = (id, url, busy) => ({ id, url, busy });
const M = (id, url) => ({ id, url, title: url });
const base = [{ b: 'x', u: 'X' }, { b: 'y', u: 'Y' }];
const pairs = { 1: 'x', 2: 'y' };
const run = (tabs, marks, more = {}) => plan({ tabs, marks, base, pairs, ...more });
const quiet = (p) => ['create', 'update', 'keepCopy', 'trash', 'navigate', 'open', 'close'].filter((k) => p[k].length);

test('nothing changed, nothing to do', () => assert.deepEqual(quiet(run([T(1, 'X'), T(2, 'Y')], [M('x', 'X'), M('y', 'Y')])), []));
test('changes made here go to the bookmarks', () => {
  const p = run([T(1, 'X2'), T(3, 'NEW')], [M('x', 'X'), M('y', 'Y')]);
  assert.deepEqual([p.update[0].b, p.update[0].tab.url, p.create[0].url, p.trash], ['x', 'X2', 'NEW', ['y']]);
  assert.deepEqual(p.order.filter((k) => k !== 'y'), ['x', 'tab:3']);
});
test('changes made elsewhere go to the tabs', () => {
  const p = run([T(1, 'X'), T(2, 'Y')], [M('x', 'X2'), M('n', 'NEW')]);
  assert.deepEqual(quiet(p), ['navigate', 'open', 'close']);
  assert.deepEqual([p.navigate, p.open[0].id, p.close], [[{ tab: 1, url: 'X2' }], 'n', [2]]);
});
test('a computer with old tabs never overwrites newer bookmarks, also after a restart', () => {
  for (const pp of [pairs, null]) {
    const p = run([T(1, 'X'), T(2, 'Y')], [M('n', 'NEW'), M('x', 'X9')], { pairs: pp });
    assert.deepEqual([p.create, p.update, p.trash], [[], [], []]);
    assert.deepEqual([p.navigate[0].url, p.close, p.open[0].id], ['X9', [2], 'n']);
  }
});
test('both added a tab: both are kept', () => {
  const p = run([T(1, 'X'), T(2, 'Y'), T(3, 'HERE')], [M('x', 'X'), M('y', 'Y'), M('n', 'THERE')]);
  assert.deepEqual([p.create[0].url, p.open[0].url, p.order.length], ['HERE', 'THERE', 4]);
});
test('both changed the same tab: this one wins, the other is kept as a copy', () => {
  const p = run([T(1, 'MINE'), T(2, 'Y')], [M('x', 'THEIRS'), M('y', 'Y')]);
  assert.deepEqual([p.keepCopy[0].url, p.update[0].tab.url, p.navigate], ['THEIRS', 'MINE', []]);
});
test('changed here, removed there: the change survives', () => assert.equal(run([T(1, 'X2'), T(2, 'Y')], [M('y', 'Y')]).create[0].url, 'X2'));
test('the tab being looked at waits, and still catches up later', () => {
  let p = run([T(1, 'X', true), T(2, 'Y')], [M('x', 'X2'), M('y', 'Y')]);
  assert.deepEqual([quiet(p), p.waiting, p.items[0].u], [[], true, 'X']);
  p = run([T(1, 'X'), T(2, 'Y')], [M('x', 'X2'), M('y', 'Y')], { base: p.items });
  assert.equal(p.navigate[0].url, 'X2');
  p = run([T(1, 'X', true), T(2, 'Y')], [M('y', 'Y')]);
  assert.deepEqual([p.close, p.waiting], [[], true]);
});
test('a redirect is not a change', () => {
  const b = [{ b: 'x', u: 'X', shown: 'LOGIN' }];
  assert.deepEqual(quiet(run([T(1, 'LOGIN')], [M('x', 'X')], { base: b })), []);
  assert.equal(run([T(1, 'ELSE')], [M('x', 'X')], { base: b }).update[0].tab.url, 'ELSE');
});
test('order follows whoever moved', () => {
  assert.deepEqual(run([T(2, 'Y'), T(1, 'X')], [M('x', 'X'), M('y', 'Y')]).order, ['y', 'x']);
  assert.deepEqual(run([T(1, 'X'), T(2, 'Y')], [M('y', 'Y'), M('x', 'X')]).order, ['y', 'x']);
});
test('first meeting of a group and a folder: nothing is lost on either side', () => {
  const p = run([T(1, 'X'), T(5, 'A')], [M('x', 'X'), M('y', 'Y')], { base: null, pairs: null });
  assert.deepEqual([p.create[0].url, p.open[0].id, p.trash, p.close], ['A', 'y', [], []]);
});
test('two tabs on the same address stay two', () => {
  const p = plan({ tabs: [T(1, 'S'), T(2, 'S')], marks: [M('a', 'S'), M('b', 'S')], base: [{ b: 'a', u: 'S' }, { b: 'b', u: 'S' }], pairs: null });
  assert.deepEqual(quiet(p), []);
});
test('browsed on just before a restart', () => assert.equal(run([T(7, 'X'), T(8, 'Y2')], [M('x', 'X'), M('y', 'Y')], { pairs: null }).update[0].b, 'y'));
test('bookmark ids that changed do not look like deletions', () => {
  const p = run([T(1, 'X'), T(2, 'Y')], [M('x9', 'X'), M('y9', 'Y')]);
  assert.deepEqual([quiet(p), p.items.map((i) => i.b)], [[], ['x9', 'y9']]);
});
test('a change made here that sync later replaces is kept as a copy', () => {
  const b = [{ b: 'x', u: 'MINE', at: 1000 }];
  const go = (now) => run([T(1, 'MINE')], [M('x', 'THEIRS')], { base: b, now });
  assert.deepEqual([go(2000).keepCopy[0].url, go(2000).navigate[0].url], ['MINE', 'THEIRS']);
  assert.equal(go(1000 + 6e5).keepCopy.length, 0); // long since synced: the other computer simply browsed on
  b[0].off = true; // changed without a connection, so it may not have been synced for hours
  assert.equal(go(1000 + 6e5).keepCopy[0].url, 'MINE');
  assert.equal(run([T(1, 'X2')], [M('x', 'X')], { base: [{ b: 'x', u: 'X' }], now: 5, offline: true }).items[0].off, true);
  assert.equal(run([T(1, 'X2'), T(2, 'Y')], [M('x', 'X'), M('y', 'Y')], { now: 5 }).items[0].at, 5);
});
test('emptied elsewhere closes nothing: the folder itself is about to go', () => {
  const p = run([T(1, 'X'), T(2, 'Y')], []);
  assert.deepEqual([p.close, p.create, p.waiting], [[], [], true]);
});
test('a new group with a stored project\'s name adds to it and removes nothing', () => {
  const p = run([T(9, 'X')], [M('x', 'X'), M('y', 'Y')], { pairs: null, adopted: true });
  assert.deepEqual([p.trash, p.open.map((m) => m.id)], [[], ['y']]);
});
test('…but what another computer removed meanwhile still closes', () => {
  assert.deepEqual(run([T(8, 'X'), T(9, 'Y')], [M('x', 'X')], { pairs: null, adopted: true }).close, [9]);
});
