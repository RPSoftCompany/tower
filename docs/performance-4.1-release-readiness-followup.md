# Tower 4.1 release readiness — authoritative report

## Authentication and system settings — M5 external membership interface

Authentication, Groups and Users now administer and explain the M4 backend.
See the [guide](administration/sign-in.md#external-group-membership) and the
[design](authentication-4.1.md#m5-administration-of-external-membership).
Authorization rules, stored data and write operations did not change. Two
administrator reads were added, `GET /members/:id/access` and
`GET /authenticationProviders/mappings`.

### M5 verification

The backend suite passed **65 suites / 1,136 tests** and the browser suite
**188 tests** with two opt-in performance profiles skipped. The 13 tutorial
tests passed. Suites ran in parallel parts, each with its own MongoDB 8
replica set, Tower server and database, from the final source. The backend
ran from a copy of the source files without local settings.

Earlier runs of this milestone failed for these reasons, all resolved:
a split that separated one endpoint test from data another file creates,
a missing administrator password in the test script, an existing test that
did not expect the new confirmation before sessions end, and an error
message missing from the audit list, which was removed.

The first of these was at first resolved only by the way the suite was run.
The test, "adds an endpoint, puts it first and saves it" in
`ui/test/e2e/endpoints.spec.js`, asks `GET /v1/qa/TEST`, and only
`configuration.spec.js` saves a configuration at `TEST`: run alone or in
another part of a split suite, it answered 404, on every version since 4.0.0
(reproduced on 4.0.0 to 4.0.3, `master` and this branch). Tower answers
correctly; the test depended on another file. It now saves the configuration
it needs when there is none, and removes after itself only what it saved; the
request and its assertions are unchanged. It passes alone, before and after
`configuration.spec.js`, in the complete suite (188 passed, the two opt-in
profiles skipped) and in each of four parts. See
`endpoints-test-4.1-investigation.md`.

Ten new browser tests and two backend cases cover resolution methods, both
policies, validation, pre-save tests, mapping changes, duplicates, conflicts,
deleted groups and providers, reauthentication, unsaved edits, several
sessions, missing matches, failed lookups, keyboard use and stale responses.
Layouts were checked without horizontal overflow at 1440, 1100, 900 and
390 px in both themes. Lint, backend type checking, production builds,
OpenAPI (141 operations), environment reference (41 settings) and links of
66 pages passed. The documentation build passed. A supplemental
vue-tsc 3.4.4 check reported the same number of errors, 15, as before M5,
none in changed files.

### M5 limitations

- Entra, Graph and OpenID Connect were **simulated**. The simulation also
  replaces the outbound trust policy, which has separate backend tests. It
  is not evidence about a real provider.
- A test result does not say how many mapped groups matched. Verify access
  with a real sign-in, then in Users.
- Failed lookups are not recorded per user. They are found in Audit.
- Duplicate mappings and stale revisions share HTTP 409. The interface
  reloads and reports a duplicate only when it finds one.
- Deleting a Tower group keeps its mappings. They grant nothing.
- Accessibility checks are automated. No screen reader was used.

### Live-provider sign-off

**PASS — confirmed by the release owner.** The owner reported successful
Microsoft Entra ID and Generic OpenID Connect sign-in on their local Tower
instance. The M5 results above describe the simulated regression suite.

## Authentication and system settings — M4 backend

External membership is opt-in. See the [API and setup](administration/sign-in.md#external-membership-administrative-api)
and [delivery and authorization design](authentication-4.1.md). No mapping
editor, new infrastructure, periodic refresh or provider token persistence.
Do not enable membership until all readers and delivery workers run this
version. Test using actual mappings before enabling.

### M4 verification

The final standard backend run passed **65 suites / 1,134 tests** in
93.2 seconds with the CI performance exclusion and forced Jest exit.
The focused SSO, OAuth and membership run passed 77 tests without forced
exit. Earlier reruns encountered the shared disposable database's open-file
limit, a missing companion HTTP server and a synchronous test double for
an async failure handler. The final run used the corrected fixture, a fresh
MongoDB 8 replica set and the built server with unchanged limits.
Chrome passed 178 tests with two opt-in performance profiles skipped.
A subsequent targeted Chrome run passed all 15 Authentication, SSO and
Users tests. Browser coverage is of the existing UI. The final adjustment
separating the OIDC UserInfo S256 challenge from the internal cookie HMAC
is covered by backend tests. No UI source changed. Backend and UI lint,
TypeScript checks and production builds passed. OpenAPI matched all 139 operations. All 41 environment settings matched.
Documentation built with a chunk-size warning and 66 pages passed link checks.

The protocol tests use signed local tokens, a subject-bound UserInfo fixture
and mocked Graph responses. They cover wrong tenants, missing and overage
claims, 45 configured IDs in three batches, empty matches, consent failures,
timeouts, throttling and rejected partial results. Two Nest contexts using
one replica set check independent sessions, role and mapping changes, account
blocking, logout, queued actor checks, provider revocation and transactional
audit failure. Tests of resolver behavior and delivery authorization do not
substitute for a live directory or an end-to-end external delivery rehearsal.

### Authenticated request cost

Exploratory loopback GET /members/getUserData, one client, Bearer Tower
tokens, same read group and configuration.view role checked on every
response. Each run used a separate synthetic database on the same MongoDB 8
single-member replica set, with a Nest app on the host. Run order was
M3 (0050901), M4, M4, M3. Each token had 50 warmup requests and 250
measured requests per run. Values are p50 / p95 milliseconds, including
response parsing. This measures steady authenticated requests before the
final UserInfo challenge and missing-member guard adjustments. It excludes
provider authentication, network directory latency and heavy workloads.

| Session | First run | Second run |
| --- | ---: | ---: |
| M3 technical | 1.492 / 1.862 | 1.572 / 2.384 |
| M4 technical | 1.337 / 1.654 | 1.506 / 1.935 |
| M3 manual SSO | 1.251 / 1.490 | 1.298 / 1.820 |
| M4 manual SSO | 1.354 / 1.613 | 1.649 / 2.324 |
| M4 external only, one matched edge | 1.428 / 1.652 | 1.599 / 1.891 |

Technical tokens skip provider lookups. SSO checks provider security state
on use and managed sessions additionally resolve current indexed edges.
Manual SSO median increased by 0.103 and 0.351 ms in these pairs. Variation
precludes a general throughput or capacity claim.

### Live-provider acceptance

See the [owner's live-provider sign-off](#live-provider-sign-off).
The measurements above describe the simulated M4 fixtures.

## Authentication and system settings — M2 revision and M3 (accepted)

The revised provider lifecycle and Authentication UI were accepted before M4.
See [authentication architecture](authentication-4.1.md) and the
[coordinated cutover](administration/sign-in.md#upgrade-from-environment-settings).
M1, the deployment contracts and the remainder of M2 were previously approved.
The performance evidence below retains its original scope.

### Verification

The standard backend regression run passed **64 suites / 1,107 tests**
on a disposable MongoDB 8 replica set with Node 26.15.0, using the CI
options excluding performance tests and forcing Jest exit. An expanded
focused run passed **94 tests in five suites** without forced exit.
Two Nest applications with independent pools in the same process started
and completed a single browser test transaction across instances. Tests
covered replay, expiry before TTL cleanup, changed credentials, rejected
proof from another session, revision conflicts, an unchanged provider
after failed sign-in and the precise replacement used by a successful save.
The fixture checked account, identity, permission and session isolation.

One-time import, stable legacy callback paths, protected local recovery,
association review, required audit rollback, session revocation, rotation
of both credential fields and preservation of permanent integrations were
covered with synthetic data. OIDC and Entra checks used local signing and
exchange fixtures. Google and GitHub used simulations. The previous M2
production-mode startup check verified that changing import variables
after cutover cannot replace the original client ID.

Chrome passed **178 tests** with two opt-in performance profiles skipped.
The first run exposed six Users fixtures that attempted direct SSO account
creation. The fixtures now use the simulated sign-in flow when they need
an external identity. All six passed separately and in the full rerun.
The expanded all-pages smoke test passed separately. All **13 tutorial
tests** also passed on a new disposable database. Provider coverage
included keyboard selection, focus return, failed password confirmation,
replacement without saving, disabled creation, conflicts, unsaved navigation,
plain-text login labels and two registrations of the same type.
Checked layouts at 1440, 1100, 820 and 420 px with light and dark screenshots
at 1440 and 1100 respectively. These are automated browser checks.

Backend and UI lint, production builds and TypeScript checks passed.
A supplemental vue-tsc 3.4.4 check passed on the changed components.
Across the full UI it reported the same 15 unrelated errors as the
pre-M3 source tree, with identical diagnostics. The checker ran outside
the project with TypeScript 5.9.3. No new dependency was added.
Generated OpenAPI and environment checks covered 138 operations and 41
settings. The documentation build passed with a chunk-size warning.
All 66 pages passed internal link checks.

### Follow-up verification

The [live-provider sign-off](#live-provider-sign-off) records the release
owner's acceptance. The [populated upgrade rehearsal](#final-populated-upgrade-rehearsal)
and [controlled workload comparison](#controlled-workload-comparison)
record the subsequent performance verification.

### M1 verification (accepted)

The standard backend regression run passed **62 suites / 1,084 tests**
on a disposable MongoDB 8 replica set using Node 26.15.0, fictional
credentials and the CI options excluding performance tests and forcing Jest
exit. The initial run lacked MongoDB test commands for the existing index
failure test (1,083 passed). A fresh isolated fixture with test commands
enabled passed the complete run. The focused settings suite also passed
without forced exit, including concurrent first writes without a collection,
conflicts, failed audit rollback, session-bound proof and fail-closed reads.
Two independent Nest modules used separate pools in one process. The
keyring CLI rotated both synthetic credential locations successfully.
Backend lint, type checking, build, environment and OpenAPI checks passed.

Earlier verification below applies to the performance work.

## Archive and Time Archive

The release owner's keyboard walkthrough found that Tab initially focused
the comparison tree container. The tree now places the initial tab stop on
the first row so users can open a branch directly. Automated regressions
passed for both pages in Chrome and WebKit. The release owner confirmed
completion of the remaining manual sign-offs during 4.1.0 release preparation.
See the [T11 comparison audit](historical-treegrid-4.1-t11.md) for the procedure
and automated evidence.

## Performance verification

This report records evidence from the 2026-12-20 verification and the release
owner's subsequent sign-off. It supersedes earlier gate status in
[`performance-4.1-phase8.md`](performance-4.1-phase8.md).

### Performance acceptance checklist

| Acceptance check | Latest status | Evidence |
| --- | --- | --- |
| Terminate Tower during a confirmed active index build and verify recovery | **PASS** | Disposable 3.6-million-configuration MongoDB index build; details below |
| Final 4.0.4-to-4.1 representative upgrade | **PASS** | Database written by the actual 4.0.4 image; final 4.1 API and index checks below |
| Controlled 4.0.4/4.1 workload comparison | **PASS — measured limitations retained** | Paired 20,000-configuration synthetic profile; details below |
| Manual Orca/Firefox verification of Find variable and history | **OWNER SIGN-OFF** | The release owner confirmed completion during 4.1.0 release preparation. The automated Chrome rehearsal and manual procedure are recorded below. |

## Interrupted index-build recovery

The test used a new internal Docker network and a disposable MongoDB 8.3.18
single-node replica set. No test ports were published. The Tower backend was
limited to one CPU and 768 MiB; MongoDB was limited to two CPUs and 3 GiB.
The configuration collection contained 3,600,000 synthetic records, and the
fixture also had 600,000 synthetic latest-configuration records. A uniquely
named administrator-created index was present before reconciliation.

MongoDB `currentOp` confirmed Tower's actual `createIndexes` command scanning
`towerIndexInterruptKeyed.configuration` for a new desired compound index. At
observation, MongoDB reported `Index Build: scanning collection: 930/3600000`
(0%, `secs_running: 0`). The Tower process issuing that command was then
terminated; Docker recorded exit 137. A second Tower process had already
started and was waiting for the reconciliation lease.

After the killed holder's 30-second lease expired, the waiting instance
acquired the lease, reconciled, and returned HTTP 200 from `/health/ready`.
Post-recovery evidence:

- 3,600,000 configuration records remained.
- The desired catalog had 19 entries; every entry was `owned` with
  `catalog-dynamic` ownership and no non-owned/incomplete catalog entries
  remained.
- The lease collection was empty, no index build remained active, and the
  waiting instance was ready.
- The exact `admin_created_fixture_idx` definition remained present.
- Required static, integrity, and successfully reconciled hierarchy indexes
  remained present.
- This exercised real backend termination during index work, not only an
  injected `createIndexes` rejection. Existing tests for expired-lease stale
  holder protection and failed/incomplete catalog recovery also remain part
  of the accepted evidence.

For the observed new compound index, the catalog intent was created at
07:48:14.102 UTC and marked verified/owned at 07:48:16.726 UTC, approximately
2.6 seconds for the create/verify portion of reconciliation. This includes
catalog and verification work and is not an isolated MongoDB DDL timer. The
active build was observed at its start, not continuously profiled.

Available resource measurements are exploratory snapshots, not peak-build
characterization: after recovery, MongoDB showed 1.60 GiB RSS of its 3 GiB
limit and a 0.53% CPU sample; the Tower follower showed 94 MiB RSS of 768 MiB.
MongoDB `dbStats` at that point reported about 874 MiB logical data,
172 MiB collection storage, 1,214 MiB indexes, and 1,386 MiB total database
storage. Docker block-I/O accounting showed 40 MB read / 1.43 GB written for
the MongoDB container. A peak MongoDB CPU/RSS sample precisely during the
short build was not captured; exhaustive resource characterization is an
accepted limitation, not a remaining release gate.

## Final populated upgrade rehearsal

A fresh database was populated through the actual `tower-404:test` image,
then opened by the final local Tower 4.1 image. Both instances used the same
fictional `TOWER_MASTER_KEY`; no production database, real credential, or
production secret was used. The fixture contained:

- Environment / Project / Application hierarchy values, including staging
  and production paths and an empty-value-capable schema.
- Two configuration versions for the production path and one staging
  configuration; two constant-variable versions.
- Four encrypted configuration/constant password values across history,
  with two existing password-search fingerprint entries.
- A restricted user and group, with model-level View and Modify roles for
  production and staging.
- The 4.0.4-generated legacy index names
  `__metadata.Environment_1` and
  `Environment_1_Project_1_Application_1`, left unadopted, plus the
  administrator-created `final_admin_created_fixture_index`.

Tower 4.1 reached `/health/ready` with HTTP 200. Verification results:

- Configuration history remained available (versions 1 and 2 before the
  authorized write check); constant history remained available (versions 1
  and 2).
- Ordinary password fields stayed masked. Authorized restricted-user reveal
  returned the expected fictional configuration password and constant
  password. Exact password search found the configuration password using the
  existing HMAC index.
- The scoped user could view production but not staging, was denied a staging
  Modify attempt, and was allowed to save a production version. The password
  source reference preserved the existing password meaning.
- `/v1/production/payments/api` returned HTTP 200 and resolved the expected
  fictional password-bearing configuration.
- Both legacy indexes and the administrator-created index remained. The
  Tower catalog contained only new `tower_d_…` entries; it did not claim the
  unadopted legacy indexes.
- The upgrade fixture had no delivery/execution records or configured
  outbound delivery target. Startup did not invoke an external delivery or
  hook. No production data was involved.

This verifies representative functional compatibility and safe handling of
the requested indexes; it is not a production-sized duration or resource
benchmark. Preserve a coordinated database backup and the existing Tower
master key before an operational upgrade. Rollback requires restoring the
matching database backup, prior application image, and same master key.

## Controlled workload comparison

The paired fixture was cloned from the same deterministic Tower synthetic
profile: 2,500 paths, 8 stored versions per path (20,000 configuration
records), 20 variables per record, and 2 password variables per record. Both
copies used MongoDB 8.3.18 in the same single-node replica set, the same
fictional credentials, authorization, route setup, loopback client, and five
warm-up `/v1` requests. Tower containers were limited to the specified CPU
and memory profiles. The HTTP client used access-token authentication.
Thirty sequential `/v1` requests were timed for the unloaded control. Mixed
tests ran 30 `/v1` requests during three concurrent complete configuration
downloads or 12 concurrent saves to different configuration paths.

The complete 4.0.4 and 4.1 collection response digests were identical after
canonical comparison excluded the approved removed `valueTag` field. The
4.0.4 response was 52,719,893 bytes and the 4.1 response was 51,119,893 bytes;
the 1,600,000-byte difference is attributable to those tags. Both response
checks covered all 20,000 records and confirmed password masking and absence
of plaintext/ciphertext. Thus the size difference is the approved semantic
change, not fewer results.

| Profile and workload | 4.0.4 | 4.1 |
| --- | --- | --- |
| 1 CPU / 512 MiB, unloaded `/v1`, 30 requests | p50 7.5 ms, p95 15.0 ms, p99 19.5 ms; 126.6 req/s; 0 errors; peak RSS 220.1 MiB | p50 6.7 ms, p95 9.0 ms, p99 18.3 ms; 140.6 req/s; 0 errors; peak RSS 221.9 MiB |
| 1 CPU / 512 MiB, three large downloads plus `/v1` | 4.0.4 failed during complete baseline configuration retrieval before the concurrent stage. Node/V8 heap OOM, exit 139; Docker did not mark a cgroup OOM. Sampled peak RSS 427.8 MiB. No mixed `/v1` percentile is claimed. | 3/3 complete 20,000-record downloads; all equivalent. `/v1`: 30/30, p50 169.8 ms, p95 209.5 ms, p99 213.6 ms, 6.1 req/s; 0 errors; peak RSS 223 MiB. |
| 2 CPUs / 1 GiB, three large downloads plus `/v1` | Full baseline download completed, then the mixed run failed during the three-download stage. Node/V8 heap OOM, exit 139; Docker did not mark a cgroup OOM. Sampled peak RSS 721.4 MiB. Only 2 `/v1` calls completed, so percentiles are not meaningful; 0/3 downloads completed. | 3/3 complete equivalent downloads. `/v1`: 30/30, p50 104.9 ms, p95 120.5 ms, p99 121.2 ms, 9.8 req/s; 0 errors; peak RSS 223 MiB. |
| 2 CPUs / 1 GiB, 12 concurrent saves plus `/v1` | 12/12 saves; `/v1`: 30/30, p50 6.3 ms, p95 32.0 ms, p99 112.0 ms, 92.4 req/s; 0 errors; peak RSS 228.5 MiB. Backend CPU time about 0.77 s. | 12/12 saves; `/v1`: 30/30, p50 6.4 ms, p95 55.7 ms, p99 80.1 ms, 94.5 req/s; 0 errors; peak RSS 223 MiB. Backend CPU time about 0.59 s. |

The unloaded `/v1` controls are close at this sample size. For the write
workload, throughput and p99 were similar/better on 4.1 while its observed
p95 was higher by about 24 ms; 30-request single runs are too small to treat
that difference as a stable regression. No arbitrary latency objective is
asserted. The large-download result is a material capacity difference in this
tested profile: 4.1 completed the entire authorized dataset within the
container limits, while 4.0.4 exhausted its V8 heap. The 1 CPU/512 MiB 4.0.4
run failed before mixed traffic, so it does not establish a comparable
concurrent `/v1` latency there.

These are local exploratory paired measurements, not production guarantees.
MongoDB host/container resource limits were not constrained in this workload
pair; backend constraints are as stated. CPU time is process CPU time where
reported, not MongoDB CPU. Results should not be generalized to other
datasets, topologies, proxies, or network paths.

To reproduce the backend comparison, seed a disposable replica set using
`scripts/performance/phase1-seed.mjs`, clone identical fixture data into
separate `towerPerfDisposable41Pair404*` and `towerPerfDisposable41Pair41`
databases, and run the actual 4.0.4 and 4.1 images with the documented resource
profiles. Obtain an ephemeral token from the synthetic admin login without
printing it, then use:

```sh
TOWER_PERF_DISPOSABLE=1 \
TOWER_PERF_DATABASE=towerPerfDisposable41Pair41 \
TOWER_PERF_HTTP_ORIGIN=http://127.0.0.1:32154 \
TOWER_PERF_EXTERNAL_PID="$tower_pid" \
TOWER_PERF_BEARER_TOKEN="$tower_token" \
TOWER_PERF_PAIRED_SCENARIO=downloads \
node scripts/performance/phase8-paired-workload.mjs
```

Use `baseline`, `downloads`, or `writes` to isolate a scenario. The harness
accepts only named disposable pair databases and loopback HTTP endpoints; it
reports counts, response hashes, timings, process RSS and CPU time, never
response bodies or tokens. Its response digest excludes only `valueTag` to
account for the approved removal. It creates fictional configuration versions
only in the disposable benchmark database.

## Manual Orca/Firefox verification

`firefox` is installed in this environment, but Orca and Speech Dispatcher
are not. Automated accessibility assertions and Chromium/Playwright checks do
not substitute for manual screen-reader output. The project owner can run the
following check on a Linux workstation or VM with Orca, Speech Dispatcher and
Firefox available:

1. Use a disposable Tower checkout without operational `.env` files.
   From its root, run `npm run build:backend && npm run build:ui`, then
   `mkdir -p backend/client && cp -a ui/dist/spa/. backend/client/`.
   Verify that ports 32788 and 35472 are free. Start a fresh loopback-only MongoDB replica set with the
   following commands. Run the initiation command once MongoDB accepts
   connections. Keep the container ID for cleanup.

   ```sh
   mongo_id=$(docker run --rm -d --name tower-performance-a11y \
     --tmpfs /data/db:rw,size=1024m --tmpfs /data/configdb \
     -p 127.0.0.1:32788:32788 mongo:8 \
     --replSet rsTowerA11y --bind_ip_all --port 32788)
   docker exec "$mongo_id" mongosh --quiet --port 32788 --eval \
     'rs.initiate({_id:"rsTowerA11y",members:[{_id:0,host:"127.0.0.1:32788"}]})'
   ```

   Seed 2,500 paths with eight versions, 20 variables and two fictional
   passwords per configuration. Start the built backend in the foreground
   with the fixture's deterministic key and fictional administrator password.
   Wait for `http://127.0.0.1:35472/health/ready` to return HTTP 200.

   ```sh
   env -i PATH="$PATH" TOWER_PERF_DISPOSABLE=1 \
     TOWER_PERF_DATABASE=towerPerfDisposable41A11y \
     TOWER_PERF_MONGO_HOST=127.0.0.1 TOWER_PERF_MONGO_PORT=32788 \
     TOWER_PERF_REPLICA_SET=rsTowerA11y \
     node scripts/performance/phase1-seed.mjs

   fixture_key=$(node -e 'console.log(require("node:crypto").createHash("sha256").update("tower-4.1-disposable-only-fixture").digest("base64"))')
   (
     cd backend
     env -i PATH="$PATH" NODE_ENV=production HOST=127.0.0.1 PORT=35472 \
       DATABASE_URL='mongodb://127.0.0.1:32788/towerPerfDisposable41A11y?replicaSet=rsTowerA11y' \
       TOWER_MASTER_KEY="$fixture_key" ADMIN_PASSWORD=fictional-benchmark-admin-password \
       TOWER_PUBLIC_URL=http://127.0.0.1:35472 TOWER_IDP_TRUST='[]' \
       TTL=3600 TOKEN_HEADERS='["Authorization"]' node dist/main.js
   )
   ```

2. In a separate terminal, save the following as `/tmp/tower-a11y-history.mjs`
   and run `node /tmp/tower-a11y-history.mjs`.
   It completes the fictional administrator's first-login password change,
   registers model values for the test path and adds history through the API.
   The administrator password remains `fictional-benchmark-admin-password`.
   Run this once per fixture. Each added version keeps the name searched in
   Find variable, so extending History preserves all 2,500 current matches.

   ```js
   const api = 'http://127.0.0.1:35472';
   const password = 'fictional-benchmark-admin-password';
   const path = {
     Environment: 'staging',
     Project: 'fictional-project-0',
     Application: 'fictional-app-1',
   };
   let token;

   async function post(route, body, expected) {
     const response = await fetch(api + route, {
       method: 'POST',
       headers: {
         'Content-Type': 'application/json',
         ...(token ? { Authorization: `Bearer ${token}` } : {}),
       },
       body: JSON.stringify(body),
     });
     if (response.status !== expected)
       throw new Error(`${route} returned ${response.status}`);
     return expected === 204 ? undefined : response.json();
   }

   const login = () => post('/members/login', { username: 'admin', password }, 200);
   token = (await login()).id;
   await post('/members/changeUserPassword', { newPassword: password }, 204);
   token = (await login()).id;

   for (const [base, name] of Object.entries(path)) {
     await post('/configurationModels', {
       base, name, rules: [], restrictions: [], options: { hasRestrictions: false },
     }, 201);
   }
   for (let version = 9; version <= 1008; version++) {
     await post('/configurations', {
       ...path,
       basedOnVersion: version - 1,
       variables: [
         { name: 'FICTIONAL_SETTING_17', type: 'string', value: 'synthetic-current-match' },
         { name: 'HISTORY_PROBE', type: 'string', value: `synthetic-version-${version}` },
       ],
       comment: `Synthetic accessibility history version ${version}`,
     }, 201);
   }
   ```
3. Start Orca and Firefox and sign in as `admin` at
   `http://127.0.0.1:35472`. On Find variable, search for
   `FICTIONAL_SETTING_17` by **Name** and **Exact match**. Verify that
   2,500 matching variables and 2,500 configurations are announced. Navigate
   into and out of hierarchy branches. Collapse and re-expand a branch. Use
   keyboard navigation to reach the first and final matching contexts,
   expanding branches as needed to reach their leaves. Switch to Table and
   use **Next** to advance to page 50 of 50. Listen for result identity,
   position, count, focus and selection. Check that focus stays with the
   selected item when rows scroll into view.
4. Open `/configuration/staging/fictional-project-0/fictional-app-1` and
   its History panel. Expected history size is 1,008. Verify the version
   list announces its full set size and each selected item's position. Use
   Home and End to select the newest (#1008) and
   oldest (#1) versions. Navigate to versions #8 and #7 and compare them:
   their two existing password values must remain masked and be reported as
   **not compared**, without an identical/different assertion. Verify
   keyboard access and announcements for Compare and Restore controls; on
   this disposable database, activate Restore and confirm the resulting
   status and focus return.
5. Record Firefox and Orca versions, platform, date, and any missing,
   duplicated, stale, or misleading announcements. Mark the gate passed only
   after this manual run. Stop the foreground Tower process and stop only
   the fixture container with `docker stop "$mongo_id"`.

**Fixture verification (2026-12-22).** A disposable API run returned all
2,500 exact matches and all 1,008 history versions, from #1008 to #1. It
confirmed both password entries in version #8 stayed masked. A Chrome
keyboard rehearsal reached table page 50, used End to select and focus the
oldest version, and used Home to select the newest. The disposable
Tower and MongoDB were stopped afterward. Screen-reader announcements
still require a manual run with Orca and Firefox.

The UI profile scripts in `ui/test/e2e/find-variable-profile.spec.js` and
`history-profile.spec.js` document the deterministic result/version shapes
and automated expected counts/positions. They run in Playwright's configured
Chrome channel and are not a substitute for this Firefox/Orca check.

## Previously accepted evidence and accepted limitations

The following are closed/accepted and are not additional checklist items:

- The tested internal-network NGINX/Caddy streaming matrix (including
  buffering, gzip, HTTP/1.1 and HTTP/2) is accepted. For its HTTPS/HTTP/2
  client, `scripts/performance/proxy-test/check.mjs` explicitly sets
  `rejectUnauthorized: false`; certificate verification was **disabled** for
  that isolated self-signed-certificate test. No certificate-validation
  claim is made. Streamed responses omit `Content-Length` and automatic ETag.
- The targeted MongoDB `getMore` failure after a JSON array started returned
  an incomplete connection (no closing `]`), left Tower healthy, released
  cursors, and logged a failed request rather than successful completion.
- Prior complete backend and browser regression results remain accepted:
  60 backend suites / 1,062 tests and 175 browser tests (two opt-in profiles
  skipped). Checked-lockfile Yarn production audits reported zero advisories
  for 378 backend and 119 UI runtime packages. Do not generate npm lockfiles.
- Previously accepted lint, type checking, production builds, docs/link and
  OpenAPI verification, and local container build/runtime checks remain
  accepted. This follow-up changed benchmark scripts and documentation only,
  not production application code.
- The representative 100,000-result browser main-thread task, unchanged
  Archive/Time Archive views where no material issue was demonstrated,
  limited index benefit for broad Contains/Regex queries, and exhaustive
  workload/resource benchmarking remain accepted limitations.

The measurements describe the documented test workloads and resource profiles.
