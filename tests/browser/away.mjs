// The tab in front waits while someone is there and catches up once they are away, unless that could lose something.
import { start, sleep } from './lib.mjs';
import { targets } from './cdp.mjs';
const L = await start();
let bad = 0;
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, ok ? '' : JSON.stringify(x)); };
const U = 'http://localhost:8799/';
await L.c.send('Target.createTarget', { url: `chrome-extension://${L.tgm}/popup.html`, background: true });
await sleep(2000);
await L.presence('active');
await L.mk('Work/Away', 'blue', ['w/1', 'w/2', 'w/3', 'w/4']);
await sleep(5000);
const front = (p) => L.h(async (u) => { const t = (await chrome.tabs.query({ url: u }))[0]; await chrome.tabs.update(t.id, { active: true }); }, U + p);
const other = (from, to) => L.h(async (a, b) => { const x = (await chrome.bookmarks.search({ url: a }))[0]; await chrome.bookmarks.update(x.id, { url: b }); }, U + from, U + to);
const urls = () => L.h(async () => (await chrome.tabs.query({})).filter((t) => t.groupId >= 0).map((t) => t.url.split('8799/')[1]));
// As if the person did it: sound needs a user gesture.
const inPage = async (p, expression) => {
  const { sessionId } = await L.c.send('Target.attachToTarget', { targetId: (await targets(L.c)).find((t) => t.url === U + p).targetId, flatten: true });
  const r = await L.c.send('Runtime.evaluate', { expression, userGesture: true, awaitPromise: true }, sessionId);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
};
await front('w/1'); await sleep(2500);
await other('w/1', 'w/1-new'); await sleep(6000);
let v = await urls();
ck('someone is here: the tab in front waits', v.includes('w/1'), v);
await L.presence('idle');
await other('w/1-new', 'w/1-newer'); await sleep(6000);
v = await urls();
ck('nobody here: it catches up', v.includes('w/1-newer') && !v.includes('w/1'), v);

const left = async (p, what, prepare) => {
  await front(p); await sleep(1500);
  await inPage(p, prepare); await sleep(2500);
  if (what === 'sound' && !process.env.WINDOW) await L.sounding(U + p);
  else if (what === 'sound') ck('(the test page is really making sound)', await L.h(async (u) => (await chrome.tabs.query({ url: u }))[0].audible, U + p));
  await other(p, p + '-new'); await sleep(6000);
  const v = await urls();
  ck(`nobody here, but the page has ${what}: left alone`, v.includes(p), v);
};
await left('w/2', 'something typed into it', `document.body.insertAdjacentHTML('beforeend','<input>');document.querySelector('input').value='half-written'`);
await left('w/3', 'something typed in an embedded frame', `document.body.insertAdjacentHTML('beforeend','<iframe src="/embedded"></iframe>');new Promise(r=>document.querySelector('iframe').onload=r).then(()=>{const d=document.querySelector('iframe').contentDocument;d.body.insertAdjacentHTML('beforeend','<textarea></textarea>');d.querySelector('textarea').value='half-written'})`);
await left('w/4', 'sound', `window.a=new AudioContext();const o=a.createOscillator(),g=a.createGain();o.frequency.value=40;g.gain.value=.05;o.connect(g).connect(a.destination);o.start();a.resume()`);
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); L.c.close(); process.exit(bad ? 1 : 0);
