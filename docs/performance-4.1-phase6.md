# Tower 4.1 performance: Phase 6 large-dataset processing

Phase 6 changes the response transport for `GET /configurations`, including filtered collection reads, without changing its logical JSON array, query rules, authorization, ordering, creator population, password masking, or ability to retrieve every authorized record. It does not add result limits or pagination requirements.

## Processing and security boundary

The collection path now uses a MongoDB cursor with an internal batch size of 64. Authorized users with configuration restrictions use the same validated filter translation and early server-side restriction pipeline as before; unrestricted administrators use the existing translated query, projection, ordering, skip, and limit. Creator metadata is populated one batch at a time. The cursor is closed on normal completion, query failure, and client disconnect.

Tower writes one compact JSON array. Records are individually serialized with the same password-sanitizing replacer used by the final `PasswordValuesInterceptor`; plaintext and ciphertext are removed before a record is written. The direct serializer avoids building a second full sanitized object tree. The interceptor remains enabled, continues to set `Cache-Control: no-store`, and protects all ordinary controller responses. Streaming uses the same sanitizing function rather than bypassing that security boundary.

Writes are grouped by cursor batch and wait for the HTTP `drain` event when the socket applies backpressure. A closed client causes the MongoDB cursor to close. If an error happens after response transmission begins, Tower destroys the response instead of ending it with a syntactically valid but incomplete array. Such a client receives an interrupted/invalid JSON response, not a successful partial result. The endpoint remains JSON; it is not NDJSON or an export file. Streaming responses have no `Content-Length` because the complete body is not buffered. No application compression middleware is enabled in the benchmark or in Tower's backend; reverse-proxy compression and buffering behavior still needs deployment-specific verification.

The regular Nest/Express collection response previously buffered the complete cursor result, then password sanitization serialized and parsed a complete response-sized JSON tree, and Express serialized the returned copy again. The streamed path retains only a cursor batch and a bounded serialized chunk per request. Concurrent requests each retain their own batch/chunk; memory therefore still grows with concurrency, but not with the total number of records in each response.

## Benchmark method

The immediate comparison used the accepted Phase 5 code against the same disposable 20,000-configuration synthetic dataset: 2,500 paths, eight versions/path, 20 variables/configuration, five fictional password variables/configuration. It used Node 26.15.0, MongoDB 8 on a single-node replica set, Basic authentication, loopback HTTP, identity encoding, one client, the same filter and complete authorized results, and five measured iterations per scenario after a warmup. The backend and benchmark client ran on the same unconstrained local host for this paired comparison. Each response was checked for password plaintext/ciphertext, record count, byte length, stable canonical SHA-256, and equivalence to the Phase 5 result (excluding only the already approved removed `valueTag`).

### Equivalent 20,000-result HTTP comparison

| Metric | Phase 5 baseline | Phase 6 streamed | Change |
| --- | ---: | ---: | ---: |
| Complete response | 20,000 records / 49,140,661 bytes | 20,000 / 49,140,661 bytes | Identical canonical digest `5579780b…54f5f6c` |
| Total duration p50 / p95 | 1,161 / 1,179 ms | 932 / 952 ms | p50 −19.7%, p95 −19.3% |
| Time to first byte p50 | 1,109 ms | 45 ms | −95.9% |
| Backend process RSS initial / final | 266 / 680 MiB | 209 / 359 MiB | Final −47.1% |
| Backend process RSS high-water | 833 MiB | 492 MiB | −41.0% |
| Backend CPU for the full selected scenario set | 26.16 s | 20.82 s | −20.4% |

These are local exploratory measurements, not production guarantees. The process high-water reflects the complete selected HTTP scenario run, while initial/final RSS are point samples; it is not valid to treat final RSS as peak memory. The response bytes and full record count were unchanged.

## Constrained resource profiles and scaling

The HTTP client was separated from the backend cgroup after an initial co-located 512 MiB benchmark runner and backend were both charged to the same container. That combined run was OOM-killed because the benchmark client parsed complete 49 MiB responses in the same 512 MiB cgroup. It was a harness-placement failure, not a Tower-only OOM result. The corrected constrained runs put only Tower in the limited container and kept the HTTP verifier outside it.

