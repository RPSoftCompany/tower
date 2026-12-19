# Tower 4.1 performance: Phase 1 investigation and proposal

Phase 1 was reviewed and Phase 2 was approved. Phase 2 implementation and measurements are recorded below. Branch: `feat/performance-4.1-optimization`, based on `release/4.0.4` (`8b04877`). The earlier mandatory-pagination proposal is not part of this branch. No branch has been pushed.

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

Dependencies: response equivalence/security fixtures precede lean/decryption/streaming work; decryption removal precedes judging search read costs; query shapes precede final index design; cursor/streaming decisions depend on actual processing measurements; frontend virtual rendering depends on complete-result semantics. No quantitative acceptance threshold should be adopted until a controlled reference environment, data profile, concurrency and workload are agreed. Later phases need their own approval.

## Phase 2 — read-path processing

### Changes

The response sanitizer now uses a `JSON.stringify` replacer to redact password values during serialization, then parses the sanitized JSON as before. This removes the prior JSON copy followed by a recursive object-by-object clone; using a replacer also preserves the existing `toJSON` behavior for Mongoose models, dates, and IDs. The interceptor remains in place as the final defense-in-depth boundary. Typed password values retain their established masked shape; stored ciphertext in an untyped `value` is omitted.

The administrative configuration-list read path now uses Mongoose `lean()` for plain results, including populated `createdBy` attribution. Authorization, projection, password response interceptor, and outward JSON shape remain in place. No global lean behavior, projection change, public response change, decryption-hook change, or database-index change was made. No frontend or Phase 3 work was started.

### Reproducible HTTP harness

`scripts/performance/phase1-seed.mjs` supports configurable fictional fixture sizes through `TOWER_PERF_PATHS`, `TOWER_PERF_VERSIONS`, `TOWER_PERF_VARIABLES`, and `TOWER_PERF_PASSWORDS`. It refuses to modify a non-empty target database and is pinned to `127.0.0.1:27217/towerPerfDisposable41`, a disposable local replica set. The fixture has current and historical configurations/constants, synthetic admin and restricted viewer identities, hierarchy restrictions, templates, empty/null/list/boolean/numeric/text values, and encrypted fictional password data. Seed output reports database and index storage.

`scripts/performance/phase2-http.mjs` starts the built backend against that fixture, uses fictional Basic-auth users and `Accept-Encoding: identity`, runs repeated end-to-end HTTP requests, and records status, response byte count, canonical JSON SHA-256, result count, latency percentiles, time to first byte, process CPU time, initial/final RSS, peak RSS (`VmHWM`), and MongoDB storage. It checks full result counts, stable response digests across repeats, restricted-path exclusion, authorized count/result agreement, and absence of fixture secrets/ciphertext. `--compare` requires matching response hashes, sizes, and counts against a prior result. Result artifacts must be written under `/tmp`; alternate executable code is restricted to the disposable baseline checkout.

Example, after preparing a fresh local disposable replica set and building the backend:

```sh
TOWER_PERF_DISPOSABLE=1 node scripts/performance/phase1-seed.mjs
TOWER_PERF_DISPOSABLE=1 node scripts/performance/phase2-http.mjs --out /tmp/tower-phase2.json
```

For cleanup, stop the dedicated disposable MongoDB container, verify the target is exactly `towerPerfDisposable41` on the local benchmark port, and drop only that database. Remove only the named `/tmp/tower-phase2*.json` artifacts and the temporary `/tmp/tower-4.1-before` Git worktree if created. Never point either script at a running Tower or an operational MongoDB URI. Dataset sizes are configurable; monitor free disk space before seeding or adding indexes. The harness is an initial local loopback comparator, not yet the permanent Phase 8 suite.

### Equivalent HTTP measurements

Two process restarts/repetitions were measured per implementation stage with the same fixture and requests: 2,500 paths × 8 versions (20,000 stored configurations), 20 variables/configuration, 2 encrypted password variables, two constant-variable versions, a restricted viewer, one local MongoDB 8.3.18 single-node replica set, Node.js 26.15.0, Basic auth, identity encoding, one client, and an unconstrained Ryzen 9 5900X / 94 GiB host. These are local loopback results; timings are not production SLAs. Fixture storage was about 9.5 MiB and indexes 3.4 MiB. The table shows the complete `/configurations` response; response bytes and SHA-256 were identical at every stage (20,000 records, 52,719,893 bytes, digest `deb074…`).

