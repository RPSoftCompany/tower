# Tower 4.1 performance: Phase 1 investigation and proposal

Status: **for review; no production application changes approved or made**. Branch: `feat/performance-4.1-optimization`, based on `release/4.0.4` (`8b04877`). The earlier mandatory-pagination proposal is not part of this branch. No branch has been pushed.

## Decisions and compatibility boundary

The new specification supersedes the earlier one. Complete authorized results, current response shapes, search semantics, and existing optional pagination must remain available. No mandatory pagination, arbitrary result cap, silent truncation, new infrastructure, or weakening of authorization or encryption is proposed. Internal batching and optional pagination are different from limiting the total result set. `/v1` resolution retains its domain semantics.

## Baseline and measurement scope

The previous review's **historical HTTP results**, supplied with the specification, are the reference baseline: `/v1` p95 6.4 ms; latest configuration p95 3.7 ms; latest 100 history records p95 18.1 ms; path search p95 11.5 ms; exact-name variable search p95 117 ms; Contains p95 173 ms; type search p95 169 ms; complete 20,000-configuration response 2.26 s, 39.3 MiB, and backend RSS approximately 258→745 MiB. The prior MongoDB ~7 ms explain figure is server-side execution, **not** complete cursor consumption, BSON transfer/decoding, application processing, JSON encoding, or HTTP transfer. The prior operational test MongoDB was unavailable during this investigation, so those HTTP figures have not been independently repeated here and must not be mixed with the new fixture's measurements as equivalent runs.

A separate disposable localhost MongoDB 8.3.18 single-node replica set was populated with **fictional** data: 2,500 paths × 8 versions = 20,000 configuration records, 20 variables/record, including two encrypted fictional passwords, and 2,500 latest records. The test machine has an AMD Ryzen 9 5900X (12 cores/24 threads), 94 GiB RAM; Node.js is 26.15.0. No constrained CPU/memory limits were applied. These are warm local-loopback, one-client exploratory measurements; they are not production predictions or acceptance tests. The synthetic response is about 52 MiB for the hydrated path, not the historical 39.3 MiB dataset.

| Isolated processing path | Fetch/cursor/decode/hooks/populate | Sanitizer | Final JSON | RSS start→end | Decryptions |
|---|---:|---:|---:|---:|---:|
| Current Mongoose hydrated, 2 runs | 1,050–1,084 ms | 778 ms | 107–108 ms | 122→593–594 MiB | 40,000 |
| Mongoose lean candidate, 1 run | 790 ms | 611 ms | 113 ms | 123→546 MiB | 40,000 |
| Native driver, whole-array candidate, 1 run | 495 ms | 617 ms | 108 ms | 122→523 MiB | 0 |
| Native cursor, per-record sanitize/JSON diagnostic, 2 runs | 1,239–1,337 ms combined | included | included | 123→211–214 MiB | 0 |

The incremental diagnostic **counts serialized bytes but does not send an HTTP response**, populate, or reproduce Mongoose serialization exactly. Its approximately 50.3 MiB output differs from the hydrated 52 MiB output. It demonstrates a memory mechanism, not a validated production speedup or response-equivalence claim. The lean candidate still invokes the schema decryption hook. The full-array sanitizer makes a whole-response JSON conversion/copy before final serialization; this is a measured allocation and CPU cost. Post-GC heap returns near 28 MiB, but RSS remains elevated; peak allocation and GC pressure matter for concurrent requests. Event-loop-delay readings from these short runs are indicative only, not a stable latency metric.

On this fixture, `explain("executionStats")` for a 20,000-record collection scan reported 20,000 documents examined and 4 ms server execution; complete native-driver cursor consumption and BSON decoding took 495 ms. The latter also includes driver/client overhead and transfer. An exact-path history query examined eight records through the current full-path index and performed a separate `SORT`; exact variable-name lookup in `maxConfiguration` examined all 2,500 latest documents with a `COLLSCAN` (all fixture records contain that name, so a scan is not intrinsically inefficient for this particular low-selectivity query). Current synthetic configuration index sizes were approximately 0.50 MiB `_id`, 0.14 MiB effective date, 0.10 MiB version, 0.20 MiB full path, and 0.27 MiB metadata/version. Index write/storage effects were not measured.

