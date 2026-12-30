# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Tab Projects is a Manifest V3 extension for Brave and Chrome (plain JavaScript, React for the popup, Vite for the build). A named tab group
saves itself as a bookmark folder. `README.md` describes what it does for the user; keep it up to date when that changes.

## Commands

```sh
npm install && npm run build          # builds dist/, to load unpacked at brave://extensions or chrome://extensions
npm run test:unit                     # tests/*.test.mjs, no browser
node --test tests/tree.test.mjs       # one unit test file; add --test-name-pattern="…" for one test
npm run test:browser                  # the quick set of browser suites, in Brave (builds first)
npm run test:browser -- order live    # only these suites: the names of tests/browser/<name>.mjs
BROWSER=chrome npm run test:browser -- sort
npm run test:full                     # everything, before a release
npm run release                       # unit tests + quick set, then copies dist/ to ../tab-projects-app
```

There is no linter. Useful variables for the browser suites: `BUILT=1` skips the build, `WINDOW=1` includes checks that need a real window (they
take the focus), `WAITS=1` shows what a check waited for, `SLOW=2` doubles the waits, `JOBS=1` runs one suite at a time.

`npm run release` replaces the copy that everyday browsers load, so don't run it just to test. They pick it up after a reload on the
extensions page.

The version is in `package.json`, `package-lock.json` (twice) and `public/manifest.json`; change them together.

## Architecture

**Bookmarks are the database.** Everything lives in `Other Bookmarks/Projects/<Workspace>/<Project>`, and the browser's own bookmark sync carries
it to other computers. There is no server and no sync code beyond reacting to bookmark changes. Consequences:

- The order in the popup and in the tab strip is the order of the bookmark folders.
- Folders inside a workspace are not bookmark folders: the project `Trips/Ferry` is one bookmark folder with that title. `src/tree.js` turns the flat
  list into a tree and back. An empty bookmark folder titled `Trips/` stands for a folder made by hand.
- `_Archive`, `_Deleted` and `_Removed` are special folders next to the workspaces (names in `src/list.js`).
- A workspace's colour and icon are in a bookmark inside it with an `about:blank#tab-projects&…` address (`isStyle`, `readStyle` in `src/text.js`).
  Code that goes through a folder's links has to skip it; `pagesOf` in `background.js` does.

**`src/background.js`** is the only writer. Every change goes through `serial()`, one at a time, because overlapping bookmark edits corrupt folders.
The popup sends `{cmd, args}` messages, which run a function from the `commands` table and answer with the new list. To add a command, write the
function and add it to that table.

**Saving and syncing are one path.** A change to a tab, group or bookmark leads to `soon()` → `sync()` → `reconcile()`, which asks `plan()` in
`src/merge.js` what to do. The browser doesn't tell whether a bookmark was changed by the user, by sync or by this extension, so `plan` compares both
sides with what they last agreed on (the record in local storage). To change an open group's tabs, change its bookmarks and let this path move the
tabs. Call `sync(groupId)` first, or tab changes that aren't saved yet win. Links that are open as a pinned tab are kept out of `plan` (`shownPages`)
and out of the popup's list (`pinnedIn` in `src/text.js`), but stay in the bookmarks.

**State:** `storage.session` holds what is only true until the browser restarts, such as `links` (group id → bookmark folder id) and `pairs` (tab id →
bookmark id). Group and tab ids change on a restart, so `startSoon()` links groups again, and nothing is compared until `started` is set.
`storage.local` holds the records, crash backups and the encrypted page words (`src/words.js`).

**The popup** (`src/popup/`) reads the list straight from the bookmarks with `readList` in `src/list.js`, because asking the worker means waiting for
it. It opens in two steps, for speed: `boot.js` shows a saved picture of the last list, then the app replaces it. So:

- `popup.html` contains the search field as `App.jsx` draws it. Change both, or the popup jumps while opening (the `early` suite checks this).
- Buttons that should work before the app has started need a `data-key`.
- `panel.html` (the side panel) is made from `popup.html` by the build; only its class differs.

**Other modules without browser calls**, which is where unit tests go: `strip.js` (order of the groups in the tab strip), `text.js` (titles, search,
workspace badges), `tree.js`, `merge.js`, `signs.js` (the emoji for a drawn icon, as group titles are plain text), `popup/aim.js` (where a drag lands).

`src/savedGroups.js` tells "Delete group" from "Close group": the events are identical, so it reads the browser's saved-group record from the
profile. When that isn't clear, the project is kept.

## Browser tests

Each suite gets its own browser with an empty profile and no window, driven over the debugging protocol (`tests/browser/cdp.mjs`, helpers in
`lib.mjs`). Wait with `quiet` from `lib.mjs`, which returns once `busy()` in `background.js` has nothing left; new timers or queues in the worker
belong in `busy()`. The extension keeps its last problems in `storage.local.problems`, and several suites end by checking that it is empty. Add a new suite to
`QUICK` or `ALL` in `tests/browser/run.sh`.

The browser suites also run in Chrome, which differs: it ignores `--load-extension`, so `launch.mjs` loads extensions over the debugging pipe.

## Pull requests

Contributors have to accept the agreement in `CONTRIBUTING.md` by ticking the box in the pull request template. The licence is PolyForm
Noncommercial.
