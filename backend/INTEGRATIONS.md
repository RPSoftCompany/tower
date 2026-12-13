# Integrations: resolution, matching, delivery and credentials

How the backend builds the configuration it serves or delivers, which
definitions of connections a configuration matches, what saving starts, and how
credentials of connections are handled. User documentation:
https://rpsoft.gitbook.io/tower/

## Effective configuration

`V1Service.incorporateAll` is the only resolver. It works on a copy of the
configuration (`copyOfConfiguration`, which also decrypts `password`
variables): the configuration given is never changed, so resolving it twice,
or for several deliveries, gives the same result. Steps:

1. Constant variables (`incorporateConstantVariables`), inherited along the
   order of the bases (`sequenceNumber`) and visible to the user's roles:
   - `forced`: replaces the type, value and value key of a variable of the
     configuration;
   - `addIfAbsent`: added when the configuration has no variable of that name;
   - otherwise the configuration's own variable wins, and a missing one is not
     added.
2. `Vault` variables: the value is the path of the secret.
3. `AWS SM` variables, then `AZURE keyVault` variables. A variable with no
   matching connection keeps its value.

Allowed secret prefixes: the Vault shared token, each Vault token of a base
value, and each Secrets Manager and Key Vault rule can list prefixes
(`globalTokenPrefixes`, `prefixes` of a token, `__prefixes__` of a rule). A
credential with prefixes reads only secrets whose path, id or name starts with
one of them; without prefixes it reads any secret it can, as before. The check
runs twice:

- when a configuration is saved, for its variables and the constants it
  inherits, and when constant variables are saved, for every configuration
  they apply to: a reference outside the prefixes refuses the save with 400,
  naming the variable and the reference it was given, never the prefixes;
- when a secret is read: a reference outside the prefixes is refused before
  anything is requested from Vault, AWS or Azure.

For Vault, a reference is allowed when at least one token the configuration
may use allows it; tokens that do not are not tried. For Secrets Manager and
Key Vault, the rule that matches first decides. A configuration without a
matching credential is not checked: its variables keep their value.

`renderConfiguration` renders an endpoint template for a resolved configuration
without changing it. JSON templates escape `"` in values.

Consumers:

| Consumer | Representation |
|---|---|
| `GET /v1/*` (endpoints and templates) | effective, rendered |
| SCP uploads | effective, rendered with the upload's template |
| Kubernetes, all variables | effective; every value as a string |
| Kubernetes, one key from a template | effective, rendered as the endpoint renders it |
| Hooks (`afterCreate` of `Configuration`) | raw: the configuration as saved, without constants |
| Configuration APIs (`/configurations`, archive) | raw; the time archive adds constants of that date |

Hooks get the raw configuration on purpose; they are not resolved. After a
configuration save the hook payload has `password` values encrypted, after a
constant-variables save it has them decrypted (see decision 4).

Saving a configuration and saving constant variables deliver the same content
for the same saved state: both resolve with `incorporateAll`, and both match
definitions against `configurationBasesOf` (every base, `null` when the
configuration does not use it).

The resolution uses the roles of the user whose save started it, so constant
variables that user cannot see are not delivered. This matters only for
constant-variable saves, which deliver configurations of models the user may
not see (see decision 3).

## What saving starts

| Save | Then, in the background (100 ms after the commit) |
|---|---|
| Configuration (also restore and promotion, which save a new version) | `afterCreate` hook; deliveries of that version |
| Constant variables (also the first ones of these bases) | for each configuration they apply to, one after another: `afterCreate` hook, deliveries of the latest version |
| Connection settings | nothing is delivered |
| Deleting a connection or a definition | nothing is deleted at the destination |

Deliveries are planned when the configuration is saved (`planDelivery`) and run
in the background (`executeDelivery`), as before. Nothing is rolled back and
nothing is retried. Saving a configuration answers with `__delivery`, the plan:

- `pending`: will run after the save;
- `failed`: will not be sent, for a reason known before sending, such as a
  Secret name that is not valid;
