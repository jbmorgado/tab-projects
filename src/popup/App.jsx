import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Archive, ChevronRight, Layers, PanelRight, PictureInPicture2, Pencil, Pin, Plus, Search, Trash2, X } from 'lucide-react';
import { readList } from '../list.js';
import { fold, search } from '../text.js';
import { readWords } from '../words.js';
import { applied, count, drop, dropSpace, inside, ordered, tree } from '../tree.js';
import Group, { Favicon } from './Group.jsx';
import SpaceEditor, { HUE } from './SpaceEditor.jsx';
import { SpaceIcon } from './icons.jsx';
import { early, inPanel, takePicture } from './picture.js';
import Rows, { AddFolder, NewFolder, Sort, Tree, peek, useHome } from './Rows.jsx';
import { useDragging } from './useDragging.js';

// What the popup showed last is kept in localStorage, the only storage that can be read before the first drawing.
const kept = (key, none) => { try { return JSON.parse(localStorage.getItem(key)) ?? none; } catch { return none; } };
const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full: it only makes opening slower */ } };

/** The projects after a move. The archive stays as it is. */
const moved = (projects, m) => [...applied(projects.filter((p) => !p.archived), m), ...projects.filter((p) => p.archived)];

export default function App({ typed, scrolled }) {
  const [data, setData] = useState(() => kept('list', null));
  const [words, setWords] = useState(null); // the words of every page: a lot, so only read for a search
  const [query, setQuery] = useState(typed);
  const [view, setView] = useState(() => kept('view', 'all')); // a workspace id, "all", "archive" or "deleted"
  const [folded, setFolded] = useState(() => new Set(kept('folded', [])));
  const [editing, setEditing] = useState(null); // a workspace, or {} for a new one
  const [adding, setAdding] = useState(null); // where a folder is being made: {spaceId, path}
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState('');
  const [sure, setSure] = useState(false); // asked to empty the deleted ones
  const [unpinned, setUnpinned] = useState(() => kept('unpinned', false));
  const current = useRef(null);
  const box = useRef(null);

  const busy = useRef(0); // commands under way: what the bookmarks say halfway one is not worth showing
  const show = (d) => { setData(d); keep('list', { ...d, closed: null, undo: null, sorted: false, loose: [] }); }; // only true for minutes, or not for keeping
  const send = async (cmd, args) => {
    busy.current++;
    const r = await chrome.runtime.sendMessage({ cmd, args }).finally(() => { busy.current--; });
    setError(r.error || '');
    if (!r.error) show(r);
    return !r.error;
  };
  useEffect(() => {
    let answered = false;
    if (data?.rootId) readList(data.rootId).then((d) => { if (!answered) show(d); }, () => {});
    send('list').then(() => { answered = true; }); // creates the folders the first time, and knows about unsaved changes
  }, []);
  // Groups are also closed, deleted and renamed in the tab strip, and changed by sync: follow that while this is open.
  const dragging = useRef(false);
  const rootId = data?.rootId;
  useEffect(() => {
    if (!rootId) return;
    let timer;
    let gone = false;
    const look = async () => {
      if (busy.current || dragging.current) return again();
      const d = await readList(rootId).catch(() => null);
      if (gone || !d) return;
      if (busy.current || dragging.current) again(); else show(d);
    };
    const again = () => { clearTimeout(timer); timer = setTimeout(look, 120); }; // changes come in bursts
    const stored = (c) => (c.links || c.closed || c.lastDeleted || c.sorted) && again();
    const { bookmarks: b, tabGroups: g, storage: s, tabs: t } = chrome;
    const events = [b.onCreated, b.onRemoved, b.onChanged, b.onMoved, g.onCreated, g.onRemoved, g.onUpdated, t.onCreated, t.onRemoved, t.onMoved, t.onActivated];
    for (const e of events) e.addListener(again);
    const tab = (id, c) => ('title' in c || 'url' in c || 'pinned' in c || 'groupId' in c) && again();
    t.onUpdated.addListener(tab);
    s.onChanged.addListener(stored);
    return () => { gone = true; clearTimeout(timer); for (const e of events) e.removeListener(again); t.onUpdated.removeListener(tab); s.onChanged.removeListener(stored); };
  }, [rootId]);
  // The panel stays open: what is only offered for some minutes has to go by itself.
  useEffect(() => {
    if (!inPanel || !rootId) return;
    const t = setInterval(() => { if (!busy.current && !dragging.current) readList(rootId).then((d) => { if (!busy.current && !dragging.current) show(d); }, () => {}); }, 60000);
    return () => clearInterval(t);
  }, [rootId]);
  // Where the icon and the shortcut open this from now on. The browser only opens the panel right after a click.
  const here = useRef(null);
  useEffect(() => { chrome.windows.getCurrent().then((w) => { here.current = w.id; }); }, []);
  const moveOver = async () => {
    try {
      // All at once: the panel takes the focus as it opens, which closes the popup, and nothing after that would run.
      await Promise.all([
        !inPanel && chrome.sidePanel.open({ windowId: here.current }),
        chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: !inPanel }),
        chrome.storage.local.set({ panel: !inPanel }),
      ]);
      if (inPanel) chrome.runtime.sendMessage({ cmd: 'popup' }).catch(() => {}); // once this is gone
      window.close();
    } catch (e) { setError(e.message); }
  };
  // An icon that isn't on the toolbar slides into it before the popup opens: about 340 ms instead of 110. Only a person can pin it.
  const tip = (on) => { setUnpinned(on); keep('unpinned', on); };
  useEffect(() => { if (!inPanel && !kept('noPinTip', false)) chrome.action.getUserSettings().then((s) => tip(!s.isOnToolbar), () => {}); }, []);
  useEffect(() => { if (query && !words) readWords().then(setWords, () => {}); }, [query]);
  useEffect(() => { current.current?.scrollIntoView({ block: 'nearest' }); }, [selected]);

  const go = (id) => { setView(id); setEditing(null); setAdding(null); setSelected(0); setError(''); setSure(false); keep('view', id); };
  const { drag, target, begin } = useDragging((target, dragged) => dropOn(target, dragged));
  dragging.current = !!drag;
  // While something is dragged, everything is drawn as it would be after letting go.
  const { spaces, projects, slot } = useMemo(() => {
    const { spaces = [], projects = [] } = data || {};
    if (drag?.home) return { spaces: ordered(spaces, target && dropSpace(spaces, drag.home, target)), projects };
    const m = drag && target && drop(projects.filter((p) => !p.archived), drag, target);
    return {
      spaces: ordered(spaces), projects: m ? moved(projects, m) : projects,
      slot: drag && { ids: new Set(inside(drag.node).map((p) => p.id)), spaceId: (m || drag).spaceId, path: m ? m.path : drag.node.path },
    };
  }, [data, drag, target]);
  const space = spaces.find((s) => s.id === view);
  const inArchive = view === 'archive';
  const inDeleted = view === 'deleted';
  const spaceOf = (p) => spaces.find((s) => s.name === p.space) || { name: p.space, color: 'grey', icon: '' };

  // A search looks in every workspace; the archive and what was deleted only while they are showing. Its results are a plain list.
  // Otherwise: workspaces, with their folders and projects inside, in the order the user gave them.
  const { found, sections, rows, archivedHits } = useMemo(() => {
    if (inDeleted) { const found = search(data?.deleted || [], query, {}); return { found, sections: [], rows: found, archivedHits: 0 }; }
    const hits = search(query ? projects.filter((p) => !p.folder) : projects, query, words || {});
    const shown = hits.filter((p) => p.archived === inArchive);
    const archivedHits = query && !inArchive ? hits.filter((p) => p.archived).length : 0;
    if (query) return { found: shown, sections: [], rows: shown, archivedHits };
    const homes = inArchive ? [...new Map(shown.map((p) => [p.spaceId, { ...spaceOf(p), id: p.spaceId }])).values()] : space ? [space] : spaces;
    const sections = homes.map((s) => ({ space: s, nodes: tree(shown.filter((p) => p.spaceId === s.id)) }));
    const visible = (id, nodes) => nodes.flatMap((n) => [...(n.project ? [n.project] : []), ...(!n.project && folded.has(`${id}/${n.path}`) ? [] : visible(id, n.kids))]);
    return { found: [], sections, rows: sections.flatMap((s) => (!space && folded.has(`${s.space.id}/`) ? [] : visible(s.space.id, s.nodes))), archivedHits };
  }, [projects, data?.deleted, query, words, view, spaces, folded]);
  // Links taken out of projects, by closing a tab or because another computer's version won.
  const matches = (b) => fold(query).split(/\s+/).every((t) => fold(`${b.title} ${b.url}`).includes(t));
  const removed = !inDeleted ? [] : (data?.removed || []).filter(matches);
  const loose = inDeleted || inArchive ? [] : (data?.loose || []).filter(matches); // open, and not in any group
  const active = rows[Math.min(selected, rows.length - 1)];

  const back = (ok) => ok || readList(rootId).then(show); // to how it really is
  /** The list with one project open or closed: shown at once, the browser follows. */
  const withGroup = (p, groupId) => ({ ...data, projects: data.projects.map((x) => (x.id === p.id ? { ...x, groupId } : x)) });
  const openProject = (p) => { setData(withGroup(p, p.groupId ?? 'opening')); send('open', { id: p.id, stay: true }).then(back); };
  const closeProject = (p) => { setData(withGroup(p, null)); send('store', { id: p.id, stay: !inPanel }).then(back); };
  /** Open it and go there. The browser closes the popup as soon as another tab shows, so keep the picture for next time first. */
  const goTo = async (p, url) => {
    if (inPanel) return back(await send('open', { id: p.id, url }));
    if (!p.archived && !p.deleted) {
      const now = withGroup(p, p.groupId ?? 'opening');
      flushSync(() => { setQuery(''); setData(now); }); // never drawn on the screen: undone below, in the same go
      takePicture(document.getElementById('root'));
      keep('list', { ...now, closed: null, undo: null, sorted: false, loose: [] });
      flushSync(() => setQuery(query));
    }
    if (await send('open', { id: p.id, url })) window.close(); else back(false);
  };
  const goToTab = async (id) => {
    const t = await chrome.tabs.update(id, { active: true }).catch(() => null);
    if (t) await chrome.windows.update(t.windowId, { focused: true });
    if (t && !inPanel) window.close();
  };
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') setSelected(Math.min(selected + 1, rows.length - 1));
    else if (e.key === 'ArrowUp') setSelected(Math.max(selected - 1, 0));
    else if (e.key === 'Enter' && active) goTo(active, active.hit?.url);
    else return;
    e.preventDefault();
  };
  const toggle = (key) => {
    const next = new Set(folded);
    if (!next.delete(key)) next.add(key);
    setFolded(next);
    keep('folded', [...next]);
  };
  /** It is shown where it was made, so what it is in has to be unfolded. */
  const addFolder = async (args) => {
    if (!(await send('addFolder', args))) return false;
    const at = `${args.spaceId}/${args.path}/`;
    const next = [...folded].filter((key) => !at.startsWith(key.endsWith('/') ? key : `${key}/`));
    if (next.length < folded.size) { setFolded(new Set(next)); keep('folded', next); }
    return true;
  };
  const dropOn = (target, dragged) => {
    if (dragged.home) {
      const m = dropSpace(data.spaces, dragged.home, target);
      if (!m) return;
      setData({ ...data, spaces: ordered(data.spaces, m) });
      return send('placeSpace', m).then(back);
    }
    const live = data.projects.filter((p) => !p.archived);
    const m = drop(live, dragged, target);
    if (!m) return;
    const next = moved(data.projects, m);
    if (JSON.stringify(next) === JSON.stringify(data.projects)) return; // put back where it was
    setData({ ...data, projects: next });
    send('place', m).then(back);
  };
  useLayoutEffect(() => {
    if (!data) return;
    if (scrolled) document.querySelector('main').scrollTop = scrolled;
    if (early.enter && active) goTo(active, active.hit?.url);
    else if (early.key) [...box.current.querySelectorAll('[data-key]')].find((e) => e.dataset.key === early.key)?.click();
    early.enter = early.key = null;
    if (!performance.getEntriesByName('list').length) performance.mark('list');
    performance.mark('ready');
    // How long the last openings took, in ms: a test browser can't tell how it is on someone's own computer.
    setTimeout(() => {
      const at = (name) => Math.round(performance.getEntriesByName(name)[0]?.startTime) || null;
      keep('openings', [...kept('openings', []), { at: Date.now(), list: at('list'), shown: at('first-contentful-paint'), ready: at('ready') }].slice(-30));
    }, 1000);
  }, [!data]);
  // For the next time. Not while searching, editing or dragging: that isn't what it opens with.
  useEffect(() => {
    if (!data || query || editing || adding || drag) return;
    const t = setTimeout(() => takePicture(document.getElementById('root')), 150);
    return () => clearTimeout(t);
  }, [data, view, folded, query, editing, adding, !drag]);
  if (!data) return <div className="popup" />;

  const closed = data.projects.find((p) => p.id === data.closed && p.groupId == null);
  const item = (id, name) => ({ id, name, on: view === id && !editing && !query, onClick: () => { setQuery(''); go(id); } });
  const context = { send, onOpen: openProject, onClose: closeProject, onGo: goTo, spaces, folded, toggle, slot, home: drag?.home, begin, dropOn, draggable: !inArchive, adding, setAdding: (a) => { setError(''); setAdding(a); }, addFolder, current: active, currentRef: current };
  return (
    <Tree.Provider value={context}><div className="popup" ref={box}>
      <nav aria-label="Workspaces">
        <div className="spaces">
          <Item {...item('all', 'All')}><Layers size={17} /></Item>
          {spaces.map((s) => <Item key={s.id} {...item(s.id, s.name)} space={s}><SpaceIcon icon={s.icon} /></Item>)}
          <button className="ri add" aria-label="New workspace" title="New workspace" aria-pressed={!!editing && !editing.id} onClick={() => { setError(''); setQuery(''); setEditing({ name: '', color: 'blue', icon: '' }); }}><Plus size={17} /><span>New</span></button>
        </div>
        <Item {...item('archive', 'Archive')}><Archive size={17} /></Item>
        <Item {...item('deleted', 'Deleted')}><Trash2 size={17} /></Item>
        <button className="ri" style={{ '--hue': '#6b7280' }} data-key="move over" title={inPanel ? 'Open as a popup from now on' : 'Keep open at the side of the window from now on'} onClick={moveOver}>{inPanel ? <PictureInPicture2 size={17} /> : <PanelRight size={17} />}<span>{inPanel ? 'Popup' : 'Side'}</span></button>
      </nav>
      <div className="body">
        <label className="find"><Search size={16} /><input autoFocus value={query} onKeyDown={onKeyDown} aria-label="Search projects, tabs and pages"
          placeholder={inArchive ? 'Search the archive' : inDeleted ? 'Search what was deleted' : 'Find a project, tab or word'} onChange={(e) => { setQuery(e.target.value); setSelected(0); setEditing(null); }} /></label>
        {closed ? (
          <div className="notice"><span>Closed “{closed.name}”</span><button onClick={() => send('remove', { id: closed.id })}>Delete instead</button></div>
        ) : data.undo && (
          <div className="notice"><span>Deleted “{data.undo}”</span><button onClick={() => send('undo')}>Undo</button></div>
        )}
        {data.sorted && <div className="notice"><span>Sorted by name</span><button onClick={() => send('unsort')}>Undo</button></div>}
        {error && !editing && <div className="notice error">{error}</div>}
        {editing ? (
          <main><SpaceEditor key={editing.id || 'new'} space={editing} count={data.projects.filter((p) => p.spaceId === editing.id && !p.folder).length} error={error}
            onCancel={() => { setEditing(null); setError(''); }}
            onSave={async (s) => (await send('saveSpace', s)) && setEditing(null)}
            onDelete={async (id) => (await send('removeSpace', { id })) && go('all')} /></main>
        ) : (
          <main>
            {unpinned && !query && (
              <aside className="pin"><b>Open this three times faster</b><span>Turn on “Pin to toolbar” for this extension. Until then, its icon has to slide in first.</span>
                <div><button onClick={() => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` })}>Open settings</button> <button onClick={() => { keep('noPinTip', true); tip(false); }}>Not now</button></div></aside>
            )}
            {(query || inArchive || inDeleted || space) && <h3>{query ? 'Results' : inArchive ? 'Archive' : inDeleted ? 'Deleted' : space.name}
              {space && !query && <button className="quiet" aria-label={`Edit ${space.name}`} title="Edit workspace" onClick={() => { setError(''); setEditing(space); }}><Pencil size={13} /></button>}
              {space && !query && <Sort className="quiet" spaceId={space.id} nodes={sections[0].nodes} name={space.name} />}
              {space && !query && <AddFolder className="quiet" spaceId={space.id} name={space.name} />}
              {inDeleted && !query && rows.length + removed.length > 0 && (sure
                ? <span className="sure"><button className="danger" onClick={() => { setSure(false); send('purge'); }}>Delete all for good</button><button onClick={() => setSure(false)}>Cancel</button></span>
                : <span className="sure"><button onClick={() => setSure(true)}>Empty</button></span>)}</h3>}
            {found.map((p) => <Group key={p.id} project={p} space={spaceOf(p)} showSpace selected={p === active} innerRef={p === active ? current : null} />)}
            {sections.map((s) => (space
              ? <section key={s.space.id} style={{ '--hue': HUE[space.color] }}><NewFolder spaceId={s.space.id} /><Rows nodes={s.nodes} space={s.space} spaceId={s.space.id} /></section>
              : <Space key={s.space.id} {...s} onEdit={inArchive ? null : () => { setError(''); setEditing(s.space); }} />))}
            {removed.length > 0 && (
              <section className="removed"><h4>Tabs</h4>
                <ul>{removed.map((b, i) => <li key={i}><button title={b.url} onClick={() => chrome.tabs.create({ url: b.url })}><Favicon url={b.url} /><span>{b.title}</span></button>
                  <button className="more" aria-label={`Delete ${b.title} for good`} title="Delete for good" onClick={() => send('purge', { id: b.id })}><X size={13} /></button></li>)}</ul></section>
            )}
            {!rows.length && !removed.length && !(query && loose.length) && !sections.some((s) => s.nodes.length) && <p>{query ? 'Nothing matches.' : inArchive ? 'Nothing archived yet.' : inDeleted ? 'Nothing deleted. The last 50 projects you delete, and the last 200 tabs you close in a project, are kept here.' : `Name a tab group “${space && !space.fixed ? space.name : 'Work'}/Something” and it is saved here.`}</p>}
            {archivedHits > 0 && <button className="link" onClick={() => go('archive')}>{archivedHits} more in the archive</button>}
            {loose.length > 0 && (
              <section className="removed loose" aria-label="Open tabs that are not in a group">
                <ul>{loose.map((t) => <li key={t.id} className={t.active ? 'active' : ''}><button title={t.url} onClick={() => goToTab(t.id)}><Favicon url={t.url} /><span>{t.title}</span>{t.pinned && <Pin size={12} aria-label="Pinned" />}</button>
                  <button className="more" aria-label={`Close ${t.title}`} title="Close tab" onClick={() => chrome.tabs.remove(t.id)}><X size={13} /></button></li>)}</ul></section>
            )}
            {!data.fileAccess && !query && (
              <aside><b>Make the browser’s “Delete group” delete the project</b><span>Turn on “Allow access to file URLs” for this extension. Until then, a deleted group is kept.</span>
                <button onClick={() => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` })}>Open settings</button></aside>
            )}
          </main>
        )}
      </div>
    </div></Tree.Provider>
  );
}

