# Security

Only the latest version of Tower receives security fixes.

## Reporting a vulnerability

Please do not create a public issue. Use
[a private report](https://github.com/RPSoftCompany/tower/security/advisories/new)
instead and describe how to reproduce the problem and which version it affects.

## Keys and stored secrets

Design: [docs/cryptography-4.0.md](docs/cryptography-4.0.md).

- **One external key.** `TOWER_MASTER_KEY` (32 random bytes, `openssl rand -base64 32`) only wraps the keyring stored in the database. Separate random keys encrypt secrets, sign access tokens and will index passwords for search; none is derived from the master key. There is no default key and no way to set one over HTTP.
- **Tower does not start** when the master key is missing, invalid or not the database's, when the keyring is incomplete, or on a database of Tower 3.x. It never creates keys for a database that holds data.
- **Stored secrets** (passwords of configurations and constant variables, connection credentials, Vault tokens, sensitive Hook headers) are encrypted with AES-256-GCM and bound to their record, field and purpose: a value copied to another record cannot be decrypted. Credentials of LDAP, Vault, SCP and Kubernetes connections, Vault tokens and Hook headers are also bound to the server they are sent to, and must be entered again when it changes. Lengths are hidden up to 32 bytes.
- **A value that cannot be decrypted** is never treated as empty: it is not served, delivered or sent to a Hook, and a save cannot replace it with an empty value.
- **Keep the master key with the backups** of the database: without it, or without the keyring of the backup, encrypted data cannot be recovered. A copy of the database alone reveals no secret, but someone who can write to the database can change users and roles, so treat write access to it as full access to Tower.
- Not yet done (phases D–F of the design): saves still return encrypted values, and configuration reads return passwords; reveal on demand, keep/replace/remove operations, the offline `tower-keys` tool and rotation follow.

## Audit log

### Confirmed protections

- **Request parts are sanitized before saving.** Values of credential fields
  (passwords, secrets, tokens, keys, sessions...), values of `password`
  variables and credentials in paths are replaced with `[REDACTED]`. Each
  record says which parts were changed (`redaction`).
- **Errors are saved as a summary, never as free text.** From 4.0, an error is
  recorded as its class (such as `BadRequestException`), its code (such as
  `11000` or `ECONNREFUSED`) and its message only when that message is one of
  Tower's own fixed texts, which hold no request data. Any other message, such
  as one repeating a value sent in the request, is not saved; the record says
  a message was left out. A test checks that every fixed message in the code is
  on the permitted list.
- **Everything is sanitized again when read**, in `GET /audits/events/:id`
  and in the legacy `GET /audits`, also for records saved before 4.0. What
  cannot be checked is withheld, not guessed at.
- **Free-text error descriptions are withheld.** Error descriptions saved
  before 4.0 (without the structured-summary marker) are never returned, by
  either API: the inspector says "Error details withheld. This historical error
  description may contain sensitive information and cannot be safely
  displayed." The outcome and HTTP status code stay visible. There is no
  reveal action and no API returning the withheld value.
- **Only administrators** can read the audit log.

### Intentional restrictions

These are deliberate, not defects:

- Search, filters, sorting and facets use metadata only (path, entity, user,
  method, outcome, status code, time). Request bodies, query parameters and
  error descriptions cannot be searched, filtered, sorted or listed, as that
  would reveal what they contain. Paths of records saved before 3.7 that may
  hold credentials are left out of searches.
- The legacy `GET /audits` and `/audits/count` refuse filters and sorting on
  `body`, `query`, `errorDescription` and other fields that are not metadata,
  with 400. This was a breaking change of 4.0; it will not be relaxed.
- Error messages that are not Tower's own fixed texts are not recorded, so
  the audit log does not show why such a request failed. The server log does.
- There is no export of audit records.

### Historical data: remediation awaiting approval

Before 3.7, the audit log saved requests as they came: request bodies and
query parameters may contain plaintext passwords, tokens, connection
credentials and values of password variables. Before 4.0, error descriptions
were saved as free text and may repeat such values.

The records in the database are unchanged: they are protected when read, as
described above, but not rewritten. A migration that would remove sensitive
information from them, keeping each event, its time, user, outcome and status
code, has been proposed and is not part of this release. Until it is approved
and run, the values remain in the `audit` collection.

### Remaining risks

- **Backups.** Every backup of the database made while such records existed
  may contain these credentials. A migration, or `AUDIT_TTL`, changes the
  database, never its backups. Protect, or expire, backups accordingly.
- **Previously exposed credentials.** Credentials entered or changed through
  Tower before 3.7, and values that appeared in error messages before 4.0,
  may have been readable through the audit API of those versions. Review them
  and rotate those that matter.
- **Server logs.** Failed requests are logged by the server with their full
  error, which may repeat request values. Protect the logs like the database.

### Retention

Audit records are kept for `AUDIT_TTL` days. If it is not set, they are kept
indefinitely: Tower deletes nothing by itself, and has no default retention
period. Setting `AUDIT_TTL` makes the database remove records older than that
many days, permanently, including records an investigation may need; it does
not remove them from backups.
