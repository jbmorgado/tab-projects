import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Layers, Pencil, Plus, Search } from 'lucide-react';
import { fold, search } from '../text.js';
import Group, { Favicon } from './Group.jsx';
import SpaceEditor, { HUE } from './SpaceEditor.jsx';
import { SpaceIcon } from './icons.jsx';

const byName = (a, b) => a.name.localeCompare(b.name);

export default function App() {
  const [data, setData] = useState(null);
  const [words, setWords] = useState({});
  const [query, setQuery] = useState('');
  const [view, setView] = useState('all'); // a workspace id, "all" or "archive"
  const [editing, setEditing] = useState(null); // a workspace, or {} for a new one
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState('');
  const current = useRef(null);

  const send = async (cmd, args) => {
    const r = await chrome.runtime.sendMessage({ cmd, args });
    setError(r.error || '');
    if (!r.error) setData(r);
    return !r.error;
  };
  useEffect(() => {
    chrome.storage.local.get(null).then((s) => { setWords(s); if (s.view) setView(s.view); });
    send('list');
  }, []);
  useEffect(() => { current.current?.scrollIntoView({ block: 'nearest' }); }, [selected]);

  const go = (id) => { setView(id); setEditing(null); setSelected(0); setError(''); chrome.storage.local.set({ view: id }); };
  const spaces = useMemo(() => [...(data?.spaces || [])].sort((a, b) => a.fixed - b.fixed || byName(a, b)), [data]);
  const space = spaces.find((s) => s.id === view);
  const inArchive = view === 'archive';
  const spaceOf = (p) => spaces.find((s) => s.name === p.space) || { name: p.space, color: 'grey', icon: '' };

  // A search looks in every workspace; the archive is only searched while it is showing.
  const { sections, rows, archivedHits } = useMemo(() => {
    const hits = search(data?.projects || [], query, words);
    const shown = hits.filter((p) => p.archived === inArchive && (query || !space || p.spaceId === space.id));
    const order = (a, b) => spaces.findIndex((s) => s.id === a.spaceId) - spaces.findIndex((s) => s.id === b.spaceId) || byName(a, b);
    const sections = (inArchive ? [['', shown]] : [['Open now', shown.filter((p) => p.groupId != null)], ['Closed', shown.filter((p) => p.groupId == null)]])
      .map(([title, items]) => ({ title, items: items.sort(order) })).filter((s) => s.items.length);
    return { sections, rows: sections.flatMap((s) => s.items), archivedHits: query && !inArchive ? hits.filter((p) => p.archived).length : 0 };
  }, [data, query, words, view, spaces]);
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
  if (!data) return <div className="popup" />;

  const closed = data.projects.find((p) => p.id === data.closed && p.groupId == null);
  const Item = ({ id, name, hue, children }) => (
    <button className="ri" aria-pressed={view === id && !editing && !query} style={{ '--hue': hue || '#6b7280' }} title={name} onClick={() => { setQuery(''); go(id); }}>{children}<span>{name}</span></button>
  );
  return (
    <div className="popup">
      <nav aria-label="Workspaces">
        <div className="spaces">
          <Item id="all" name="All"><Layers size={19} /></Item>
          {spaces.map((s) => <Item key={s.id} id={s.id} name={s.name} hue={HUE[s.color]}><SpaceIcon icon={s.icon} /></Item>)}
          <button className="ri add" aria-label="New workspace" title="New workspace" aria-pressed={!!editing && !editing.id} onClick={() => { setError(''); setQuery(''); setEditing({ name: '', color: 'blue', icon: '' }); }}><Plus size={19} /><span>New</span></button>
        </div>
        <Item id="archive" name="Archive"><Archive size={19} /></Item>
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
            <h3>{query ? 'Results' : inArchive ? 'Archive' : space ? space.name : 'All workspaces'}
              {space && !query && <button className="quiet" aria-label={`Edit ${space.name}`} title="Edit workspace" onClick={() => { setError(''); setEditing(space); }}><Pencil size={14} /></button>}</h3>
            {sections.map((s) => (
              <section key={s.title}>{s.title && <h4>{s.title}</h4>}
                {s.items.map((p) => <Group key={p.id} project={p} space={spaceOf(p)} spaces={spaces} showSpace={!space || !!query} selected={p === active && !!query}
                  innerRef={p === active ? current : null} send={send} onOpen={openProject} />)}</section>
            ))}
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
    </div>
  );
}
