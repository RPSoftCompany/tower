# Tower 4.0 cryptographic architecture — Phase A specification

Status: **approved**, with decisions D-1 to D-11 as in section 14.
Phases B to F are implemented, and Phase G verified them against this
specification; section 16 says what each covers. **[Open D-n]** marks where a decision was
taken.

Scope: key management, encrypted data, authentication keys, the password
search key, startup, offline administration, and the threat model. The phases
that implement it are B–G of the approved plan.

## 1. Principles

1. **One external secret.** `TOWER_MASTER_KEY` (32 random bytes) is the only
   key given to Tower. It wraps the keyring and is used for nothing else.
2. **Independent purpose keys.** Data encryption, JWT signing and password
   search each have their own random key, stored wrapped in the database.
3. **Fail closed.** Missing, invalid or mismatching key material stops Tower.
   No default key, no generated replacement, no degraded mode that issues
   tokens or reads secrets.
4. **Strict formats.** One encrypted-value format (`tv3`). Anything else is
   rejected, never guessed at. Decryption succeeds or throws a typed error.
5. **Bound ciphertext.** Every encrypted value is authenticated together with
   what it is and where it belongs (AAD).
6. **Plaintext in, never ciphertext in.** Clients send plaintext or explicit
   keep/remove operations. Ciphertext is only reused by trusted server code.
7. **Standard primitives only**, from Node's `crypto`: AES-256-GCM,
   HKDF-SHA-256, HMAC-SHA-256, Argon2id, `randomBytes`. No custom algorithms.

## 2. Key hierarchy

```
TOWER_MASTER_KEY (MK, 32 bytes, environment, never stored)
 ├─ HKDF(MK, salt="tower/4", info="tower/master-key/wrap/v1")   → KEK   (AES-256-GCM, wraps keyring keys)
 └─ HKDF(MK, salt="tower/4", info="tower/master-key/check/v1")  → KCK   (HMAC-SHA-256, verifies MK)

keyring (database, each key wrapped by KEK)
 ├─ data-encryption   32 random bytes  AES-256-GCM    encrypts every stored secret
 ├─ jwt-signing       32 random bytes  HMAC-SHA-256   signs access tokens (HS256)
 └─ password-search   32 random bytes  HMAC-SHA-256   fingerprints of current passwords
     └─ HKDF(searchKey, salt="", info="tower/password-compare/v1") → comparison tags (7.5)
```

- The master key never encrypts data, signs tokens or computes fingerprints.
- **Master-key identity** `mkId` = `"mk_" + base64url(HMAC(KCK, "tower master key id")[0..12])`.
  **Master-key check** `mkCheck` = `HMAC(KCK, "tower master key check v1")`
  (32 bytes). Both are stored; neither reveals the key.
- Purpose keys are independent: rotating one never changes another (Phase E).

### 2.1 `TOWER_MASTER_KEY` validation

- Strict standard Base64: `^[A-Za-z0-9+/]{43}=$`, decoded length exactly 32,
  and re-encoding the bytes gives the same text (no non-canonical encodings).
- Read once at startup into a `Buffer`, then deleted from `process.env`
  (D-1). A `.env` file is loaded with `process.loadEnvFile` before anything
  else, which keeps no copy of it; no configuration object (such as the
  `ConfigModule` of NestJS) holds environment values.
- Never logged, never included in errors, never returned by an API.
- Generation documented as `openssl rand -base64 32`.
- `SECRET` is no longer read. If it is set, Tower logs a warning that it is
  ignored (not its value).

## 3. Keyring

### 3.1 Collections

`keyringState` — exactly one document:

```js
{
  _id: 'keyring',
  format: 1,
  mkId: 'mk_…',                 // identity of the master key that wraps the keyring
  mkCheck: BinData,             // section 2
  createdAt: Date,
  maintenance: null | {         // set by the offline CLI (section 9)
    operation: 'rotate-master-key' | 'rotate-data-key' | 'rotate-jwt-key'
             | 'rotate-search-key' | 'rebuild-password-index',
    operationId: 'op_…', startedAt: Date, checkpoint: Object
  }
}
```

`keyring` — one document per purpose key:

```js
{
  _id: 'k_<22 chars base64url of 16 random bytes>',   // stable key identity
  purpose: 'data-encryption' | 'jwt-signing' | 'password-search',
  algorithm: 'AES-256-GCM' | 'HS256' | 'HMAC-SHA-256',
  format: 1,
  status: 'pending' | 'active' | 'retired' | 'destroyed',
  wrapped: 'tv3.<mkId>.<base64url(nonce‖ciphertext‖tag)>',
  createdAt: Date, activatedAt: Date?, retiredAt: Date?,
  rotatedFrom: 'k_…'?,        // the key it replaces
  usage: { encryptions: Long } // data-encryption only (section 4.4)
}
```

