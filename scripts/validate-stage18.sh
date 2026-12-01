#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
report=$(mktemp -d /tmp/netcontrol-stage18.XXXXXX) || exit 1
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
run format-write bash -c 'cd frontend && npx --no-install prettier --write src/features/ipam/Ipam.tsx src/features/ipam/ipam.css src/app/App.tsx src/app/navigation.ts e2e/ipam.spec.ts'
run compile "$python" -m compileall -q backend/app backend/alembic tests
run backend "$python" -m unittest discover -s tests -v
run alembic-check "$python" -m unittest test_discovery_integration.DiscoveryIntegrationTests.test_schema_matches_migration
run migration "$python" -m unittest test_topology.TopologyTests.test_incremental_revision
for task in build lint typecheck format:check test:e2e; do
  run "${task//:/-}" npm --prefix frontend run "$task"
done
run git-diff git diff --check
run visual bash -c 'mkdir -p "$HOME/Downloads" && tar -czf "$HOME/Downloads/NetControl-IPAM-visual.tar.gz" -C frontend test-results'
printf '\n%s\n' "Etapa 18" "${summary[@]}" "Logs em $report"
grep -hE 'Topology HTTP [0-9]|Topology Chromium navigation' "$report/backend.log" "$report/test-e2e.log" || true
exit "$failed"