- `skipped`: the connection is disabled.

Admins get the integration, connection id, definition (its position, from 1),
destination, configuration id and version, outcome and reason. Other users get
only the integration and outcome. The final outcome of every delivery
(`succeeded`, `failed`, `skipped`) is an entry of the audit log (`entity:
delivery`, `url`: the destination, `method`: the integration), kept as long as
other entries (`AUDIT_TTL` days); failures are also logged. Entries never
contain credentials or values of variables. Error messages are classified where
the answer says so (401, 403, other status, no connection, timeout, template
not rendered) and credentials are removed from them.

Kubernetes and SCP run at the same time, each in its own order: connections in
the order of the database, their definitions in list order. Every matching
definition runs; a failure does not stop the next one. Definitions writing to
the same destination overwrite each other in that order.

## Matching definitions

Kubernetes Secret definitions, SCP uploads, and AWS Secrets Manager and Azure
Key Vault rules match configurations the same way (`matchesDefinition`), for
every base that exists:

| Definition value | Matches |
|---|---|
| A specific value | only that value |
| `null` (Any value) | any value, including none |
| Missing, or an empty string (Empty value only) | only configurations without a value for that base |

A missing value never means any value. Adding a base therefore changes no
match: existing definitions have no value for it, and match the configurations
that have none, as all existing configurations do. Only bases that exist are
compared: a value of a deleted base is ignored, so a definition limited by it
matches more configurations; the base model page lists these effects before a
deletion is saved. Vault tokens of base values are pairs of a base and a value,
and are not matched this way.

The order of the bases does not change matching or Secret names; it changes
constant variable inheritance.

### Definitions saved before 4.0.0

At startup, `migrateMatching` rewrites, once, the definitions of connections
not yet marked with `matching: 2`, so that they match what they matched, where
the current rules can express it (`migratedDefinition`). Connections saved
through the API are marked. The rewrite is idempotent and safe with several
instances.

| Integration | Before | Rewritten | What changes |
|---|---|---|---|
| SCP | `null` meant "no value" (an exact match) | `null` becomes missing | nothing |
| AWS, Azure | missing or empty meant any value; bases a configuration does not use were not checked | missing or empty becomes `null` | a value no longer also matches configurations without a value for that base |
| Kubernetes | missing matched nothing | unchanged | such definitions now match configurations without a value for that base, and deliver to them |

API clients that send definitions must use these rules: in an AWS or Azure
rule, a base left out now means Empty value only, not any value.

## Kubernetes

- Secret name: the definition's name, or the value of the last base the
  configuration uses (bases in the order of the database), with `{Base}`
  replaced by the base value (every occurrence) and lowercased, as before. A
  `{Base}` for a base the configuration does not use, or a resulting name that
  is not an RFC 1123 subdomain (at most 253 characters), is an error: nothing is
  sent and nothing is renamed.
- Namespace: an RFC 1123 label (at most 63 characters), checked when saving the
  connection, testing it and delivering.
- URLs: `<cluster URL>/api/v1/namespaces/<namespace>/secrets[/<name>]`; the
  cluster URL is used as saved (paths of proxies and ports keep working), the
  namespace and the name are encoded as path segments.
- All variables: `POST` when the Secret does not exist, otherwise `PUT`, which
  replaces its data. One key from a template: `POST`, or a merge `PATCH` of that
  key only.
- Requests time out after 30 seconds.

## Activation

All connections have `enabled`. LDAP and Vault use it as before. For SCP,
Kubernetes, AWS Secrets Manager and Azure Key Vault only an explicit `false`
disables a connection; connections saved without the flag stay active. The UI
saves `true` and has no switch for these connections. A disabled connection can
still be edited and tested.

## Credentials of connections

| Connection | Credentials |
|---|---|
| LDAP | `bindCredentials` |
| Vault | `globalToken`, `token` of each entry of `tokens` |
| SCP | `password`, `key` |
| AWS Secrets Manager | `secretAccessKey` |
| Azure Key Vault | `clientSecret` |
| Kubernetes | `token` |

