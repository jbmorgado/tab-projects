// Tells the background worker, which has no way to know, whether the browser is dark (see paint in background.js).
const dark = matchMedia('(prefers-color-scheme: dark)');
const tell = () => chrome.runtime.sendMessage({ cmd: 'dark', dark: dark.matches }).catch(() => {});
dark.addEventListener('change', tell);
tell();
