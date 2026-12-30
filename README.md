# Tab Projects

An extension for Brave and Chrome. A named tab group saves itself as a bookmark folder:
`Other Bookmarks/Projects/<Workspace>/<Project>`. Name a group `Work/Something` to start one, or `Work/Trips/Ferry` to put it in a folder.
Folders exist in the plugin only: in the bookmarks that is one folder called `Trips/Ferry`. The folder button of a workspace
or folder makes an empty one to drag projects into; that is an empty bookmark folder called `Trips/`, and it stays until you delete it. Click a project to open it in the tab strip, and click it again to save and close it; the plugin stays open. Enter, or “Go to it” under ⋯, opens it and goes there. Drop a project on another to put it inside. Drag projects, or use Alt+↑ and Alt+↓,
to order them, and workspaces the same way (by their heading, or their icon on the left). The order is that of the bookmark
folders; Unsorted is always last.

The A–Z button at the right of a folder or workspace sorts the projects and folders directly in it by name, and the one of a project
sorts its tabs. Only that one level changes. It sorts once, so you can still drag things afterwards; Undo is there for ten minutes or until
you move something.

- Build: `npm install && npm run build`, then load `dist/` at `brave://extensions` or `chrome://extensions` (Developer mode, Load unpacked).
- `npm run release` runs the unit tests and the quick browser checks, and if they pass copies the build to `../tab-projects-app` (or `APP=<folder>`).
  Load the extension from there for everyday use, so that unfinished work doesn't reach it, and reload it on the extensions page after a release.
- Keep Developer mode on: the browser disables unpacked extensions, shortcut included, when it is off.
- Turn on "Allow access to file URLs" in the extension's details. Without it "Delete group" in the tab strip can't be told apart
  from "Close group", and the project is kept.
- `_Archive` holds archived projects. `_Deleted` keeps the last 50 deleted ones, named `<Workspace> · <Project>`, and `_Removed` the last
  200 links taken out of projects. The Deleted view lists both, without links that are open or in a project, and can restore them or
  delete them for good.
- Page search keeps up to 300 words per project page in the extension's local storage, encrypted together with the page's address
  (`src/words.js`). Each browser makes its own key, which never leaves it, so there is no password. The browser keeps that key in the same
  profile: it stops anyone reading or searching the files, but not a program that copies the whole profile and takes it apart. For a
  lost computer, turn on disk encryption. Bookmarks, with their titles and addresses, are stored by the browser as they are.

Open tabs that aren't in any group are at the bottom of the list, pinned ones first; click one to go there. They are only shown, never
stored. A page that is open as a pinned tab is left out of the project it is saved in, and opening that project doesn't open it again;
unpin or close the tab and it is back. Pinning a tab of an open group takes it out of the project, like dragging it out.

## Saving

Every change to a named group is saved about a second later, and a check once a minute catches anything missed. Because a
browser that has just started can take over a minute to write bookmarks to disk, the last five minutes are also kept in the
extension's own storage and put back after a crash.

## Opening quickly

macOS gives a popup that isn't on screen yet very little processor time. So the page first shows a picture of the list as it last
was (`picture.js`, `boot.js`), and the app starts behind it; clicks and typing in between are passed on. `npm run test:speed`
measures it from the page on. The last 30 real openings are in the popup's `localStorage`, under `openings`.

Pin the icon: one that isn't on the toolbar slides into it before the popup opens, which made it 340 ms from the key press to the
window instead of 110. The popup says so once.

## Popup or side panel

“Side” at the bottom left keeps the plugin open at the side of the window, and “Popup” brings the popup back. The icon and the
shortcut open whichever was chosen last. `panel.html` is the popup's page with another class. Which side is the browser's own setting.

## Tab strip

- Groups stand in the order of the plugin, then groups without a name, then loose tabs; pinned tabs stay first (`src/strip.js`).
  Dragging a group in the strip changes the plugin's order too, but only among projects of the same workspace and folder.
- Tabs of an opened project are unloaded until you look at them. A browser can't open a tab that way, so each page is requested once
  and unloaded as soon as it has a title and an icon: at once for a page seen before, otherwise when it has loaded. Its words are
  found by a search only once it has been looked at.
- A group is called `<icon> <Project>`, with its folders: `🧠 Trips/Ferry`. A title is plain text, so a drawn icon appears there as the
  emoji closest to it (`src/signs.js`). A workspace without an icon, or with the same emoji as another, shows its name: `Work · Trips/Ferry`.
- Typing another name over a saved group keeps it in its workspace. Start with the name or the icon of another workspace to move it there:
  `Home/Ferry`. A group in Unsorted, or a new one, can also start a new workspace that way.
- An extension can't change how a group's label is drawn. Brave colours the text; for a solid label:
  - tabs across the top: set `brave://flags/#brave-horizontal-tabs-update` to Disabled;
  - vertical tabs: turn off "Use tree tabs", or Brave 1.100 crashes at the start, then set `brave://flags/#brave-vertical-tab-migration`
    to "Force upstream vertical tabs". `TABS=vertical` runs the browser checks with those.

## Several computers

Turn on Brave Sync (or Chrome's sync) for bookmarks on each one and install the extension there. The browser carries the
bookmarks; the extension keeps open groups in step with them. Note that this syncs all bookmarks, not only the projects.

- Changes made on either side are combined (`src/merge.js`). A computer with old tabs never overwrites newer links.
- The tab you are looking at waits until you switch to another one, or until nobody has used the computer for five minutes.
  A page with something typed into it, or playing sound, is left alone even then.
- Closing a group is local. Archiving or deleting closes it everywhere; Undo works on any of the computers for 10 minutes.
- The same tab changed on two computers: one address wins, and the other goes to `_Removed`.
- Workspace colours and icons are kept in a link inside each workspace folder, so they travel too.

## Tests

They use separate, empty browsers without a window, so they don't take the focus. Put `WINDOW=1` in front to
include the checks that press the browser's own menu items; those need macOS Accessibility permission for the terminal.

- `npm run test:unit`
- `npm run test:browser`: the quick set, while working on something. Add `-- order live` to run only those suites, and put `BROWSER=chrome` in front for Chrome.
- `npm run test:full`: before a release. Everything in Brave, and in Chrome and with vertical tabs only the suites about what those do differently.
- Most suites wait until the extension has nothing left to do (`busy` in `background.js`) instead of a fixed time; `WAITS=1` shows for what.
  The `remote` suite plays another computer by editing bookmarks.
- `npm run test:sync` links two empty Brave profiles through the real Brave Sync, with a temporary account that it deletes afterwards.
- `node build/draw-icons.mjs "<path to Chrome or Brave>"` draws the toolbar icon again. A hidden page (`theme.html`) tells whether the toolbar is dark.
- Workspace icons are from [Lucide](https://lucide.dev) (ISC licence). `build/icons.js` picks which ones are offered.

## Licence

Copyright © 2026 J. Bruno Morgado. The source is public under the [PolyForm Noncommercial License 1.0.0](LICENSE.md): anyone may use,
change and share it for noncommercial purposes. For commercial use, ask first by opening an issue.
Contributions are welcome under the terms in [CONTRIBUTING.md](CONTRIBUTING.md).
