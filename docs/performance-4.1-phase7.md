# Tower 4.1 performance — Phase 7: frontend

## Scope and method

This phase profiled Find variable and configuration history before changing
their rendering. Tests ran in local Chrome against the production UI build,
Node 26.15.0, and a disposable MongoDB 8.3.18 replica set. The test database
was isolated from the existing Tower database. Results are local exploratory
measurements, not production capacity claims; the host was not CPU- or
memory-constrained.

The opt-in Playwright profiles generate deterministic fictional responses
with one string variable in each distinct configuration context, then measure
from submitting the search through the visible summary/tree. The same records,
values, order and count are used before and after. The tests also record the
browser's `performance.memory.usedJSHeapSize`, document element count, and
Long Tasks API entries. This heap value is retained heap at the sampling point,
not peak memory. Browser CPU, OS RSS, actual API transfer, multi-variable
contexts, screen-reader output and a constrained client were not measured.

To repeat the browser profiles, first build the frontend/backend and run a
disposable replica set as described by `ui/playwright.config.js`. Then:

```sh
cd ui
TOWER_UI_PERF=1 TOWER_UI_PERF_SIZE=50000 MONGO_URL='mongodb://127.0.0.1:27017/?replicaSet=rs0' \
  npx playwright test test/e2e/find-variable-profile.spec.js --workers=1
TOWER_HISTORY_PERF=1 TOWER_HISTORY_PERF_SIZE=10000 MONGO_URL='mongodb://127.0.0.1:27017/?replicaSet=rs0' \
  npx playwright test test/e2e/history-profile.spec.js --workers=1
```

Supported Find variable profile sizes include 1,000, 10,000, 50,000 and
100,000. History profiles include 100, 1,000 and 10,000 versions. Profiling
tests are opt-in and skipped by the ordinary browser suite. The suite's global
teardown drops only its generated `tower_ui_test_*` database; stop and remove
the disposable MongoDB container using its exact name after the run. Never
point these tests at an operational database.

## Bottlenecks and changes

The original Find variable view built the full QTree DOM despite displaying
only a viewport, deeply proxied the immutable server response, and created a
flattened row array for the table. At 50,000 matches it produced over half a
million DOM nodes and multi-second main-thread tasks. The 10,000-version
history panel similarly rendered every version row. These were measurable
rendering and Vue-state costs, not database or API response limits.

Adopted:

- Use Quasar QTree virtual scrolling for 100 or more matching contexts. The
  complete tree remains in memory and accessible through QTree keyboard
  navigation; only rendered rows are virtualized. Smaller trees retain their
  normal rendering and transition behavior.
- Store Find variable responses in a `shallowRef`: result payloads are
  immutable and replaced as a whole, so recursively creating Vue proxies was
  unnecessary. Selection, expansion, view and paging remain separately
  reactive.
- Abort the active Find variable request when the page is left or a newer
  search starts, while retaining the request-id guard against stale answers.
- Render history versions with Quasar QVirtualScroll. The list exposes the
  complete set size and position to assistive technology; Home, End, Up and
  Down select and bring the corresponding version into view. Restore,
  comparison and version ordering are unchanged.

Not adopted:

- Archive and Time Archive changes: the selected archive views compare up to
  four configurations and no material rendering bottleneck was established
  in this phase. Their semantics and layouts were left unchanged.
- Incremental response processing or backend contention changes: those are
  outside the frontend scope and are not addressed by these browser results.
- A separate virtual table: the existing table already renders 50 rows per
  page while retaining the full result count and ordinary next/previous
  access. Sorting still operates on all authorized matches.

## Find variable results

Identical one-variable-per-context synthetic responses were used. Heap and DOM
are measured after the hierarchy has rendered; “table heap” is sampled after
switching to Table. Long-task values are the browser-observed main-thread
tasks during result processing and rendering. Values vary between runs and
should be treated as representative single-run comparisons, not service
objectives.

| Matches |  Before: initial ms | After: initial ms |    Before: heap MiB | After: heap MiB |   Before: DOM nodes | After: DOM nodes | After: long task ms |
| ------: | ------------------: | ----------------: | ------------------: | --------------: | ------------------: | ---------------: | ------------------: |
|   1,000 |                 363 |               117 |                20.6 |            11.0 |              11,243 |              390 |       none observed |
|  10,000 |               2,491 |               191 |               127.3 |            20.3 |             110,243 |              390 |                  57 |
|  50,000 |              11,526 |               383 |               609.2 |            67.7 |             550,243 |              390 |                 247 |
| 100,000 | not profiled before |               644 | not profiled before |            93.3 | not profiled before |              390 |                 430 |

