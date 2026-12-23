# Tower performance benchmark suite

This directory contains opt-in synthetic benchmarks accumulated during the
Tower 4.1 performance work. The scripts use fictional values and are guarded by
`TOWER_PERF_DISPOSABLE=1`; data generation also refuses a non-empty database
and requires a database name beginning with `towerPerfDisposable41`. Keep a
benchmark replica set separate from any operational MongoDB. Never put real
credentials in its environment, dataset, command line, or output.

## Prepare a disposable run

1. Build the backend: `npm run build:backend` from the repository root.
2. Start a disposable local MongoDB replica set. Its advertised member address
   must be reachable by the benchmark process; a port-forwarded replica set
   must not advertise an unreachable container-only address.
3. Use a fresh database name such as `towerPerfDisposable41Local` and set:

```sh
export TOWER_PERF_DISPOSABLE=1
export TOWER_PERF_DATABASE=towerPerfDisposable41Local
export TOWER_PERF_MONGO_HOST=127.0.0.1
export TOWER_PERF_MONGO_PORT=27217
export TOWER_PERF_REPLICA_SET=rsperf41
```

The example endpoint is illustrative: verify that it is the disposable test
replica set before running a script. Seeding is intentionally one-shot for a
database because the helper refuses to seed an existing collection. For a new
profile, use a new disposable database rather than clearing an unknown database.

## Dataset generator

Run `node scripts/performance/phase1-seed.mjs`. The default is 2,500 paths,
eight versions per path, 20 variables per configuration, and two passwords per
configuration. Total configurations are `paths × versions`. Sizes and shape
can be adjusted without changing the scripts:

```sh
TOWER_PERF_PATHS=12500 TOWER_PERF_VERSIONS=8 \
TOWER_PERF_VARIABLES=100 TOWER_PERF_PASSWORDS=10 \
TOWER_PERF_MATCH_PERCENT=1 TOWER_PERF_MATCHING_VARIABLES=3 \
TOWER_PERF_CONSTANT_CONTEXTS=4 node scripts/performance/phase1-seed.mjs
```

Other fixture controls include `TOWER_PERF_TYPE_PROFILE` (`default`, `strings`,
`password-heavy`) and `TOWER_PERF_VIEW_VISIBLE_PERCENT`. The seed uses a fixed
three-base hierarchy with fictional Environment, Project and Application
values. It supports selectivity, matching-definition multiplicity, constant
contexts, variable count and type mix; it does not yet synthesize arbitrary
hierarchy depth or a configurable per-variable payload-size distribution.

## Backend and database scenarios

- `phase2-http.mjs --out /tmp/tower-http.json` launches Tower against the
  selected synthetic database and records complete-response HTTP timings,
  counts, byte lengths, digests and process memory. Add `--entry` only for an
  allowlisted disposable baseline build; `--compare /tmp/baseline.json`
  validates the semantic digest. `--collection-only`, `--search-only`, and
  `--selectivity-only` narrow the scenario set. Set `TOWER_PERF_REPEATS` (5–100)
  for repeated runs.
- `phase1-stages.mjs native|hydrated|lean|stream` compares data processing
  stages; run with `node --expose-gc`.
- `phase4-explain.mjs --out /tmp/tower-explain.json` records explain execution
  statistics for the old and optimized variable-search shapes.
- `phase6-load.mjs --out /tmp/tower-load.json` verifies complete concurrent
  collection responses, sequential unloaded `/v1`, one-download `/v1`, and
  mixed three-download `/v1` traffic, search, history, path search, a slow
  reader and an aborted request. Use
  `TOWER_PERF_LOAD_CONCURRENCY` (2–20) and `TOWER_PERF_SLOW_DELAY_MS` to vary
  those conditions. Set `TOWER_PERF_BEARER_TOKEN` to a synthetic access token
  to use Bearer authentication instead of the default fictional Basic login;
  the token is not included in its report.
- `phase8-paired-workload.mjs` measures token-authenticated unloaded `/v1`,
  three complete administrative downloads during `/v1`, and twelve
  concurrent configuration saves during `/v1` against an already-running
  backend. Set `TOWER_PERF_DISPOSABLE=1`, an allowlisted
  `TOWER_PERF_DATABASE` (`towerPerfDisposable41Pair404*` or
  `towerPerfDisposable41Pair41`), loopback `TOWER_PERF_HTTP_ORIGIN`,
  `TOWER_PERF_EXTERNAL_PID`, and synthetic `TOWER_PERF_BEARER_TOKEN`.
  `TOWER_PERF_PAIRED_SCENARIO` selects `baseline`, `downloads`, `writes`, or
  `all`; `TOWER_PERF_RUN_ID` changes only synthetic write values. It verifies
  complete counts, password masking and response equivalence (excluding only
  the approved removed `valueTag`). Use separately cloned, equivalent
  databases and apply the same external container CPU/memory constraints to
  both application versions. It does not impose timing thresholds.
- `phase6-monitor.cjs` samples process RSS, heap, CPU, GC and event-loop delay.
  For a child backend set `TOWER_PERF_MONITOR_OUT=/tmp/tower-monitor.json` on
  the HTTP harness; it only creates a new file under `/tmp`.

The HTTP and load scripts verify the synthetic fixture marker and complete
record counts. They compare canonical response digests and check that fictional
plaintext and ciphertext markers do not escape. Reports contain metrics and
hashes, not response bodies. The old 4.0.4 `dist/main.js` can be used as the
`--entry` baseline after building it from the exact 4.0.4 source commit into a
disposable worktree; the harness allowlist intentionally names that path.

## Browser profiles

With a built UI, Chrome and an isolated replica set configured through
`MONGO_URL`, opt in to the Playwright profiles:

```sh
cd ui
TOWER_UI_PERF=1 TOWER_UI_PERF_SIZE=50000 \
  npx playwright test test/e2e/find-variable-profile.spec.js
TOWER_HISTORY_PERF=1 TOWER_HISTORY_PERF_SIZE=10000 \
  npx playwright test test/e2e/history-profile.spec.js
```

These profiles fulfill API calls with deterministic synthetic results in the
browser; they measure client parsing/rendering and interaction, not HTTP or
MongoDB query performance. Screenshots and numeric reports go to `/tmp`.
Constrain browser CPU through the test host/container when profiling reduced
hardware; record the actual CPU/memory constraints with the result.

## Resource profiles, reproducibility and cleanup

For container measurements, constrain only the Tower backend container when
measuring backend memory; keep the HTTP verifier outside that cgroup so its
response parsing does not contaminate the backend measurement. Record the
MongoDB resource profile separately. Keep cache state, database topology,
dataset, credentials (fictional), response encoding, concurrency, repetitions,
runtime versions and CPU/memory limits identical for paired measurements.
Separate cold-start/cache results from warm measurements and local loopback
from network results. Timing thresholds are not part of ordinary CI.

Every report file must be explicitly named under `/tmp`. For a disposable
container with no bind mount and `--rm`, cleanup is to stop that exact named
container; its anonymous data is then discarded with the container. If using a
local MongoDB service instead, drop only the exact benchmark database after
confirming its required `towerPerfDisposable41` prefix and that the URI points
to the disposable test server. Never use broad volume/image cleanup commands,
and never clean up by copying a benchmark URI from an environment file.

Reference measurements and their limitations are documented in
[`docs/performance-4.1-phase1.md`](../../docs/performance-4.1-phase1.md) and the
Phase 4–7 reports. Final release-gate results belong in
[`docs/performance-4.1-phase8.md`](../../docs/performance-4.1-phase8.md).