| Stage | Run p50 | Run p95 | Peak backend RSS | Final backend RSS | CPU time |
|---|---:|---:|---:|---:|---:|
| 4.0.4 baseline | 2,182 / 2,174 ms | 2,280 / 2,289 ms | 922 / 941 MiB | 882 / 680 MiB | 29.9 / 29.8 s |
| Sanitizer replacer only | 2,043 / 2,061 ms | 2,084 / 2,068 ms | 909 / 872 MiB | 849 / 739 MiB | 27.0 / 27.3 s |
| Lean config list only | 1,643 / 1,675 ms | 1,682 / 1,694 ms | 860 / 870 MiB | 800 / 819 MiB | 25.2 / 25.8 s |
| Both Phase 2 changes | 1,518 / 1,522 ms | 1,549 / 1,528 ms | 826 / 798 MiB | 654 / 736 MiB | 23.3 / 23.0 s |

The restricted viewer received the same 13,400 authorized records at each stage (35,308,168 bytes; digest `699e…`); restricted paths were absent. This is a staged, two-run comparison rather than a high-confidence throughput study. The combined change reduced observed all-record p50 by roughly 30% and peak RSS by roughly 10–15% versus the baseline in these runs. Because individual stage changes are not additive and the sample is small, these differences are descriptive, not isolated causal guarantees. The lean-only control was materially faster than sanitizer-only in this workload; the larger API mapping, query, and transfer costs remain.

The harness includes count, latest, history, variable-name, constants, restricted viewer count/list, and complete configuration list. It does not yet isolate database transfer from BSON decoding, hydration from population, compression, concurrency, `/v1` mixed load, or frontend rendering. Per-stage HTTP response hashes and byte counts establish content equivalence for these scenarios; the security fixture tests add serialization edge coverage for dates, populated attribution, empty/null values, templates, current/history records, and password redaction. There were no database projection, population, or index changes, so no benefit is attributed to them.

## Phase 3 — Explicit password decryption

### Architecture and comparison behavior

The `find`, `findOne`, and `aggregate` read hooks that implicitly decrypted password variables have been removed from current and historical configuration and constant-variable models. Persistence reads now retain ciphertext; encryption on persistence and the AES-GCM keyring/context remain unchanged. Domain services explicitly decrypt only where plaintext is needed, after authorization: `/v1` resolution (only effective password values), authorized reveal (only the requested variable), password-preserving save/import/restore/promotion flows, password-inclusive exports, authorized deliveries, and Hooks configured to receive all variables. Ordinary metadata and variable searches, HMAC password search, archive comparisons, and nonsensitive Hooks do not decrypt passwords. The response sanitizer remains as defense in depth.

History, Archive and Time Archive continue to mask passwords. Added and removed password variables remain identifiable; when both versions contain a password, the UI says **Not compared** because equality is intentionally unknown. All non-password values retain their prior comparisons. This avoids persisted comparison tags, additional keys, schema fields, migrations, or historical backfills. Authorized reveal remains available. Older client-supplied `valueTag` fields are ignored/removed and are not used to make password-equality claims.

| Explicit consumer | Why plaintext is needed / boundary |
|---|---|
| Application `/v1` resolution | Only effective passwords that survive constant-variable resolution are decrypted after the request's existing model/scope authorization; unresolved or unreadable required values fail resolution. |
| Password reveal | After the existing record authorization, decrypt only the requested variable; unreadable values remain a 409. |
| Password-source save, restore, import, or copy to another record | Resolve only the named source password after source and destination access checks, then encrypt it in the destination's existing contextual AES-GCM scope. Promotion that only marks a version promoted does not decrypt. |
| Password-inclusive export | Decrypt the authorized saved version for the explicit export operation; existing unreadable-value export behavior and audit counts are retained. |
| External configuration deliveries | Decrypt only the effective payload required by the already-authorized delivery; a required unreadable password refuses that delivery. |
| Hooks with `payload: 'all'` | Decrypt a copy only for a Hook explicitly configured to receive sensitive values; default/nonsensitive Hook payloads remain encrypted-free without decryption. |
| Password-search index maintenance on writes | The existing HMAC-SHA-256 index writer transiently decrypts changed stored passwords to calculate fingerprints. This is write-time index maintenance, not password search; exact HMAC search itself performs zero password decryptions and the search key/format are unchanged. |
| Cryptographic key-management commands | Rotation/rewrapping operations intentionally process protected keyring or envelope values as required by the existing key-management workflow. They do not add a password-comparison key or alter the database format. |

