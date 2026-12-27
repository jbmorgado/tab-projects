// The browser shows the popup only once the page has loaded, and until it is on screen macOS gives it very little processor
// time: starting the app before that was measured taking from half a second to seconds. So first show a picture of the
// list as it was last drawn, which costs next to nothing, and start the app behind it.
import { early, picture } from './picture.js';

const root = document.getElementById('root');
const last = picture();
if (last) { // around the search field, which is in the page itself and may already be typed in
  root.querySelector('nav').innerHTML = last.nav;
  root.querySelector('.body').insertAdjacentHTML('beforeend', last.main);
  performance.mark('list');
}
early.watch(root);

let started = false;
const run = () => { if (!started) { started = true; import('./main.jsx'); } };
// Not before the picture is on the screen: starting the app takes long enough to hold that up.
new PerformanceObserver(() => setTimeout(run, 0)).observe({ type: 'paint', buffered: true });
const anyway = () => setTimeout(run, 400); // nothing is painted in a tab that isn't showing
if (document.readyState === 'complete') anyway();
else addEventListener('load', anyway);
