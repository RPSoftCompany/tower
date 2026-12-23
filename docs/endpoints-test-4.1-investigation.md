# Endpoints browser test: GET /v1/qa/TEST answers 404 (4.1)

Status: **fixed** in the test (see Resolution). It was a defect of the test,
not of Tower, and not related to the responsive work.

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

## Resolution

Approved: the test makes itself self-contained, and asks for `/v1/qa/TEST`
as before, with the same assertions. Nothing in the backend changed.

- Before the test, when no configuration is saved at `TEST`, it saves one
  through the API (`POST /configurations`, one variable). One saved already,
  as by `configuration.spec.js`, is used and kept.
- After the test, it removes the configuration it saved, and only that one,
  from the `configuration` and `maxConfiguration` collections of the test
  database (the API removes no configuration; `passwords.spec.js` reaches
  the database the same way). `configuration.spec.js` expects no
  configuration at `TEST`, so it passes also when the endpoints run first.

Verified, each run with its own database:

| Run | Result |
| --- | --- |
| The test alone | passed |
| `endpoints.spec.js` before `configuration.spec.js` (a copy named to sort first) | 14 passed |
| `configuration.spec.js` then `endpoints.spec.js` | 14 passed |
| The complete browser suite, one run | 188 passed, 2 skipped (opt-in profiles) |
| The suite in four parts (`--shard`) | 68, 33, 50 and 37 passed (1 skipped in two parts) |

In the four parts `endpoints.spec.js` ran in the second, without
`configuration.spec.js`.
