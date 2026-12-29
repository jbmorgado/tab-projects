#!/bin/zsh
# Tests this version, and only if all of it passes puts it in the folder that your everyday browsers load the extension from:
# tab-projects-app next to the repository, or APP=<folder>.
cd ${0:a:h}/..
APP=${APP:-${$(git rev-parse --path-format=absolute --git-common-dir):h:h}/tab-projects-app} # the same one from any worktree
if [[ -e $APP ]] && ! grep -q '"name": "Tab Projects"' "$APP/manifest.json" 2>/dev/null; then # everything else in it would be deleted
  echo "Not released: $APP isn't a copy of Tab Projects."; exit 1
fi
npm run -s test:unit && npm run -s build && BUILT=1 tests/browser/run.sh || { echo "Not released: a check failed. $APP is unchanged."; exit 1; }
mkdir -p "$APP" && rsync -a --delete dist/ "$APP/" || { echo "Copying to $APP failed."; exit 1; } # the very files that were tested
echo "Released $(awk -F'"' '/"version"/{print $4}' "$APP/manifest.json") to $APP"
echo "Now click the round arrow on the Tab Projects card in brave://extensions and chrome://extensions."
