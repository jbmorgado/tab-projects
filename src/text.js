// Pure helpers shared by the background worker and the popup.
export const COLORS = ['blue', 'green', 'purple', 'orange', 'red', 'cyan', 'pink', 'yellow', 'grey'];
export const UNSORTED = 'Unsorted';
export const MAX_KEYWORDS = 300;

/** Lower-case and strip accents, so "publico" finds "Público". */
export const fold = (s) => (s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/** Storage key for a page's keywords; the #fragment is the same page. */
export const wordsKey = (url) => 'w:' + url.replace(/#.*$/, '');

const STOP = new Set(
  ('the and for are but not you all any can had her was one our out has him his how its may new now old see two way who did get let say she too use ' +
    'that with have this will your from they know want been much some time very when come here just like long make many more only over such take than them well were what ' +
    'que para com uma por mais dos das como mas foi ele ela seu sua isso esta este nos nas aos entre sobre tambem quando muito').split(' '),
);

/** The most frequent words of a page: small enough to keep, enough to find it again. */
export function keywords(text) {
  const count = new Map();
  for (const [w] of fold(text).matchAll(/[\p{L}\p{N}][\p{L}\p{N}_-]{2,30}/gu)) {
    if (!STOP.has(w)) count.set(w, (count.get(w) || 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, MAX_KEYWORDS).map(([w]) => w).join(' ');
}

/** "AI/Tests", "AI · Tests" or "🤖 AI · Tests" -> {space, name}. Only the first separator counts. */
export function parseTitle(title, spaces = []) {
  const m = title.trim().match(/^(.*?)\s*(?:\/|·)\s*(.*)$/);
  if (!m || !m[1]) return { space: UNSORTED, name: (m ? m[2] : title).trim() };
  const raw = m[1].trim();
  const known = spaces.find((s) => [s.name, `${s.sign || s.icon} ${s.name}`].some((n) => fold(n) === fold(raw)));
  const bare = raw.replace(/^\p{Extended_Pictographic}[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f]*\s*/u, '');
  return { space: known?.name || bare || raw, name: m[2].trim() };
}

/** Drawn icons are stored as "icon:name". A group title is plain text, so there an emoji (`sign`, see signs.js) stands for it. */
export const isDrawn = (icon) => /^icon:/.test(icon || '');

// The emoji a title starts with, with everything that belongs to it: skin tone, joined ones, flags.
const LEAD = /^(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f]*)/u;
const leadOf = (s) => s.match(LEAD)?.[0] || '';
const same = (emoji) => emoji.replaceAll('\ufe0f', ''); // the mark for "in colour" is not always typed

/** Gives each workspace a `badge`: the emoji that stands for it on tab groups, or '' if it has none that is only its own. */
export function withBadges(spaces) {
  const signs = spaces.map((s) => {
    const sign = s.name === UNSORTED ? '' : (isDrawn(s.icon) ? s.sign : s.icon) || '';
    return leadOf(sign) === sign ? sign : ''; // a letter would also be the start of other names
  });
  return spaces.map((s, i) => ({ ...s, badge: signs.some((x, k) => k !== i && same(x) === same(signs[i])) ? '' : signs[i] }));
}

/** "🤖 Trips/Ferry", or with the workspace's name where the icon can't stand for it: "Work · Trips/Ferry". */
export function groupTitle(space, name) {
  if (space.name === UNSORTED) return /[/·]/.test(name) ? `${UNSORTED} · ${name}` : name; // or its first part would read as a workspace
  // A folder called like its own workspace: without the name in front, it would be taken for that (see parseGroup).
  if (space.badge && fold(name.split(/[/·]/)[0].trim()) !== fold(space.name)) return `${space.badge} ${name}`;
  const sign = isDrawn(space.icon) ? space.sign : space.icon;
  return `${sign ? sign + ' ' : ''}${space.name} · ${name}`;
}

/**
 * The title of a tab group -> {space, name}. `spaces` have badges. `home` is the workspace of a group that is already saved:
 * its title doesn't show the name, so one without a workspace is a new name for the project, not a move to Unsorted.
 */
export function parseGroup(title, spaces = [], home) {
  title = title.trim();
  const lead = leadOf(title);
  const owner = lead && spaces.find((s) => s.badge && same(s.badge) === same(lead));
  if (owner) {
    const rest = title.slice(lead.length).trim();
    const m = rest.match(/^(.*?)\s*[/·]\s*(.*)$/); // "🤖 AI · Tests", as it was up to 0.12
    return { space: owner.name, name: m && fold(m[1]) === fold(owner.name) ? m[2] : rest };
  }
  const parsed = parseTitle(title, spaces);
  const named = /^[^/·]*[^/·\s]\s*[/·]/.test(title) && (parsed.space === UNSORTED || spaces.some((s) => s.name === parsed.space));
  if (!home || named) return parsed;
  return { space: home, name: /[/·]$/.test(title) ? '' : title };
}

/** Which projects match, and through which page. Names and titles win over page text. */
export function search(projects, query, words) {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return projects;
  const all = (hay) => terms.every((t) => hay.includes(t));
  return projects.flatMap((p) => {
    const own = fold(`${p.space} ${p.name}`);
    if (all(own)) return [p];
    const text = (b) => `${own} ${fold(b.title)} ${fold(b.url.replace(/^\w+:\/\//, ''))}`;
    const byTitle = p.pages.find((b) => all(text(b)));
    if (byTitle) return [{ ...p, hit: byTitle }];
    const byText = p.pages.find((b) => all(`${text(b)} ${words[wordsKey(b.url)]?.words || ''}`));
    return byText ? [{ ...p, hit: byText, inText: true }] : [];
  });
}

/**
 * Whether a link is open as a pinned tab: it is then left out of its project until it is unpinned or closed. A link to the
 * front page of a site stands for the whole site, as those often lead on to another address ("/new", "/login/").
 */
export function pinnedIn(tabs) {
  const parse = (u) => { try { return new URL(u); } catch { return null; } };
  const page = (u) => u.origin + u.pathname.replace(/\/$/, '') + u.search;
  const pins = tabs.filter((t) => t.pinned).map((t) => parse(t.url || t.pendingUrl)).filter(Boolean);
  return (url) => {
    const u = pins.length ? parse(url) : null;
    return !!u && pins.some((p) => (u.pathname === '/' && !u.search ? /^http/.test(p.protocol) && p.origin === u.origin : page(p) === page(u)));
  };
}

/**
 * Pick the "Other bookmarks" folder to use. A signed-in Chrome can have two, one in the account and one local, and
 * their ids aren't fixed. `holding` lists the ids that already contain projects: those win, then the account's folder.
 */
export function pickOther(topLevel, holding = []) {
  const others = topLevel.filter((n) => n.folderType === 'other');
  if (!others.length) return topLevel.find((n) => n.id === '2');
  const holders = others.filter((n) => holding.includes(n.id));
  const from = holders.length ? holders : others;
  return from.find((n) => n.syncing) || from[0];
}

/** A workspace's colour and icon live in a link inside its folder, so browser sync carries them along. */
const STYLE = 'about:blank#tab-projects&';
export const STYLE_TITLE = 'Workspace colour and icon (Tab Projects)';
export const isStyle = (url) => (url || '').startsWith(STYLE);
export const styleUrl = ({ color, icon }) => STYLE + new URLSearchParams({ color, icon: icon || '' });
export function readStyle(url, name) {
  const q = new URLSearchParams(isStyle(url) ? url.slice(STYLE.length) : '');
  // Without a saved style every computer must arrive at the same colour, so it follows from the name.
  const auto = name === UNSORTED ? 'grey' : COLORS[[...name].reduce((n, c) => (n * 31 + c.codePointAt(0)) % 8, 0)];
  return { color: COLORS.includes(q.get('color')) ? q.get('color') : auto, icon: q.get('icon') || '' };
}
