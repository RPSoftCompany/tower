# Tower 4.1 performance: Phase 8 verification and release readiness

This report records Phase 8 checks on the development branch. Local synthetic
results are exploratory evidence, not production guarantees. Where a requested
operational check could not be completed, it is listed explicitly rather than
treated as passed.

## Upgrade rehearsal

The source at the Tower 4.0.4 release commit `443307c11e99b35e7b89012a517c4a5972dbab83`
was built in a temporary worktree and started against a newly created,
single-node MongoDB 8.3.18 replica set. The test database was named
`towerPhase8Upgrade`, and its container had no bind-mounted data volume. A
fictional hierarchy (Environment / Project / Application) was created through
the 4.0.4 API with two configuration versions, one constant-variable version,
an empty value, encrypted configuration and constant passwords, a user, a
group, a promotion, a Vault connection, a REST template, and a hook. The old
server used a disposable master key and test-only credentials; no real secret
or operational database was used.

Tower 4.1 then started on that same populated database. It returned both
configuration-history versions; password reveal returned the expected
fictional value; exact HMAC password search found the password; and the
application-facing `/v1/production/payments/api` response matched the 4.0.4
response byte-for-byte (176 bytes, SHA-256
`1fed6a3e892f531497bb5f5d5dbc98c4e79073addcc7f795ded562d144e5316a`). The
administrative configuration response contained neither the plaintext test
password nor the stored ciphertext. The final database retained two
configuration records, one constant record, two members, one group, two
connections, one promotion, and eight hook records. No delivery/execution
record was present. The 4.1 startup realized the expected history and latest
path indexes. This verifies a representative API-written schema transition,
not every possible installation-specific 4.0.x dataset or keyring rotation.

The old source initially hit TypeScript TS2883 while emitting declarations
because the shared installed AWS SDK type graph produced a non-portable
inferred type. The exact 4.0.4 source was emitted with declarations disabled;
application logic was not patched. The test used the same disposable master
key across both versions, as an operator must preserve the configured key
across an upgrade. It did not measure a large-database upgrade duration,
peak upgrade resource use, backup/restore timing, or rollback against a
production-sized dataset. Back up the database and retain the existing
`TOWER_MASTER_KEY` before upgrading; rollback should restore a coordinated
database backup and the matching prior application image/key configuration.

## Index lifecycle findings

Two additional 4.1 processes were started concurrently against the disposable
database while another instance was already running. Both reached ready state,
and the observed index set remained usable. This is a small-database startup
smoke test; it does not simulate concurrent large index builds or deployment
resource pressure.

Adding a temporary `Region` base created dynamic indexes. Reordering the
existing bases changed their sequence metadata and did not alter path values
or break reads. Removing the temporary base removed it from the base-model
collection, but left indexes referring to it in `configuration`,
`maxConfiguration`, and `maxConstantVariable`; in particular,
`__metadata.Region_1` and `Environment_1_Project_1_Application_1_Region_1`
remained immediately after removal. On the next full Tower startup,
`syncIndexes()` removed the stale index from the historical `configuration`
collection, while the stale additive indexes remained on `maxConfiguration`
and `maxConstantVariable`. This is confirmed stale-index behavior, not a
correctness failure in the sampled reads. It accumulates disk and write
overhead and can approach MongoDB's compound-index key limit as names are
repeatedly added and removed.

The existing removal helper's schema-key comparison does not match the
generated `__metadata.<base>` key names, and the current latest collections use
additive `ensureIndexes()`. Correcting cleanup would change lifecycle behavior
and may drop indexes, so it was not changed in this phase without a separately
reviewed index-management proposal. Treat repeated base removal/recreation on
large installations as an operational limitation; inspect index definitions
before and after base-model maintenance. This finding requires owner review
before release readiness can be asserted.

Interrupted or restarted index builds, measured build CPU/memory/disk usage,
large-database index-build overlap with writes, and the populated 4.0.4
upgrade's resource profile remain unverified. No destructive build interruption
was attempted against the test server because MongoDB index-build restart
semantics and Tower startup synchronization need a dedicated failure-injection
fixture and measurable large index workload.

## Streaming deployment compatibility

Direct HTTP streaming is covered by the Phase 6 complete-response, slow-client,
disconnect, cursor-cleanup and mixed-load tests. Those tests are documented in
[`performance-4.1-phase6.md`](performance-4.1-phase6.md). Streamed collection
responses retain the JSON array structure and `Cache-Control: no-store`; they
do not have `Content-Length` or Express's automatic ETag.

This phase did not complete a deployment-like reverse-proxy matrix. NGINX was
not locally available. A Caddy container was attempted but its startup logs
showed wildcard listener sockets despite host-specific site addresses, so it
was stopped immediately and no proxy response was tested. Do not infer proxy
buffering, compression, or HTTP/2 compatibility from direct HTTP tests.
Operators should validate their proxy configuration before rollout; the
reverse-proxy gate remains open.

## Application-facing contention

