import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { iconSet } from '../build/icons.js';
import { PICKS } from '../src/popup/picks.js';
import { PLAIN, signOf } from '../src/signs.js';
import { groupTitle, parseTitle } from '../src/text.js';

const all = Object.keys(iconSet());
test('every suggested icon has an emoji for the tab strip, and nearly every other one', () => {
  assert.deepEqual(Object.values(PICKS).flat().filter((n) => signOf(`icon:${n}`) === PLAIN), []);
  const without = all.filter((n) => signOf(`icon:${n}`) === PLAIN);
  assert.ok(without.length < all.length / 8, `${without.length}: ${without.join(' ')}`);
});
test('no name is listed twice, and a longer name wins over a shorter one', () => {
  const names = [...readFileSync(new URL('../src/signs.js', import.meta.url), 'utf8').matchAll(/'[^']+': '([^']+)'/g)].flatMap((m) => m[1].split(' '));
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
  assert.deepEqual(['cloud-moon', 'cloud-snow', 'home', 'house-wifi'].map(signOf), ['☁️', '🌨️', '🏠', '🏠']);
});
test('a title with the emoji reads back as the same workspace and project, also where the workspace is unknown', () => {
  for (const n of [...all, 'home', 'study']) {
    const space = { name: 'Work', icon: `icon:${n}`, sign: signOf(n) };
    const title = groupTitle(space, 'X');
    assert.equal(title, `${space.sign} Work · X`);
    for (const known of [[space], []]) assert.deepEqual(parseTitle(title, known), { space: 'Work', name: 'X' }, title);
  }
});
