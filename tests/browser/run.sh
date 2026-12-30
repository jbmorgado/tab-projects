#!/bin/zsh
# Runs the browser checks in separate, empty browsers; your own profile is never touched.
#   run.sh            quick: the suites most changes can break, in Brave
#   run.sh full       everything in Brave, then in Chrome and with vertical tabs what those do differently
#   run.sh NAME...    only those suites
# BROWSER=brave (default) or chrome. JOBS: suites at a time, otherwise 3, or 1 on a busy machine. SLOW=2 doubles every wait, for a busy machine.
cd ${0:a:h}/../..; ME=$PWD/tests/browser/run.sh
if [[ $1 == --one ]]; then # suite, port: its own browser with an empty profile
  t=$2; export PORT=$3 PROFILE=$W/$2; R=0; T0=$SECONDS
  curl -s -m 2 http://127.0.0.1:$PORT/json/version >/dev/null && { echo "FAIL $t: port $PORT is taken, another test browser is still running"; exit 1; }
  node tests/browser/launch.mjs "$BIN" $PROFILE ${=EXTS} > $W/$t.log 2>&1 & L=$!
  for i in {1..60}; do grep -q READY $W/$t.log && break; sleep 1; done; sleep 1
  export BPID=$(awk '/READY/{print $2}' $W/$t.log)
  node tests/browser/$t.mjs > $W/$t.out 2>&1 || R=1
  kill $L 2>/dev/null; wait $L 2>/dev/null
  { echo "=== $t on $(tail -1 $W/$t.log | cut -d' ' -f3-)${TABS:+, $TABS tabs}, $((SECONDS - T0)) s"; grep "LOAD FAILED" $W/$t.log; cat $W/$t.out; } > $W/$t.all; cat $W/$t.all # in one go
  exit $R
fi
QUICK=(strip order sort loose deleted features live folders)
ALL=(remote restart regression pickup away clicks early panel $QUICK) # the longest first
if [[ $1 == full ]]; then
  npm run -s build >/dev/null || exit 1
  export BUILT=1; R=0
  BROWSER=brave $ME $ALL || R=1
  BROWSER=chrome $ME remote regression panel strip clicks || R=1
  TABS=vertical BROWSER=brave $ME strip order remote || R=1
  exit $R
fi
[[ $# -eq 0 ]] && set -- $QUICK
[[ -n $BUILT ]] || npm run -s build >/dev/null || exit 1
case ${BROWSER:-brave} in
  chrome) BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ;;
  *) BIN="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" ;;
esac
export W=$(realpath $(mktemp -d)) BIN AX=$W/ax
swiftc -O tests/browser/ax.swift -o $AX 2>/dev/null
curl -s -m 2 http://127.0.0.1:8799/ >/dev/null || { node tests/browser/server.mjs & S=$!; }
export EXTS="$PWD/dist $PWD/tests/browser/helper"

# On a busy machine side by side is slower, and pages that take too long look like failures.
AUTO=$(sysctl -n vm.loadavg hw.ncpu | awk 'NR == 1 {load = $2} NR == 2 {print (load < $1) ? 3 : 1}')
[[ -n $WINDOW ]] && JOBS=1 # they would take the focus from each other
printf '%s\n' "$@" | awk '{print $1, 9378 + NR - 1}' | xargs -P ${JOBS:-$AUTO} -L 1 $ME --one; R=$?
[[ -n $S ]] && kill $S
[[ $W == */tmp.* ]] && rm -rf "$W" # only ever the folder mktemp made above
exit $R
