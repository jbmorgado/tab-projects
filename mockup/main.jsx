// Clickable mockup with made-up data, for choosing a direction. Not part of the extension.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Archive, Bot, Briefcase, ChevronRight, FolderKanban, Home, Layers, MoreHorizontal, Plus, Search } from 'lucide-react';
import './mockup.css';

const SPACES = [
  { id: 'work', name: 'Work', Icon: Briefcase, hue: '#1a73e8' },
  { id: 'home', name: 'Home', Icon: Home, hue: '#188038' },
  { id: 'ai', name: 'AI', Icon: Bot, hue: '#d01884' },
];
const P = (space, name, state, tabs) => ({ id: space + name, space, name, state, tabs });
const PROJECTS = [
  P('work', 'Resources', 'open', ['Mail', 'Calendar', 'Issue board']),
  P('work', 'Login bug', 'open', ['Ticket 4127', 'Server logs', 'Pull request', 'Auth docs']),
  P('work', 'Metrics dashboard', 'stored', ['Panel design', 'Query examples']),
  P('work', 'Release 4.2', 'stored', ['Checklist', 'Changelog', 'Pipeline']),
  P('home', 'Resources', 'open', ['NAS', 'Router']),
  P('home', 'Garden shed', 'stored', ['Plans', 'Timber prices', 'Permit rules']),
  P('home', 'Summer trip', 'stored', ['Route', 'Campsites', 'Ferry times']),
  P('ai', 'Resources', 'open', ['Chat', 'API docs']),
  P('ai', 'Local model tests', 'stored', ['Benchmarks', 'Model list', 'Notes']),
  P('work', 'Release 4.1', 'archived', ['Checklist', 'Retrospective']),
  P('home', 'Kitchen quotes', 'archived', ['Quote A', 'Quote B', 'Worktops']),
];
const spaceOf = (p) => SPACES.find((s) => s.id === p.space);
const TINTS = ['#5b7fa6', '#a6695b', '#5ba67c', '#8a5ba6', '#a6955b'];
const Fav = ({ t }) => <i className="fav" style={{ background: TINTS[(t.charCodeAt(0) + t.length) % 5] }}>{t[0]}</i>;

/** A project drawn as a tab group: a coloured group label, then its tabs. */
function Group({ p, showSpace }) {
  const [open, setOpen] = useState(p.name === 'Login bug');
  const s = spaceOf(p);
  return (
    <div className={`group ${p.state} ${open ? 'expanded' : ''}`} style={{ '--hue': s.hue }}>
      <div className="head">
        <button className="caret" aria-label={`${open ? 'Hide' : 'Show'} the tabs of ${p.name}`} aria-expanded={open} onClick={() => setOpen(!open)}><ChevronRight size={16} /></button>
        <button className="label" title={p.state === 'open' ? 'Switch to it' : 'Open it'}><span>{showSpace && <s.Icon size={13} />}{p.name}</span></button>
        {!open && <span className="stack">{p.tabs.map((t) => <Fav key={t} t={t} />)}</span>}
        <span className="n">{p.tabs.length} tabs</span>
        <button className="more" aria-label={`More for ${p.name}`} title="Close · Archive · Rename · Delete"><MoreHorizontal size={16} /></button>
      </div>
      {open && <ul>{p.tabs.map((t) => <li key={t}><button><Fav t={t} />{t}</button></li>)}</ul>}
    </div>
  );
}

function Lists({ items, showSpace }) {
  return [['open', 'Open now'], ['stored', 'Closed'], ['archived', 'Archived']].map(([k, title]) => {
    const g = items.filter((p) => p.state === k);
    return g.length > 0 && <section key={k}><h4>{title}</h4>{g.map((p) => <Group key={p.id} p={p} showSpace={showSpace} />)}</section>;
  });
}
const Find = () => <label className="find"><Search size={16} /><input placeholder="Find a project, tab or words in a page" /></label>;

function NewSpace({ onClose }) {
  return (
    <div className="new"><b>New workspace</b><input autoFocus placeholder="Name" aria-label="Name" />
      <div className="pick">{[Briefcase, Home, Bot, FolderKanban, Layers].map((I, i) => <button key={i} aria-label="icon"><I size={16} /></button>)}<button>🔬</button><button>✈️</button><button className="wide">All icons and emoji</button></div>
      <div className="pick">{['#1a73e8', '#188038', '#9334e6', '#fa903e', '#d93025', '#12a4af', '#d01884', '#f9ab00', '#80868b'].map((c) => <button key={c} className="dot" aria-label={c} style={{ background: c }} />)}</div>
      <div className="pick"><button className="primary" onClick={onClose}>Create</button><button className="wide" onClick={onClose}>Cancel</button></div></div>
  );
}