/** One of the icons on the left. A workspace can be dragged there. */
function Item({ id, name, on, onClick, space, children }) {
  const [place, handle] = useHome(space, !!space);
  return <button className="ri" data-key={`view ${id}`} aria-pressed={on} style={{ '--hue': space ? HUE[space.color] : '#6b7280' }} title={name} onClick={onClick} {...place} {...handle}>{children}<span>{name}</span></button>;
}

/** A workspace in the "All" and archive lists: a heading that folds, with everything in it below. */
function Space({ space, nodes, onEdit }) {
  const { folded, toggle, slot, home } = useContext(Tree);
  const [place, handle] = useHome(space, !!onEdit); // not in the archive
  const key = `${space.id}/`;
  const shut = folded.has(key);
  const shown = home === space.id ? [] : shut ? peek(nodes, slot) : nodes; // while it is dragged, only its heading
  return (
    <section style={{ '--hue': HUE[space.color] }} {...place}>
      <div className="head space" data-space={space.id} data-path="" {...handle}>
        <button className="fold" data-key={`fold ${key}`} aria-expanded={!shut} onClick={() => toggle(key)}><ChevronRight size={14} /><SpaceIcon icon={space.icon} size={15} /><b>{space.name}</b></button>
        <span className="n">{count(nodes)}</span>
        <Sort spaceId={space.id} nodes={nodes} name={space.name} />
        {onEdit && <AddFolder spaceId={space.id} name={space.name} />}
        {onEdit && <button className="more" data-key={`edit ${key}`} aria-label={`Edit ${space.name}`} title="Edit workspace" onClick={onEdit}><Pencil size={13} /></button>}
      </div>
      <NewFolder spaceId={space.id} />
      {shown.length > 0 && <div className="kids"><Rows nodes={shown} space={space} spaceId={space.id} /></div>}
    </section>
  );
}
