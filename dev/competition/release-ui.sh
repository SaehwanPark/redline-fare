#!/usr/bin/env bash
# Production only. Supply the same candidate for every run and the
# verified 1.40.1 directory for the same-origin upgrade.
set -euo pipefail
root="${REDLINE_CANDIDATE:?Set REDLINE_CANDIDATE}"
test "$REDLINE_BUILD_DIR" = "$root/site"
node --import tsx --input-type=module -e "import {releaseSite} from './dev/legends/release-site.ts';console.log(releaseSite().manifest.zip)"
export REDLINE_VIEWS_DIR="$root/controls"
export REDLINE_COLD_DIR="$root/cold" REDLINE_CREDITS_DIR="$root/credits"
export REDLINE_BACKUPS_DIR="$root/backups" REDLINE_LICENSE_DIR="$root/license"
export REDLINE_LICENSE_MOUSE_DIR="$root/license-mouse"
mkdir -p "$REDLINE_VIEWS_DIR" "$root/logs"

run_check() {
  local task=$1
  shift
  printf '%s %s\n' "$(date -u)" "$task"
  "$@" > "$root/logs/$task.log" 2>&1 || { tail -n 22 "$root/logs/$task.log"; return 1; }
}

if [ "$#" = 0 ]; then
  set -- files upgrade selection filter ghosts ghost-faults live battle-ui race-ui race-browser grid-ui mixed-finish events-ui events-browser \
    circuit-controls cold credits backups license quota license-mouse controls storage reconnect
fi
for task in "$@"; do
  case "$task" in
    files)
      run_check "$task" node --import tsx dev/competition/release-files.ts ;;
    upgrade)
      run_check "$task" node --import tsx dev/competition/upgrade.ts "${REDLINE_PREVIOUS:-artifacts/legends/rc1401}" ;;
    selection|filter|ghosts|ghost-faults|live|battle-ui|race-ui|race-browser|grid-ui|events-ui|events-browser)
      run_check "$task" node --import tsx "dev/competition/$task.ts" ;;
    mixed-finish)
      run_check "$task" node --import tsx dev/competition/race-browser.ts --mixed ;;
    circuit-controls|cold|credits|backups|license-mouse)
      run_check "$task" pnpm run "test:browser:$task" ;;
    license)
      run_check "$task" pnpm run test:browser:license -- --full ;;
    quota)
      run_check "$task" pnpm run test:browser:license -- --quota --full ;;
    controls|storage|reconnect)
      REDLINE_VIEWS_DIR="$root/menu" run_check "$task" node --import tsx "dev/legends/$task.ts" ;;
    *) echo "Unknown check $task" >&2; exit 2 ;;
  esac
done
date -u