The final 4.1 build was measured with the same 20,000-configuration synthetic
database on a single-node MongoDB 8.3.18 replica set, Node 26.15.0, Basic auth,
identity encoding, loopback HTTP, and a backend container constrained to
512 MiB and one CPU. The workload harness first warmed `/v1`, then issued 30
sequential calls as an unloaded control. It then continuously issued 30 `/v1`
calls while performing three complete configuration downloads, a broad
contains search, a history read, and a path search. All 30 application calls
and all three complete downloads succeeded; the downloaded response digest
matched the full-list response.

| Workload | `/v1` p50 | p95 | p99 | throughput |
| --- | ---: | ---: | ---: | ---: |
| Unloaded, 30 sequential requests | 185.5 ms | 190.0 ms | 190.8 ms | 6.4 req/s |
| Three full downloads + broad search/history/path search | 403.7 ms | 602.1 ms | 1,800.4 ms | 2.0 req/s |

The mixed run sampled backend peak RSS at 465.2 MiB (initial 171.0, final
153.1 MiB); three downloads each returned 51,119,893 bytes and completed in
5.98–8.19 seconds. A slow reader completed an identical response in 7.56
seconds. An intentionally disconnected client left zero open cursors before
and after cancellation. These are one exploratory run, not p99 capacity
characterization or production guarantees. The new harness also measures one
large download with `/v1`, but that scenario could not be rerun after the
disposable benchmark database was shut down. Configuration writes during a
large read and mixed-run CPU/connection-pool attribution were not captured.

The previous Phase 6 100,000-configuration profile's `/v1` p95 of 607 ms is
not directly comparable: this Phase 8 paired control used 20,000 configs and
the final implementation. These results confirm that administrative traffic
still materially raises application latency under one CPU. No scheduler,
batch-size, or pool change was adopted without an attribution profile.
Resource-sizing guidance therefore remains workload-specific: validate at
the intended dataset, concurrency, CPU/memory limits, and proxy topology; this
single 512 MiB test is evidence of a tested profile, not a recommended minimum.

## Browser and regression verification

The accepted Phase 7 browser profiles and suite are recorded in
[`performance-4.1-phase7.md`](performance-4.1-phase7.md): virtualized Find
variable results retain the full count and keyboard End navigation; history
virtualization retains `aria-setsize`, selection and restore behavior. The
100,000-match browser run measured a 430 ms main-thread task on an
unconstrained local host. A final CPU-pinned (`taskset`, one CPU) repeat
measured 939 ms search-to-results, 85.3 MB sampled JS heap, 570 DOM elements,
and a 627 ms long task. Keyboard navigation to the last result took 25 ms;
switching to the table took 142 ms (about 101.8 MB sampled heap, 892 DOM
elements). The 10,000-version history profile sampled 16.6 MB heap and 392 DOM
elements. These synthetic profiles use one variable per result context; no
material correctness or access failure was observed, so the 430/627 ms task
was not further optimized in this release phase. The ordinary final browser
suite is reported below; full manual screen-reader and reverse-responsive
device coverage was not available.

The final backend regression run against a fresh isolated replica set passed:
**59 suites, 1,046 tests**. MongoDB connection monitoring recorded zero
rejected connections; per-suite deltas were zero except the existing CLI and
audit suites, each of which added one long-lived connection, with a stable
total afterward. An earlier run had four authentication failures because its
disposable server used a password different from the suite's test fixture; that
harness-only run was discarded and is not included in the pass result.

The final browser regression run against the streamed backend passed **174
tests**, with the two opt-in performance tests skipped in the ordinary run.
Backend and UI type/build/lint checks passed; the docs site built, internal-link
verification found zero problems, and the OpenAPI export matched the backend.
Production dependency audits via each package's checked-in Yarn lockfile
reported zero advisories (378 backend and 119 UI runtime dependencies). `npm
audit` is not applicable because backend/UI do not have npm lockfiles; no
lockfiles were generated. The local container image built and ran against the
disposable upgraded DB, where `/health` returned `{"status":"ok"}`. The image
was not pushed or published. The UI production build still emits its existing
large-chunk/dynamic-import advisory warnings; build succeeds.

## Permanent benchmark suite

The phase-specific scripts are now documented together in the repository
benchmark guide at `scripts/performance/README.md`, covering
synthetic dataset controls, HTTP comparisons, explain statistics, stage
profiling, mixed/slow/disconnected-client workloads, browser profiles,
resource-constrained execution and safe cleanup. They remain opt-in and do not
add timing assertions to ordinary CI. The fixture generator currently fixes
hierarchy depth at three and has no independent payload-size distribution;
these gaps must be considered when interpreting enterprise extrapolations.

## Final comparative benchmarks

An exploratory 4.0.4-to-final-4.1 HTTP comparison used the same seeded
20,000-version dataset (2,500 paths × 8 versions, 20 variables and two
passwords per configuration), MongoDB 8.3.18 single-node replica set, Node
26.15.0, Basic administrator authentication, loopback HTTP, identity
compression, and complete authorized results. The 4.0.4 source was built from
the release commit; the 4.1 backend was the final implementation. Each endpoint
had five samples. The same DB was queried sequentially, 4.0.4 first; the 4.1
run therefore had warmer database cache and created the newer indexes. Treat
the deltas as exploratory and do not attribute all gains to a single change.

