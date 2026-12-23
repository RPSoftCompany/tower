# Tower 4.1 performance: Phase 5 MongoDB index optimization

Phase 5 is based on the accepted Phase 4 implementation. It adds only measured indexes for current variable-name lookup and configuration hierarchy/history retrieval. No API, result, search, authorization, encryption, or consistency semantics changed. Unique indexes remain intact. The populated Tower 4.0.4 upgrade test remains a final release acceptance requirement.

## Inventory and query behavior

The index inventory was reviewed against schema declarations, dynamic index management, and the Phase 4 query shapes.

| Collection | Existing and relevant indexes | Purpose / finding |
| --- | --- | --- |
| `configuration` | `_id`; `effectiveDate:-1`; `version:-1`; one `__metadata.<base>:1` per base; direct hierarchy fields; unique `(__metadata, version)` | The unique metadata/version index enforces history identity and was retained. A direct hierarchy plus descending version index was added for path history pages. Effective-date archive queries remain a distinct query shape. |
| `maxConfiguration` | `_id`; `effectiveDate:-1`; `version:-1`; `__metadata`; one `__metadata.<base>:1` per base | Added multikey `variables.name:1` for exact current name search and a direct hierarchy compound index for exact current-path lookup. No value or type index was adopted. |
| `constantVariable` | `_id`; `version:-1`; `__metadata:1`; unique `(__metadata, version)` | The unique index continues to enforce version identity. Constant history/date resolution has a different effective-date aggregation and is not treated as version-ordered configuration history. |
| `maxConstantVariable` | `_id`; version and metadata indexes; one `__metadata.<base>:1` per base | Added `variables.name:1` for current constant-variable exact name search and a direct hierarchy index for current context lookup. |
| Password search index | `fingerprint`; `(source, record)`; `keyId` | Existing exact HMAC-SHA-256 lookup and maintenance indexes retained. No password plaintext index or additional fingerprint was introduced. |
| Members, groups, base models, configuration models | Unique member username, group name, base name, and configuration-model `(name, base)`; configuration-model base index | Integrity and relationship indexes retained. |
| Audits | `(date:-1, _id:-1)`, `userId`, `entity`, runtime TTL index | Supports time/keyset event retrieval and filters; TTL is retention behavior already in place and unchanged. |
| Executions/deliveries | Correlation and configuration IDs; `(destinationKey, outcome, sequence)`; outcome; runtime TTL index | Supports delivery lookup and cleanup. No additional delivery index was justified in this phase. |
| Keyring and path preferences | Partial unique active-key purpose; unique member/path-preference ownership | Security and integrity guarantees retained. |

Promotion queries, path search, and the remaining administrative collections were reviewed. Their current workloads did not justify adding another index. Some broad query shapes legitimately examine most of a collection; a collection scan was not treated as a defect by itself. Existing index definitions are captured from source schema declarations and dynamic index creation; deployment-specific unused-index telemetry was not available in this local test topology.

## Adopted indexes

1. `maxConfiguration: { "variables.name": 1 }` and `maxConstantVariable: { "variables.name": 1 }` support exact current variable-name candidate filtering in the Phase 4 `$elemMatch` pipelines. They do not index values, ciphertext, passwords, or HMACs.
2. `configuration: { <base1>: 1, ..., <baseN>: 1, version: -1 }` provides deterministic version-ordered history retrieval for exact paths. The unique `(__metadata, version)` constraint remains separately declared.
3. `maxConfiguration` and `maxConstantVariable: { <base1>: 1, ..., <baseN>: 1 }` support exact current hierarchy/context lookup. Per-base metadata indexes remain for partial-scope filters.

The helper caps generated key patterns at MongoDB's 32-field maximum. Current-path indexes include up to 32 base fields. History indexes include up to 31 leading base fields and `version:-1`, also 32 fields. Deeper hierarchies remain fully queryable: fields beyond the indexed prefix are residual predicates. Such deep hierarchies receive less index selectivity. This is a documented platform limitation, not a result restriction.

## Rejected candidates

- `variables.type`: type is low-cardinality. In the 2,500-current-record profile, the common `string` type matched all 2,500 records. Without the index the planner examined 2,500 documents and zero keys in 1–3 ms; with a candidate index it examined the same 2,500 documents plus 2,500 keys in 2 ms. No material improvement justified index storage and write amplification. Broad type searches can legitimately scan.
- Variable values: Phase 4 preserves string conversion semantics for string, numeric, boolean, null, and list values. A raw-value index would not represent those semantics and could index encrypted password ciphertext. No value index was created.
- Contains and case-insensitive regular expressions: the name index is not adopted as a blanket accelerator for these modes. A case-insensitive regex candidate plan examined 50,000 keys for 250 matching documents in the 2,500-path fixture, more work than a collection scan. Search mode semantics are unchanged and the planner is not hinted.
- Additional password indexes/tags: exact HMAC search remains on its existing index; no plaintext password search index or new comparison metadata was added.
- Additional promotion, audit, delivery, or path-catalog indexes were rejected because plans and measured volumes did not demonstrate sufficient benefit.

