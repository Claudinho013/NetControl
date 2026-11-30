#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
root=$PWD
report=$(mktemp -d /tmp/netcontrol-validation.XXXXXX)
failed=0
run() {
  local name=$1; shift
  printf '\n=== %s ===\n' "$name"
  if "$@" > "$report/$name.log" 2>&1; then echo "PASS $name"; else echo "FAIL $name"; failed=1; fi
  tail -n 15 "$report/$name.log"
}
run python-syntax backend/.venv/bin/python -m compileall -q backend/app tests
run backend env PYTHONPATH=backend NETCONTROL_TEST_DATABASE_MODE=temporary backend/.venv/bin/python -m unittest discover -s tests -v
cd frontend || exit 1
run build npm run build
run lint npm run lint
run typecheck npm run typecheck
run format npm run format:check
run e2e npm run test:e2e
cd "$root" || exit 1
run git-diff git diff --check
printf '\nLogs: %s\n' "$report"
exit "$failed"