### Reproduction and safeguards

`scripts/performance/phase1-seed.mjs` refuses to touch a non-empty database and uses a fixed local URI (`127.0.0.1:27217/towerPerfDisposable41`, replica set `rsperf41`) plus a synthetic-only guard. It creates fictional data and a test-only keyring. `scripts/performance/phase1-stages.mjs` verifies the fixture marker and runs read-only scenarios with `node --expose-gc`; neither script reads production credentials. Start a **new disposable** local MongoDB replica set on that port, initiate it, then run:

```sh
TOWER_PERF_DISPOSABLE=1 node scripts/performance/phase1-seed.mjs
TOWER_PERF_DISPOSABLE=1 node --expose-gc scripts/performance/phase1-stages.mjs hydrated
TOWER_PERF_DISPOSABLE=1 node --expose-gc scripts/performance/phase1-stages.mjs lean
TOWER_PERF_DISPOSABLE=1 node --expose-gc scripts/performance/phase1-stages.mjs native
TOWER_PERF_DISPOSABLE=1 node --expose-gc scripts/performance/phase1-stages.mjs stream
```

The scripts are Phase 1 diagnostics, not the planned permanent benchmark suite. Do not point them at an operational database. Further runs need repeats, cold/warm separation, container limits, and equivalent HTTP response verification.

## Repository inventory and observed mechanisms

| Surface | Current behavior or risk | Phase to investigate |
|---|---|---|
| Configurations, current/latest and history | `find`/`aggregate` can materialize all matching records; population and secret hooks run; history uses path filter and version sort | 2, 3, 5, 6 |
| Constant variables and history | Parallel latest/historical models and hooks; scoped reads and population need the same review | 2, 3, 5 |
| Archive/Time Archive and promotion candidates | Reuse history/current models and authorization; avoid extra full-record reads without altering compare/promotion semantics | 2, 3, 4, 5 |
| Find variable and password search | `searchLatest` applies scope/model visibility first, then maps/string-converts every variable in each current context before filtering; configurations and constants are both aggregated. Password search uses HMAC index lookup but still uses current-context search. Results are complete, with no server truncation | 3, 4, 5, 7 |
| Path search | Current path navigator has partial/full paths, empty base values and scoped filtering; only projections/plan-driven changes are candidates | 4, 5 |
| `/v1` resolved configuration | Single domain result; authorization, hierarchy, constants, templates and external secrets must stay equivalent; measure contention under admin traffic | 3, 4, 8 |
| Audit, delivery history, and administrative lists | Some endpoints already have bounded/optional paging; others return full arrays. No new limit is proposed. Inspect lean/projection/rendering opportunities individually | 2, 7 |
| Find variable frontend | Receives complete results; table sorts all rows and renders a 50-row slice; hierarchy builds a full reactive tree and renders via `q-tree` | 7 |
| History frontend | Current panel retrieves selected details as needed, but constructs/render version-list state; test 100/1,000/10,000-version paths | 7 |

The four configuration/constant current/history Mongoose schemas have `post('find')`, `post('findOne')`, and `post('aggregate')` password-decryption hooks. Configuration and constant HTTP controllers then run `PasswordValuesInterceptor`, whose `withoutPasswordValues` sanitization copies the full response. Password values are encrypted on validation, and separate explicit decryption already exists in delivery-related paths. Removing hooks without a consumer inventory and save-path redesign would be unsafe. Legitimate plaintext consumers to verify include `/v1`, authorized reveal/export, deliveries, sensitive hooks, key management, and persistence/restore/promotion/import. Authorization must precede any newly explicit decryption. Retain the interceptor as defense in depth.

