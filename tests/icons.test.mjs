import test from 'node:test';
import assert from 'node:assert/strict';
import { iconSet } from '../build/icons.js';
import { PICKS, findIcons } from '../src/popup/picks.js';

const set = iconSet();
test('every suggested icon exists, once', () => {
  const all = Object.values(PICKS).flat();
  assert.deepEqual(all.filter((n) => !set[n]), []);
  assert.equal(new Set(all).size, all.length);
});
test('icons are found by name first, then by what they stand for', () => {
  assert.equal(findIcons(set, 'house')[0], 'house');
  assert.ok(findIcons(set, 'money').includes('wallet'));
  assert.ok(findIcons(set, 'hol').length > 0);
  assert.deepEqual(findIcons(set, 'zzzz'), []);
});
test('drawings meant for buttons are left out', () => {
  assert.deepEqual(['arrow-up', 'align-left', 'chevron-down', 'text-cursor', 'user-plus', 'wifi-off'].filter((n) => set[n]), []);
  assert.ok(Object.keys(set).length > 1000);
});