Indexes: unique `{ purpose: 1 }` partial on `status: 'active'` (at most one
active key per purpose, enforced by the database).

### 3.2 Wrapping

`wrapped` is the 32-byte key encrypted with AES-256-GCM under the KEK, AAD
(section 5) = `["tower/aad/v1", "keyring-key", keyId, purpose, algorithm, format, mkId]`.
A key document whose identity, purpose, algorithm or format was edited fails
to unwrap. `status` and dates are lifecycle data and are not authenticated:
an attacker with database write access could change them (section 12).

## 4. Encrypted-value format `tv3`

```
tv3.<keyId>.<payload>
keyId   = k_[A-Za-z0-9_-]{22}          (or mk_… for keyring wrapping)
payload = base64url, no padding, of nonce(12) ‖ ciphertext ‖ tag(16)
```

- Parsing is strict: exactly three dot-separated parts, known version, valid
  key id, canonical base64url, payload at least 28 bytes. Anything else is
  `MalformedCiphertext`.
- `v2:…`, CBC values and any other text are not accepted (section 8).
- Decryption errors are typed: `MalformedCiphertext`, `UnknownKey`,
  `AuthenticationFailed`. None returns a value. Errors carry the record
  context (collection, id, field, variable name) but never the ciphertext.

### 4.1 Plaintext encoding

- Values are stored as UTF-8 bytes of the string exactly as received: no
  trimming, case change or Unicode normalization.
- Strings with unpaired UTF-16 surrogates cannot be encoded faithfully and are
  refused with 400 on save (and on password search). **[Open D-2]**
- Non-string password values are refused (today they are stringified).
- **Length hiding [Open D-3]:** GCM ciphertext length equals plaintext length,
  so a database reader learns each password's length. Proposal: plaintext =
  `u32 length ‖ bytes ‖ zero padding` to the next multiple of 32 bytes.
- Empty passwords are encrypted like any value (no special `''` storage).

### 4.2 Nonces and limits

- 12-byte nonce from `crypto.randomBytes` for every encryption; 16-byte tag.
- With random nonces the collision bound limits one key to 2³² encryptions
  (NIST SP 800-38D). **Proposal [Open D-4]:** each instance counts its
  encryptions per key and adds them to `keyring.usage.encryptions` at most
  every 30 s and at shutdown; at 2³⁰ Tower logs a warning to rotate the data
  key; at 2³¹ it refuses to encrypt with that key (writes fail with a clear
  error) until the key is rotated.

## 5. Additional authenticated data (AAD)

### 5.1 Canonical encoding

AAD is the UTF-8 encoding of `JSON.stringify` of an **array** whose first
element is `"tower/aad/v1"`, followed by strings, integers and nested arrays
only (no objects, no floats). With arrays and JSON string escaping the
encoding is unambiguous: no delimiter can be forged by a value. Maps are
written as arrays of `[key, value]` pairs sorted by key in code-point order.

### 5.2 Contexts

| Data | AAD after `"tower/aad/v1"` |
|---|---|
| Configuration password variable | `"configuration-variable"`, `context`, `variableName` |
| Constant password variable | `"constant-variable"`, `context`, `variableName` |
| Connection credential | `"connection-credential"`, `connectionId`, `system`, `field`, `target` |
| Vault token entry | `"vault-token"`, `connectionId`, `entryBase`, `entryName`, `target` |
| Sensitive Hook header | `"hook-header"`, `hookId`, `hookObjectId`, `headerNameLowercase`, `urlOrigin` |
| Keyring key | section 3.2 |

- `context` = the record's own stored combination: `__metadata` as sorted
  `[base, value]` pairs. Empty value is stored and authenticated as
  `__NONE__`; a base without a value is absent, so depth is part of the
  context. Configuration and constant contexts differ by the purpose label
  even when their pairs are equal.
- The combination is taken from the stored document, not from the current
  base definitions, so renaming a base or model (which today does not change
  stored documents) never makes values unreadable.
- **Targets** as implemented: LDAP URL origin and bind DN; Vault and
  Kubernetes URL origin; SCP host, port and user name. AWS and Azure
  credentials are bound to the connection only: they go only to the fixed
  endpoints of the providers (AWS signs requests without sending the
  secret; Azure sends it to its login authority, which Tower does not let
  a connection change), so binding them to the key or client id would only
  prevent keeping the saved secret when these change.