At 50,000 matches, the visible table contained 50 result rows plus its header,
used 61.6 MiB retained heap and 895 total document nodes, and switched in
about 78 ms in the recorded run. The table still exposes all matches through
its existing page controls. At 100,000, the profile completed without an OOM;
its table view used 94.2 MiB and 895 DOM nodes. The 100,000 case still has a
430 ms long task, so JSON parsing and full-result context/tree construction
remain meaningful client-side work at this size.

An isolated 10,000-result run with QTree virtualization but deep `ref` state
used 30.6 MiB heap and 390 DOM nodes; switching only to `shallowRef` used
20.3 MiB and the same DOM count. This attributes roughly 10 MiB of that
run's retained heap to avoiding deep reactivity; most of the much larger
before/after change comes from virtualized DOM. Single-run timing was 221 ms
with deep state and 191 ms with shallow state.

The built-in table's initial 50-row render, sort controls, result count and
page navigation were exercised. QTree's End key moved focus/scroll to the
last of 50,000 synthetic contexts in about 16 ms in the recorded run. The full
100,000 result count remained announced; no result cap was introduced.

## Configuration history results

The history fixture returns the same 20 full newest versions plus the
remaining placeholder metadata used by the existing history UI. It measures
the panel after opening and rendering the version list.

| Versions | Before: heap MiB | After: heap MiB | Before: DOM nodes | After: DOM nodes |
| -------: | ---------------: | --------------: | ----------------: | ---------------: |
|      100 |             14.2 |            14.3 |               937 |              392 |
|    1,000 |             27.1 |            13.0 |             6,337 |              400 |
|   10,000 |            190.0 |            13.9 |            60,337 |              392 |

At 10,000, virtualization cut retained heap by about 93% and DOM nodes by
about 99.3%. The count remains the full history count; selecting the oldest
version with the keyboard was tested. Existing restore and comparison browser
tests pass, including the intentional “password values not compared” behavior.

## Transport and regression review

The complete browser suite ran against the streaming implementation before
the frontend changes (172 passed). The final suite ran against the final
frontend build (176 tests: 174 passed and the two opt-in profiling tests
skipped). Find variable tests cover empty results, an aborted request, retry
state, and navigation away while a request is pending. The history test
selects a version by keyboard and restores it. Existing configuration,
Archive, Time Archive, permissions, password and navigation tests also pass.

The configuration page, history and Archive consumers use Axios requests to
`GET /configurations` with filters, so the complete browser suite exercises
the streamed endpoint through the existing frontend client; the configuration,
history, Archive and Time Archive tests passed. The Axios wrapper has no ETag
or `If-None-Match` logic, and JSON decoding does not depend on `Content-Length`.
Removing these headers therefore introduces no frontend conditional-request
branch. A truncated JSON response is rejected by Axios and the configuration
load failure state is retained; the browser suite covers failed configuration
loads, while the backend streaming regression covers actual interrupted-stream
cleanup. The browser suite does not validate reverse-proxy
buffering/compression or an external integration's conditional-request policy;
those remain Phase 8 deployment checks.

Representative screenshots from the synthetic 1,000-match view:

![Find variable hierarchy with 1,000 matches in the light theme](/images/tower-4.1-find-1000-light.png)

![Find variable hierarchy with 1,000 matches in the dark theme](/images/tower-4.1-find-1000-dark.png)

## Remaining work for Phase 8

- The CPU-pinned final Phase 8 profile still shows a 627 ms main-thread task
  for 100,000 matches. This is a known responsiveness cost, not a result cap or
  release blocker in the absence of a demonstrated correctness/access failure.
- Profile the 100,000-match parsing and hierarchy construction task before
  considering incremental processing. Do not reduce the result set.
- Keep sorting costs visible as result counts grow; the current full-result
  sort is retained for semantics and the table renders only its current page.
- `/v1` latency remains a backend concern under administrative load. Phase 8
  measured 190 ms unloaded and 602 ms p95 with three full downloads plus
  broad searches on a 20,000-configuration, 512 MiB/one-CPU profile; frontend
  work does not resolve that contention.
- Complete database upgrade/index lifecycle, reverse-proxy streaming,
  slow-client and interrupted-response deployment checks.
- Keep the required populated Tower 4.0.4 upgrade, simultaneous-instance
  index creation, interrupted index builds, index-build resource use and
  stale-index/base-removal synchronization as release gates.
- Archive and Time Archive were regression-tested but not independently
  performance-profiled because this phase's measured bottlenecks were in the
  large Find variable hierarchy and history version list.
