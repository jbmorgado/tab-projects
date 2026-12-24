import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ChevronRight, Layers, Pencil, Plus, Search } from 'lucide-react';
import { readList } from '../list.js';
import { fold, search } from '../text.js';
import { applied, drop, dropSpace, inside, ordered, tree } from '../tree.js';
import Group, { Favicon } from './Group.jsx';
import SpaceEditor, { HUE } from './SpaceEditor.jsx';
import { SpaceIcon } from './icons.jsx';
import Rows, { Tree, useHome, usePlace } from './Rows.jsx';
import { useDragging } from './useDragging.js';

// What the popup showed last is kept in localStorage, the only storage that can be read before the first drawing.
const kept = (key, none) => { try { return JSON.parse(localStorage.getItem(key)) ?? none; } catch { return none; } };
const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full: it only makes opening slower */ } };

export default function App({ typed }) {
  const [data, setData] = useState(() => kept('list', null));
  const [words, setWords] = useState(null); // the words of every page: a lot, so only read for a search
  const [query, setQuery] = useState(typed);
  const [view, setView] = useState(() => kept('view', 'all')); // a workspace id, "all" or "archive"
  const [folded, setFolded] = useState(() => new Set(kept('folded', [])));
  const [editing, setEditing] = useState(null); // a workspace, or {} for a new one
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState('');
  const current = useRef(null);

  const show = (d) => { setData(d); keep('list', { ...d, closed: null, undo: null }); }; // those two are only true for minutes
  const send = async (cmd, args) => {
    const r = await chrome.runtime.sendMessage({ cmd, args });
    setError(r.error || '');
    if (!r.error) show(r);
    return !r.error;
  };
  useEffect(() => {
    let answered = false;
    if (data?.rootId) readList(data.rootId).then((d) => { if (!answered) show(d); }, () => {});
    send('list').then(() => { answered = true; }); // creates the folders the first time, and knows about unsaved changes
  }, []);
  useEffect(() => { if (query && !words) chrome.storage.local.get(null).then(setWords); }, [query]);
  useEffect(() => { current.current?.scrollIntoView({ block: 'nearest' }); }, [selected]);

  const go = (id) => { setView(id); setEditing(null); setSelected(0); setError(''); keep('view', id); };
  const spaces = useMemo(() => ordered(data?.spaces || []), [data]);
  const space = spaces.find((s) => s.id === view);
  const inArchive = view === 'archive';
  const spaceOf = (p) => spaces.find((s) => s.name === p.space) || { name: p.space, color: 'grey', icon: '' };

  // A search looks in every workspace; the archive is only searched while it is showing. Its results are a plain list.
  // Otherwise: workspaces, with their folders and projects inside, in the order the user gave them.
  const { found, sections, rows, archivedHits } = useMemo(() => {
    const hits = search(data?.projects || [], query, words || {});
    const shown = hits.filter((p) => p.archived === inArchive);
    const archivedHits = query && !inArchive ? hits.filter((p) => p.archived).length : 0;
    if (query) return { found: shown, sections: [], rows: shown, archivedHits };
    const homes = inArchive ? [...new Map(shown.map((p) => [p.spaceId, { ...spaceOf(p), id: p.spaceId }])).values()] : space ? [space] : spaces;
    const sections = homes.map((s) => ({ space: s, nodes: tree(shown.filter((p) => p.spaceId === s.id)) }));
    const visible = (id, nodes) => nodes.flatMap((n) => [...(n.project ? [n.project] : []), ...(!n.project && folded.has(`${id}/${n.path}`) ? [] : visible(id, n.kids))]);
    return { found: [], sections, rows: sections.flatMap((s) => (!space && folded.has(`${s.space.id}/`) ? [] : visible(s.space.id, s.nodes))), archivedHits };
  }, [data, query, words, view, spaces, folded]);
  // Links taken out of projects, by closing a tab or because another computer's version won.
  const removed = !inArchive ? [] : (data?.removed || []).filter((b) => fold(query).split(/\s+/).every((t) => fold(`${b.title} ${b.url}`).includes(t)));
  const active = rows[Math.min(selected, rows.length - 1)];

  const openProject = async (p, url) => (await send('open', { id: p.id, url })) && window.close();
  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') setSelected(Math.min(selected + 1, rows.length - 1));
    else if (e.key === 'ArrowUp') setSelected(Math.max(selected - 1, 0));
    else if (e.key === 'Enter' && active) openProject(active, active.hit?.url);
    else return;
    e.preventDefault();
  };
  const toggle = (key) => {
    const next = new Set(folded);
    if (!next.delete(key)) next.add(key);
    setFolded(next);
    keep('folded', [...next]);
  };
  const dropOn = (target, dragged) => {
    const back = (ok) => ok || readList(data.rootId).then(show); // to how it really is
    if (dragged.home) {
      const m = dropSpace(data.spaces, dragged.home, target);
      if (!m) return;
      setData({ ...data, spaces: ordered(data.spaces, m) });
      return send('placeSpace', m).then(back);
    }
    const live = data.projects.filter((p) => !p.archived);
    const m = drop(live, dragged, target);
    if (!m) return;
    setData({ ...data, projects: [...applied(live, m), ...data.projects.filter((p) => p.archived)] });
    send('place', m).then(back);
  };
  const { drag, over, begin } = useDragging(dropOn);
  if (!data) return <div className="popup" />;

  const closed = data.projects.find((p) => p.id === data.closed && p.groupId == null);
  const item = (id, name) => ({ name, on: view === id && !editing && !query, onClick: () => { setQuery(''); go(id); } });
  const context = { send, onOpen: openProject, spaces, folded, toggle, drag, over, begin, dropOn, draggable: !inArchive, current: active, currentRef: current };
  return (
    <Tree.Provider value={context}><div className="popup">
      <nav aria-label="Workspaces">
        <div className="spaces">
          <Item {...item('all', 'All')}><Layers size={17} /></Item>
          {spaces.map((s) => <Item key={s.id} {...item(s.id, s.name)} space={s}><SpaceIcon icon={s.icon} /></Item>)}
          <button className="ri add" aria-label="New workspace" title="New workspace" aria-pressed={!!editing && !editing.id} onClick={() => { setError(''); setQuery(''); setEditing({ name: '', color: 'blue', icon: '' }); }}><Plus size={17} /><span>New</span></button>
        </div>
        <Item {...item('archive', 'Archive')}><Archive size={17} /></Item>
      </nav>
      <div className="body">
        <label className="find"><Search size={16} /><input autoFocus value={query} onKeyDown={onKeyDown} aria-label="Search projects, tabs and pages"
          placeholder={inArchive ? 'Search the archive' : 'Find a project, tab or words in a page'} onChange={(e) => { setQuery(e.target.value); setSelected(0); setEditing(null); }} /></label>
        {closed ? (
          <div className="notice"><span>Closed “{closed.name}”</span><button onClick={() => send('remove', { id: closed.id })}>Delete instead</button></div>
        ) : data.undo && (
          <div className="notice"><span>Deleted “{data.undo}”</span><button onClick={() => send('undo')}>Undo</button></div>
        )}
        {error && !editing && <div className="notice error">{error}</div>}
        {editing ? (
          <main><SpaceEditor key={editing.id || 'new'} space={editing} count={data.projects.filter((p) => p.spaceId === editing.id).length} error={error}
            onCancel={() => { setEditing(null); setError(''); }}
            onSave={async (s) => (await send('saveSpace', s)) && setEditing(null)}
            onDelete={async (id) => (await send('removeSpace', { id })) && go('all')} /></main>
        ) : (
          <main>
            {(query || inArchive || space) && <h3>{query ? 'Results' : inArchive ? 'Archive' : space.name}
              {space && !query && <button className="quiet" aria-label={`Edit ${space.name}`} title="Edit workspace" onClick={() => { setError(''); setEditing(space); }}><Pencil size={13} /></button>}</h3>}
            {found.map((p) => <Group key={p.id} project={p} space={spaceOf(p)} showSpace selected={p === active} innerRef={p === active ? current : null} />)}
            {sections.map((s) => (space
              ? <section key={s.space.id} style={{ '--hue': HUE[space.color] }}><Rows nodes={s.nodes} space={s.space} spaceId={s.space.id} /></section>
              : <Space key={s.space.id} {...s} onEdit={inArchive ? null : () => { setError(''); setEditing(s.space); }} />))}
            {removed.length > 0 && (
              <section className="removed"><h4>Removed tabs</h4>
                <ul>{removed.map((b, i) => <li key={i}><button title={b.url} onClick={() => chrome.tabs.create({ url: b.url })}><Favicon url={b.url} /><span>{b.title}</span></button></li>)}</ul></section>
            )}
            {!rows.length && !removed.length && <p>{query ? 'Nothing matches.' : inArchive ? 'Nothing archived yet.' : `Name a tab group “${space && !space.fixed ? space.name : 'Work'}/Something” and it is saved here.`}</p>}
            {archivedHits > 0 && <button className="link" onClick={() => go('archive')}>{archivedHits} more in the archive</button>}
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
function Item({ name, on, onClick, space, children }) {
  const [className, place, handle] = useHome(space, !!space);
  return <button className={`ri ${className}`} aria-pressed={on} style={{ '--hue': space ? HUE[space.color] : '#6b7280' }} title={name} onClick={onClick} {...place} {...handle}>{children}<span>{name}</span></button>;
}

/** A workspace in the "All" and archive lists: a heading that folds, with everything in it below. */
function Space({ space, nodes, onEdit }) {
  const { folded, toggle } = useContext(Tree);
  const [className, place] = usePlace(space.id, '');
  const [homeClass, home, handle] = useHome(space, !!onEdit); // not in the archive
  const key = `${space.id}/`;
  const shut = folded.has(key);
  return (
    <section className={homeClass} style={{ '--hue': HUE[space.color] }} {...home}>
      <div className={`head space ${className}`} {...place} {...handle}>
        <button className="fold" aria-expanded={!shut} onClick={() => toggle(key)}><ChevronRight size={14} /><SpaceIcon icon={space.icon} size={15} /><b>{space.name}</b></button>
        <span className="n">{nodes.flatMap(inside).length}</span>
        {onEdit && <button className="more" aria-label={`Edit ${space.name}`} title="Edit workspace" onClick={onEdit}><Pencil size={13} /></button>}
      </div>
      {!shut && nodes.length > 0 && <div className="kids"><Rows nodes={nodes} space={space} spaceId={space.id} /></div>}
    </section>
  );
}