Configuration/constant-variable lists and counts, history summaries/details used by History/Archive/Time Archive, path and variable searches (including ordinary value search), HMAC password search, and metadata operations do not decrypt passwords. An authorization failure occurs before decryption. Persistence reads remain ciphertext-bearing internal records; public responses continue through the existing sanitizer.

### HTTP comparison

Phase 3 was compared with the accepted Phase 2 implementation using the same local-loopback harness, test-only keyring, fictional datasets, Basic authentication, identity encoding, one client, the same single-node MongoDB 8.3.18 replica set, Node.js 26.15.0, and the same 20,000-configuration requests. Result counts and canonical response digests match after normalizing only the intentionally removed `valueTag`; bytes are therefore smaller by the removed field. Runs are exploratory and do not establish production SLAs. Peak RSS is process high-water mark (`VmHWM`); final RSS is reported separately.

| Workload / metric | Phase 2 | Phase 3 | Interpretation |
|---|---:|---:|---|
| 10% passwords, `/configurations` p50 (one run) | 1,493 ms | 1,101 ms | Faster observed response; one paired run |
| 10% passwords, p95 | 1,522 ms | 1,144 ms | Same 20,000 records and normalized digest |
| 10% passwords, backend CPU | 22.96 s | 19.92 s | Lower in this run |
| 10% passwords, peak / final RSS | 798 / 782 MiB | 783 / 746 MiB | Modest decrease in this pair only |
| 0% passwords, `/configurations` p95 | 1,097 ms | 1,122 ms | Within expected single-run variability; no clear gain |
| 0% passwords, backend CPU | 19.21 s | 19.71 s | No measurable improvement |
| 50% passwords, `/configurations` p95 (two pairs) | 2,894 / 2,919 ms | 1,198 / 1,181 ms | Large repeatable reduction in these two pairs |
| 50% passwords, backend CPU (two pairs) | 36.27 / 37.01 s | 19.78 / 19.46 s | About 46–47% lower in these runs |
| 50% passwords, peak / final RSS | 798 / 771; 586 / 585 MiB | 868 / 769; 648 / 673 MiB | No peak-memory reduction established; final RSS was higher |

The 20,000-record response was 52,719,893 bytes at Phase 2 versus 51,119,893 bytes at Phase 3 for the 10% fixture; the 50% fixture fell from 54,962,301 to 46,962,301 bytes. This byte reduction is specifically due to the removed comparison field, not omitted records or other response content. The zero-password workload is a useful control: it did not improve, so the main latency/CPU benefit is consistent with avoided password crypto/comparison work, though the runs do not isolate every source of CPU cost. No broad memory improvement is claimed.

Metadata reads/searches and HMAC password search are instrumented and tested for zero password decryptions; reveal tests assert exactly one decryption for one requested value. The benchmark harness reports aggregate counts in test instrumentation, not secrets. Full `/v1` and delivery behavior is covered by functional equivalence tests; equivalent HTTP timing workloads were not collected for every operation. This Phase 3 measurement is not a substitute for the Phase 8 benchmark suite.

### Verification and remaining work

Backend crypto/password-variable unit tests passed (78 tests), the delivery suite passed (54 tests), and backend typecheck/lint/build passed. The full backend run could not be completed reliably: the local disposable MongoDB reached 795 connections with only 24 available and 1,599 rejected; database-backed Nest test setup timed out before test bodies ran, including after raising the hook timeout. A preceding full backend attempt also encountered connection refusals during its index-build CLI test. This is an environment/test-suite limitation, not evidence that the complete backend suite passes; rerun it against a fresh, isolated MongoDB process with connection cleanup before release. The complete browser suite passed 172/172, and the password-focused browser suite passed 10/10 after the final unreadable-value state update. Backend typecheck/lint/build and UI lint/build pass.

Remaining Phase 3 limitations: comparison of existing password values is intentionally unavailable, and RSS results are inconclusive. The next approved phase should focus on MongoDB query and aggregation optimization, beginning with current variable search's map-before-filter work and explain plans; index changes remain Phase 5 and are not part of this phase. No Phase 4 work is included here.
