import { useState } from 'react';
import { COLORS, isDrawn } from '../text.js';
import { DRAWN, EMOJI, SpaceIcon } from './icons.jsx';

// The browser only offers these nine tab-group colours.
export const HUE = {
  grey: '#80868b', blue: '#1a73e8', red: '#d93025', yellow: '#f9ab00', green: '#188038',
  pink: '#d01884', purple: '#9334e6', cyan: '#12a4af', orange: '#fa903e',
};

export default function SpaceEditor({ space, count = 0, error, onSave, onCancel, onDelete }) {
  const [name, setName] = useState(space.name);
  const [color, setColor] = useState(space.color);
  const [icon, setIcon] = useState(space.icon);
  const [kind, setKind] = useState(space.icon && !isDrawn(space.icon) ? 'emoji' : 'icons');
  const toggle = (i) => setIcon(icon === i ? '' : i);

  return (
    <form className="editor" style={{ '--hue': HUE[color] }} onSubmit={(e) => { e.preventDefault(); onSave({ id: space.id, name, color, icon }); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onCancel(); } }}>
      <h3><SpaceIcon icon={icon} /> {space.id ? 'Edit workspace' : 'New workspace'}</h3>
      <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Workspace name" placeholder="Name" autoFocus disabled={space.fixed} />
      <div className="swatches" role="group" aria-label="Colour">
        {COLORS.map((c) => <button type="button" key={c} aria-label={c} aria-pressed={color === c} style={{ background: HUE[c] }} onClick={() => setColor(c)} />)}
      </div>
      <div className="tabs" role="group" aria-label="Kind of icon">
        <button type="button" aria-pressed={kind === 'icons'} onClick={() => setKind('icons')}>Icons</button>
        <button type="button" aria-pressed={kind === 'emoji'} onClick={() => setKind('emoji')}>Emoji</button>
        {icon && <button type="button" className="end" onClick={() => setIcon('')}>No icon</button>}
      </div>
      <div className="icons">
        {kind === 'icons'
          ? Object.entries(DRAWN).map(([n, I]) => <button type="button" key={n} title={n} aria-label={n} aria-pressed={icon === `icon:${n}`} onClick={() => toggle(`icon:${n}`)}><I size={18} /></button>)
          : EMOJI.map((e) => <button type="button" key={e} aria-label={e} aria-pressed={icon === e} onClick={() => toggle(e)}>{e}</button>)}
      </div>
      {kind === 'emoji'
        ? <input className="other" value={isDrawn(icon) ? '' : icon} onChange={(e) => setIcon(e.target.value)} aria-label="Any other emoji" placeholder="Or type any emoji" maxLength={12} />
        : <p>Drawn icons show here only. Pick an emoji to see it on the tab groups too.</p>}
      {error && <p className="error">{error}</p>}
      <div className="buttons">
        <button className="primary">{space.id ? 'Save' : 'Create'}</button>
        <button type="button" onClick={onCancel}>Cancel</button>
        {space.id && !space.fixed && <button type="button" className="danger end" onClick={() => onDelete(space.id)}>{count ? `Delete, move ${count} to Unsorted` : 'Delete'}</button>}
      </div>
    </form>
  );
}
