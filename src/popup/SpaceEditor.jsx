import { Fragment, useEffect, useState } from 'react';
import { COLORS, isDrawn } from '../text.js';
import { Drawing, EMOJI, SpaceIcon, loadIcons } from './icons.jsx';
import { PICKS, findIcons } from './picks.js';
import { signOf } from '../signs.js';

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
  const [set, setSet] = useState({});
  const [query, setQuery] = useState('');
  useEffect(() => { loadIcons().then(setSet, () => {}); }, []);
  const found = query.trim() ? findIcons(set, query).slice(0, 150) : null;
  const drawn = (names) => names.filter((n) => set[n]).map((n) => (
    <button type="button" key={n} title={n.replaceAll('-', ' ')} aria-label={n} aria-pressed={icon === `icon:${n}`} onClick={() => toggle(`icon:${n}`)}><Drawing node={set[n][0]} size={18} /></button>
  ));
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
      {kind === 'icons' && <input className="other" type="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search icons" placeholder={`Search ${Math.floor(Object.keys(set).length / 100) * 100 || ''} icons: house, money, travel…`}
        onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />}
      <div className="icons">
        {kind === 'icons'
          ? found ? (found.length ? drawn(found) : <p>No icon for that. Try another word.</p>) : Object.entries(PICKS).map(([theme, names]) => <Fragment key={theme}><h4>{theme}</h4>{drawn(names)}</Fragment>)
          : EMOJI.map((e) => <button type="button" key={e} aria-label={e} aria-pressed={icon === e} onClick={() => toggle(e)}>{e}</button>)}
      </div>
      {kind === 'emoji'
        ? <input className="other" value={isDrawn(icon) ? '' : icon} onChange={(e) => setIcon(e.target.value)} aria-label="Any other emoji" placeholder="Or type any emoji" maxLength={12} />
        : <p>{isDrawn(icon) ? <>On the tab groups: <b>{signOf(icon)} Project</b>. Those can only show text, so there an emoji stands for the icon. </> : ''}Tab groups show the workspace’s name only if it has no icon, or the same one as another.</p>}
      {error && <p className="error">{error}</p>}
      <div className="buttons">
        <button className="primary">{space.id ? 'Save' : 'Create'}</button>
        <button type="button" onClick={onCancel}>Cancel</button>
        {space.id && !space.fixed && <button type="button" className="danger end" onClick={() => onDelete(space.id)}>{count ? `Delete, move ${count} to Unsorted` : 'Delete'}</button>}
      </div>
    </form>
  );
}
