# Tower 4.1 performance: Phase 4 query and aggregation optimization

Phase 4 is based on the accepted Phase 3 implementation. It changes no indexes, response contracts, result limits, infrastructure, or authorization rules. The query optimization is limited to current configuration/constant-variable search in Find variable and exact HMAC password search.

## Query changes

The former shared pipeline mapped every variable and converted every value to the Find variable display string before applying the target predicate. Phase 4 filters matching definitions directly inside their original variable array and only performs the work required by the selected search:

| Search   | Database candidate filter                                                                                                                                        | Per-variable work                                                                                                                                                              |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Name     | A same-element `$elemMatch` on `variables.name` is applied after scope and hidden-model filtering. Exact, Contains, and Regex use the same case rules as before. | Compare the name; do not map, copy, or convert values.                                                                                                                         |
| Type     | A same-element `$elemMatch` on `variables.type` follows scope and authorization filters.                                                                         | Compare the type only.                                                                                                                                                         |
| Value    | No unsafe/raw-value prefilter is used because existing conversion semantics include strings, numbers, booleans, nulls and lists.                                 | Convert only within the candidate variable's `$filter` predicate. Password variables take the false branch before conversion. Lists retain the comma-joined display semantics. |
| Password | The existing exact HMAC-SHA-256 index lookup remains the source of candidates; a same-element password/name `$elemMatch` narrows documents before projection.    | The final predicate retains the record-ID/name HMAC match. No password is decrypted.                                                                                           |

Each `$elemMatch` only reduces candidate documents; the final `$filter` predicate still determines the returned definitions. This prevents a match on one array element from exposing another. The initial authorization/scope `$match` remains before the variable prefilter, and the same aggregate implementation handles configuration and constant-variable collections. Values and field shapes returned by the endpoint are unchanged.

No additional population or lookup was present in Find variable. `findPaths` already reads base/model metadata once per request and projects only path fields, version/date, and variable count before ranking. Constant-variable date resolution already performs a scoped aggregate rather than a per-variable lookup. Those paths were reviewed and left unchanged because this phase's profiling did not establish a justified change. No `/v1` resolution logic was changed.

## Reproducible measurements

The before implementation was rebuilt from the accepted Phase 3 commit (`04bf6cf`). Before and after HTTP runs used deterministic fictional fixture IDs and identical databases per comparison; they were run sequentially with the same contents, Node.js 26.15.0, MongoDB 8.3.18 single-node replica set, local loopback, Basic authentication, identity encoding, one concurrent client, and no CPU or memory limits. Every HTTP scenario repeated five or seven measured requests after a warm-up. These are exploratory local results, not production SLAs.

The selectivity profile used 2,500 current configuration paths, 8 stored versions/path (20,000 stored configurations), 20 variables/configuration, one matching definition in each matching path, one constant context, and admin authorization for the table below. The profile fixtures put the selective name in 3, 25, 250, 1,250, or 2,500 current configurations. Result bytes, returned records/variables, and canonical response SHA-256 matched in every before/after pair.

| Matching paths | Selectivity | Returned definitions |   Bytes | Phase 3 p50 / p95 | Phase 4 p50 / p95 |
| -------------: | ----------: | -------------------: | ------: | ----------------: | ----------------: |
|              3 |        0.1% |                    3 |   1,119 |   97.9 / 102.4 ms |    45.1 / 46.8 ms |
|             25 |          1% |                   25 |   9,256 |   98.9 / 104.0 ms |    44.6 / 46.0 ms |
|            250 |         10% |                  250 |  92,692 |  101.0 / 107.0 ms |    47.8 / 48.8 ms |
|          1,250 |         50% |                1,250 | 465,514 |  112.9 / 120.2 ms |    67.4 / 69.7 ms |
|          2,500 |        100% |                2,500 | 933,128 |  122.8 / 127.5 ms |    84.5 / 88.7 ms |

On a second profile, the fixture varied 1,000 paths, 3 versions/path, 50 variables/configuration, five matching variables/configuration, 10 constant contexts, a password-heavy distribution (the first quarter of variables), and a viewer restricted to 10% of application models. All measured scenarios returned the same count, byte length, and response digest before/after.

| Search scenario                | Results (contexts / definitions) |     Bytes | Phase 3 p50 / p95 | Phase 4 p50 / p95 |
| ------------------------------ | -------------------------------: | --------: | ----------------: | ----------------: |
| Exact name, all paths          |                    1,000 / 1,000 |   365,008 |  105.4 / 109.1 ms |    72.6 / 77.4 ms |
| Exact name, 10% selectivity    |                        100 / 500 |    80,806 |   96.6 / 104.3 ms |    45.2 / 47.0 ms |
| Exact name, viewer's 10% scope |                          10 / 50 |     8,066 |    50.5 / 52.6 ms |    43.6 / 44.0 ms |
| Name Contains                  |                    1,000 / 1,000 |   365,008 |  115.8 / 121.5 ms |    78.2 / 82.1 ms |
| Name Regex                     |                    1,000 / 1,000 |   365,008 |  121.0 / 124.1 ms |    84.3 / 86.2 ms |
| Type exact (`string`)          |                   1,010 / 31,010 | 3,906,731 |  193.1 / 194.6 ms |  128.4 / 132.6 ms |
| Value Contains                 |                            1 / 1 |       380 |  105.8 / 110.0 ms |    77.3 / 81.0 ms |
| Value exact                    |                            1 / 1 |       380 |   95.7 / 101.6 ms |    64.1 / 66.5 ms |
| HMAC exact password            |                            1 / 1 |       336 |  100.7 / 104.8 ms |    61.8 / 63.6 ms |

