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
- **Passwords of Tower users** are hashed with Argon2id (64 MiB, 3 passes, 4 lanes, random salt), at most 4 at once; a hash with other parameters is replaced at the next login. A login with an unknown username does the same work, so its time does not tell whether the user exists. Passwords longer than 1024 bytes are refused. Each request with Basic authentication verifies the password again: prefer access tokens for integrations.
- **Access tokens** expire when their time is up, checked against the record of the session as well as the signed expiry; technical tokens do not expire and end when they are revoked.
- **Passwords of configurations and constant variables are never sent in reads.** Responses say only that a value is set, or that it cannot be decrypted, and are not cached (`Cache-Control: no-store`). A value is revealed one at a time, `POST /configurations/:id/reveal` or `POST /constantVariables/:id/reveal`, by a user who can see that version; each request is in the audit log. A save keeps a password by naming a saved version the user can see, and the server copies it, so the browser never needs the value. Values of passwords are not compared between versions.
- **Exported files hold no passwords unless asked.** Export to a file writes each password as omitted. Export with passwords is made by the server from the saved version, after a confirmation, for a user who can reveal those passwords, and is recorded in the audit log with how many passwords it included. An import keeps the saved password of each name, or requires a new value; it never makes Tower accept ciphertext.
- **The server log does not show error objects.** Errors are logged as class, code and message, with credentials removed from the message (the rules of the audit log), and a stack only when unexpected.
- **Keys are rotated offline** with `tower-keys` (`docs/tower-keys.md`), while Tower is stopped: a new master key re-wraps the keyring; a new JWT key retires the old one, which a revocation erases, ending every token it signed; a new data key re-encrypts every stored secret, history included, after which the old one can be erased. A running instance that finds the keyring changed stops.
- Passwords of the latest versions are found by an exact value through keyed fingerprints (HMAC-SHA-256), never by decrypting them during a search; whoever reads the database sees which of them are equal, not their values. History is not indexed.

## References to external secrets

- **What is authorized is what is requested.** A reference of a Vault, AWS or Azure variable is parsed strictly, compared with the allowed prefixes of the credential, and requested from its parsed form. One that can be read in more than one way is refused when saved, and before anything is requested when read, also in versions saved earlier.
- **Without allowed prefixes there is no limit** other than the credential's own permissions: a user who can save a configuration that uses a credential can read through Tower any secret the credential can read. Use separate credentials, with the least permissions, as well as prefixes.
- **After updating from 4.0.0–4.0.2**, look for variables that bypassed the allowed paths of Vault. In the database of Tower, this finds them in saved versions (`constantVariable` has the same fields):

  ```js
  db.configuration.find(
    { variables: { $elemMatch: { type: 'Vault', value: /(^|\/)\.{1,2}(\/|$)|[%\\?#\x00-\x1f]|\/\/|^\/|\/$/ } } },
    { __metadata: 1, version: 1, createdBy: 1, effectiveDate: 1 },
  )
  ```

  Rotate the secrets they point to: the audit log of Vault shows which were read with Tower's token.

## Filters of requests

A condition given by a user never reaches a record they may not see, and never runs code (`backend/src/helpers/filterTranslator.ts`). Three things make it so, each on its own:

- **A contract for each kind of record** lists the fields a filter may name, in conditions, in `order` and in `fields`, and the operators it may use with their values. It is checked at every depth, and anything else is refused with 400. Values of variables and credentials are not in any contract.
- **The restriction is evaluated first.** MongoDB merges and reorders conditions that follow each other, so a stage that does nothing but that MongoDB does not move conditions over (`$limit`) separates the restriction of the server from the conditions of the user. Only equality of fields that identify a record (its bases, version and id) is evaluated together with the restriction, to use the indexes. This holds for any operator, also one accepted by mistake. Counts and pages are made after it.
- **Errors of the database are not answered.** They are a 500 without details, or a fixed message.

New queries with conditions from a request must use `filterTranslator` with a contract, and `prepareAggregateArray` where some records are hidden. Requests that take values of bases only (promotion candidates, constant variables by date) use `checkBaseValues`. The audit log, for administrators only, has its own parser with the same rules (`auditQuery.ts`).

Remaining limitation: **timing**. The content of hidden records has no effect on how long a query takes, as no condition on it is evaluated. Their number can have one: leaving out many records takes longer than leaving out few. With enough measurements, a user could estimate how many hidden configurations there are for a value whose name they already know. This is not prevented. Users who can filter can also make slow queries over the records they do see, as with a costly regular expression, whose length is limited to 1,000 characters; MongoDB limits its backtracking, and no further limit of time is set.

## Browser protections

Every answer has a Content Security Policy, enforced, the same whatever `NODE_ENV` is (`backend/src/helpers/securityHeaders.ts`):

- **The interface** loads and contacts only its own origin: `default-src`, `script-src`, `style-src`, `img-src`, `font-src`, `connect-src` and `form-action` are `'self'`; `worker-src`, `frame-src`, `object-src`, `base-uri` and `frame-ancestors` are `'none'`. There are no exceptions: no inline scripts or styles, no `eval`, no `data:` or `blob:` URLs, no other origins.
- **The API, and configurations served by endpoints**, are data: `default-src 'none'`. One opened in a browser, such as XML, runs and loads nothing. Their content and content type are not affected, and applications ignore the policy.
- **The API explorer** (`/explorer`, off in production unless `ENABLE_SWAGGER` is set) also allows inline styles and `data:` images, which Swagger UI needs; inline scripts are not allowed there either.

`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: same-origin` are sent too. A reverse proxy that adds scripts to pages, or opens Tower in a frame, does not work with this policy. The development server of the interface (port 9000) sends no policy: it is for development only.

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
  and in the legacy `GET /audits`. What cannot be checked is withheld, not
  guessed at: an error description without the structured-summary marker is
  never returned, by either API. The outcome and HTTP status code stay
  visible. There is no reveal action and no API returning a withheld value.
- **No records of Tower 3.x.** Tower 4.0 does not use databases of 3.x (see
  above), so audit records saved before 4.0, which could hold credentials,
  never reach it. Databases and backups of 3.x keep them: protect or delete
  those.
- **Only administrators** can read the audit log.

### Intentional restrictions

These are deliberate, not defects:

- Search, filters, sorting and facets use metadata only (path, entity, user,
  method, outcome, status code, time). Request bodies, query parameters and
  error descriptions cannot be searched, filtered, sorted or listed, as that
  would reveal what they contain.
- The legacy `GET /audits` and `/audits/count` refuse filters and sorting on
  `body`, `query`, `errorDescription` and other fields that are not metadata,
  with 400. This was a breaking change of 4.0; it will not be relaxed.
- Error messages that are not Tower's own fixed texts are not recorded, so
  the audit log does not show why such a request failed. The server log does.
- There is no export of audit records.

### Remaining risks

- **Previously exposed credentials.** Credentials entered or changed through
  Tower before 3.7, and values that appeared in error messages before 4.0,
  may have been readable through the audit API of those versions, and stay in
  their databases and backups. Review them and rotate those that matter.
- **Server logs.** Failed requests are logged by the server with the message
  of their error. Credentials are removed by the rules of the audit log, which
  recognize their usual forms only: a message may still repeat other values
  of the request. Protect the logs like the database.

### Retention

Audit records are kept for `AUDIT_TTL` days. If it is not set, they are kept
indefinitely: Tower deletes nothing by itself, and has no default retention
period. Setting `AUDIT_TTL` makes the database remove records older than that
many days, permanently, including records an investigation may need; it does
not remove them from backups.
