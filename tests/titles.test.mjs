// Titles of the tab groups: the icon stands for the workspace where it can.
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupTitle, parseGroup, withBadges, pinnedIn } from '../src/text.js';

const S = (...list) => withBadges(list.map(([name, icon = '', sign = '']) => ({ name, icon, sign })));
const spaces = S(['AI', '🧠'], ['Home', 'icon:house', '🏠'], ['Work'], ['Kitchen', '👨‍🍳'], ['Unsorted']);
const title = (name, project, all = spaces) => groupTitle(all.find((s) => s.name === name), project);
const read = (t, home, all = spaces) => Object.values(parseGroup(t, all, home)).join(' | ');

test('the icon replaces the name of the workspace, folders stay', () => {
  assert.equal(title('AI', 'Tests'), '🧠 Tests');
  assert.equal(title('AI', 'projects/old/Tests'), '🧠 projects/old/Tests');
  assert.equal(title('Home', 'Trip'), '🏠 Trip');
});
test('the name stays where there is no icon, or none of its own', () => {
  assert.equal(title('Work', 'Tests'), 'Work · Tests');
  const twins = S(['AI', '🧠'], ['Study', 'icon:brain', '🧠'], ['Odd', 'A']);
  assert.equal(title('AI', 'x', twins), '🧠 AI · x');
  assert.equal(title('Study', 'x', twins), '🧠 Study · x');
  assert.equal(title('Odd', 'x', twins), 'A Odd · x'); // "A level" is not in Odd
  assert.equal(read('A level', undefined, twins), 'Unsorted | A level');
});
test('every title reads back as the same workspace and project', () => {
  for (const all of [spaces, S(['AI', '🧠'], ['Home', '🧠'])])
    for (const s of all) for (const n of ['Tests', 'projects/Tests', 'Home/x', 'AI/x', 'Work · x', '🎉 Party']) {
      if (s.name === 'Unsorted' && n === '🎉 Party') continue;
      assert.equal(read(groupTitle(s, n), undefined, all), `${s.name} | ${n}`);
    }
});
test('titles from before, and typed ones, are still understood', () => {
  for (const t of ['🧠 AI · Tests', 'AI · Tests', 'ai/Tests', '🧠Tests', '🧠 ai/Tests', '🤖 AI · Tests']) assert.equal(read(t), 'AI | Tests', t);
  assert.equal(read('❤️ x', undefined, S(['Love', '❤'])), 'Love | x'); // with or without the mark for "in colour"
  assert.equal(read('👨 x'), 'Unsorted | 👨 x'); // not the cook, whose emoji starts with it
  assert.equal(read('New/Tests'), 'New | Tests');
});
test('a saved group that gets another name stays in its workspace, unless that is the name of another one', () => {
  assert.equal(read('Papers', 'AI'), 'AI | Papers');
  assert.equal(read('projects/Papers', 'AI'), 'AI | projects/Papers');
  assert.equal(read('Home/Papers', 'AI'), 'Home | Papers');
  assert.equal(read('🏠 Papers', 'AI'), 'Home | Papers');
  assert.equal(read('Unsorted/Papers', 'AI'), 'Unsorted | Papers');
});
test('a name that is still being typed is empty', () => {
  for (const [t, home] of [['🧠'], ['🧠 '], ['Work/'], ['projects/', 'AI'], ['Home/', 'AI']]) assert.equal(parseGroup(t, spaces, home).name, '', t);
});

test('which links are open as a pinned tab', () => {
  const is = pinnedIn([{ pinned: true, url: 'https://web.whatsapp.com/login/' }, { pinned: true, url: 'https://docs.example/d/1/edit?gid=0#gid=0' }, { pinned: false, url: 'https://x.example/' }, { pinned: true, url: '' }]);
  assert.deepEqual(['https://web.whatsapp.com/', 'https://docs.example/d/1/edit?gid=0', 'https://docs.example/d/2/edit?gid=0', 'https://x.example/', 'https://web.whatsapp.com/other', 'nonsense'].map(is), [true, true, false, false, false, false]);
  assert.equal(pinnedIn([])('https://x.example/'), false);
});
