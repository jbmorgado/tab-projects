// The words of project pages, for the search. They come from the text of the pages, so they are stored encrypted, and so are the
// addresses they belong to. Each browser makes its own keys. Scripts can use those but not read them out; the browser does keep
// them in the same profile, in IndexedDB, so this doesn't stop a program that copies and takes apart the whole profile.
import { wordsKey } from './text.js';

const PREFIX = 'x:'; // + a keyed hash of the address -> {at, long, data}
const utf8 = new TextEncoder();
const toText = (bytes) => btoa(Array.from(new Uint8Array(bytes), (b) => String.fromCharCode(b)).join(''));
const toBytes = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export const makeKeys = async () => ({
  words: await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  ids: await crypto.subtle.generateKey({ name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
});
export const idOf = async (keys, url) => PREFIX + toText(await crypto.subtle.sign('HMAC', keys.ids, utf8.encode(wordsKey(url))));

export async function seal(keys, url, words, at = Date.now()) {
  const id = await idOf(keys, url);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = utf8.encode(JSON.stringify({ key: wordsKey(url), words }));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(id) }, keys.words, plain);
  return [id, { at, long: words.length > 200, data: toText(iv) + toText(data) }]; // 12 bytes are 16 characters
}
/** -> {key, words}, or null if it can't be read. Then the page is simply read again the next time it is open. */
export async function unseal(keys, id, entry) {
  try {
    const iv = toBytes(entry.data.slice(0, 16));
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: utf8.encode(id) }, keys.words, toBytes(entry.data.slice(16)));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch { return null; }
}

// ---- In the browser ----

const done = (request) => new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });
async function loadKeys() {
  const opening = indexedDB.open('words', 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore('keys');
  const db = await done(opening);
  try {
    const found = await done(db.transaction('keys').objectStore('keys').get('own'));
    if (found) return found;
    const made = await makeKeys();
    const store = db.transaction('keys', 'readwrite').objectStore('keys');
    const other = await done(store.get('own')); // the popup and the worker may both be the first
    if (other) return other;
    await done(store.put(made, 'own'));
    return made;
  } finally { db.close(); }
}
let loading;
const ownKeys = () => (loading ??= loadKeys().catch((e) => { loading = null; throw e; }));

const { local } = globalThis.chrome?.storage ?? {};
/** Words from before 0.14 were stored as they are. */
const isOld = (k) => k.startsWith('w:');

/** Has this page been read within the time given? Pages with few words were probably still loading. */
export async function isRead(url, within) {
  const id = await idOf(await ownKeys(), url);
  const entry = (await local.get(id))[id];
  return !!entry?.long && entry.at > Date.now() - within;
}
export async function saveWords(url, words) {
  const [id, entry] = await seal(await ownKeys(), url, words);
  await local.set({ [id]: entry });
}
/** {wordsKey(url): {words}} of every page. */
export async function readWords() {
  const keys = await ownKeys();
  const entries = Object.entries(await local.get(null)).filter(([k]) => k.startsWith(PREFIX));
  const read = await Promise.all(entries.map(([id, entry]) => unseal(keys, id, entry)));
  return Object.fromEntries(read.filter(Boolean).map(({ key, words }) => [key, { words }]));
}
/** Forget the words of every page but these. */
export async function keepWords(urls) {
  const keys = await ownKeys();
  const keep = new Set(await Promise.all(urls.map((url) => idOf(keys, url))));
  const stale = Object.keys(await local.get(null)).filter((k) => isOld(k) || (k.startsWith(PREFIX) && !keep.has(k)));
  if (stale.length) await local.remove(stale);
}
/**
 * Encrypts what an older version stored, and takes it out of the files as well: a removed value stays in those until the browser
 * tidies them up, some day. Only emptying the storage deletes the files, so everything else is written back. `clean` says it was done.
 */
export async function encryptOld() {
  const all = await local.get(null);
  const old = Object.entries(all).filter(([k]) => isOld(k));
  if (all.clean && !old.length) return;
  const keys = await ownKeys();
  const rest = Object.fromEntries(Object.entries(all).filter(([k]) => !isOld(k)));
  const sealed = await Promise.all(old.map(([k, { at, words }]) => seal(keys, k.slice(2), words || '', at)));
  // Not one after the other: both are on their way before anything can stop this worker.
  await Promise.all([local.clear(), local.set({ ...rest, ...Object.fromEntries(sealed), clean: true })]);
}
