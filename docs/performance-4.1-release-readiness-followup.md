# Tower 4.1 release-readiness follow-up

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

Not verified in this follow-up: injected index-build failure/restart recovery,
index-count exhaustion, resource measurements during large builds, a new
populated 4.0.4 upgrade after the reconciler change, paired 4.0.4/4.1 workload
measurements, and the complete browser suite. The browser test command was
attempted on the host but stopped at its prerequisite check because `MONGO_URL`
was not configured; no browser test cases ran. The earlier Phase 8 proxy matrix
was accepted by the user and is not reopened here.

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
