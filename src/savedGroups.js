// Tells "Delete group" from "Close group". Extensions get identical events for both, but the browser's own record of
// saved groups differs: Close leaves it alone, Delete erases it. That record is a LevelDB write-ahead log in the profile
// folder, readable once the user turns on "Allow access to file URLs".
const { storage } = globalThis.chrome ?? {};
const PREFIX = 'saved_tab_group-dt-';
const BLOCK = 32768;
const text = new TextDecoder();

function varint(b, p) {
  let r = 0, m = 1, c;
  do { c = b[p++]; r += (c & 127) * m; m *= 128; } while (c > 127);
  return [r, p];
}
/** The length-delimited fields of a protobuf message: {fieldNumber: bytes}. */
function fields(b) {
  const out = {};
  for (let p = 0, tag, n; p < b.length;) {
    [tag, p] = varint(b, p);
    if ((tag & 7) === 2) { [n, p] = varint(b, p); out[tag >> 3] = b.subarray(p, p + n); p += n; }
    else if ((tag & 7) === 0) [, p] = varint(b, p);
    else p += (tag & 7) === 1 ? 8 : 4;
  }
  return out;
}

/** Every write to a saved group, oldest first: {seq, guid, deleted, title}. Tab records are skipped. */
export function parseLog(bytes) {
  const out = [];
  let parts = [];
  for (let i = 0; i + 7 <= bytes.length;) {
    const left = BLOCK - (i % BLOCK);
    if (left < 7) { i += left; continue; }
    const size = bytes[i + 4] | (bytes[i + 5] << 8);
    const type = bytes[i + 6];
    if (!type || i + 7 + size > bytes.length) break; // the unfinished end of the file
    parts.push(bytes.subarray(i + 7, i + 7 + size));
    i += 7 + size;
    if (type !== 1 && type !== 4) continue; // first or middle piece of a longer record
    const rec = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
    parts.reduce((at, x) => (rec.set(x, at), at + x.length), 0);
    parts = [];
    const view = new DataView(rec.buffer);
    const first = Number(view.getBigUint64(0, true));
    for (let k = 0, p = 12, n; k < view.getUint32(8, true); k++) {
      const deleted = rec[p++] === 0;
      [n, p] = varint(rec, p);
      const key = text.decode(rec.subarray(p, p + n));
      p += n;
      let value;
      if (!deleted) { [n, p] = varint(rec, p); value = rec.subarray(p, p + n); p += n; }
      if (!key.startsWith(PREFIX)) continue;
      const guid = key.slice(PREFIX.length);
      if (deleted) { out.push({ seq: first + k, guid, deleted }); continue; }
      const group = fields(fields(value)[2] || [])[4]; // field 4 = a group, field 5 = a tab
      if (group) out.push({ seq: first + k, guid, deleted, title: text.decode(fields(group)[2] || new Uint8Array()) });
    }
  }
  return out;
}

/**
 * Did the user delete the group with this title since `baseline`? When a group ends because its tabs were closed or
 * ungrouped, the browser updates the record immediately before erasing it. Delete erases it without that update.
 */
export function wasDeleted(log, title, baseline, titles = {}) {
  const names = { ...titles };
  for (const r of log) if (!r.deleted) names[r.guid] = r.title;
  return log.some((r) => r.deleted && r.seq > baseline && names[r.guid] === title
    && !log.some((q) => !q.deleted && q.guid === r.guid && q.seq === r.seq - 1 && q.seq > baseline));
}

// ---- Finding and reading the file ----

const grab = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());
const names = async (dir) => {
  try { return [...text.decode(await grab(dir)).matchAll(/addRow\(("(?:[^"\\]|\\.)*")/g)].map((m) => JSON.parse(m[1])).filter((n) => n !== '..'); }
  catch { return []; }
};
const join = (dir, name) => `${dir}${encodeURIComponent(name)}/`;
const path = (dir, p) => dir + p.split('/').map(encodeURIComponent).join('/') + '/';
const logs = async (dir) => Promise.all((await names(dir)).filter((n) => n.endsWith('.log')).map((n) => grab(dir + n)));

const PLACES = {
  mac: ['file:///Users/', ['Library/Application Support/BraveSoftware/Brave-Browser', 'Library/Application Support/Google/Chrome']],
  linux: ['file:///home/', ['.config/BraveSoftware/Brave-Browser', '.config/google-chrome']],
  win: ['file:///C:/Users/', ['AppData/Local/BraveSoftware/Brave-Browser/User Data', 'AppData/Local/Google/Chrome/User Data']],
};

/** Find this very profile: write a random mark to our own storage, then look for the profile whose copy has it. */
async function findProfile() {
  const { browserFolders = [] } = await storage.local.get('browserFolders'); // for a custom --user-data-dir
  const [home, apps] = PLACES[(await chrome.runtime.getPlatformInfo()).os] || ['', []];
  const roots = [...browserFolders];
  if (home) for (const user of await names(home)) for (const app of apps) roots.push(path(join(home, user), app));
  const mark = crypto.randomUUID();
  await storage.local.set({ profileMark: mark });
  await new Promise((r) => setTimeout(r, 500));
  for (const root of roots) {
    for (const profile of (await names(root)).filter((n) => n === 'Default' || n.startsWith('Profile '))) {
      const own = path(join(root, profile), `Local Extension Settings/${chrome.runtime.id}`);
      if ((await logs(own)).some((b) => new TextDecoder('latin1').decode(b).includes(mark))) return join(root, profile);
    }
  }
  return null;
}

export const allowed = () => chrome.extension.isAllowedFileSchemeAccess();

export async function readLog() {
  if (!(await allowed())) return null;
  let { profileDir } = await storage.local.get('profileDir');
  const read = async () => (await logs(path(profileDir, 'Sync Data/LevelDB'))).flatMap(parseLog).sort((a, b) => a.seq - b.seq);
  if (profileDir) { const log = await read().catch(() => []); if (log.length) return log; }
  // Not found means an unusual setup: look again next session, not after every change.
  const { searched } = await storage.session.get('searched');
  if (searched) return null;
  await storage.session.set({ searched: true });
  profileDir = await findProfile();
  if (!profileDir) return null;
  await storage.local.set({ profileDir });
  return read();
}

/** Remember how far the log has been read, and the names of the groups in it. */
export async function note() {
  const log = await readLog().catch(() => null);
  if (!log?.length) return;
  const { groupNames = {} } = await storage.local.get('groupNames');
  for (const r of log) if (r.deleted) delete groupNames[r.guid]; else groupNames[r.guid] = r.title;
  await storage.local.set({ groupNames });
  await storage.session.set({ logSeq: log.at(-1).seq });
}

/** What was known before a group ended. Take it at once: a later note() would already include the deletion. */
export const baseline = async () => ({ ...(await storage.session.get('logSeq')), ...(await storage.local.get('groupNames')) });

/** Ask a few times: the browser writes the record shortly after it closes the tabs. */
export async function checkDeleted(title, { logSeq, groupNames }) {
  if (logSeq == null) return false; // nothing to compare with, so keep the project
  for (const wait of [200, 600, 1500]) {
    await new Promise((r) => setTimeout(r, wait));
    const log = await readLog().catch(() => null);
    if (log && wasDeleted(log, title, logSeq, groupNames)) return true;
  }
  return false;
}
