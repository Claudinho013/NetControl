#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
report=$(mktemp -d /tmp/netcontrol-stage15.XXXXXX) || exit 1
summary=()
failed=0
run() {
  local name=$1
  shift
  if "$@" >"$report/$name.log" 2>&1; then
    summary+=("PASS $name")
  else
    summary+=("FAIL $name")
    failed=1
  fi
  tail -n 8 "$report/$name.log"
}
python=backend/.venv/bin/python
export NETCONTROL_TEST_DATABASE_MODE=temporary PYTHONPATH=backend:tests
run compile "$python" -m compileall -q backend/app backend/alembic tests
run backend "$python" -m unittest discover -s tests -v
run alembic-check "$python" -m unittest test_discovery_integration.DiscoveryIntegrationTests.test_schema_matches_migration
for i in 1 2 3 4 5; do
  run "worker-$i" "$python" -m unittest test_monitoring_worker.WorkerIntegrationTests.test_process_recovery_shutdown_and_restart
done
for task in build lint typecheck format:check test:e2e; do
  run "${task//:/-}" npm --prefix frontend run "$task"
done
run git-diff git diff --check
printf '\n%s\n' "Etapa 15" "${summary[@]}" "Logs em $report"
exit "$failed"
