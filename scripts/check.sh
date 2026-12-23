#!/bin/sh
# Tests du Worker, tests du navigateur et types, lancés en même temps.
cd "$(dirname "$0")/.." || exit 1
mkdir -p node_modules/.check
npx vitest run --project worker --reporter=dot >node_modules/.check/worker.log 2>&1 &
worker=$!
npx vitest run --project client --passWithNoTests --reporter=dot >node_modules/.check/client.log 2>&1 &
client=$!
npx tsc --noEmit >node_modules/.check/types.log 2>&1 &
types=$!
status=0
wait $worker || status=1
wait $client || status=1
wait $types || status=1
for log in worker client types; do
  echo "== $log"
  tail -n "${LINES_SHOWN:-30}" node_modules/.check/$log.log
done
exit $status