- **Binding to a target [Open D-5]:** connection credentials include the
  connection's target (`host:port` for SCP, URL origin for Vault, LDAP,
  Kubernetes, the account/tenant for AWS and Azure). Changing the target makes
  the old credential unreadable, so it must be entered again. This closes a
  remaining disclosure path: an administrator redirecting a connection to
  their own server with the stored credential. Hook headers already require
  re-entry when the URL origin changes; the AAD makes it cryptographic.

### 5.3 Consequences

- Copying an unchanged password to the next version, restoring an older
  version of the same configuration, and rebuilding `maxConfiguration` /
  `maxConstantVariable` from history copy ciphertext as it is: same context,
  same AAD.
- Renaming a variable, promoting to another configuration, or importing into
  another context decrypts and re-encrypts on the server, after authorization
  (Phase D).
- **Limitation (accepted):** AAD does not distinguish versions. A database
  writer can replace a password with an older value of the same variable in
  the same context.

## 6. Startup and initialization

Order, before any controller accepts requests:

1. **Master key.** Validate (2.1). Missing or invalid: log a fixed error and
   exit with a non-zero code. **[Open D-6]** exit vs. a locked mode that
   answers 503: exiting is proposed, so nothing can be issued with bad keys.
2. **Database state.**
   - `keyringState` present → step 4.
   - Absent and the database is **empty** (none of `configuration`,
     `constantVariable`, `connection`, `hook`, `member`, `v1` holds a
     document) → step 3.
   - Absent and not empty → **incompatible database** (section 8): exit.
3. **First initialization** (one transaction):
   insert `keyringState` (`_id: 'keyring'`) and one active key per purpose,
   generated with `randomBytes(32)`. Concurrent instances: the unique `_id`
   lets exactly one transaction commit; the others get a duplicate-key error,
   discard their keys (never written), and continue at step 4 with the
   committed keyring. The first admin account is created only after this.
