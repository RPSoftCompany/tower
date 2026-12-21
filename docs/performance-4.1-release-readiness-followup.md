# Tower 4.1 release-readiness follow-up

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

**Required before release:** the live Entra and generic OpenID Connect checks
under M4 *Pending verification* below, now also through this interface.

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

### Pending verification

Before release verify actual Entra delegated consent, direct and nested
groups, hidden memberships, overage and revocation, plus a real generic
OIDC UserInfo code exchange and token claim sign-in. Check effective
permissions and isolated tests against actual registrations. Retain the
provider cutover and final upgrade checks below.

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

### Remaining acceptance

Real-provider verification remains required before release. Exercise
Google, GitHub, tenant-specific Entra and generic OIDC from the canonical
HTTPS origin, including redirect registration, cookie policy, blocked
accounts, allowed and denied sign-ins, pre-save replacement, ordinary
login, session revocation and local recovery. Verify the original client
registrations through cutover. Historical subjects omit the client ID.
Rehearse the final 4.0.4 upgrade and performance regression against the
accepted performance implementation. M4 backend results appear above.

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

## Performance verification

This document records targeted release-gate checks after the Phase 8 report.
It is not a release approval. The reverse-proxy matrix is accepted for the
tested configurations. The approved dynamic-index reconciliation design is
implemented and its disposable lifecycle tests are recorded below. This
follow-up does not approve Tower 4.1 for release.

## Streaming through NGINX and Caddy

The test ran on a dedicated Docker bridge created with `--internal`. Docker
inspection confirmed `Internal=true`, bridge subnet `172.23.0.0/16`, and empty
port bindings for MongoDB, Tower, NGINX, and Caddy. None used host networking
or published a port. A Node test client ran as an ephemeral container attached
to the same network. MongoDB 8.3.18 was single-node replica set `rs0`, with
1 GiB memory / one CPU; Tower 4.1 used 512 MiB / one CPU. The disposable fixture
contained 100 stored configurations (50 paths, two versions each), 10
variables per configuration and two fictional password variables per record.
All credentials and values were synthetic.

The harness exercised each row below against the same Tower API response:

| Proxy route | Client protocol | Buffering | Compression | Result |
| --- | --- | --- | --- | --- |
| Caddy `:8080` | HTTP/1.1 | Caddy default streaming proxy behavior | gzip | Complete |
| Caddy `proxy:8443` | HTTP/1.1 and HTTP/2 (`h2`) | Caddy default streaming proxy behavior | gzip | Complete |
| NGINX `:8080` | HTTP/1.1 | enabled | gzip | Complete |
| NGINX `:8081` | HTTP/1.1 | disabled | gzip | Complete |
| NGINX `:8443` | HTTP/1.1 and HTTP/2 (`h2`) | enabled | gzip | Complete |

