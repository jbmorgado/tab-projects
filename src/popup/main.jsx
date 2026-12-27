import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { early } from './picture.js';

await early.pressed;
const root = document.getElementById('root');
const typed = root.querySelector('.find input')?.value || ''; // whatever was typed before the app was there
const scrolled = root.querySelector('main')?.scrollTop || 0;
early.stop();
createRoot(root).render(<App typed={typed} scrolled={scrolled} />);
