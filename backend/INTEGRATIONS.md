# Integrations: resolution, matching, delivery and credentials

How the backend builds the configuration it serves or delivers, which
definitions of connections a configuration matches, what saving starts, and how
credentials of connections are handled.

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
credential with prefixes reads only secrets within one of them; without
prefixes it reads any secret it can, as before.

The secret authorized is exactly the secret requested (`secretScopes.ts`): a
reference is parsed once, strictly, for its provider; only the parsed form can
be authorized, and requests are made only from it. A reference that can be
read in more than one way is refused, never corrected. Scopes compare whole
parts of a Vault path, the beginning of the name or ARN of an AWS secret (names
and ARNs apart), and the beginning of an Azure name, without its case. A saved
scope that is not valid allows nothing. The check runs twice:

- when a configuration is saved, for its variables and the constants it
  inherits, and when constant variables are saved, for every configuration
  they apply to: a reference outside the prefixes refuses the save with 400,
  naming the variable and the reference it was given, never the prefixes;
- when secrets are read: every reference of the configuration is checked
  before the first one is requested, and each again where it is requested. One
  that is not valid, or outside the prefixes, refuses the whole configuration.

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
| Hooks (`afterCreate` of `Configuration`) | with constants, secrets not resolved; sensitive variables by the Hook's payload policy |
| Configuration APIs (`/configurations`, archive) | raw; the time archive adds constants of that date |

Hooks get the configuration with the constant variables the user who started
it can see, whether a configuration save or a constant-variables save started
it. Vault, Secrets Manager and Key Vault variables are not resolved. By the
Hook's payload policy (`payload`): `nonSensitive`, the default, leaves out
variables of type `password`, `Vault`, `AWS SM` and `AZURE keyVault`; `all`
sends them, passwords decrypted and the others as the reference they hold.

Saving a configuration and saving constant variables deliver the same content
for the same saved state: both resolve with `incorporateAll`, and both match
definitions against `configurationBasesOf` (every base, `null` when the
configuration does not use it).

The resolution uses the roles of the user whose save started it, so constant
variables that user cannot see are not delivered. This matters only for
constant-variable saves, which deliver configurations of models the user may
not see (see decision 3).

## What saving starts

| Save | Then |
|---|---|
| Configuration (also restore and promotion, which save a new version) | deliveries of that version, `afterCreate` Hooks included, recorded before the answer and run in order |
| Constant variables (also the first ones of these bases) | deliveries of the latest version of each configuration they apply to, `afterCreate` Hooks included, recorded together and run in order |
| Connection settings | nothing is delivered |
| Deleting a connection or a definition | nothing is deleted at the destination |

Deliveries are records (`modules/executions`, collection `execution`), which
are also their queue. Saving plans the deliveries (`planDelivery`: every
matching definition of every SCP and Kubernetes connection) and records them,
then they run in the background. Nothing is rolled back and nothing is retried
by itself. Saving a configuration answers with `__delivery`, the records it
started.

A record holds its id, the id shared by everything one save or redelivery
started (`correlationId`), what started it (`trigger`: `configuration`,
`constantVariables` or `redelivery`), the user, the integration, connection
and definition (its position, from 1), the destination and its key, the
configuration id, base values and version, its effective revision, the times
it was created, started and ended, its outcome and a sanitized error. It never
holds values of variables, payloads, credentials or Secret contents.

| Outcome | Meaning |
|---|---|
| `pending` | waits for earlier deliveries to its destination |
| `running` | being sent by an instance |
| `succeeded` | the destination accepted it; it says nothing about the destination later |
| `failed` | not delivered: refused by the destination, not reachable, or not sendable (a Secret name that is not valid, a template that no longer exists) |
| `unknown` | sent, but no answer arrived (timeout, connection reset, the instance stopped); the destination may or may not have it |
| `skipped` | the connection is disabled, or the definition changed or was removed after it was started |
| `refused` | the user who started it may no longer deliver the configuration |

Error messages are classified where the answer says so (401, 403, other
status, no connection, timeout, template not rendered). They have only Tower's
own words, the status and error codes: the text a destination answers can
repeat the values it was sent, so it is never logged, recorded or shown. Records are kept `EXECUTION_TTL` days (30 by default).

**Order.** Deliveries to one destination run one after another, in the order
they were started; different destinations run at the same time. A destination
is identified by a key: Kubernetes, the scheme, host, port and path of the
cluster URL, the namespace and the Secret name; SCP, the host, port and path.
Connections and definitions that write to the same destination share it.
Sequences are numbered in the transaction that records them, so one
destination's records are committed in their order. An instance runs a
destination only while it holds its lease, a document of
`executionDestination` renewed while it runs (2 minutes); every instance looks
for work when it records some and every 5 seconds. A record left running by an
instance whose lease ran out becomes `unknown`. This needs only MongoDB, works
with several instances and is no global lock.

**When a delivery runs**, it uses the version saved, with the constant
variables and secrets as they are then, and is checked again: the user who
started it must still exist, not be blocked, have `configuration.modify`
(`constantVariable.modify` for a constant-variables save) and the
`configurationModel` roles of the configuration where they exist, and its
secrets must be within the allowed prefixes; otherwise it is `refused`. The
definition must still match the configuration and write to the same
destination; otherwise it is `skipped`.

**Effective revision**: `<version>.<changes>`, where changes is the sum of the
versions of the constant variables that apply to the configuration, which only
grows. Two deliveries of one version with different constants have different
revisions.

