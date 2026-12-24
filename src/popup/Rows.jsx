import { createContext, useContext, useState } from 'react';
import { ChevronRight, Folder, Pencil } from 'lucide-react';
import { inside, renamed } from '../tree.js';
import Group from './Group.jsx';

/** What every row needs: {send, onOpen, spaces, folded, toggle, drag, over, begin, dropOn, draggable, current, currentRef}. */
export const Tree = createContext(null);

/** Makes a row a place to drop on (see useDragging). */
export function usePlace(spaceId, path) {
  const { over } = useContext(Tree);
  const here = over?.spaceId === spaceId && over.path === path;
  return [here ? `drop-${over.where}` : '', { 'data-space': spaceId, 'data-path': path }];
}

/** Makes a workspace something to drag and to drop a workspace on: [class, attributes for the place, handlers for the handle]. */
export function useHome(space, free) {
  const { drag, over, begin, dropOn, spaces } = useContext(Tree);
  if (!free) return ['', {}, {}];
  const className = drag?.home === space.id ? 'dragged' : over?.home === space.id ? `drop-${over.where}` : '';
  return [className, { 'data-home': space.id }, space.fixed ? {} : {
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

export default function Rows({ nodes, space, spaceId }) {
  return nodes.map((n, i) => (
    <Row key={n.project?.id || n.path} node={n} space={space} spaceId={spaceId} prev={nodes[i - 1]} next={nodes[i + 1]} />
  ));
}

function Row({ node, space, spaceId, prev, next }) {
  const t = useContext(Tree);
  const [className, place] = usePlace(spaceId, node.path);
  const key = `${spaceId}/${node.path}`;
  const shut = !node.project && t.folded.has(key);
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
      <div className={`row ${className} ${t.drag?.node?.path === node.path && t.drag.spaceId === spaceId ? 'dragged' : ''}`} {...place} {...move}>
        {node.project
          ? <Group project={node.project} node={node} name={node.name} space={space} innerRef={node.project === t.current ? t.currentRef : null} />
          : <FolderRow node={node} shut={shut} onToggle={() => t.toggle(key)} />}
      </div>
      {node.kids.length > 0 && !shut && <div className="kids"><Rows nodes={node.kids} space={space} spaceId={spaceId} /></div>}
    </>
  );
}

function FolderRow({ node, shut, onToggle }) {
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
      <button className="fold" aria-expanded={!shut} onClick={onToggle}><ChevronRight size={14} /><Folder size={14} /><b>{node.name}</b></button>
      <span className="n">{inside(node).length}</span>
      {draggable && <button className="more" aria-label={`Rename folder ${node.name}`} title="Rename folder" onClick={() => setName(node.path)}><Pencil size={13} /></button>}
    </div>
  );
}
