import { useState } from 'react';
import { ChevronRight, MoreHorizontal } from 'lucide-react';
import { HUE } from './SpaceEditor.jsx';
import { SpaceIcon } from './icons.jsx';

const DARK_TEXT = ['yellow', 'orange', 'cyan']; // white isn't readable on these
export const Favicon = ({ url }) => <img className="fav" alt="" loading="lazy" src={chrome.runtime.getURL(`_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`)} />;

/** A project, drawn as the tab group it is: a coloured group label, then its tabs. */
export default function Group({ project: p, space, spaces, showSpace, selected, innerRef, send, onOpen }) {
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState(''); // '', 'menu' or 'edit'
  const [name, setName] = useState(p.name);
  const [spaceId, setSpaceId] = useState(p.spaceId);
  const isOpen = p.groupId != null;
  const run = (cmd, args) => { setMode(''); send(cmd, { id: p.id, ...args }); };
  const count = `${p.pages.length} ${p.pages.length === 1 ? 'tab' : 'tabs'}`;

  return (
    <div ref={innerRef} className={`group ${p.archived ? 'archived' : isOpen ? 'open' : 'closed'} ${expanded || mode ? 'expanded' : ''} ${selected ? 'selected' : ''}`}
      style={{ '--hue': HUE[space.color], '--on': DARK_TEXT.includes(space.color) ? '#1d2024' : '#fff' }}>
      <div className="head">
        <button className="caret" aria-label={`${expanded ? 'Hide' : 'Show'} tabs of ${p.name}`} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><ChevronRight size={16} /></button>
        <button className="label" title={isOpen ? 'Switch to this group' : 'Open this group'} onClick={() => onOpen(p, p.hit?.url)}>
          <span>{showSpace && <SpaceIcon icon={space.icon} size={13} />}<b>{p.name}</b></span></button>
        {!expanded && <span className="stack">{p.pages.slice(0, 5).map((b, i) => <Favicon key={i} url={b.url} />)}</span>}
        <span className="n">{count}</span>
        <button className="more" aria-label={`More for ${p.name}`} aria-expanded={!!mode} onClick={() => setMode(mode ? '' : 'menu')}><MoreHorizontal size={16} /></button>
      </div>
      {p.hit && !expanded && <button className="hit" onClick={() => onOpen(p, p.hit.url)}>{p.inText ? 'In the text of ' : 'Tab: '}{p.hit.title}</button>}
      {mode === 'menu' && (
        <div className="menu">
          {isOpen && <button onClick={() => run('store')}>Close</button>}
          {p.archived ? <button onClick={() => run('restore')}>Restore</button> : <>
            <button onClick={() => setMode('edit')}>Rename or move</button>
            <button onClick={() => run('archive')}>Archive</button></>}
          <button className="danger" onClick={() => run('remove')}>Delete</button>
        </div>
      )}
      {mode === 'edit' && (
        <form className="menu" onSubmit={(e) => { e.preventDefault(); run('editProject', { name, spaceId }); }}>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label="Project name" />
          <select value={spaceId} onChange={(e) => setSpaceId(e.target.value)} aria-label="Workspace">{spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <button className="primary">Save</button>
        </form>
      )}
      {expanded && <ul>{p.pages.map((b, i) => <li key={i}><button title={b.url} onClick={() => onOpen(p, b.url)}><Favicon url={b.url} /><span>{b.title}</span></button></li>)}</ul>}
    </div>
  );
}
