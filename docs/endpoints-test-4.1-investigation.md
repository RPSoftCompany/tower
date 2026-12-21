# Endpoints browser test: GET /v1/qa/TEST answers 404 (4.1)

Status: **unresolved**, the fix proposed below waits for approval. It is a
defect of the test, not of Tower, and not related to the responsive work.

## The failure

`ui/test/e2e/endpoints.spec.js`, "adds an endpoint, puts it first and saves
it", saves an endpoint `qa/{Environment}` through the page (which works: the
page says it is saved and the saved endpoint is as expected), then asks the
backend for `GET /v1/qa/TEST` and expects the rendered template. The backend
answers `404 {"statusCode":404,"message":"Not found"}`.

## Reproduced

Each run had its own MongoDB 8 replica set and database, and a build of the
backend and the UI of that commit.

| Commit | Version | The test alone | With `configuration.spec.js` first |
| --- | --- | --- | --- |
| `c013ad3` | 4.0.0, where the test was added | fails, 404 | |
| `69677b2` | 4.0.1 | fails, 404 | |
| `6343d23` | 4.0.2 | fails, 404 | |
| `04388ae` | 4.0.3, filter security fix | fails, 404 | |
| `f757ad0` | `master` | fails, 404 (`endpoints.spec.js` 7 of 8) | |
| `f1d9c09` | this branch | fails, 404 (`endpoints.spec.js` 7 of 8) | passes (14 of 14) |

It is not a regression: it fails the same way on every version since the
test was written.

## Cause

`GET /v1/...` renders the latest saved configuration at the path the URL
names. The browser tests' global setup (`ui/test/e2e/globalSetup.js`) creates
the values `PROD` and `TEST` of Environment, but saves a configuration only
for `PROD`. For `/v1/qa/TEST` the endpoint matches, `TEST` exists, and there is
no configuration to render: 404 is the correct answer
(`V1Service.matchFirstConfiguration`).

The test passes only when `configuration.spec.js` has run before it in the
same database: that file saves a configuration at `/configuration/TEST`. With
one worker and the files in their alphabetical order, it does; when the suite
is split into parts (`--shard`), or the file is run alone, the two can be in
different databases, and the test fails.

The M5 report (`performance-4.1-release-readiness-followup.md`, "M5
verification") already names "a split that separated one endpoint test from
data another file creates" and lists it as resolved: what changed then was
the way the suite was run, not the test, which still depends on another file.

## Proposed resolution (not implemented)

Make the test self-contained, without weakening what it checks: ask for
`GET /v1/qa/PROD`, the configuration the global setup saves, instead of
`TEST`. The endpoint `qa/{Environment}` is the only one that matches
`/v1/qa/PROD` (the saved `{Environment}` endpoint matches one segment only),
and the template `qa-template` names no variable, so the expected answer is
unchanged. Alternatively, the test may save a configuration for `TEST` through
the API before it asks.

No change to the backend is needed. The test is not removed, skipped or
relaxed in the meantime: it keeps failing whenever the suite is split, and
each report of a split run names it.
