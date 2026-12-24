// Decides how an open tab group and its bookmark folder catch up with each other. Browser sync changes the folder when
// another computer edits the project; the user changes the tabs. `base` is what both last agreed on, so it is clear
// which side moved. A computer with old tabs has not moved, and therefore never overwrites newer bookmarks.

const KEEP = 3e5; // 5 minutes: well over the time sync takes to deliver a change

/**
 * tabs:  [{id, url, busy}] in order; busy = the user is looking at it, so it must not change now
 * marks: [{id, url, title}] in order
 * base:  [{b, u, shown, at}] or null; b = bookmark id, u = agreed address, shown = where that address redirected to
 *        here, at = when this computer last changed it, off = it had no connection then
 * pairs: {tabId: bookmarkId} from this browser session, or null after a restart
 * adopted: the group was only just matched to this folder, so a missing tab doesn't mean the user closed it
 */
export function plan({ tabs, marks, base, pairs, now = 0, offline = false, adopted = false }) {
  const mine = { at: now, ...(offline && { off: true }) };
  const out = { create: [], update: [], keepCopy: [], trash: [], navigate: [], open: [], close: [], items: [], waiting: false };
  // Another computer deleting a project empties its folder first. Closing the tabs is decided once the folder is gone.
  if (base?.length && !marks.length) return { ...out, waiting: true, items: null, order: [] };

  const mark = new Map(marks.map((m) => [m.id, m]));
  // Bookmark ids can change (restored after a crash, or moved into an account): the same address is the same link.
  const fresh = marks.filter((m) => !base?.some((x) => x.b === m.id));
  const renamed = new Map();
  base = base && base.map((x) => {
    const i = mark.has(x.b) ? -1 : fresh.findIndex((m) => m.url === x.u);
    if (i < 0) return x;
    const [m] = fresh.splice(i, 1);
    renamed.set(x.b, m.id);
    return { ...x, b: m.id };
  });
  const agreed = new Map((base || []).map((x) => [x.b, x]));
  const paired = new Map(); // tab id -> bookmark id
  const used = new Set();
  const join = (t, b) => { paired.set(t.id, b); used.add(b); };

  for (const t of tabs) {
    const b = renamed.get(pairs?.[t.id]) || pairs?.[t.id];
    if (b && !used.has(b) && (mark.has(b) || agreed.has(b))) join(t, b);
  }
  const loose = () => tabs.filter((t) => !paired.has(t.id));
  for (const t of loose()) {
    const x = (base || []).find((x) => !used.has(x.b) && (x.u === t.url || x.shown === t.url));
    const m = x ? { id: x.b } : marks.find((m) => !used.has(m.id) && m.url === t.url);
    if (m) join(t, m.id);
  }
  if (!pairs) {
    // After a restart, tabs that match nothing were browsed on just before it: pair them in order if the numbers fit.
    const rest = (base || []).filter((x) => !used.has(x.b) && mark.get(x.b)?.url === x.u);
    const l = loose();
    if (rest.length === l.length) l.forEach((t, i) => join(t, rest[i].b));
  }

  for (const t of tabs) {
    const b = paired.get(t.id);
    const m = mark.get(b);
    const x = agreed.get(b) || (m && { b, u: m.url });
    const add = () => { out.create.push(t); out.items.push({ tab: t.id, u: t.url, ...mine }); };
    if (!b) { add(); continue; }
    const tabMoved = t.url !== x.u && t.url !== x.shown;
    if (!m) { // removed on another computer
      if (tabMoved) add();
      else if (t.busy) { out.waiting = true; out.items.push({ tab: t.id, ...x }); }
      else out.close.push(t.id);
      continue;
    }
    const markMoved = m.url !== x.u;
    if (tabMoved && m.url !== t.url) {
      if (markMoved) out.keepCopy.push(m); // both changed it: this one wins, the other stays recoverable
      out.update.push({ b, tab: t });
      out.items.push({ tab: t.id, b, u: t.url, ...mine });
    } else if (tabMoved || !markMoved) {
      out.items.push(tabMoved ? { tab: t.id, b, u: t.url } : { tab: t.id, ...x });
    } else if (t.busy) {
      out.waiting = true;
      out.items.push({ tab: t.id, ...x });
    } else {
      // Edited on two computers at nearly the same time: sync kept the other one, so keep a copy of ours.
      if (x.off || (x.at && now - x.at < KEEP)) out.keepCopy.push({ url: x.u, title: t.title });
      if (m.url !== t.url) out.navigate.push({ tab: t.id, url: m.url });
      out.items.push({ tab: t.id, b, u: m.url });
    }
  }
  for (const m of marks) {
    if (used.has(m.id)) continue;
    if (agreed.has(m.id) && !adopted) out.trash.push(m.id); // its tab was closed here
    else out.open.push(m); // added on another computer
  }

  // Order: whoever moved things decides; this computer if both did.
  const local = out.items.filter((i) => i.b && mark.has(i.b)).map((i) => i.b);
  const both = new Set(local);
  const theirs = marks.map((m) => m.id).filter((b) => both.has(b));
  const before = (base || []).map((x) => x.b).filter((b) => both.has(b));
  const known = local.filter((b) => agreed.has(b));
  const movedHere = !!base && known.join() !== before.join();
  const order = movedHere ? [...local] : [...theirs];
  const insertAfter = (key, previous) => {
    for (let i = previous.length - 1; i >= 0; i--) {
      const at = order.indexOf(previous[i]);
      if (at >= 0) { order.splice(at + 1, 0, key); return; }
    }
    order.unshift(key);
  };
  const all = marks.map((m) => m.id);
  for (const m of out.open) insertAfter(m.id, all.slice(0, all.indexOf(m.id)));
  const keys = out.items.map((i) => (i.b && mark.has(i.b) ? i.b : `tab:${i.tab}`));
  keys.forEach((k, i) => { if (k.startsWith('tab:')) insertAfter(k, keys.slice(0, i)); });
  return { ...out, order };
}
