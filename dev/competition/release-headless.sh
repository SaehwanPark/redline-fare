#!/usr/bin/env bash
# Start from the clean game worktree. The outer runner is not shipped.
set -euo pipefail
root="${REDLINE_CANDIDATE:?Set REDLINE_CANDIDATE to the frozen archive directory}"
test "$REDLINE_BUILD_DIR" = "$root/site"
node --import tsx --input-type=module -e "import {releaseSite} from './dev/legends/release-site.ts';console.log(releaseSite().manifest.zip)"
test -z "$(git status --porcelain)"
test "$(git rev-parse HEAD)" = "$(node -p "require(process.env.REDLINE_CANDIDATE + '/candidate.json').revision")"
out="$root/headless"
mkdir -p "$out" "$root/logs"

run_check() {
  local task=$1
  shift
  printf '%s %s\n' "$(date -u)" "$task"
  "$@" > "$root/logs/$task.log" 2>&1 || { tail -n 18 "$root/logs/$task.log"; return 1; }
}

matrix() {
  local name=$1
  shift
  REDLINE_VIEWS_DIR="$out/$name" run_check "$name" python3 dev/competition/matrix.py "$@"
}

case "${1:?Select field, events or legends}" in
  field)
    matrix grids --grid --size=2,4,6,8
    matrix limits --limits
    matrix races --race
    matrix energy --five
    matrix pairs
    matrix battles --battle
    matrix levels --solo --validation
    matrix calibration --solo
    REDLINE_VIEWS_DIR="$out/calibration" run_check classes node --import tsx dev/competition/classes.ts
    ;;
  events)
    export REDLINE_VIEWS_DIR="$out"
    run_check road-ghosts node --import tsx dev/competition/references.ts --check
    run_check legend-ghosts node --import tsx dev/legends/references.ts --check
    for task in incidents battle-moves mixed withdraw score; do
      run_check "$task" node --import tsx "dev/competition/$task.ts"
    done
    run_check swaps node --import tsx dev/competition/battles.ts gp 1 0 71 --swaps
    for seed in 26001 26002 26003; do
      for car in ff_compact idr; do
        run_check "crown-$car-$seed" node --import tsx dev/competition/crown.ts "$car" "$seed"
      done
      run_check "rivals-$seed" node --import tsx dev/competition/rivals.ts "$seed"
    done
    ;;
  legends)
    for car in gt2 gt3 idr one evo; do
      run_check "$car-limit" node --import tsx dev/legends/matrix.ts "$car" north validation "$root/limits"
      for track in gp north south; do
        run_check "$car-$track" node --import tsx dev/legends/matrix.ts "$car" "$track" endurance "$root/endurance"
      done
    done
    run_check replayed node --import tsx dev/legends/check-inputs.ts
    ;;
  *) exit 2 ;;
esac
printf '%s Completed %s\n' "$(date -u)" "$1"
