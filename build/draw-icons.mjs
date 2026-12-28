// Draws public/icons/*.png: node build/draw-icons.mjs "<path to Chrome or Brave>". Only needed after changing the drawing.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

// A window with a group label and its tabs, in the line style of Brave's own toolbar icons.
const glyph = (c, width, more = '') => `<g ${more} fill="none" stroke="${c}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">
  <rect x="3" y="4" width="18" height="16" rx="3"/><rect x="6" y="7" width="7.5" height="3.8" rx="1.4" fill="${c}" stroke="none"/><path d="M7 14h9.5M7 17h6"/></g>`;
const tile = '<rect width="24" height="24" rx="5.5" fill="#1a73e8"/>' + glyph('#fff', 1.6, 'transform="translate(3 3) scale(.75)"');
const large = 'transform="translate(-2.4 -2.4) scale(1.2)"'; // as wide as the icons next to it
const icons = [16, 32, 48].flatMap((n) => [[`light-${n}`, n, glyph('#5f6368', 1.6, large)], [`dark-${n}`, n, glyph('#d0d3d9', 1.6, large)]]);
for (const n of [16, 32, 48, 128]) icons.push([`app-${n}`, n, tile]);

const dir = mkdtempSync(`${tmpdir()}/icons-`);
writeFileSync(`${dir}/draw.html`, `<pre></pre><script>(async () => { const out = {}; for (const [name, n, body] of ${JSON.stringify(icons)}) {
  const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + n + '" height="' + n + '" viewBox="0 0 24 24">' + body + '</svg>'); await i.decode();
  const c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').drawImage(i, 0, 0); out[name] = c.toDataURL().split(',')[1];
} document.querySelector('pre').textContent = JSON.stringify(out); })()</script>`);
const html = execFileSync(process.argv[2], ['--headless=new', `--user-data-dir=${dir}/profile`, '--virtual-time-budget=5000', '--dump-dom', `file://${dir}/draw.html`], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
for (const [name, data] of Object.entries(JSON.parse(html.match(/<pre>(\{.*?\})<\/pre>/s)[1]))) writeFileSync(`${import.meta.dirname}/../public/icons/${name}.png`, Buffer.from(data, 'base64'));
rmSync(dir, { recursive: true, force: true });
