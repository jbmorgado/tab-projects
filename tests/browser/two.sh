#!/bin/zsh
# Two separate, empty Brave profiles linked with the real Brave Sync, playing two computers. Made-up pages only.
# Creates a temporary sync account and deletes it again; if that fails, the profiles are kept and their place is printed.
cd ${0:a:h}/../..; npm run -s build >/dev/null || exit 1
export BIN="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" W=$(realpath $(mktemp -d)) SYNC=1
curl -s -m 2 http://127.0.0.1:8799/ >/dev/null || { node tests/browser/server.mjs & S=$!; }
trap 'echo "Interrupted. The sync account may still exist; its profiles are in $W"; exit 1' TERM INT
node tests/browser/two.mjs; R=$?
[[ -n $S ]] && kill $S
if [[ -f $W/account-deleted ]]; then rm -rf $W; else echo "The sync account was NOT deleted. Profiles kept in $W"; fi
exit $R