All five paths returned 100 records with the same SHA-256 digest:
`7c1c2a03bcf9d891d145ced2e1ba33ec4fec6ece9ce99df2edeeecb8dfd585b1`.
Each response omitted `Content-Length` and ETag as expected for this streamed
endpoint. Gzip was negotiated on all routes. The restricted viewer received
68 authorized records (a subset of the administrator's 100); a fictional
unauthenticated user was rejected. Across the admin response, all 200 password
variables were masked and neither fictional plaintext nor ciphertext markers
were present. A slow reader completed and parsed the full array on each route.
An intentional client cancellation was sent on each route. After all routes,
MongoDB reported zero open cursors and Tower `/health` remained HTTP 200.

The TLS client trusted only disposable self-signed certificates: Caddy used
its internal issuer, and NGINX reused the test-only leaf certificate. The Node
test client disabled certificate verification for this isolated test only.
Do not copy that setting into application clients. Timings were collected
while proxy cases were being exercised and are not compared as performance
measurements. The fixture was small; this validates protocol and response
semantics, not buffering behavior at 100,000 records. The test did not inject
an upstream MongoDB failure after response headers; client disconnect/error
cleanup is covered, while mid-stream upstream failure recovery remains open.

### Reproduction

The proxy configurations and safe response checker are in the
[repository proxy-test directory](https://github.com/RPSoftCompany/tower/tree/master/scripts/performance/proxy-test). Run
them only on a fresh Docker `--internal` network with no published ports; the
guide's response checker reports a hash and counts, never bodies or secrets.
The NGINX test uses separate buffered/unbuffered routes and TLS HTTP/2. Caddy's
reverse proxy streams by default; there is no separate Caddy buffering toggle
in this test configuration.

## Ownership-aware dynamic-index reconciliation

### Previous issue (resolved by this follow-up)

The Phase 8 implementation derived hierarchy index keys from configured
base-model names, mutated the Mongoose schema, called `syncIndexes()` for
historical configuration records, and additively called `ensureIndexes()` for latest
configuration and constant-variable collections. Removing a base therefore
does not reliably remove generated latest-collection indexes. The historical
`syncIndexes()` call also has a broader ownership risk: it may remove a
database-administrator index that is not represented by the running schema.
MongoDB does not retain creator metadata, so a legacy index with a generated
name alone is not cryptographic or authoritative proof of ownership.

### Ownership model

1. Treat schema-defined Tower static indexes as Tower static, and create them
   additively. Stop using broad `syncIndexes()` deletion for the three
   hierarchy collections. Keep unique/integrity indexes explicitly classified
   and never prune them through dynamic reconciliation.
2. Give every new Tower-generated dynamic index a deterministic
   `tower_d_<sha256-prefix>` name. Store collection, ordered key pattern,
   relevant options, state and ownership in `_towerIndexCatalog`. A new record
   starts as `creating`; it becomes `owned` only after `listIndexes()` verifies
   the exact named definition.
3. Treat indexes outside the static schema and the catalog namespace as
   database-administrator/unknown indexes. Do not drop or rewrite them. A
   name collision with a different key/options definition is a hard,
   observable reconciliation error.
4. On 4.1 upgrades, inventory legacy generated indexes as candidates using
   the exact prior Tower key-pattern algorithms and default MongoDB index
names. Because the database cannot prove their creator, report them for
explicit operator adoption by exact collection, index name, ordered keys,
and relevant options. Adoption rechecks that the definition is still
unchanged and is not unique, TTL, or otherwise integrity-sensitive, then records catalog
   ownership. Do not automatically delete unadopted ambiguous legacy indexes.

Only catalog-owned dynamic indexes and explicitly adopted legacy indexes can
become prune candidates. An incomplete `creating` intent recovers as unowned;
index names and prefixes alone never establish ownership. Equivalent indexes
can satisfy a query without being claimed.

### Reconciliation sequence and failure behavior

- Desired indexes derive from ordered base fields and the existing 32-field
  index bound. Lease acquisition is a conditional `findOneAndUpdate` on a
  unique lease `_id`; duplicate-key races retry, expiry is checked explicitly,
  and a crashed holder is recoverable without a TTL monitor.
- Equivalent existing indexes satisfy a required query index without
  ownership. Name and relevant-option conflicts fail before pruning.
- All desired indexes are created and verified before obsolete catalog-owned
  indexes are considered. No `syncIndexes()` cleanup or deletion of unknown,
  static, unique, or integrity indexes is used.
- Base mutations and reconciliations share the lease and use the latest
  persisted base ordering. A write that commits but cannot reconcile is
  returned as saved-but-incomplete rather than described as rolled back.
- Startup reconciliation runs without blocking process liveness; readiness
  stays false until required indexes are available.

### Verification completed

`backend/test/dynamicIndexes.e2e-spec.ts` passes against fresh databases on an
isolated disposable MongoDB 8.3.18 replica set. It verifies repeated add,
remove and recreate, ordered hierarchy replacement, preservation of an
equivalent unadopted legacy index, preview then explicit adoption, delayed
deletion after adoption, concurrent base mutations, a second reconciler
instance, expired-lease recovery without TTL cleanup, name conflicts and the
saved-base/failed-reconciliation response. The test also verifies that dry-run
does not mutate the catalog, and that unique integrity indexes survive. The
adoption command now acquires the same lease as Tower and revalidates the live
definition while holding it, so catalog adoption cannot race a prune. A final
targeted run after this change passed 3 suites / 31 tests. One connection
monitor sample briefly showed +1 after the dynamic suite; it returned to
baseline by the next suite, with zero rejected connections. The full backend
suite passed 60 suites / 1,058 tests with zero rejected connections and no
per-suite connection growth.

Two Tower containers were also started simultaneously against a fresh
disposable database with base models; both became ready, with ten owned
dynamic indexes and an empty lease collection after reconciliation. The local
production image built successfully and started against another fresh
disposable database; `/health/ready` returned 200. The image was not published.
Backend lint, type-check, and build passed. The documentation site built and
checked 65 internal pages with zero link problems.

### Final verification update (2026-12-19)

This update supersedes the earlier outstanding-check status above where a
check has since run. All additional environments were synthetic and disposable.

- The targeted dynamic-index suite passed 13 tests on MongoDB 8.3.18. It covers
  injected `createIndexes` failure with retry, index-count exhaustion and
  recovery, expired-lease stale-holder protection, and interrupted catalog
  deletion recovery. The complete backend run then passed 60 suites / 1,062
  tests. Connection monitoring recorded zero rejected connections; the dynamic
  suite's +1 connection returned to baseline by the next suite.
- A final 4.0.4-to-4.1 startup rehearsal used an API-populated disposable
  database with a two-base hierarchy, two encrypted-password configuration
  versions, and both pre-existing 4.0.4 hierarchy indexes and an administrator
  index. Tower 4.1 became healthy, returned both versions, and authorized
  reveal and exact HMAC password search succeeded. The administrator index and
  unadopted old single-field indexes remained. The reconciler cataloged the
  new history compound index without claiming the equivalent legacy indexes.
  This rehearsal did not include constant-variable history, restricted-path
  users/groups, or measured large-upgrade resource use; those parts remain
  pending rather than inferred from the prior, broader Phase 8 rehearsal.
- A one-shot Mongo `getMore` failure after a streamed array had started caused
  the client to receive 29,987 bytes beginning with `[` and ending without `]`;
  the reader failed, Tower health remained 200, and no active find/getMore
  operation remained. The application audit/error log recorded a failed
  request (Mongo error 11600), not successful completion. The test used only
  synthetic password data; no value was present in the failure record.
- The complete browser suite passed 175 tests; two opt-in performance profiles
  were skipped. The new base-model partial-success test verified refresh from
  persisted server state, a truthful saved-but-unsynchronized warning, no
  private diagnostic leakage, and exactly one mutation request.
- The earlier Yarn production audits remain the latest audit run: zero
  advisories in the checked-lockfile backend (378 runtime packages) and UI (119
  runtime packages). No npm lockfiles were created.
- Manual screen-reader interaction is unavailable in this environment (`orca`
  and `speech-dispatcher` are not installed). Automated checks do not close this
  gate. Manual procedure: with Orca and Firefox, open Find variable, announce
  the total count, traverse first-to-last results with keyboard controls
  (including items outside the rendered viewport), expand/collapse hierarchy
  branches, verify focus and selected/expanded announcements after scrolling,
  then repeat in table view. In History, traverse beyond the rendered window,
  verify item position and selection, and activate Restore and Compare using
  keyboard only. Confirm focus returns to the triggering control after dialogs.
  Record browser/AT versions and any missed or duplicated announcements.

Still open: the MongoDB 8.3.18 `hangAfterStartingIndexBuild` failpoint accepted
configuration but did not pause the tested small index builds, so termination
of a backend while an actual index build is in flight, restart during that
build, and large-index CPU/memory/disk measurements were not proven. The
controlled paired 4.0.4/4.1 workload comparison across Basic/token auth, one
and two CPUs, unloaded `/v1`, one/three large downloads, searches and concurrent
writes has not been repeated; existing benchmark numbers remain exploratory
and do not resolve whether workload contention is a regression. The final
upgrade rehearsal did not cover all requested constant-history and restricted
permission fixtures. Manual screen-reader verification remains pending. The
accepted NGINX/Caddy matrix is not reopened.

These are release gates, not accepted limitations: do not approve Tower 4.1
for release until the in-flight index-build recovery, representative paired
workload comparison, complete upgrade fixture coverage and manual screen-reader
verification are either completed or explicitly dispositioned by the owner.

### Operator CLI

After building the backend, use `node dist/cli/indexes.js inventory` for a
read-only view. `node dist/cli/indexes.js inventory --dry-run` prints planned
creates, exact owned prune candidates, conflicts, and retained unadopted
legacy candidates without writing. Review an individual index with:

```text
node dist/cli/indexes.js adopt --collection configuration --name '<exact-name>' --key-json '{"__metadata.Region":1}' --options-json '{}'
```

The first invocation is preview only. After reviewing collection, exact name,
ordered key JSON, relevant options and whether the index is still required,
repeat with `--approve` to record adoption. That invocation does not delete the
index. A later successful Tower reconciliation may prune it only if obsolete
and the live definition still exactly matches the catalog. Keep a database
backup and review the plan before adoption. Never rehearse against an
operational database.

## Remaining release gates and limitations

- Dynamic reconciliation still needs disposable failure injection for a
  process killed during build, restart mid-build, failed build recovery,
  index-count exhaustion, and measured CPU/memory/disk/build duration.
- Paired 4.0.4/4.1 application workload measurements across one/two cores,
  Basic/token authentication, writes, and one/three concurrent large downloads
  remain incomplete. The earlier observed administrative-load `/v1` latency
  remains an open release concern until measured under equivalent conditions.
- The final browser suite did not run in this follow-up because no host
  `MONGO_URL` pointed into the isolated Docker network. Targeted manual
  screen-reader verification also remains pending; prior keyboard/DOM checks
  are not a substitute.
- Mid-stream database failure and 100,000-record reverse-proxy behavior were
  not re-exercised here. The smaller disposable NGINX/Caddy matrix was accepted
  and remains closed for its tested configurations.
- No fresh populated 4.0.4 upgrade was repeated after this reconciler change;
  the previously accepted representative upgrade remains evidence, but the
  larger post-change upgrade gate is still open.

No result in this report is a production guarantee. Tower 4.1 is not approved
for release while the outstanding failure-injection, workload, upgrade and
browser/accessibility gates remain open.