## Search selectivity and execution plans

The exact-name profile used 2,500 current configurations, 8 stored versions/path, 20 variables/configuration, one match per matching configuration, and one constant context. The candidate `variables.name` index was added only to the disposable databases. The Phase 4 aggregation retained the same final matching predicate and did not materialize nonmatching documents into its expensive variable processing.

| Match rate | Matched definitions | Phase 4 docs / keys / Mongo ms | With name index docs / keys / Mongo ms | HTTP p50/p95 before → after |
| ---: | ---: | ---: | ---: | ---: |
| 0.1% | 3 | 2,500 / 0 / 2–3 | 3 / 3 / 0 | 44.8/47.6 → 41.4/43.6 ms |
| 1% | 25 | 2,500 / 0 / 3 | 25 / 25 / 1 | 44.5/47.7 → 41.8/45.0 ms |
| 10% | 250 | 2,500 / 0 / 5 | 250 / 250 / 3 | 48.2/53.6 → 47.1/50.1 ms |
| 50% | 1,250 | 2,500 / 0 / 13 | 1,250 / 1,250 / 13 | 64.8/69.9 → 63.7/68.5 ms |
| 100% | 2,500 | 2,500 / 0 / 23 | 2,500 / 2,500 / 26 | 83.0/88.2 → 85.9/90.2 ms |

For 0.1%–10%, the index substantially reduced documents entering the aggregation; HTTP p95 improved by approximately 3–4 ms in this smaller fixture. At 50%, the server execution time was equal and the HTTP difference was within measurement noise. At 100%, the index did not help and was about 2–3 ms slower. The observed efficiency crossover lies between 50% and 100% for this workload; it is not a universal threshold. MongoDB selected the index without a hint, including at 100%; Tower does not force index use. Broad and Contains/Regex results remain complete.

A second profile had 10,000 current paths, 100 variables/configuration, 25% password variables, 100 constant contexts, and a viewer scope limited to 10% of applications. At 0.1% name selectivity, the Phase 4 no-name-index plan examined 10,000 documents and emitted 10 candidates in 36 ms. With the index it examined 10 documents and 10 keys in less than 1 ms. The authorized admin response remained 10 definitions, 3,696 bytes, and the same SHA-256 digest; HTTP p50/p95 changed from 77.1/79.9 ms to 41.4/44.5 ms. The restricted viewer returned the same five authorized definitions and digest in both runs. These are exploratory local results, not production guarantees.

### History plans and ordering

The synthetic deep-history fixture contains three paths, one variable/version, and path depths of 100, 1,000, and 10,000. The new path+version compound index was compared with the existing global version index on the 10,000-version path:

| Query | Existing plan | Candidate path+version plan | Finding |
| --- | --- | --- | --- |
| Full path history, `version DESC` | 30,000 documents/keys examined across three paths, 29 ms, no sort | 10,000 documents/keys examined, 7 ms, no sort | Reduced unrelated path work by 3x while returning the same complete 10,000-version history. |
| Current exact path, latest version | Full scan on current collection without direct path index | One candidate document/key on the exact path profile | Direct path index makes exact path lookup selective. |
| `effectiveDate < date`, then `version DESC` | Selective effective-date index (180 examined) plus in-memory version sort in the date fixture | The path+version index does not replace effective-date ordering | Version and effective-date are not interchangeable. |
| Effective-date-ordered Time Archive | Global effective-date index, 30,000 keys/documents in the full three-path fixture, no sort | Path+version index is not applicable | Existing date index retained; do not infer a chronological archive from version order. |

The latest-path explain on the 10,000-path fixture used an empty-string `Environment` value and returned the exact record through an index (one document/key, no in-memory sort). Empty values are stored and indexed as ordinary values. Template-dependent hierarchies do not alter index key shape because indexes cover base path fields, not template content.

## Index storage and writes

On the 10,000-path/100-variable profile, `collStats` measured these relevant per-collection index sizes before → after the new index set:

| Collection | Before | After | Added bytes (approx.) |
| --- | ---: | ---: | ---: |
| `configuration` | 1.28 MiB | 1.42 MiB | 0.14 MiB (path+version history index: 151,552 bytes; existing path-only index retained) |
| `maxConfiguration` | 1.13 MiB | 5.84 MiB | 4.83 MiB (name index: 4,939,776 bytes; path index: 126,976 bytes) |
| `maxConstantVariable` | 0.13 MiB | 0.17 MiB | 0.04 MiB (name and path indexes: 20,480 bytes each) |

Database-side footprint varies with variable-name cardinality, definitions/configuration, and path values. Indexes add write work and disk usage even where a workload is read-heavy.

Write impact was measured on two fresh, isolated MongoDB databases on the same single-node replica set. Each received the same two base definitions and two models, then the same warm-up and initial 24 saves. The reported run then measured 100 further synchronized sequential versions for each operation, with identical 100-variable configuration and constant-variable payloads. Requests used Basic admin auth over loopback, identity encoding, and no external delivery. This remains a local single-client workload, not a production workload distribution.