Across that second full search sweep, aggregate backend process CPU was 7.40 s before and 6.89 s after; peak RSS was 483.3 MiB before and 422.0 MiB after; final RSS was 420.2 MiB before and 359.4 MiB after. These are one-process whole-sweep observations, not per-request or repeated memory distributions. Counts and bytes were unchanged, so the latency/CPU changes are not attributable to fewer returned matches. The UI was not changed.

## Query plans

`scripts/performance/phase4-explain.mjs` compares the accepted Phase 3 map/convert/filter pipeline with the optimized exact-name pipeline using MongoDB `explain("executionStats")`. On the 2,500-current-document fixture:

| Selectivity | Version | Server execution time | Docs examined | Keys examined | Documents entering aggregation | Final documents |
| ----------: | ------- | --------------------: | ------------: | ------------: | -----------------------------: | --------------: |
|        0.1% | Phase 3 |              58–60 ms |         2,500 |             0 |                          2,500 |               3 |
|        0.1% | Phase 4 |                2–3 ms |         2,500 |             0 |                              3 |               3 |
|        100% | Phase 3 |              62–66 ms |         2,500 |             0 |                          2,500 |           2,500 |
|        100% | Phase 4 |                 24 ms |         2,500 |             0 |                          2,500 |           2,500 |

The `variables.name` condition still performs a collection scan: there was no search index in this phase, and `totalKeysExamined` remains zero. At low selectivity, the document-level `$match` reduces records fed into the expensive aggregation from all 2,500 to the 3 matching records. At 100% selectivity it cannot reduce that input; the saved work comes from not constructing converted copies of every variable. Explain timings vary between runs and should be treated as server-side diagnostics, not HTTP duration.

## Phase 5 index recommendations

Evaluate a multikey `variables.name` index for exact-name queries and `variables.type` for type queries using the same selectivity and type distributions. The Phase 4 plans establish a candidate opportunity but not enough evidence to adopt either index: at 0.1%, all 2,500 documents are still examined. Contains and arbitrary Regex should not be assumed to benefit from ordinary indexes. Type is low-cardinality and broad type searches may still read most records. Phase 5 should compare separate and applicable compound multikey shapes, storage size, write impact, and plans; Phase 4 added no index.

## Reproduction and cleanup

Run only against a fresh disposable local MongoDB replica set. The seed script refuses a non-empty database and accepts a `towerPerfDisposable41`-prefixed database name. Available dimensions include path count, history depth, variables/config, matching percentage and matching variables/config, password count/profile, constant-context count, and viewer-visible percent. Check free disk before creating multiple profiles.

```sh
TOWER_PERF_DISPOSABLE=1 TOWER_PERF_MONGO_PORT=27218 TOWER_PERF_DATABASE=towerPerfDisposable41Phase4Example \
  TOWER_PERF_PATHS=2500 TOWER_PERF_VERSIONS=8 TOWER_PERF_VARIABLES=20 \
  TOWER_PERF_MATCH_PERCENT=0.1 TOWER_PERF_MATCHING_VARIABLES=1 \
  node scripts/performance/phase1-seed.mjs

TOWER_PERF_DISPOSABLE=1 TOWER_PERF_MONGO_PORT=27218 TOWER_PERF_DATABASE=towerPerfDisposable41Phase4Example \
  TOWER_PERF_HTTP_PORT=32142 node scripts/performance/phase2-http.mjs --search-only --out /tmp/phase4-http.json

TOWER_PERF_DISPOSABLE=1 TOWER_PERF_MONGO_PORT=27218 TOWER_PERF_DATABASE=towerPerfDisposable41Phase4Example \
  node scripts/performance/phase4-explain.mjs --out /tmp/phase4-explain.json
```

The HTTP harness checks secret/ciphertext redaction, expected synthetic match counts, restricted-viewer results, repeated response stability, response digests and byte counts. The explain harness emits numeric execution statistics only. For cleanup, stop and remove only the dedicated container you created (`tower-phase4-disposable-mongo`); it has no mounted volume, so its synthetic databases are removed with it. Remove only the named `/tmp/phase4-*.json` reports and the explicitly created `/tmp/tower-phase4-baseline` build. Never point these scripts at an operational MongoDB URI.

## Remaining bottlenecks and scope

Search remains CPU-bound when the authorized result is broad: every candidate document must be examined without a multikey search index, and large result sets still incur response materialization, serialization and transfer costs. Value Contains/Regex cannot use a name/type index and must preserve display conversion behavior. Path search and `/v1` were reviewed but not changed because no independent Phase 4 optimization was justified by these profiles. The populated Tower 4.0.4 upgrade test remains a final release acceptance requirement; it was not run as part of Phase 4.

## Verification

The complete backend regression suite passed against a fresh isolated MongoDB replica set: 59/59 suites and 1,042/1,042 tests. Per-suite connection monitoring remained stable at 33 active connections with zero rejected connections. The changed search-specific regression tests, backend typecheck, lint, production build, documentation build, and `git diff --check` passed. No frontend code changed, so the browser suite was not rerun for this backend-only phase. The populated Tower 4.0.4 upgrade test remains outstanding for final release acceptance.
