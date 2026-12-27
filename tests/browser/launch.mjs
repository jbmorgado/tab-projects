// Starts a separate browser and loads the extensions over the debugging pipe: Chrome itself ignores --load-extension.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const [bin, profile, ...exts] = process.argv.slice(2);
// LOAD: comma-separated extensions that must be there from the first moment, as installed ones are (Brave only).
const early = process.env.LOAD ? [`--load-extension=${process.env.LOAD}`, '--disable-features=DisableLoadExtensionCommandLineSwitch'] : [];
// No window unless asked for, so that a test run doesn't take the focus from whoever is working on this computer.
const quiet = process.env.WINDOW ? [] : ['--headless=new'];
// TABS=vertical: Chromium's vertical tabs, which draw group names in full colour.
const vertical = process.env.TABS === 'vertical' ? ['--vertical-tab-migration=force-upstream'] : [];
if (vertical.length) { mkdirSync(`${profile}/Default`, { recursive: true }); writeFileSync(`${profile}/Default/Preferences`, '{"vertical_tabs":{"enabled":true}}'); }
const p = spawn(bin, [...vertical, ...early, ...quiet, `--user-data-dir=${profile}`, `--remote-debugging-port=${process.env.PORT}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging',
  '--use-mock-keychain', '--no-first-run', '--no-default-browser-check', ...(process.env.SYNC ? ['--restore-last-session'] : ['--disable-sync']), '--window-size=1100,750'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
process.on('SIGTERM', () => p.kill());
p.on('exit', () => process.exit());
let buf = '', n = 0;
const waiting = new Map();
p.stdio[4].on('data', (d) => {
  buf += d;
  for (let i; (i = buf.indexOf('\0')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); waiting.get(m.id)?.(m); }
});
const send = (method, params) => new Promise((r) => { waiting.set(++n, r); p.stdio[3].write(JSON.stringify({ id: n, method, params }) + '\0'); });
const { result } = await send('Browser.getVersion', {});
for (const path of exts) { const m = await send('Extensions.loadUnpacked', { path }); if (m.error) console.log('LOAD FAILED', path, m.error); }
console.log(`READY ${p.pid} ${result.product}`);
