import test from 'node:test';
import assert from 'node:assert/strict';
import { idOf, makeKeys, seal, unseal } from '../src/words.js';

const url = 'https://bank.test/account?n=1';
test('what is stored shows neither the words nor the address, and reads back', async () => {
  const keys = await makeKeys();
  const [id, entry] = await seal(keys, url + '#part', 'savings zeppelin Público');
  const stored = JSON.stringify({ [id]: entry });
  for (const plain of ['bank', 'account', 'savings', 'zeppelin', btoa('zeppelin').slice(0, 8)]) assert.ok(!stored.includes(plain), plain);
  assert.equal(id, await idOf(keys, url)); // the #fragment is the same page
  assert.deepEqual(await unseal(keys, id, JSON.parse(stored)[id]), { key: 'w:' + url, words: 'savings zeppelin Público' });
});
test('the same page twice looks different, and 300 long words fit', async () => {
  const keys = await makeKeys();
  const words = Array.from({ length: 300 }, (_, i) => `${'x'.repeat(28)}${i}`).join(' ');
  const [a, b] = [await seal(keys, url, words), await seal(keys, url, words)];
  assert.notEqual(a[1].data, b[1].data);
  assert.equal((await unseal(keys, ...a)).words, words);
});
test('without the key, or when it was changed or put with another page, there are simply no words', async () => {
  const keys = await makeKeys();
  const [id, entry] = await seal(keys, url, 'savings');
  assert.equal(await unseal(await makeKeys(), id, entry), null);
  assert.equal(await unseal(keys, await idOf(keys, 'https://other.test/'), entry), null);
  assert.equal(await unseal(keys, id, { ...entry, data: 'AAAA' + entry.data.slice(4) }), null);
  assert.equal(await unseal(keys, id, { at: 1 }), null);
});
test('the keys can be used but not taken out', async () => {
  for (const k of Object.values(await makeKeys())) await assert.rejects(crypto.subtle.exportKey('raw', k));
});