4. **Verification.** `format` supported; `mkCheck` equals the check computed
   from the master key (otherwise "TOWER_MASTER_KEY does not match this
   database"); every non-destroyed key unwraps; exactly one active key per
   purpose; `maintenance` is null (otherwise "an offline key operation is
   incomplete: run `tower-keys status`"). Any failure: exit. Tower never
   creates keys for a database that has a keyring or other data.
5. **Instance heartbeat.** Register in `instance` (section 9.2).
6. Start modules (deliveries, hooks, max-collection rebuild, HTTP).

Keys live only in memory as `KeyObject`s held by a `KeyringService`; no module
reads environment variables for key material. `POST /configurations/initialize`,
`GET /configurations/initializationAllowed` and the UI initialization page are
removed; `GET /configurations/initialized` remains only as a health signal.

## 7. Uses of the keys

### 7.1 Data encryption

`CryptoService.encrypt(purposeContext, plaintext)` / `decrypt(context, value)`.
Encryption always uses the active data key; decryption accepts any
non-destroyed data key by `keyId` (retired keys stay readable until a rotation
re-encrypts everything, section 9).

### 7.2 JWT signing

- HS256 with the active `jwt-signing` key; header `kid` = key id.
- Verification: `algorithms: ['HS256']`, key chosen only by `kid` among
  non-destroyed JWT keys; unknown `kid` → invalid. Claims checked: `iss`,
  `exp` (except technical tokens), and the token id against `AccessToken`,
  with a corrected expiry query (Phase C).
- **Rotation and technical tokens [Open D-7]:** technical tokens never expire
  and are held by integrations. Proposal: routine JWT rotation keeps the old
  key `retired` (still verifies) until `tower-keys revoke-jwt-key`, which
  marks it destroyed and so invalidates every token it signed.

### 7.3 Password search

`fingerprint = HMAC-SHA-256(searchKey, utf8(password))`, stored with the search
key id in `passwordIndex` (Phase F). Rotating the master key does not change
it. Index entries with another key id make password search fail with
"unavailable" until `tower-keys rebuild-password-index`.

- One entry per password of a latest version (`maxConfiguration`,
  `maxConstantVariable`): `{ source, record, name, keyId, fingerprint }`,
  `record` being the `_id` of the latest-version document. History is never
  indexed, so an older value is not found.
- A save replaces the entries of its latest version in the same transaction.
  Fingerprints are computed by decrypting the value as stored, which covers
  kept and copied passwords; a value that cannot be decrypted has no entry.
- Only an exact search uses the index: a regular expression cannot match a
  fingerprint, and does not look at passwords.
- The search has its own request, `POST /configurations/findPassword`, so
  the password is never in a URL (browser history, proxy and server logs);
  the audit log records it as `{ search: 'password', scope }`. A search in
  values (`GET /configurations/findVariable?target=value`) leaves passwords
  out. The page clears the field when the search is sent and keeps the
  password nowhere else.
- At startup, before requests are accepted, Tower builds the index when the
  latest versions were rebuilt or when it is empty while there are
  passwords. It is derived data, rebuilt from the database; not a migration.

### 7.4 Tower user passwords

Argon2id from Node's built-in `crypto.argon2` (present in Node 26, which
Tower requires; no native dependency). Not related to the keyring.

- Parameters: 64 MiB, 3 passes, 4 lanes, 16-byte random salt, 32-byte hash
  (the second recommended option of RFC 9106), stored as a PHC string
  `$argon2id$v=19$m=65536,t=3,p=4$<salt>$<hash>`. A stored hash is verified
  with its own parameters, accepted only within limits (memory 8 to 256 MiB,
  1 to 10 passes, 1 to 16 lanes), and replaced at the next successful login
  when they differ from the current ones.
- At most 4 hashes run at once in an instance; others wait.
- Passwords are at most 1024 bytes of valid UTF-8 text (no unpaired
  surrogates), at login and when set; `ADMIN_PASSWORD` too.

### 7.5 Comparing passwords between versions (D-12)

`valueTag = "ct1." + base64url(HMAC-SHA-256(tagKey, utf8(password))[0..16])`,
`tagKey` derived from the active search key with its own label (section 2).

- Every read of configurations and constant variables gives each password
  its tag instead of its value: History, Archive and the save-conflict
  notice say that a password changed, or that it is the same, without
  showing it. A value typed and not saved yet differs from every saved one.
- Computed when the response is built, from the value as stored, and never
  stored: backups hold no tags. A password that cannot be decrypted has
  none.
- Equal values have equal tags, in any configuration. This tells a reader
  nothing more than reveal would, since anyone who can read a version can
  reveal its passwords. The tag key is not the fingerprint key, so a tag
  cannot be matched against the password index.
- Tags change when the search key is rotated, which happens only while
  Tower is stopped; a page loaded before compares again after a reload.
- A password is hashed whenever the field changes (Mongoose `isModified`),
  never according to what the value looks like. Setting the same password
  again keeps the hash and the sessions.
- A login for an unknown username, an SSO member, or a stored value that is
  not a valid hash does the work of one verification and fails.
- Basic authentication verifies the password on every request; there is no
  cache of verified credentials.

## 8. Incompatible databases (Tower 3.x)

- 4.0 has no runtime support for `v2:` or CBC values and does not convert,
  rewrite or delete 3.x data.
- A database without `keyringState` that holds data is refused at startup
  with: "This database was created by Tower 3.x. Tower 4.0 cannot use it
  directly. See the upgrade guide." Tower exits; nothing is written.
- A 4.0 database in which a value is not valid `tv3` (for example copied in
  by hand) fails only where that value is used (section 10).
- **Consequence (D-8, decided):** there is no conversion utility. 3.x users
  start 4.0 on a new database and enter their data again. Tower 4.0 has no
  migrations of 3.x data (Hooks, matching rules of definitions) either.

## 9. Offline administration CLI (`tower-keys`)

A separate entry point of the backend image (`node dist/cli/keys.js`).

### 9.1 Secret input

- The current master key is read from `TOWER_MASTER_KEY` (as the server does).
- A new master key is read from a file (`--new-master-key-file`, permissions
  checked: not readable by group or others) or from a hidden prompt on a TTY.
  Never from arguments. Values are never printed.

### 9.2 Excluding running instances

- Each instance upserts `instance { _id, startedAt, heartbeatAt }` every 15 s
  and deletes it on shutdown. It records itself **before** it verifies the
  keyring (section 6, step 4), and remembers `keyringState.revision`.
- The CLI refuses to start if any heartbeat is younger than 60 s
  (`--assume-stopped` after manual confirmation of stale entries).
- It then sets `keyringState.maintenance` atomically (only if null), and
  increments `revision`, and **then checks the heartbeats again**, backing
  out if one is fresh. A starting instance either sees the maintenance and
  exits, or is seen by the CLI.
- A running instance whose heartbeat finds `maintenance` set or `revision`
  changed exits: its keys may no longer be those of the keyring (D-6). This
  catches `--assume-stopped` used while an instance still runs, also after
  an operation as short as a JWT rotation.

### 9.3 Operations

| Command | What it does | Data rewritten |
|---|---|---|
| `status` | Key ids, purposes, statuses, usage; maintenance state; instance heartbeats | — |
| `verify` | Unwraps every key; decrypts a sample (or `--all`) of each encrypted collection; checks index key ids | — |
| `rotate-master-key` | Unwraps each key with the old KEK, re-wraps with the new one, verifies, then switches `mkId`/`mkCheck` in one transaction | keyring only |
| `rotate-data-key` | Creates a `pending` data key; re-encrypts every value (history included) in batches; verifies; activates the new key and retires the old | all encrypted values |
| `rotate-jwt-key` | New active JWT key; old one retired (still verifies) | keyring only |
| `revoke-jwt-key <id>` | Marks a retired JWT key destroyed: its tokens stop working | keyring only |
| `rotate-search-key` | New search key; rebuilds `passwordIndex` from current values; activates | `passwordIndex` |
| `rebuild-password-index` | Recomputes `passwordIndex` from current values only (never history) | `passwordIndex` |
| `destroy-key <id>` | For retired data keys no value uses any more, and retired search keys no index entry uses (checked first) | keyring only |

Properties of every rewriting command:

- **Idempotent:** a value already under the target key id is skipped.
- **Resumable:** progress (`_id` of the last batch per collection) is saved in
  `maintenance.checkpoint` after each batch; running the same command again
  continues.
- **Atomic activation:** the new key becomes active, and maintenance is
  cleared, in one transaction after a full verification pass.
- **Abort:** `tower-keys abort` is possible only before activation; values
  already re-encrypted stay readable because the old key is still present.
- **Reports** counts only: documents read, values re-encrypted, skipped,
  failed (with record ids, never values).

### 9.4 Routine rotation versus compromise

- Routine master-key rotation re-wraps the same purpose keys: no data changes,
  no token invalidation, no index rebuild.
- After a suspected compromise of the master key or the database plus master
  key, re-wrapping is **not** enough: rotate the data key (re-encrypt),
  rotate and revoke the JWT key (sign everyone out, reissue technical tokens),
  rotate the search key, and rotate the real credentials stored in Tower
  (configuration passwords, connection credentials, Hook headers), since the
  attacker may have the plaintext.

## 10. Failure behaviour

| Situation | Result |
|---|---|
| Value unreadable in a configuration read | Variable returned with `valueState: 'unreadable'`; the page shows it, reveal answers 409 "cannot be decrypted" |
| Saving a configuration with an unreadable kept password | Refused (400, "cannot be decrypted: enter a new value") unless the request replaces or removes that variable explicitly: the request has to change, not be retried |
| `/v1` request whose configuration has an unreadable secret | 500 with a fixed message; nothing partial is served |
| Delivery with an unreadable secret | Outcome `refused`, error "a secret could not be decrypted" |
| Hook with an unreadable sensitive header | Not called; logged with Hook and header name |
| Connection credential unreadable | Read with `<field>State: 'unreadable'` (`tokenState` for a Vault token); the connection is unusable and the settings page asks to enter it again |
| Password index entry with another search key | Password search "unavailable" |

Logs and audit records identify the record (collection, id, field or
variable name) and the error type, never ciphertext or plaintext.

## 11. Backups and recovery

- The keyring lives in the database, so every database backup contains it.
  Restoring needs the master key that wrapped the keyring **at the time of
  the backup**: keep retired master keys as long as backups made under them
  are kept.
- Losing the master key, or restoring a database without its keyring, makes
  all encrypted data unrecoverable. There is no escrow in Tower.
- Recovery of valid 4.0 data: restore the database, start with the matching
  master key. Tower builds a missing `passwordIndex` at startup; if its
  entries have another search key, run `rebuild-password-index`. This is not
  a legacy migration.

## 12. Threat model

### 12.1 Assets

Configuration and constant passwords (current and historical), connection
credentials, sensitive Hook headers, the purpose keys, the master key, user
password hashes, access tokens, password fingerprints, audit records.

### 12.2 Attackers and outcomes

| Attacker | Can | Cannot (with this design) | Residual risk |
|---|---|---|---|
| Unauthenticated network | Call public endpoints | Obtain tokens without credentials; forge JWTs; initialize keys over HTTP | Login guessing (rate limited, Argon2id) |
| User with `configuration.view` | Reveal passwords of contexts they may view (by design) | Receive passwords without asking; see hidden models' values; obtain ciphertext | Revealed values in their browser while shown |
| User with `configuration.modify` | Save, keep, replace passwords | Submit ciphertext; copy secrets from contexts they cannot view | — |
| Administrator | Reveal any configuration password (admin bypasses model roles, as today) | Read connection credentials or Hook headers; redirect them to another server (AAD target binding) | Can change an integration's behaviour |
| Reader of a database backup, no master key | Read metadata, names, paths, audit records, Argon2id hashes, which passwords share a fingerprint | Decrypt anything; verify password guesses against fingerprints | Equality leakage; password lengths unless padded (D-3); offline guessing of user passwords (costly) |
| Database writer, no master key | Change any document | Forge or move ciphertext between contexts or fields; forge tokens | Replace a password with an older version of itself; break availability; **change authorization data** (users, groups, roles) and so obtain admin access, then reveal secrets through the API. Database write access must be treated as full compromise. |
| Master key + database | Decrypt everything | — | Total; section 9.4 procedure |
| Log or monitoring reader | Read logs | Find keys, ciphertext or values (structured, sanitized errors, Phase D) | Metadata in logs |
| Integration endpoint (Hook, delivery target, `/v1` client) | Receive plaintext it is configured to receive (by design) | Receive values outside its policy | Trust placed in configured endpoints |
| Host or process compromise | Read keys from memory | — | Out of scope |

### 12.3 Explicitly out of scope

Hardware security modules and external KMS (prepared for: the KEK can later be
unwrapped by a KMS without changing the keyring format), online rotation,
memory protection, side channels on the host.

## 13. Operational consequences

- New required variable `TOWER_MASTER_KEY`; `SECRET` and
  `ALLOW_HTTP_INITIALIZATION` are gone; the initialization page is removed.
- Tower 3.x databases are refused (D-8).
- All instances must share the same master key; an instance with another key
  exits at startup.
- Offline operations need all instances stopped; the data-key rotation time
  grows with the number of stored versions.
- Backups must be kept together with the master key that applies to them.
- Argon2id needs 64 MiB per concurrent verification; with a concurrency limit
  of 4 that is 256 MiB at peak (container memory limits).
- JWT key rotation can sign users out; revoking a JWT key invalidates
  technical tokens of integrations.

## 14. Decisions

Approved as proposed.

| # | Decision | Proposal |
|---|---|---|
| D-1 | Remove `TOWER_MASTER_KEY` from `process.env` after reading | Yes (reduces exposure to code that dumps the environment) |
| D-2 | Strings with unpaired surrogates | Refuse with 400 on save and on password search |
| D-3 | Hide password length | Pad plaintext to multiples of 32 bytes inside `tv3` |
| D-4 | Per-key encryption limits | Batched usage counter; warn at 2³⁰, refuse at 2³¹ |
| D-5 | Bind connection credentials and Hook headers to their target | Yes; re-entry required when the target changes |
| D-6 | Fail-closed behaviour | Exit the process (no locked 503 mode) |
| D-7 | JWT rotation and technical tokens | Retired JWT keys verify until explicitly revoked |
| D-8 | Path for 3.x users | Decided: release 4.0 without conversion; 3.x users start with a new database |
| D-9 | Definition of an "empty" database for first initialization | None of `configuration`, `constantVariable`, `connection`, `hook`, `member`, `v1` holds a document |
| D-10 | CLI distribution | Same image, `node dist/cli/keys.js`, documented in the deployment guide |
| D-11 | 3.x security patch | Decided: none. 4.0 fixes these issues (section 15) |
| D-12 | Comparing passwords between versions | Decided: values are never shown in a comparison; reads carry comparison tags, so a comparison says whether a password changed (section 7.5) |
| D-13 | Delivery of Phase D | Decided: three commits: reads, reveal and saves; export and import; Find variable, logs and documentation |

## 15. Tower 3.x security patch (not made)

Decided: no separate patch for 3.x; work continues on 4.0, which fixes each
issue (Phase B: decryption failures, ciphertext injection, `"null"` key,
initialization key in URLs, OIDC example; Phase C: token expiry; Phase D:
ciphertext in save responses, `no-store`). The fixes a 3.x patch would have
had, for reference:

| Issue | 3.x fix |
|---|---|
| Decryption failure becomes `''` | Throw; serve and deliver nothing for that value; refuse saves that would overwrite it |
| Ciphertext accepted by `encryptIfPlain` (oracle) | Always encrypt submitted values; keep only via explicit "unchanged" |
| Ciphertext in save responses | Return the decrypted or masked representation |
| `SECRET` becomes `"null"` | Keep invalid state in a service flag; refuse login while uninitialized |
| Token expiry query | Correct the `$expr` |
| `OIDC_SECRET` example | Remove from `.env_template` |
| Secrets without `no-store` | Add the header to configuration, constant and `/v1` responses |
| Initialization key in the URL | Accept it in the body |

Not portable to 3.x: envelope encryption, AAD, the reveal model, Argon2id.

## 16. Implementation status

### Phase B: cryptographic foundation (implemented)

- `backend/src/crypto/`: master key (`masterKey.ts`), AAD (`aad.ts`), the tv3
  format (`envelope.ts`), keys in memory with the encryption limit
  (`keys.ts`, `key-usage.service.ts`), the keyring and startup (`keyring.ts`,
  `startup.ts`), and the secrets of each context (`secrets.ts`).
- Startup as in section 6, before Nest starts; the replica-set check is part
  of it. The master key is removed from `process.env` once read.
- Every secret is written as tv3 with its AAD: configuration and constant
  passwords (also in the latest-version collections, copied from the saved
  version), connection credentials, Vault tokens and sensitive Hook headers.
  Nothing guesses whether a value is encrypted: `encryptIfPlain`,
  `decryptIfEncrypted`, CBC, `v2:` and the encryption check are removed.
- Connection credentials are encrypted when a request sets them and
  decrypted only where they are used; documents hold the stored form. A
  change of target without the credential is refused (D-5), and a test uses
  a saved credential only for the target it was saved for.
- Reads that pass passwords on decrypt them explicitly: the delivery queue
  decrypts what it reads from the collections, and Hooks of constant
  variables get a decrypted copy. Queries that read variables also read
  `__metadata`.
- Access tokens: HS256 with the active JWT key, `kid` in the header; only
  HS256 and keys of the keyring are accepted. Tokens of 3.x are refused.
- `POST /configurations/initialize`, `GET /configurations/initializationAllowed`,
  `ALLOW_HTTP_INITIALIZATION`, `SECRET` and the key form of the UI are
  removed. `GET /configurations/initialized` is a health signal.
- A password that cannot be decrypted is returned with `value: null` and
  `valueState: 'unreadable'`; `/v1`, deliveries and Hooks refuse to use it,
  and a save that would store it again is refused.

### Phase C: authentication (implemented)

- Argon2id as in section 7.4 (`backend/src/crypto/passwords.ts`); bcrypt and
  the hashing of plain-text passwords of 3.x at startup are removed.
- The expiry of access tokens is checked against their record: the query
  compared the text `'expirationDate'` with the date, which was always true,
  so a record never expired a session (the signed `exp` of the JWT still
  did). Technical tokens (`ttl` -1) do not expire.

### Phase D, part 1: reads, reveal and saves (implemented)

- `crypto/passwordVariables.ts`, `crypto/password-values.interceptor.ts`:
  every response of the configuration and constant-variable controllers is
  `no-store` and shows each password variable (an object with a name and the
  type password, wherever it is) as `valueConfigured`, with `valueState:
  'unreadable'` when it cannot be decrypted, otherwise with its `valueTag`
  (section 7.5). Only handlers marked
  `ShowsPasswords` (reveal) return values.
- `POST /configurations/:id/reveal`, `POST /constantVariables/:id/reveal`:
  one value of a version the user can see (the same filtering as reads); 404
  for a version they cannot see, 409 when it cannot be decrypted.
- Saves: a password has `value` (new) or `source: { id, name }` (a saved
  version the user can see, of the same kind), never both. The server
  resolves sources before rules and `before*` hooks, and encrypts the value
  again for the new record. Keep, restore, promote and rename are sources.
- UI: the `towerAxios` response handler adds each password's source; rows
  reveal on request, replace, and keep; a password that cannot be decrypted
  must be replaced or removed before saving. Archive, history and conflicts
  compare passwords by their tags and mask their values (D-12).

### Phase D, part 2: export and import (implemented)

See `docs/import-export-4.0.md`.

### Phase D, part 3: Find variable, logs (implemented)

- `ConfigurationsService.findVariable`: a search in values leaves out
  passwords; a search in names finds them, redacted like every read. Phase F
  adds an exact search of their values through the password index.
- `helpers/errorForLog.ts`: every error the server logs is its class, code
  and message, the message through the audit log's text rules
  (`sanitizeText`), plus the stack frames when unexpected. Error objects are
  never logged. `helpers/logged-exception.filter.ts` does the same for
  errors Nest would log itself, and answers the same 500.

### Phase E, part 1: tower-keys (implemented)

- `crypto/instances.ts`, `crypto/instance.service.ts`: heartbeats and the
  revision check (section 9.2).
- `cli/keys.ts`, `cli/keysCommands.ts`: `status`, `verify`,
  `rotate-master-key`, `rotate-jwt-key`, `revoke-jwt-key`, `destroy-key`,
  `abort`. Operator guide: `docs/tower-keys.md`.
- `crypto/storedSecrets.ts`: every stored secret with its AAD
  (configurations, constant variables and their latest versions, connection
  credentials, Vault tokens, sensitive Hook headers). A new kind of stored
  secret must be added there.
- Refinements of section 9: a destroyed key loses its `wrapped` material,
  not only its status. `abort` keeps a `pending` key as `retired` rather
  than deleting it: values already re-encrypted with it stay readable (the
  old key stays active). `rotate-search-key` and `rebuild-password-index`
  come with the password index (Phase F).

### Phase E, part 2: data key rotation (implemented)

- `rotate-data-key` creates a `pending` key and records it in
  `maintenance.checkpoint` with the `_id` reached in each collection; each
  batch of 100 documents is decrypted with any key, encrypted with the new
  one (its usage counted), and the checkpoint saved. Run again, it
  continues; values already under the new key are skipped.
- A verification pass reads every value again before activation, which
  happens in one transaction (old key retired, new key active, maintenance
  cleared).
- Values that cannot be decrypted are listed (up to 1000 kept in the
  checkpoint); the key is activated only with `--accept-unreadable`, and
  the old key then cannot be destroyed while they exist.

### Phase F, part 1: password index and search (implemented)

- `crypto/passwordIndex.ts`: fingerprints, entries of a latest version, the
  batched build, and the availability check (section 7.3).
- `crypto/password-index.service.ts`: the build at startup, logged with the
  number of passwords and its duration.
- `ConfigurationsService.findVariable`: an exact search in values matches
  passwords by fingerprint, in the latest versions the user may see (the
  same model filtering as every other match), and reports `passwordValues`.
  Search text with unpaired surrogates is refused with 400 (D-2).

### Phase F, part 2: tower-keys for the password index (implemented)

- `rebuild-password-index` empties the index once, then builds it in
  batches with the active search key, the `_id` reached per latest-version
  collection kept in `maintenance.checkpoint`; run again, it continues.
- `rotate-search-key` does the same with a new `pending` key, then retires
  the old key and activates the new one in one transaction.
- `abort` of either empties the index: a partial index would miss passwords
  while reporting search as available. Tower builds it at startup.
- `status` and `verify` give the entries by search key. `verify` fails when
  some have another key and, with `--all`, when the number of entries is
  not the number of readable passwords of the latest versions.
- `destroy-key` also erases a retired search key no entry uses.

### Find variable redesign (implemented)

- `configurations/variableSearch.ts` and `ConfigurationsService.findVariable`:
  targets name, value and type; Contains, Exact match and regular
  expression; an optional scope, applied to configurations and constant
  levels alike. `findPassword`: the password search of section 7.3 on its
  own `POST`, with the same scope and model filtering.
- `test/passwordReveal.e2e-spec.ts` covers both; `test/secretSweep` searches
  with the canary password through both requests.

### Phase G: verification (done)

- Each rule of sections 1 to 13 and each decision traced to code and to a
  test, or to an argument where no test can show it (a reader of a backup
  cannot test guesses against fingerprints; compromise of the host is out
  of scope).
- `backend/test/secretSweep.e2e-spec.ts`: a unique value for every kind of
  secret is saved through the API and used on every path that handles it.
  No response holds one except reveal, export with passwords and `/v1`; no
  response holds ciphertext; the server log holds none, nor the master key;
  no stored document holds one in plain text; and every stored ciphertext is
  at a path of `crypto/storedSecrets.ts`, so `tower-keys` sees all of them.
- `backend/test/unreadableSecrets.e2e-spec.ts`: the failure states of
  section 10 for `/v1`, deliveries, Hooks and connection credentials.
- Gaps found, each fixed on its own: a redelivery read the copy of a version
  among the latest versions and always failed (not cryptography); a
  delivery stopped by an unreadable secret was recorded as failed, not
  refused; reads did not say a connection credential cannot be decrypted;
  `ConfigModule` of NestJS kept a master key read from `.env`; tokens did
  not carry or require `iss`; and section 10 said 409 for a save keeping an
  unreadable password, where Tower answers 400 (the specification changed).