| Backend cap | Dataset / clients | p50 / p95 total | p50 / p95 TTFB | Backend process RSS high-water | Result |
| --- | --- | ---: | ---: | ---: | --- |
| 512 MiB, 1 CPU | 20k / 1 | 1,403 / 1,438 ms | 93 / 123 ms | 248 MiB | Complete and equivalent |
| 1 GiB, 1 CPU | 20k / 1 | 1,799 / 1,898 ms | 97 / 119 ms | 255 MiB* | Complete and equivalent |
| 2 GiB, 2 CPU | 20k / 1 | 1,321 / 1,361 ms | 59 / 60 ms | 257 MiB* | Complete and equivalent |
| 512 MiB, 1 CPU | 100k / 1 | 8,157 / 9,791 ms | 87 / 146 ms | 260 MiB | Complete, 100,000 records / 246,577,061 bytes |

`*` The 1 GiB and 2 GiB samples reused the same backend process after updating its cgroup cap, so its reported RSS high-water is cumulative, not a separate per-profile peak. Their response digests match the Phase 5 baseline for 20k records. The 1 GiB p95 outlier is retained as measured and illustrates the variability of this local run; latency did not improve monotonically with a larger memory cap.

The 100k profile used 12,500 paths × eight versions, 20 variables and five fictional passwords per configuration. It was seeded into a separate disposable database. Mongo reported approximately 79.2 MiB data and 14.4 MiB indexes for that profile after startup index creation. The backend remained at 512 MiB and one CPU. The full response digest was stable across five complete runs. Process RSS rose from 198 MiB initially to 190 MiB after the requests, with a 260 MiB process high-water. Thus increasing complete result size from 20k to 100k (about 49 MiB to 247 MiB on the wire) did not produce proportional backend RSS growth in the sequential workload.

For three concurrent full 100k responses, the server returned all three identical 246,577,061-byte arrays. They completed in 24.8, 34.9, and 37.0 seconds; first-byte latency was 550–576 ms. Sampled backend process RSS peaked at 462 MiB, and the backend cgroup's memory high-water was 426 MiB of the 512 MiB limit. It remained running with no OOM event. After requests and cursor cleanup, container steady RSS was about 92 MiB. This leaves limited headroom for more than three simultaneous responses of this size under the same cap; concurrency above three and workloads with larger per-record payloads remain untested.

## Mixed, slow-client, and interrupted-client results

On the 100k dataset under the same 512 MiB / one-CPU backend cap, the benchmark ran three complete collection downloads concurrently with a broad variable search, an eight-record deep-history query, a path search, and 30 resolved `/v1` requests. `/v1` had no errors; p50/p95 was 183/607 ms under this deliberately heavy administrative load. The administrative search returned 12,500 matching variables. This synthetic result shows the operations can coexist, but the `/v1` p95 is substantially above the uncongested objective and warrants Phase 7 mixed-workload attention.

A slow client that paused between reads received and verified the complete 246,577,061-byte JSON response in 12.1 seconds. A separate client canceled after the first chunk; the response was not represented as complete, and MongoDB's open-cursor count was zero before and after cleanup. The Tower process stayed healthy. HTTP client disconnect and cursor cleanup were exercised against MongoDB 8; alternate reverse proxies and network transports still require deployment testing.

At the end of the load, separate MongoDB measurements showed about 1.21 GiB current container memory and a 1.57 GiB cgroup memory high-water. MongoDB's data/index footprint is reported above; its memory is separate from the backend's 512 MiB cap. The shared filesystem check reported about 17 GiB free before and after seeding (rounded by `df`), so the synthetic profile did not materially change the reported free-space band.

An opt-in benchmark preload, `scripts/performance/phase6-monitor.cjs`, samples numeric RSS/heap/external memory, Node CPU, GC events, and event-loop delay at 25 ms intervals. On the instrumented 20k streamed run it observed a 103 MiB peak heap, 76 MiB final heap, 257 GC events totaling 99 ms, and event-loop delay p95/p99/max of 21/22/68 ms. These supplemental metrics include process startup and all five complete collection transfers, and instrumentation itself adds overhead; they are not compared to an uninstrumented Phase 5 baseline.

## Adopted and rejected techniques