Current dynamic configuration indexes include separate base-field indexes, a full-path compound index, and a unique `__metadata + version` index. They do not automatically provide optimal full-path-plus-version ordering. No multikey `variables.name`/`variables.type` index was observed. The existing `backend/test/performance/test.js` is unsuitable as an isolated repeatable suite: it writes random data to a fixed local server and makes an unrelated external request.

## Gaps before accepting a production optimization

The standalone stage profiler does **not** isolate authentication/authorization, driver network transfer from BSON decoding, MongoDB server time from cursor transfer for each query, population's separate query count, HTTP compression/transfer, browser rendering, or performance under concurrency. It also has not measured cold startup, GC duration distributions, database pool waits, slow clients, interrupted responses, external providers, write amplification, or mixed `/v1` and administration workloads. The previous benchmark supplied HTTP endpoint timings but not these stage breakdowns. These must be added to the permanent suite before making quantitative acceptance claims. Diagnostics must record counts/timings only—never secret values, fingerprints or credentials.

## Proposed implementation sequence — approval required per phase

1. **Phase 2, read-path processing:** First preserve representative authorized response fixtures and security checks. Replace hydration/population with lean/projections on carefully selected metadata-only and read-only paths; batch attribution lookups where measured. Preserve serialization/defaults/virtuals and sanitizer behavior. Commit separately; compare equivalent response content, query counts, CPU, peak RSS/heap and latency. Do not change public response fields.
2. **Phase 3, explicit decryption:** Inventory every consumer and persistence path before removing hooks. Introduce explicit authorized decryption with tests for zero-decrypt metadata/unauthorized operations, single-value reveal, equivalent `/v1`, save unchanged password, export/import/restore/promotion/delivery/hooks/key management, and no plaintext/ciphertext leaks. Keep contextual AES-GCM, keyring, HMAC index and interceptor. Commit separately.
3. **Phase 4, query pipelines:** For variable search, compare the present map-then-filter pipeline with scope/authorization-first, selective `elemMatch` or equivalent early filters and per-element filtering/conversion. Check list/value/case/regex/password semantics and multiple matches in one record. Keep all authorized results. Review `/v1` resolution, path search and N+1 queries with explain and application timings. Commit only measured wins.
4. **Phase 5, indexes:** Test path/version/effective-date index candidates and selective multikey name/type indexes with before/after `executionStats`, storage, and write load. Exercise 100/1,000/10,000-version paths and base-model changes. Present any disruptive index migration before implementation; do not blindly drop superseded indexes. Commit separately.
5. **Phase 6, large datasets:** Measure internal cursor batching and, only if justified, compatible JSON streaming. Verify identical complete authorized output, per-record sanitization, backpressure, disconnection/cleanup, proxy/compression behavior and errors after headers. Optional pagination may supplement but never replace complete retrieval. Commit separately.
6. **Phase 7, frontend:** Profile large Find variable hierarchy/table and history datasets. Consider shallow immutable result state, incremental tree construction and virtual DOM rendering while preserving every result, selection, keyboard behavior, accessible labels and themes. Review light/dark screenshots. Commit separately.
7. **Phase 8, permanent benchmarks and docs:** Create disposable synthetic profiles, repeat equivalent before/after workloads, report p50/p95/p99, throughput, TTFB, complete duration, bytes, CPU, memory/GC/event loop, pool waits, query stats, decrypt counts, write effects and mixed `/v1` impact. Run complete backend/browser suites, lint, type checks, builds, audits and documentation checks. Update architecture, API docs only if optional capabilities are added, DESIGN.md for UI changes, and CHANGELOG.md. Commit separately.

Dependencies: response equivalence/security fixtures precede lean/decryption/streaming work; decryption removal precedes judging search read costs; query shapes precede final index design; cursor/streaming decisions depend on actual processing measurements; frontend virtual rendering depends on complete-result semantics. No quantitative acceptance threshold should be adopted until a controlled reference environment, data profile, concurrency and workload are agreed. **Approval is requested only for Phase 2 next; later phases need their own approval.**
