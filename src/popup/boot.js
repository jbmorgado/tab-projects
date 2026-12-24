// The browser shows the popup only once the page has loaded, and a page that isn't visible yet gets very little processor
// time on a busy computer: drawing the list before that was measured taking seconds. So load nothing much, appear, then draw.
const run = () => setTimeout(() => import('./main.jsx'), 0);
if (document.readyState === 'complete') run();
else addEventListener('load', run);