- **Adopted:** an authorized MongoDB find/aggregation cursor for `GET /configurations`; internal batch size 64; batch creator population; per-record sanitizing JSON serialization; bounded output chunks; socket backpressure; cursor close on disconnect/error; aborts destroy the response after headers have been sent.
- **Rejected:** making the response a file, NDJSON, a pagination-only API, a capped result, or a full-result in-memory sanitized copy. Those either change the API or fail the memory objective.
- **Retained:** the existing complete-result `find()` service for internal domain consumers that need arrays, and the ordinary interceptor sanitizer for non-streamed response paths. This phase does not change all administrative collection endpoints; their memory profiles remain candidates for future measurement.
- **Not adopted:** compression changes, reverse-proxy configuration, parallel cursor reads, secret caches, and extra infrastructure. Compression was disabled for comparable loopback measurements; proxy buffering/compression and very slow external clients should be verified in deployment-like testing.

The default server does not install an application compression middleware. JSON streaming therefore uses chunked transfer with the same JSON content type and body structure. Reverse proxies may buffer chunks or alter time-to-first-byte; operators should verify the proxy's buffering and compression behavior with their own configuration. Tower sets `Cache-Control: no-store` through the existing interceptor. A streaming response has no `Content-Length`, and Express does not calculate the usual automatic response ETag for manually written chunks; clients should not rely on those transport headers for this endpoint. The OpenAPI response remains the same array of `Configuration` objects.

## Verification

- Complete backend suite on a fresh isolated MongoDB replica set with the Tower test server running: **59 suites, 1,046 tests passed**. Mongo connection monitor showed zero rejected connections and no per-suite connection delta after teardown.
- Backend typecheck, production build, ESLint, password sanitizer tests, and `node --check` for the performance harness passed.
- The seeded 20k result matched Phase 5 canonical content in all HTTP scenarios, including administrator and restricted viewer results; secret scanning found no fictional plaintext or ciphertext in response bodies.
- The 100k single-client and three-client responses had complete counts, stable response digests, and no secret leaks. Slow and canceled client cases completed with cleanup verified.
- `docs/scripts/api-reference.mjs --check-export` passed. The controller explicitly retains the 200-array response declaration despite using the streaming Express response.
- No frontend code changed, so the browser suite was not rerun. No index lifecycle code changed. Populated Tower 4.0.4 upgrade, simultaneous backend startup, interrupted index builds, index-build resource usage, and base-removal index synchronization remain required final release checks from Phase 5.

## Reproduction and cleanup

The existing disposable seed helper can build the 20k profile or a 100k profile (for example 12,500 paths × eight versions). The paired HTTP harness supports `--collection-only`, `--compare`, and an external backend (`TOWER_PERF_EXTERNAL_HTTP=1`, loopback port and backend host PID); `scripts/performance/phase6-load.mjs` verifies concurrency, mixed `/v1`, slow-client, and abort behavior. All helpers require `TOWER_PERF_DISPOSABLE=1`, enforce the `towerPerfDisposable41*` database prefix, verify the synthetic fixture marker, and write report files only under `/tmp`. The numeric monitor must be explicitly opted in with `TOWER_PERF_MONITOR_OUT=/tmp/<report>.json`.

The Phase 6 MongoDB container is named `tower-phase6-disposable-mongo` and has no bind-mounted data volume. The backend benchmark container is named `tower-phase6-backend-512`. To discard only these Phase 6 synthetic databases, stop the exact backend container, then stop the exact MongoDB container (its `--rm` policy removes its anonymous data volume). Do not drop a database on another URI or remove the existing `tower-perf-41-mongo` container. Phase 6 reports are the explicitly named `/tmp/phase6-*.json` files and `/tmp/phase6-monitor-20k.json`; remove only those named artifacts when desired.

## Phase 7 recommendations

1. Profile frontend rendering of broad Find variable responses and configuration-history views; backend streaming does not reduce the response size or browser-side DOM/state costs.
2. Measure `/v1` p95 and throughput under sustained concurrent 100k administrative streams on a deployment-like network/proxy, with 1–2 backend CPU cores and realistic per-record payload variation.
3. Decide from those measurements whether further existing endpoints should adopt the same streaming primitive. Keep response contracts and sanitization centralized; do not broaden streaming to unrelated endpoints without an endpoint-specific compatibility review.
4. Do not promise more than three concurrent 247 MB responses under a 512 MiB backend profile based on this evidence; test higher concurrency/payloads before sizing guidance.
5. Complete all outstanding Phase 5 index lifecycle and populated 4.0.4 upgrade acceptance checks before release.