They are encrypted when saved (AES-256-GCM with `SECRET`) and decrypted only
in the backend. They are write-only:

- Responses (`GET /connections`, `GET /connections/:id`, `PATCH /connections`)
  never contain them. Each is replaced with `<field>Configured`, true when one
  is saved and can be decrypted; Vault tokens have `tokenConfigured`. With a
  `fields` filter, a credential not read has no flag.
- In `PATCH /connections`, a credential left out keeps the saved one, a string
  replaces it, `null` removes it (refused where it is required, such as the
  Kubernetes token), and an empty string or another type is refused with 400.
  A Vault token entry without `token` keeps the token saved for the same base
  value; an entry left out of the list is removed.
- `POST /connections/testConnection?type=...` with the `_id` of a saved
  connection of that type uses the saved credentials for those left out. The
  answer and its errors never contain them, and nothing is saved, also when a
  new credential is tested. An `_id` of another type, or an unknown type, is
  refused. The saved SCP fingerprint is used only for the saved host and port.
- Requests are audited with credentials masked.

Only admins can read, change and test connections. An admin can test a saved
credential against another URL; that is no more than saving the URL, which
uses the credential at the next delivery, and both are audited.

## Changing connections

`PATCH /connections` changes only listed fields of each type, so other fields
of the document (for example `system`) cannot be changed. An `_id` of a
connection of another type, a type that does not exist or a missing connection
is refused with 400. An empty list of definitions is not saved, as before.
Empty strings of other fields are saved (before they were ignored).

## Approved decisions

Eight architectural decisions were approved on 2026-12-13 and replace the
open questions this document listed. Decisions 1 and 2 and optimistic
concurrency (8) are implemented, decision 3 except rechecks at delivery; the others are not yet: the sections above describe the current behaviour, and
each decision says how it differs ("Current gap"). When a decision is
implemented, the sections above are updated and its gap is removed.

### 1. Adding a base model is additive

Adding a base is non-breaking. Existing configurations have an empty value for
the new base; their identities, versions and history do not change. Existing
definitions keep matching the configurations they matched, and do not match
configurations that have a value for the new base. No migration and no
mandatory review. Administrators may change a definition to include values of
the new base.

Implemented (see Matching definitions).

### 2. One matching semantics

For Kubernetes, SCP, AWS Secrets Manager, Azure Key Vault, and any other
mechanism with equivalent matching:

| Definition value | Matches |
|---|---|
| A specific value | only that value |
| Explicit `null` | any value, including an empty value |
| Property missing | only configurations with an empty value for that base |

A missing property never means any value. The UI offers three states for each
base: a specific value, Any value, and Empty value only. Empty value only is a
valid choice, not an error. Execution order, precedence and delivery behaviour
of each integration stay as they are.

Implemented, with the migration and its effects described in Definitions
saved before 4.0.0. Hooks have no matching conditions, so this does not apply
to them.

### 3. The whole effective configuration is authorized

Before a configuration is saved or delivered, the initiating user must be
authorized for every value of the resulting effective configuration: own
variables (changed or not), inherited, forced and add-if-missing constants,
and externally referenced secrets. This covers saving, restoring, promoting,
saving constant variables (for every configuration they apply to) and manual
redelivery. If any value is not authorized, the whole operation is refused
before anything is saved or sent; nothing is silently left out, no system-level
context bypasses the user's permissions, and the refusal does not disclose
protected values. A user must not be able to have Tower deliver a secret they
are not allowed to read, for example a production credential referenced from a
development configuration.

Implemented:

- Saving a configuration (also a restore or a promotion candidate) needs,
  for every model of the configuration, `configurationModel.<base>.<name>.view`
  and `.modify` where those roles exist; otherwise 401 (view) or 403 (modify).