| Scenario | Returned | 4.0.4 p50 / p95 | 4.1 p50 / p95 | 4.0.4 → 4.1 bytes |
| --- | ---: | ---: | ---: | ---: |
| Full configuration list | 20,000 | 2,159 / 2,223 ms | 963 / 1,006 ms | 52.72 → 51.12 MB |
| Viewer-authorized list | 13,400 | 1,143 / 1,147 ms | 718 / 725 ms | 35.31 → 34.24 MB |
| Exact variable name | 2,500 | 129 / 134 ms | 87 / 96 ms | same |
| Contains variable name | 2,500 | 141 / 144 ms | 113 / 115 ms | same |
| Regex variable name | 2,500 | 148 / 162 ms | 117 / 123 ms | same |
| Variable type | 2,501 | 238 / 252 ms | 154 / 158 ms | same |
| Exact HMAC password search | 1 | 105 / 109 ms | 65 / 65 ms | same |
| Eight-record history | 8 | 41 / 43 ms | 42 / 45 ms | 20.77 → 20.13 KB |
| Configuration count | 20,000 | 45 / 46 ms | 45 / 46 ms | same |

Canonical response digests and record counts matched in every scenario. The
only normalized field was the intentionally removed transient `valueTag` used
for masked-password equality comparisons. Password variables remained masked;
there was no plaintext/ciphertext response change. Full-list time to first
byte medians were approximately 2,109 ms (4.0.4) and 45 ms (4.1), because the
legacy endpoint buffered the response. A subsequent 50-sample 4.0.4 full-list
run measured p50/p95/p99 of 2,119/2,207/2,212 ms and TTFB
2,066/2,143/2,149 ms. The matching 50-sample 4.1 run could not be completed:
the disposable fixture had been removed before the final retry. Thus p99 is
not claimed as a paired comparison.

Across the five-sample all-endpoint run, process peak RSS was 888.8 MiB for
4.0.4 and 495.5 MiB for 4.1; final RSS was 839.1 and 386.6 MiB respectively.
Process CPU was 35.58 s and 19.14 s. A 25 ms monitor recorded peak heap 539.1
versus 193.5 MiB and peak external memory 143.1 versus 123.1 MiB. This
sequential multi-endpoint process profile is not a controlled isolated
full-list peak comparison. The database reported about 9.6 MiB data and 2.8
MiB indexes in the 4.1 HTTP run; 4.0.4 stats were inconsistent, so no index
storage delta is asserted. Phase 5 measured index write overhead; Phase 8 did
not repeat save-throughput or explain-plan attribution. Password-decryption
counts are covered by Phase 3 instrumentation/tests, not inferred from HTTP
timings.

Measured scope is local exploratory, not production hardware. It does not
include a paired 4.0.4 constrained-container workload, a 100,000-record
4.0.4/4.1 pair, or a full paired distribution of p99, browser peak RSS,
MongoDB CPU, and write performance. No aggregate speedup should be inferred
across these distinct profiles.

## Release gate status

| Gate | Status |
| --- | --- |
| Representative populated 4.0.4 API-written database starts on 4.1 | Passed for the disposable fixture described above |
| Configuration/history, reveal, HMAC search, `/v1` equivalence | Passed for that fixture |
| Concurrent small-database 4.1 startup | Passed smoke test |
| Base addition/reordering/removal | Semantics preserved in the fixture; stale dynamic indexes observed and open for owner review |
| Interrupted/restarted index-build recovery and resource profile | Not tested; release verification remains open |
| NGINX/Caddy buffering, compression and HTTP/2 proxy path | Not passed; proxy matrix not completed |
| Direct slow/disconnected streaming regressions | Passed in final constrained 20k profile: full slow read, disconnect, zero residual cursors |
| Matched unloaded and loaded `/v1` contention comparison | Measured on final 20k/512 MiB/1 CPU build; p95 190 ms unloaded, 602 ms with three downloads + searches; one-download and write overlap not verified |
| Constrained-CPU final UI profile / accessibility matrix | CPU-pinned 100k Find / 10k history profiles completed; manual screen-reader matrix remains unverified |
| Complete final backend and browser suites | Passed: backend 59/1,046; browser 174 passed, 2 opt-in skipped |
| Typecheck, lint, production builds, docs links, OpenAPI | Passed; UI/docs builds retain large-chunk warnings |
| Production dependency audit | Passed via Yarn lockfiles, 0 advisories; npm audit unavailable without npm lockfiles |
| Container image build/runtime | Passed locally; health returned ok; not pushed |
| Cumulative paired 4.0.4 vs final 4.1 benchmarks | Five-sample equivalent HTTP comparison passed for listed scenarios; matched 50-sample p99 comparison and full constrained/mixed pair not completed |

Phase 8 is not a release approval. A final readiness decision should include
the open gates and stale-index finding, plus backup/rollback instructions
specific to the deployment topology.