**API.**

- `GET /executions?filter=` and `GET /executions/count?filter=` (role
  `configuration.view`): records of configurations the user may see, the
  newest first; at most 1000 at a time.
- `GET /executions/destinations?bases=` (`configuration.view`): the latest
  version of the configuration of those base values, and each destination its
  definitions match now, with the latest delivery and the latest that
  succeeded.
- `POST /executions/redeliver` with `bases` and, for one destination,
  `destinationKey` (`configuration.view` and `configuration.modify`, and the
  `configurationModel` roles): delivers the latest version again, as the
  definitions match it now. No version is created; earlier records stay.
  Secrets outside their allowed prefixes refuse it with 400, before anything
  is recorded.

## Approved decisions

Eight architectural decisions were approved on 2026-12-13 and replace the
open questions this document listed. All eight are implemented; the sections
above describe the behaviour.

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

Implemented. Hooks have no matching conditions, so this does not apply to
them.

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

- Deliveries are checked again when they run, with the roles the user has
  then (see What saving starts).

### 4. Sensitive values in Hooks

Each Hook has a policy: non-sensitive variables only (the default for new
Hooks), or all variables including sensitive values. Only administrators can
set it; Hooks are already admin-only. The policy does not replace decision 3.
The same effective configuration and authorization give the same payload,
whether a configuration save or a constant-variables save started the Hook.
Credentials of connections are never in a payload. Sensitive values never
appear in execution records, audit records, logs or error messages. Existing
Hooks must not gain access to sensitive values.

Implemented: `payload` of a Hook, `nonSensitive` or `all` (see Representations
of a configuration). `afterCreate` Hooks of configurations run through the
delivery queue, with the roles of the user who started them, so a
configuration save and a constant-variables save give the same payload. Other
Hooks (`before…`, and `after…` of models and constant variables) are called
during the save as before, with the same payload policy, and are not recorded.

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

Implemented for SCP and Kubernetes (see What saving starts): the Deliveries
panel of the configuration page and the Deliveries page, and for
`afterCreate` Hooks of configurations (integration `Hook`, destination
`<method> <url>`).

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

Implemented: `POST /executions/redeliver`, and "Deliver again" in the
Deliveries panel, for one destination or all, after a confirmation.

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

Implemented (`modules/hooks/hookSecrets.ts`): a header has `sensitive`; a
sensitive value is encrypted and responses have `valueConfigured` instead.
In a change, a sensitive header without `value` keeps the saved one, unless
the URL is now on another origin (scheme, host and port): then it is refused
with 400 until the value is entered again. Making a header ordinary without a
value is refused. Authentication headers (`Authorization`,
`Proxy-Authorization`, `Cookie`, `X-Api-Key`, `Api-Key`, `Apikey`,
`X-Auth-Token`, `X-Access-Token`, `X-Amz-Security-Token`, `Private-Token`)
are always sensitive. Errors never have the text of the answer, and the audit
log masks all headers. The Hooks page shows a saved value as hidden, with Replace. It
follows `credentials.ts` and `credential-field` but does not use them: a
header is a row of a table, not a field of a form.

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
| Hooks | HTTP method and URL |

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

Ordering is implemented (see What saving starts), for `afterCreate` Hooks of
configurations too. A Hook with no answer in time is `unknown`.

## Implementation details to establish

The decisions are approved; these details are not. Each has a proposal to
review.

1. **Retention of execution records.** Done: 30 days by default,
   `EXECUTION_TTL` days (a TTL index, as for the audit log).
2. **Migration of Hook headers.** Not needed: Tower 4.0 does not use
   databases of 3.x (docs/cryptography-4.0.md).
3. **Payload policy of Hooks.** "Non-sensitive variables only" by default.
   Sensitive variables are those of type `password`, `Vault`, `AWS SM` and
   `AZURE keyVault`; in such payloads they are left out. Done.
4. **Destination identity and coordination.** Proposed: a normalized key per
   destination (Kubernetes: scheme, host, port and path of the cluster URL,
   namespace, Secret name; SCP: host, port, path) and the execution-record
   collection as the queue: records are inserted as `pending` with a sequence
   per key, and an instance takes the oldest pending record of a key only when
   no record of that key is running, with an atomic update and a lease that
   expires if the instance stops. This uses MongoDB only, works with several
   instances and needs no global lock. Done, with the lease in a document per
   destination rather than in the records, and sequences numbered in the
   transaction that records them.
5. **Effective revision and delivery sequence.** Proposed: the configuration
   version plus a counter of the latest constant-variable change that applies
   to it; the sequence of a destination orders operations, whichever revision
   they carry. Done: `<version>.<changes>`, changes being the sum of the
   versions of the constant variables that apply.
6. **Conflict resolution in the UI.** Done as proposed, see decision 8.
7. **Ambiguous outcomes.** Proposed: an outcome `unknown` when a request was
   sent and no answer arrived (timeout, connection lost); it is never shown as
   failed or succeeded. Done.
8. **Consistency between check, save and delivery.** Proposed: the
   authorization check and the revision check run inside the save transaction,
   and the delivery uses the revision saved there, rechecking decision 3 with
   the initiating user's roles at execution time. If the roles were removed in
   between, the execution is refused and recorded. Done: the roles are read
   again from the user's groups when the delivery runs.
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
10. **Ordering boundary of Hooks.** Proposed: the Hook's method and URL. Done.
