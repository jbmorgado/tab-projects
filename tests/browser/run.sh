#!/bin/zsh
# Runs the browser checks in a separate, empty browser; your own profile is never touched.
# BROWSER=brave (default) or chrome. Pass suite names to run only those.
# SLOW=2 doubles every wait, for a busy machine. Only run one at a time: they share a port.
cd ${0:a:h}/../..; npm run -s build >/dev/null || exit 1
case ${BROWSER:-brave} in
  chrome) BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ;;
  *) BIN="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" ;;
esac
W=$(realpath $(mktemp -d)); export PORT=9378 AX=$W/ax
curl -s -m 2 http://127.0.0.1:$PORT/json/version >/dev/null && { echo "Port $PORT is taken: another test browser is still running."; exit 1; }
swiftc -O tests/browser/ax.swift -o $AX 2>/dev/null
curl -s -m 2 http://127.0.0.1:8799/ >/dev/null || { node tests/browser/server.mjs & S=$!; }
if [[ $# -eq 0 ]]; then
  set -- remote away removed order live early clicks features regression pickup
  [[ $BROWSER == chrome ]] || set -- $@ restart # needs a start-up switch that Chrome ignores
fi
for t in "$@"; do
  rm -rf $W/$t # each suite starts from an empty profile
  node tests/browser/launch.mjs "$BIN" $W/$t $PWD/dist $PWD/tests/browser/helper > $W/log 2>&1 &
  L=$!
  for i in {1..60}; do grep -q READY $W/log && break; sleep 1; done; sleep 5
  export PROFILE=$W/$t BIN EXTS="$PWD/dist $PWD/tests/browser/helper"
  export BPID=$(awk '/READY/{print $2}' $W/log)
  echo "=== $t on $(tail -1 $W/log | cut -d' ' -f3-)"; grep "LOAD FAILED" $W/log
  node tests/browser/$t.mjs || R=1
  kill $L 2>/dev/null; wait $L 2>/dev/null
done
[[ -n $S ]] && kill $S; rm -rf $W; exit ${R:-0}