function RailLayout() {
  const [at, setAt] = useState('work');
  const [adding, setAdding] = useState(false);
  const pick = (id) => { setAt(id); setAdding(false); };
  const items = PROJECTS.filter((p) => (at === 'archive' ? p.state === 'archived' : p.state !== 'archived' && (at === 'all' || p.space === at)));
  const s = SPACES.find((x) => x.id === at);
  const Item = ({ id, name, Icon, hue }) => <button className="ri" aria-pressed={at === id && !adding} style={{ '--hue': hue || '#5f6368' }} onClick={() => pick(id)}><Icon size={19} /><span>{name}</span></button>;
  return (
    <div className="popup rail"><nav><Item id="all" name="All" Icon={Layers} />{SPACES.map((x) => <Item key={x.id} {...x} />)}
      <button className="ri add" aria-pressed={adding} onClick={() => setAdding(true)}><Plus size={19} /><span>New</span></button><div className="gap" /><Item id="archive" name="Archive" Icon={Archive} /></nav>
      <div className="body"><Find />{adding ? <NewSpace onClose={() => setAdding(false)} /> : <main><h3>{s ? s.name : at === 'all' ? 'All workspaces' : 'Archive'}</h3><Lists items={items} showSpace={!s} /></main>}</div></div>
  );
}

function ChipLayout() {
  const [at, setAt] = useState('all');
  const [adding, setAdding] = useState(false);
  const items = PROJECTS.filter((p) => (at === 'all' || p.space === at) && p.state !== 'archived');
  const old = PROJECTS.filter((p) => (at === 'all' || p.space === at) && p.state === 'archived');
  const [showOld, setShowOld] = useState(false);
  return (
    <div className="popup"><Find />
      <div className="chips"><button aria-pressed={at === 'all'} onClick={() => setAt('all')}>All</button>
        {SPACES.map((s) => <button key={s.id} style={{ '--hue': s.hue }} aria-pressed={at === s.id} onClick={() => setAt(s.id)}><s.Icon size={14} />{s.name}</button>)}
        <button className="plus" aria-label="New workspace" onClick={() => setAdding(!adding)}><Plus size={15} /></button></div>
      {adding && <NewSpace onClose={() => setAdding(false)} />}
      <main><Lists items={items} showSpace={at === 'all'} />
        {old.length > 0 && <section><button className="fold" aria-expanded={showOld} onClick={() => setShowOld(!showOld)}><ChevronRight size={14} />Archived, {old.length}</button>{showOld && old.map((p) => <Group key={p.id} p={p} showSpace={at === 'all'} />)}</section>}</main></div>
  );
}

function TreeLayout() {
  const [adding, setAdding] = useState(false);
  const [shut, setShut] = useState({ ai: true });
  const [old, setOld] = useState({});
  return (
    <div className="popup tree"><Find /><main>
      {SPACES.map((s) => {
        const mine = PROJECTS.filter((p) => p.space === s.id); const arch = mine.filter((p) => p.state === 'archived');
        return <div key={s.id} className="branch" style={{ '--hue': s.hue }}>
          <button className="fold big" aria-expanded={!shut[s.id]} onClick={() => setShut({ ...shut, [s.id]: !shut[s.id] })}><ChevronRight size={16} /><s.Icon size={16} />{s.name}</button>
          {!shut[s.id] && <div className="in">{mine.filter((p) => p.state !== 'archived').map((p) => <Group key={p.id} p={p} />)}
            {arch.length > 0 && <><button className="fold" aria-expanded={!!old[s.id]} onClick={() => setOld({ ...old, [s.id]: !old[s.id] })}><ChevronRight size={14} />Archived, {arch.length}</button>{old[s.id] && arch.map((p) => <Group key={p.id} p={p} />)}</>}</div>}
        </div>;
      })}
      {adding ? <NewSpace onClose={() => setAdding(false)} /> : <button className="ghost" onClick={() => setAdding(true)}><Plus size={15} />Add a workspace</button>}</main></div>
  );
}

createRoot(document.getElementById('root')).render(
  <><h1>Tab Projects: three layouts</h1>
    <p className="lead">All three are clickable. Filled labels are groups open right now, outlined ones are closed. The arrow shows a group’s tabs.</p>
    <div className="row">
      <article><h2>A. Workspace rail</h2><RailLayout /><p>One workspace at a time. Archive sits at the foot of the rail, and + follows the last workspace.</p></article>
      <article><h2>B. Filter chips</h2><ChipLayout /><p>Everything in one list, filtered by chip. Archived projects fold away at the end.</p></article>
      <article><h2>C. Tree</h2><TreeLayout /><p>Closest to today. Each workspace folds, and keeps its own archive inside.</p></article>
    </div></>,
);
