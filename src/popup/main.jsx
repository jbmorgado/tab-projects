import { createRoot } from 'react-dom/client';
import App from './App.jsx';

const typed = document.querySelector('.find input')?.value || ''; // whatever was typed before the app was there
createRoot(document.getElementById('root')).render(<App typed={typed} />);