| Operation | Phase 4 p50/p95 | With indexes p50/p95 |
| --- | ---: | ---: |
| Configuration save | 55.69/59.89 ms | 57.73/61.82 ms |
| Constant-variable save | 56.67/60.21 ms | 59.37/63.83 ms |

The candidate set added about 2.0 ms to configuration-save p50 and 1.9 ms to p95; constant-variable saves added about 2.7 ms p50 and 3.6 ms p95. This small, local write cost is measurable and should be weighed against selective read improvements and roughly 5 MiB of extra index storage in the 10k-path/100-variable profile. It does not characterize concurrent-write contention or large transaction histories. A dedicated mixed/concurrent benchmark remains for Phase 8.

## Dynamic hierarchy and operational behavior

`ConfigurationsService.createIndexes()` runs during backend initialization and when a base is added or removed. Each base retains its individual metadata index for partial scopes. The compound field order is deterministic from the base list used at creation; equality of all path fields does not depend on order. Adding, removing, or reordering bases changes only index definitions; it does not rewrite configuration records, path values, or authorization. Unit coverage verifies added/removed/reordered shapes and 32-field limits. Existing base configuration and path tests cover empty values and hierarchy semantics. Template changes do not require an index rebuild.

The versioned history index is registered in the historical schema and synchronized through the existing `syncIndexes()` lifecycle. The existing path-only historical index remains declared, so adding the versioned index is additive; this avoids dropping the old path index before the replacement is ready. The direct latest-path and variable-name indexes are registered in their existing latest schemas and created with additive `ensureIndexes()`. Adding these declarations does not remove a unique constraint or require a data migration/backfill. Startup on the populated synthetic 10,000-path fixture realized the indexes and returned complete results.

Operational caveats:

- Mongoose `syncIndexes()` can remove schema-stale indexes before creating the desired set. This is existing behavior for the historical collection. A base removal can therefore rebuild dynamic history indexes, and the base-removal helper runs in the background. We did not redesign this potentially disruptive lifecycle or introduce an index migration coordinator. Deployments with very large histories should schedule base-model changes cautiously and monitor server load/disk space.
- `ensureIndexes()` for current collections is additive; removed hierarchy definitions may leave an older, now-redundant compound index in place. It does not affect query correctness, but can retain extra storage until a separately approved cleanup plan.
- Multiple-backend simultaneous index build contention, interrupted production index builds, and a real populated Tower 4.0.4 upgrade were not verified in this phase. The populated 4.0.4 upgrade test remains a final release gate.
- On a 40-base synthetic definition, generated index shapes respected MongoDB's 32-field maximum by covering a prefix (32 fields for latest, 31 bases plus version for history). Deeper fields remain residual filters. Adding further independent indexes to compensate for very deep hierarchy prefixes is not justified by current measurements.

No index was removed, no credential/HMAC index was changed, and no user data was migrated. The benchmark databases were disposable `towerPerfDisposable41*` datasets; production databases were not targeted. Stop/remove only the specifically created disposable MongoDB container to clean all profiles; report files under `/tmp/phase5-*` are disposable benchmark artifacts. Never clean by issuing drop commands against a non-disposable URI.

## Verification and next phase

- Backend build and TypeScript typecheck passed.
- Index-spec tests passed (5 tests after dynamic-shape coverage).
- Complete backend suite passed against a fresh isolated MongoDB replica set: 59/59 suites, 1,045/1,045 tests. Connection monitoring showed zero rejected connections and no per-suite pool growth; the active connection count remained at 60 after initial test setup.
- No frontend code changed; browser verification was not rerun for this backend-only change.
- The populated Tower 4.0.4 database upgrade remains outstanding as final release acceptance.

Phase 6 should expand mixed, concurrent, and sustained workload benchmarking, including cold index-build resource observations and write contention. Keep value/type/Regex queries semantically unchanged and avoid forcing an index for broad matches. Any proposal to redesign index replacement, coordinate multi-instance index builds, or add deeper-hierarchy indexes should be separately supported by measured operational impact and reviewed before implementation.

## Reproduction and cleanup

Phase 5 reused the Phase 1 seed and Phase 2 HTTP harness with `TOWER_PERF_MONGO_HOST`, `TOWER_PERF_MONGO_PORT`, and `TOWER_PERF_REPLICA_SET` for a disposable container replica-set address. Use a uniquely named database beginning `towerPerfDisposable41` for every profile. For an exact-name comparison, run `phase2-http.mjs --selectivity-only` before and after the index exists and pass `--compare` on the second run. `phase4-explain.mjs` captures server execution statistics. A disposable write comparison can use two fresh databases with identical data and request sequences; do not benchmark writes into an operational database.

The Phase 5 synthetic reference profiles and raw numeric result artifacts were kept under `/tmp/phase5-*` during investigation. The permanent Phase 8 benchmark suite should absorb these scenarios and report environment, dataset, index sizes, and repeat distributions. The dedicated MongoDB container had no mounted volume; stop and remove only `tower-phase5-disposable-mongo` to discard its data. Remove only named Phase 5 report files under `/tmp` when reclaiming disk; never delete or drop other databases/containers.