- Saving constant variables is refused with 403, before anything is saved, when
  they apply to a configuration with a model the user cannot see. The answer
  names no configuration. Constants of a configuration are set at subsets of
  its models, so a user who can see all the models of a configuration can see
  all its constants: the whole effective configuration is checked by these two
  checks, without a filter that would leave constants out.
- External secrets are limited by allowed secret prefixes of the credential
  that reads them (see Resolution and detail 9), when a configuration or
  constant variables are saved and when a secret is read.

Current gap:

- Deliveries are not rechecked when they run (see detail 8); they run 100 ms
  after the save, with the roles of the save.

### 4. Sensitive values in Hooks

Each Hook has a policy: non-sensitive variables only (the default for new
Hooks), or all variables including sensitive values. Only administrators can
set it; Hooks are already admin-only. The policy does not replace decision 3.
The same effective configuration and authorization give the same payload,
whether a configuration save or a constant-variables save started the Hook.
Credentials of connections are never in a payload. Sensitive values never
appear in execution records, audit records, logs or error messages. Existing
Hooks must not gain access to sensitive values.

Current gap: Hooks get the raw configuration, without constants; `password`
values are encrypted after a configuration save and decrypted after a
constant-variables save. There is no policy.

### 5. Execution records

A persistent record of each integration execution, separate from the audit
log, with two views: the latest outcome of each applicable destination on the
configuration page (integration, destination, version or effective revision,
time, outcome, last success, sanitized error), and a page listing executions
across the configurations the user may access, with filters.

A record holds: execution id, configuration identity and version, effective
revision where available, initiating user, triggering operation, integration,
connection and definition, sanitized destination, start and end times,
outcome, sanitized error and correlation id. It never holds payloads, resolved
or sensitive values, credentials, Secret contents, sensitive headers, or
sensitive request or response bodies. Saving and delivering stay separately
identifiable. A successful record states the outcome of that execution only,
not that the destination still holds that content. Reading follows existing
authorization; ordinary users cannot change records.

Current gap: outcomes are audit-log entries (`entity: delivery`), admin-only,
kept `AUDIT_TTL` days; the configuration page shows only the plan of the save
just made (`__delivery`).

### 6. Manual redelivery only

An authorized user can redeliver the current effective configuration to one
applicable destination or to all of them. It uses the current definitions and
matching, rechecks decision 3, runs through the same ordering as other
deliveries (decision 8), creates new execution records and keeps the old
ones, and does not create a configuration version. It does not reproduce a
historical snapshot.

Out of scope: automatic retries, replay of past executions, automatic or
manual rollback at the destination, and compensation of successful
operations. Restoring a configuration version remains a Tower operation and is
not a rollback of a delivery.

Current gap: no redelivery; a new delivery needs a new save.

### 7. Sensitive Hook headers

Each header has a sensitivity flag. Ordinary headers stay readable and
editable by administrators. Sensitive headers are encrypted at rest,
write-only, used only in the backend, reported with presence metadata
(as `<field>Configured` for connections), replaced explicitly, kept when other
properties change, and never in execution records, audit records, logs or
errors. Known authentication headers (case-insensitive) are always
sensitive. Custom headers can be marked sensitive. Making a header sensitive
protects its stored value; making it ordinary requires a new value and never
reveals the old one. Reuses the credential handling of connections
(`credentials.ts`, `credential-field`). Changing a Hook's URL must not
forward stored sensitive headers to an endpoint that was not authorized.

Current gap: headers are stored in plain text and returned by `GET /hooks`.

### 8. Concurrency and ordering

**Optimistic concurrency.** A change of a configuration or of constant
variables names the revision it is based on. The backend checks atomically
that it is still current; if not, it answers with a conflict and saves
nothing, creates no version and delivers nothing. The UI keeps the unsaved
changes and lets the user resolve the conflict. No last-write-wins and no
locks. Conflict details respect authorization and disclose no protected
values.

**Ordering per destination.** Operations on the same external destination run
one after another, in order; independent destinations run concurrently. The
boundary is the destination, not the configuration or connection:

| Integration | Boundary |
|---|---|
| Kubernetes | cluster, namespace and resolved Secret name |
| SCP | server and resolved file path |
| Hooks | to be determined from the Hook semantics |

Configurations and definitions targeting the same destination share it.
Constant-variable changes and manual redeliveries take part, with an effective
revision or delivery sequence. Every authorized operation runs: none is
skipped or superseded. It works across several backend instances (not only an
in-memory mutex) and is not a global lock. Authorization holds from check to
delivery. Ambiguous outcomes are reported as such.

Optimistic concurrency is implemented. `POST /configurations` and `POST
/constantVariables` require `basedOnVersion`, the latest version the change is
based on (0 when there is none); without it they answer 400. The check and the
writes are one transaction: if another version was saved since, the answer is
409 with `currentVersion`, and nothing is saved, no version is created and
nothing is delivered. Two saves at the same time based on the same version:
one is saved, the other gets 409. The UI keeps the draft and shows what the
newer version changed (values of passwords masked), with "Save my changes as
version #n" (an explicit save based on the newer version) and "Discard my
changes and load version #n".

Current gap (ordering): deliveries of one save run Kubernetes and SCP
concurrently, in definition order, in the process that saved; two saves can
deliver in either order.

## Implementation details to establish

The decisions are approved; these details are not. Each has a proposal to
review.

1. **Retention of execution records.** Proposed: 30 days by default,
   configurable by administrators (a TTL index, as for the audit log, with its
   own setting).
2. **Migration of Hook headers.** Proposed: every existing header becomes
   sensitive and is encrypted at startup. Administrators reclassify ordinary
   ones by entering their value again.
3. **Migration of Hook payload policies.** Proposed: existing Hooks get
   "non-sensitive variables only". Sensitive variables are those of type
   `password`, `Vault`, `AWS SM` and `AZURE keyVault`; in such payloads they are
   left out. This narrows what existing receivers get today (encrypted values
   after a configuration save, decrypted ones after a constant save); an
   administrator restores it per Hook.
4. **Destination identity and coordination.** Proposed: a normalized key per
   destination (Kubernetes: scheme, host, port and path of the cluster URL,
   namespace, Secret name; SCP: host, port, path) and the execution-record
   collection as the queue: records are inserted as `pending` with a sequence
   per key, and an instance takes the oldest pending record of a key only when
   no record of that key is running, with an atomic update and a lease that
   expires if the instance stops. This uses MongoDB only, works with several
   instances and needs no global lock.
5. **Effective revision and delivery sequence.** Proposed: the configuration
   version plus a counter of the latest constant-variable change that applies
   to it; the sequence of a destination orders operations, whichever revision
   they carry.
6. **Conflict resolution in the UI.** Done as proposed, see decision 8.
7. **Ambiguous outcomes.** Proposed: an outcome `unknown` when a request was
   sent and no answer arrived (timeout, connection lost); it is never shown as
   failed or succeeded.
8. **Consistency between check, save and delivery.** Proposed: the
   authorization check and the revision check run inside the save transaction,
   and the delivery uses the revision saved there, rechecking decision 3 with
   the initiating user's roles at execution time. If the roles were removed in
   between, the execution is refused and recorded.
9. **Authorization of external secrets** (decision 3). Tower has no access
   rules for secrets; the credential that matches a configuration decides what
   can be read. Proposed: secrets are resolved only with credentials whose
   definition matches the configuration explicitly; the Vault shared token is
   used only where an administrator allows it; and each definition can limit
   paths or names with prefixes. Done: secrets are read only with the
   credentials that match the configuration (Vault tokens of its base values,
   or the shared token; the first matching Secrets Manager or Key Vault rule),
   and each of them can list allowed prefixes. Without prefixes, nothing
   changes for existing secrets. The shared token is allowed by an
   administrator choosing Shared token, as before; its prefixes limit it.
10. **Ordering boundary of Hooks.** Proposed: the Hook's method and URL.
