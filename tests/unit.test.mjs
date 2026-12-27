import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLog, wasDeleted } from '../src/savedGroups.js';
import { MAX_KEYWORDS, groupTitle, keywords, parseTitle, pickOther, search, wordsKey } from '../src/text.js';

const spaces = [{ id: '1', name: 'AI', icon: '🤖' }, { id: '2', name: 'Work', icon: '' }];

test('group titles are read with either separator, any case, with or without an icon', () => {
  for (const t of ['AI/Tests', 'AI · Tests', '🤖 AI · Tests', 'ai / Tests', '🧠 AI · Tests'])
    assert.deepEqual(parseTitle(t, spaces), { space: 'AI', name: 'Tests' }, t);
  assert.deepEqual(parseTitle('Work/CI/CD', spaces), { space: 'Work', name: 'CI/CD' });
  assert.deepEqual(parseTitle('Loose', spaces), { space: 'Unsorted', name: 'Loose' });
  assert.equal(parseTitle('Work/', spaces).name, '');
});
test('a title survives a round trip', () => {
  assert.deepEqual(parseTitle(groupTitle(spaces[0], 'Tests'), spaces), { space: 'AI', name: 'Tests' });
  assert.equal(groupTitle({ name: 'Unsorted', icon: '' }, 'Loose'), 'Loose');
});
test('keywords are capped, ranked, unaccented and skip filler', () => {
  const k = keywords('the Público público the capacitor').split(' ');
  assert.deepEqual(k, ['publico', 'capacitor']);
  assert.equal(keywords(Array.from({ length: 900 }, (_, i) => 'word' + i).join(' ')).split(' ').length, MAX_KEYWORDS);
});
test('search prefers names, then titles, then page text', () => {
  const p = { id: 'p', space: 'Work', name: 'Trip', pages: [{ title: 'Ferry', url: 'https://x.test/a#top' }] };
  const words = { [wordsKey('https://x.test/a')]: { words: 'cabin luggage' } };
  assert.equal(search([p], 'work trip', words)[0].hit, undefined);
  assert.equal(search([p], 'ferry', words)[0].inText, undefined);
  assert.equal(search([p], 'trip luggage', words)[0].inText, true);
  assert.equal(search([p], 'submarine', words).length, 0);
});

test('projects stay in the "Other bookmarks" that already holds them', () => {
  const local = { id: '2', folderType: 'other', syncing: false };
  const account = { id: '57', folderType: 'other', syncing: true };
  const bar = { id: '1', folderType: 'bookmarks-bar', syncing: false };
  assert.equal(pickOther([bar, local]).id, '2');
  assert.equal(pickOther([bar, local, account], ['2']).id, '2'); // signing in must not hide existing projects
  assert.equal(pickOther([bar, local, account], ['2', '57']).id, '57');
  assert.equal(pickOther([bar, local, account]).id, '57');
  assert.equal(pickOther([{ id: '1' }, { id: '2' }]).id, '2'); // browsers from before folder types
});

// Recorded from Brave 158: groups s1..s6 with one tab each. Odd ones ended by closing that tab, even ones by "Delete group".
test('the browser’s log tells Delete from closing the last tab', () => {
  const log = parseLog(new Uint8Array(readFileSync(new URL('./fixtures/saved-groups.log', import.meta.url))));
  // How far the log had been written just before each group ended.
  for (const [i, seen] of [6, 12, 17, 23, 28, 34].entries()) {
    assert.equal(wasDeleted(log, `s${i + 1}`, seen), i % 2 === 1, `s${i + 1}`);
    assert.equal(wasDeleted(log, `s${i + 1}`, seen + 2), false, 'an old deletion is not a new one');
  }
  assert.equal(wasDeleted(log, 'something else', 0), false);
});
test('a half-written log is read up to the break', () => {
  const bytes = new Uint8Array(readFileSync(new URL('./fixtures/saved-groups.log', import.meta.url)));
  assert.ok(parseLog(bytes.subarray(0, bytes.length - 11)).length > 0);
  assert.deepEqual(parseLog(new Uint8Array(5)), []);
});
test('a drawn icon is an emoji in group titles', () => {
  assert.equal(groupTitle({ name: 'Work', icon: 'icon:briefcase', sign: '💼' }, 'X'), '💼 Work · X');
  assert.equal(groupTitle({ name: 'Work', icon: '💼' }, 'X'), '💼 Work · X');
});

test('workspace style survives being stored as a link', async () => {
  const { styleUrl, readStyle, isStyle } = await import('../src/text.js');
  for (const x of [{ color: 'red', icon: '👩‍💻' }, { color: 'cyan', icon: 'icon:home' }, { color: 'grey', icon: '' }]) assert.deepEqual(readStyle(styleUrl(x), 'A'), x);
  assert.equal(isStyle('https://example.com/'), false);
  assert.deepEqual(readStyle(undefined, 'Work'), readStyle('about:blank#x', 'Work'));
  assert.equal(readStyle(undefined, 'Unsorted').color, 'grey');
});
