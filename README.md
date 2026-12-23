# Tab Projects

An extension for Brave and Chrome. A named tab group saves itself as a bookmark folder:
`Other Bookmarks/Projects/<Workspace>/<Project>`. Name a group `Work/Something` to start one.

- Build: `npm install && npm run build`, then load `dist/` at `brave://extensions` or `chrome://extensions` (Developer mode, Load unpacked).
- Keep Developer mode on: the browser disables unpacked extensions, shortcut included, when it is off.
- Test: `npm run test:unit` and `npm run test:browser` (add `BROWSER=chrome` in front for Chrome). They use a separate, empty browser and need
  macOS Accessibility permission for the terminal, because they press the browser's own menu items.
- `_Removed` keeps the last 200 links taken out of projects. `_Archive` holds archived projects.
- Page search keeps up to 300 words per project page in the extension's local storage, unencrypted.
- Chromium browsers send identical events for "Close group" and "Delete group", so both store the project.
