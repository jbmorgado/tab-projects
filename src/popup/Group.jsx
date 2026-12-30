import { useContext, useState } from 'react';
import { ArrowDownAZ, ChevronRight, MoreHorizontal } from 'lucide-react';
import { HUE } from './SpaceEditor.jsx';
import { SpaceIcon } from './icons.jsx';
import { Tree } from './Rows.jsx';
import { renamed } from '../tree.js';

const DARK_TEXT = ['yellow', 'orange', 'cyan']; // white isn't readable on these
export const Favicon = ({ url }) => <img className="fav" alt="" draggable={false} loading="lazy" src={chrome.runtime.getURL(`_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`)} />;

/** A project, drawn as the tab group it is: a coloured group label (filled while it is open), then its tabs. */
export default function Group({ project: p, node, name: label = p.name, space, showSpace, selected, innerRef }) {
  const { send, onOpen, onClose, onGo, spaces } = useContext(Tree);
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState(''); // '', 'menu' or 'edit'
  const [name, setName] = useState(p.name);
  const [spaceId, setSpaceId] = useState(p.spaceId);
  const isOpen = p.groupId != null;
  const nested = node?.kids.length > 0;
  const edit = () => { setName(p.name); setSpaceId(p.spaceId); setMode('edit'); };
  // Projects nested under this one follow it.
  const save = () => { setMode(''); send('place', { spaceId, items: nested ? renamed(node, name) : [{ id: p.id, name }] }); };
  const run = (cmd, args) => { setMode(''); send(cmd, { id: p.id, ...args }); };
  const count = `${p.pages.length} ${p.pages.length === 1 ? 'tab' : 'tabs'}`;

  return (
    <div ref={innerRef} className={`group ${p.archived || p.deleted ? 'archived' : isOpen ? 'open' : 'closed'} ${expanded || mode ? 'expanded' : ''} ${selected ? 'selected' : ''}`}
      style={{ '--hue': HUE[space.color], '--on': DARK_TEXT.includes(space.color) ? '#1d2024' : '#fff' }}>
      <div className="head">
        <button className="caret" data-key={`tabs ${p.id}`} aria-label={`${expanded ? 'Hide' : 'Show'} tabs of ${p.name}`} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><ChevronRight size={14} /></button>
        <button className="label" data-key={`${isOpen ? 'close' : 'open'} ${p.id}`} title={p.deleted ? 'Restore it and open it in the tab strip' : isOpen ? 'Open now. Click to save and close it' : 'Open this group in the tab strip'} onClick={() => (isOpen ? onClose(p) : onOpen(p))}>
          <span>{showSpace && <SpaceIcon icon={space.icon} size={12} />}<b>{label}</b></span></button>
        {!expanded && <span className="stack">{p.pages.slice(0, 5).map((b, i) => <Favicon key={i} url={b.url} />)}</span>}
        <span className="n" title={count} aria-label={count}>{p.pages.length}</span>
        {!p.deleted && (p.pages.length > 1 || nested) && <button className="more sort" data-key={`sort ${p.id}`} aria-label={`Sort ${p.name}`} title={nested ? 'Sort its tabs and groups by name' : 'Sort its tabs by name'} onClick={() => run('sort', nested && { spaceId: p.spaceId, path: node.path })}><ArrowDownAZ size={14} /></button>}
        <button className="more" data-key={`more ${p.id}`} aria-label={`More for ${p.name}`} aria-expanded={!!mode} onClick={() => setMode(mode ? '' : 'menu')}><MoreHorizontal size={15} /></button>
      </div>
      {p.hit && !expanded && <button className="hit" onClick={() => onGo(p, p.hit.url)}>{p.inText ? 'In the text of ' : 'Tab: '}{p.hit.title}</button>}
      {mode === 'menu' && (
        <div className="menu">
          <button onClick={() => onGo(p)}>{p.deleted ? 'Restore and go to it' : isOpen ? 'Go to it' : 'Open and go to it'}</button>
          {p.archived || p.deleted ? <button onClick={() => run('restore')}>Restore</button> : <>
            <button onClick={edit}>Rename or move</button>
            <button onClick={() => run('archive')}>Archive</button></>}
          <button className="danger" onClick={() => run(p.deleted ? 'purge' : 'remove')}>{p.deleted ? 'Delete for good' : 'Delete'}</button>
        </div>
      )}
      {mode === 'edit' && (
        <form className="menu" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label="Project name" title="Use “/” to put it in a folder: Trips/Ferry" />
          <select value={spaceId} onChange={(e) => setSpaceId(e.target.value)} aria-label="Workspace">{spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <button className="primary">Save</button>
        </form>
      )}
      {expanded && <ul>{p.pages.map((b, i) => <li key={i}><button title={b.url} onClick={() => onGo(p, b.url)}><Favicon url={b.url} /><span>{b.title}</span></button></li>)}</ul>}
    </div>
  );
}
