import { createContext, useContext, useState } from 'react';
import { ArrowDownAZ, ChevronRight, Folder, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { count, inside, isSlot, renamed } from '../tree.js';
import Group from './Group.jsx';

/** What every row needs: {send, onOpen, onClose, onGo, spaces, folded, toggle, slot, home, begin, dropOn, draggable, adding, setAdding, addFolder, current, currentRef}. */
export const Tree = createContext(null);

/** Makes a workspace something to drag, and a place for others: [attributes for the place, handlers for the handle]. */
export function useHome(space, free) {
  const { home, begin, dropOn, spaces } = useContext(Tree);
  if (!free) return [{}, {}];
  return [{ 'data-home': space.id, 'data-slot': home === space.id ? '' : undefined }, space.fixed ? {} : {
    onPointerDown: (e) => begin(e, { home: space.id }),
    onKeyDown: (e) => { // the same without a mouse
      const by = e.altKey && { ArrowUp: [-1, 'before'], ArrowDown: [1, 'after'] }[e.key];
      const next = by && spaces[spaces.findIndex((s) => s.id === space.id) + by[0]];
      if (!by) return;
      e.preventDefault();
      if (next) dropOn({ home: next.id, where: by[1] }, { home: space.id });
    },
  }];
}

/** What to show inside something folded: only what is being dragged into it, so it can be seen where it goes. */
export const peek = (nodes, slot) => (slot ? nodes.filter((n) => inside(n).some((p) => slot.ids.has(p.id))) : []);

export default function Rows({ nodes, space, spaceId }) {
  return nodes.map((n, i) => (
    <Row key={n.project?.id || n.path} node={n} space={space} spaceId={spaceId} prev={nodes[i - 1]} next={nodes[i + 1]} />
  ));
}

/** Sorts what is directly in a workspace or folder by name: its groups and folders, not what is in those. */
export function Sort({ spaceId, path = '', nodes, name, className = 'more' }) {
  const { send } = useContext(Tree);
  if (nodes.length < 2) return null;
  return <button className={className} data-key={`sort ${spaceId}/${path}`} aria-label={`Sort ${name}`} title="Sort by name" onClick={() => send('sort', { spaceId, path })}><ArrowDownAZ size={14} /></button>;
}

/** The button for a folder in a workspace or in another folder, and the field for its name, which goes where the folder will be. */
export function AddFolder({ spaceId, path = '', name, className = 'more' }) {
  const { setAdding } = useContext(Tree);
  return <button className={className} data-key={`new folder ${spaceId}/${path}`} aria-label={`New folder in ${name}`} title="New folder" onClick={() => setAdding({ spaceId, path })}><FolderPlus size={14} /></button>;
}
export function NewFolder({ spaceId, path = '' }) {
  const { adding, setAdding, addFolder } = useContext(Tree);
  const [name, setName] = useState('');
  if (adding?.spaceId !== spaceId || adding.path !== path) return null;
  const done = () => { setName(''); setAdding(null); };
  return (
    <form className="menu" onSubmit={async (e) => { e.preventDefault(); if (await addFolder({ spaceId, path, name })) done(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); done(); } }}>
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label="Name of the new folder" placeholder="Folder name" /><button className="primary">Create</button><button type="button" onClick={done}>Cancel</button>
    </form>
  );
}

function Row({ node, space, spaceId, prev, next }) {
  const t = useContext(Tree);
  const key = `${spaceId}/${node.path}`;
  const shut = !node.project && t.folded.has(key);
  const place = { 'data-space': spaceId, 'data-path': node.path };
  if (t.slot && isSlot(node, spaceId, t.slot)) { // the dragged one, at the place it would get
    return <div className="row slot" {...place} data-slot=""><span className="label"><span>{!node.project && <Folder size={13} />}<b>{node.name}</b></span></span></div>;
  }
  const taking = t.slot?.spaceId === spaceId && t.slot.path.split('/').slice(0, -1).join('/') === node.path;
  const kids = shut ? peek(node.kids, t.slot) : node.kids;
  const move = !t.draggable ? {} : {
    onPointerDown: (e) => t.begin(e, { spaceId, node }),
    onKeyDown: (e) => { // the same without a mouse
      const by = e.altKey && { ArrowUp: prev && [prev, 'before'], ArrowDown: next && [next, 'after'] }[e.key];
      if (!by) return;
      e.preventDefault();
      t.dropOn({ spaceId, path: by[0].path, where: by[1] }, { spaceId, node });
    },
  };
  return (
    <>
      <div className={`row ${taking ? 'taking' : ''}`} {...place} {...move}>
        {node.project
          ? <Group project={node.project} node={node} name={node.name} space={space} innerRef={node.project === t.current ? t.currentRef : null} />
          : <FolderRow id={key} node={node} spaceId={spaceId} shut={shut} onToggle={() => t.toggle(key)} />}
      </div>
      {!node.project && <NewFolder spaceId={spaceId} path={node.path} />}
      {kids.length > 0 && <div className="kids"><Rows nodes={kids} space={space} spaceId={spaceId} /></div>}
    </>
  );
}

function FolderRow({ id, node, spaceId, shut, onToggle }) {
  const { send, draggable } = useContext(Tree);
  const [name, setName] = useState(null); // while renaming
  if (name != null) {
    return (
      <form className="menu" onSubmit={(e) => { e.preventDefault(); setName(null); send('place', { items: renamed(node, name) }); }}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setName(null); } }}>
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-label="Folder name" /><button className="primary">Save</button>
      </form>
    );
  }
  return (
    <div className="head folder">
      <button className="fold" data-key={`fold ${id}`} aria-expanded={!shut} onClick={onToggle}><ChevronRight size={14} /><Folder size={14} /><b>{node.name}</b></button>
      <span className="n">{count([node])}</span>
      <Sort spaceId={spaceId} path={node.path} nodes={node.kids} name={node.name} />
      {draggable && <AddFolder spaceId={spaceId} path={node.path} name={node.name} />}
      {draggable && node.folder && !node.kids.length && <button className="more" aria-label={`Delete folder ${node.path}`} title="Delete this empty folder" onClick={() => send('removeFolder', { id: node.folder.id })}><Trash2 size={13} /></button>}
      {draggable && <button className="more" aria-label={`Rename folder ${node.name}`} title="Rename folder" onClick={() => setName(node.path)}><Pencil size={13} /></button>}
    </div>
  );
}
