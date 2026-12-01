#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
(cd frontend && npx --no-install prettier --write src/features/snmp/Snmp.tsx src/features/snmp/snmp.css e2e/snmp.spec.ts)
bash scripts/validate-stage17.sh
backend/.venv/bin/python scripts/validate-snmp-real.py
(cd frontend && tar -czf "$HOME/Downloads/NetControl-SNMP-final-visual.tar.gz" test-results)
printf '\nPASS final validation\n'
