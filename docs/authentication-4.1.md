# Tower 4.1 authentication and system settings

## M0 decisions after owner review

This decision record supersedes the initial M0 proposal. The existing 4.1
performance implementation is the regression baseline. The primary upgrade
rehearsal is **4.0.4 to final 4.1**. Keep the existing 4.1 changelog and
release acceptance report. The milestones below are separate approvals.

- **A1–A3.** Use typed settings sections and dedicated provider, identity and
  mapping collections. Allow multiple instances per provider type. In M6
  move TTL, all three BLOCK_USER_AFTER_INVALID_PASS settings and
  LOGIN_FAILURES_LIMIT into Security. Keep instance-local IP counters.
  Data retention covers AUDIT_TTL and EXECUTION_TTL. Preview the impact
  and require confirmation before shortening retention.
- **A4–A6.** Keep LDAP under Connections. Review cached disablement and
  diagnostic output separately before changing login behavior. No directory
  synchronization. Preserve verified subjects and member IDs. Never bind by
  username, display name or email alone. Quarantine ambiguous identities for
  verified review without blocking startup or provisioning duplicate accounts.
  Changing provider type, issuer, tenant or identity-bearing client registration
  creates a new identity boundary.
- **A7–A9.** Replace external memberships per session on successful sign-in.
  Resolve current Tower mappings, groups, roles and restrictions at use time.
  Combined includes manual grants. External-only excludes them. No periodic
  sync, stored provider tokens or fallback to stale membership. Revoke affected
  sessions on policy changes and provider disablement or deletion. Human SSO
  accounts must never become technical or receive permanent tokens. Before
  enforcement, inventory affected IDs without token values, provision dedicated
  integration accounts with reviewed grants, test and cut over clients, then
  explicitly revoke old credentials under an approved migration procedure.
  Never silently convert or revoke an integration.
- **A11–A12.** Check configured IDs through delegated Microsoft Graph
  /me/checkMemberGroups with User.Read in batches of up to 20. Grant only
  positive matches. Discard all results on any failed or incomplete batch.
  Graph may silently omit hidden groups even on success. Tower cannot detect
  every omission or infer invisible membership. Do not escalate permissions.
- **A13–A14.** Authentication provider administration requires a live Tower
  session with current administrator permissions, including roles granted
  through SSO. There is no separate identity confirmation for provider or
  group-mapping changes. The system-settings service retains its separate
  five-minute local verification policy for sensitive writes. Preserve the
  protected local administrator and plan offline status, admin password reset
  and provider disablement using deployment credentials. No permanent recovery
  password.
- **A16–A17.** Coordinate cutover after stopping legacy writers. Import once
  under a transaction and completion marker, never overwrite existing settings,
  and warn by variable name only. Required security audits commit in the same
  transaction as the change. Failure aborts both.

## Delivery baseline and authorization boundary (A10)

Configuration saves commit the version, latest record and password index
before awaiting enqueue. An enqueue failure is logged separately from the
committed save. Constant saves schedule an in-process afterCreate constant
hook followed by lookup of affected latest paths and their original versions
for enqueue. Interruption before durable enqueue has no automatic replay.
See configurations.service.ts, constant-variables.service.ts and
executions.service.ts under backend/src/modules.

Enqueue plans SCP, Kubernetes and configuration afterCreate hooks. It stores
execution records (including terminal outcomes), actor ID, saved version,
bases, revision and destination definition. A transaction assigns per-destination
sequences to pending records and inserts the records. An immediate drain and
a five-second poll use a renewable two-minute MongoDB lease per destination.
Pending records run in sequence. A running record left by an interrupted
holder becomes unknown on takeover. It is never automatically resent.

At execution Tower reloads the initiating member, rejects missing or blocked
members, derives roles from current groups or the built-in admin, checks
trigger-specific modify and model permissions, fetches the saved version,
checks secret references and replans the destination. Changed or removed
definitions are skipped. Current constants, secrets and hook payload policy
apply. Manual redelivery checks the requester's current rights and references,
selects the latest version and enqueues new records, optionally for one
destination. Previous records remain.

M4 shares effective-role evaluation with the guard. Deliveries carry the accepted
actor's provider, security revision and verified mapping references independently
of browser session lifetime. Recheck administrative revocations, account state,
current mappings, roles and scopes before execution. Normal logout or expiry
does not cancel accepted work. Preserve manual retry and existing scheduling.
No new replay, rollback, queue or retry behavior.

## Approved deployment contracts (A15 and A18)

Both contracts were approved after M1. M2 reads them from deployment configuration.

- **TOWER_PUBLIC_URL** is a deployment-owned absolute HTTPS origin, with
  optional explicit port. Permit HTTP only for loopback development.
  Reject userinfo, path other than /, query and fragment. Normalize the trailing
  slash. Without it, preserve the current OIDC_CALLBACK_HOST_OVERWRITE then
  OIDC_CALLBACK_HOST plus existing TLS inference precedence during cutover.
  Compare effective redirect URIs before switching. Explicit conflicts,
  subpaths and non-loopback HTTP installations need operator review before
  adopting the new contract. Never silently change a registration. Preserve
  /sso/callback, /sso/google/callback and /sso/github/callback for imported
  providers. Display read-only generated URLs. Never derive them from incoming
  Host headers. Remove legacy host variables after verifying the replacement.
  The other eleven legacy SSO variables are the one-time database import inputs.
- **TOWER_IDP_TRUST** is deployment-only JSON. Example
  `[{"origin":"https://login.example.org","privateCidrs":["10.20.0.0/16"]}]`.
  Use exact HTTPS origins without wildcards. Absent configuration permits
  only the fixed built-in public endpoints. List reviewed legacy origins
  explicitly during cutover. Require an explicit entry for each configurable issuer and
  every additional discovery, authorization, token, JWKS and UserInfo origin.
  Reject malformed policy. Validate destination and resolved addresses on each
  connection, pin approved addresses while preserving TLS hostname verification,
  disallow automatic redirects and arbitrary claim-provided endpoints. Allow
  private addresses only in that origin's explicit ranges. Reject loopback,
  link-local, metadata and unspecified destinations including mapped IPv6 forms.
  Preflight legacy deployments before cutover. Administrators cannot widen
  trust in the UI.

## M1 implementation and verification (historical baseline)

The internal SystemSettingsModule registers no HTTP controller and performs
no migration, seeding or activation at startup. Existing authentication,
provider registration, delivery and environment readers continue unchanged.
No new dependency, deployment variable or secret is required.

### Storage and transactions

The systemSetting collection uses the section name as its unique primary
key. Version 1 accepts two explicit shapes. The sessionPolicy section holds
positive integer ttlSeconds. The accountSecurity section holds the boolean
temporaryBlockingEnabled, positive integer invalidAttempts and
blockDurationSeconds, and nonnegative integer ipFailureLimit (zero disables
the IP limit). These are persistence contracts only. M6 owns the migration
and runtime use of these settings, and the retention policy implementation.

Reads require an administrative session. No record returns null. A read
does not create defaults or change live policy. Each write supplies a complete
typed section and an expected revision. Zero means create. A successful
write advances the revision by one. Unknown sections, extra fields, coercions
and invalid revisions are rejected. An incompatible schema or invalid stored
value fails closed. Public results include only section, revision, schema
version and the reconstructed value.

Within a snapshot transaction, Tower checks the administrator, session and
recent proof, checks the previous record and conditionally replaces it or
inserts the first version. A concurrent winner produces a conflict (409).
Reload before editing again. The same transaction records the actor, section,
changed field names and resulting revision via the existing audit sanitizer.
No original request body or credential is passed to the audit writer.
The commit requires majority acknowledgement. A rejected audit aborts the
write. After a lost acknowledgement read back the revision before retrying.
Existing best-effort audit callers retain their behavior.

### Reauthentication and secrets

The request context must come from TowerAuthGuard. Local verification uses
MembersService.login without issuing a token, preserving the existing IP and
password checks. A successful verification timestamps only that member's
current, expiring AccessToken using MongoDB server time. The separate
system-settings service requires a live session, current administrator rights
and verification less than five minutes old, measured by MongoDB server time. A temporary
password, blocked account, technical token or existing SSO session cannot satisfy the check.
Provider and group-mapping changes use the same live-session and current
administrator checks without the local password requirement. The existing
reauthentication endpoint is retained for API compatibility.

The credential adapter defines clientSecret and transactionSecret in
`authenticationProvider.configuration.credentials`. It uses
the existing tv3 data key and AAD scoped to purpose, immutable provider ID,
type, issuer, tenant, client and field. Omitting a field preserves ciphertext
only in the same context. Null clears a slot and an empty string is invalid.
Provider validation checks required credentials before testing and enabling.
The public projection returns configured flags only, without decrypting.
The stored-secret inventory includes both fields for offline verification,
rotation, usage checks and destruction safeguards. M1 creates no providers.

### Test boundaries

Use the backend regression setup with a **disposable** replica set and
fictional credentials. The existing dynamic-index failure test requires
MongoDB test commands enabled on that isolated fixture. Never enable those
commands on an operational database. With the test backend running, use
`yarn test --runTestsByPath test/systemSettings.e2e-spec.ts test/settingsCredentials.spec.ts test/keysCli.e2e-spec.ts test/keyring.e2e-spec.ts`
from backend for the core M1 coverage.

Two independent Nest testing modules with separate Mongoose pools exercise
simultaneous initial creation and competing revisions on one database.
A temporary validator on the fixture audit collection forces a real failed
insert and verifies rollback and successful retry. The tests also cover
current permissions, proof expiry, session isolation, unknown schema versions,
credential substitution, write-only projections and rotation of both slots.
This verifies database coordination within one test process. Multi-host
migration and real-provider verification are outside the M1 test scope.

## M2 revised authentication backend and cutover

See [Sign-in methods](administration/sign-in.md#upgrade-from-environment-settings)
for the operator sequence, all eleven removable variables, technical-account
inventory, recovery commands, API fields and browser test procedure. The supported upgrade starts at 4.0.4. The earlier, unreleased two-configuration
development format is unsupported. Startup refuses those records. Recreate
disposable development fixtures from the 4.0.4 baseline before testing.

### Data and conflicts

- `authenticationProvider` has an immutable UUID, schema version 1, revision,
  immutable type, issuer, tenant and client ID, and an optional imported route
  alias. One saved configuration uses the M1 keyring format. Public credential
  projections expose configured flags. Sign-in, testing, proof validation
  for submitted replacements and authorized offline maintenance use secrets.
  Provider discovery and the local public URL never use incoming Host headers.
- `systemSetting.authenticationMigration` denotes the singleton document
  with that ID in `systemSetting`. During startup a snapshot transaction
  inserts the marker, checks for preexisting unmarked data, validates and
  encrypts the imported configurations, maps users, updates browser sessions
  and records a summary audit. Majority commit makes these visible together.
  A concurrent loser verifies the marker. Incomplete input or audit failure
  leaves the import retryable. Startup creates the identity and expiry indexes
  separately. It never needs a live IdP connection. Keep all replicas on the
  same reviewed policy. For unusually large directories rehearse this single
  transaction against a backup and account for transaction time and size.
- `externalIdentity` uses the member ObjectId as primary key. A partial unique
  index covers provider ID and the existing issuer-qualified subject. Legacy
  matches must be unique on both sides. Retain the original client registrations
  at cutover since legacy subjects did not encode the client ID. A changed
  registration requires explicit review. Ambiguous records carry a review flag.
  Tower closes their old browser sessions, preserves permanent credentials
  and prevents automatic association. A reviewed binding requires fresh
  administrator authentication and an independently verified subject. Tower
  cannot establish that two people are the same from a changed name alone.
- `ssoTransaction` stores a random one-time state, nonce, verifier challenge,
  registration ID, revision and expiry. Tests use a separate HttpOnly cookie.
  The verifier stays in the browser. The server encrypts the proposed settings
  with the existing data key and a dedicated authenticated context including
  state, provider, revision, member, session digest, nonce, challenge and expiry.
  Only the initiating administrator session can poll or use the result. The
  normal sign-in path cannot consume a test transaction.
- A callback claims a pending attempt atomically. Verification, including
  provider restrictions, must finish within ten minutes of initiation. A
  successful transaction records the result and a sanitized audit event.
  Failure clears the proposal on a completed failure transaction. Explicit
  database time checks reject expired proofs before TTL cleanup. A crash
  during verification requires another test. No test creates a member,
  changes grants or links identities, issues a session or stores provider tokens.
- A save compares the expected revision and normalized identity, callback,
  restrictions, username claim, signature algorithm and replaced credential
  fields. Encrypted replacements have fresh nonces, so Tower compares the
  actual submitted replacements inside the service. Omitted credentials come
  from the same saved revision. A required proof must be verified, unexpired
  and owned by the caller. A commit advances the revision and clears the
  registration’s outstanding transactions. No test status is stored on the
  registration. The MongoDB transaction also covers revocations and audit.
- Session issuance writes the provider in the same transaction as the member
  lookup or creation, binding and expiring Tower token. A conflicting provider
  edit invalidates an in-flight sign-in. Security changes, disablement and deletion
  revoke that registration's expiring sessions in their change transaction.
  The admin writes and offline recovery mutations require audit success.
  Password, LDAP, technical authentication and delivery authorization remain
  separate. LDAP now reads one enabled definition per attempt and no longer
  logs the directory response.

### Protocol and deployment boundaries

The previously locked OpenID client is used directly for signature, audience,
issuer, state and nonce validation. This replaces the static Express adapter
without adding a library. Discovery metadata is reduced to named endpoints.
Provider-specific transports verify the host and DNS answers during socket
creation and refuse redirects. Entra requires a tenant GUID and matching
tenant claim. Its authorization code flow uses PKCE. Generic OIDC retains
its form post and token expiry. Google checks verified email and Workspace
domain. GitHub checks active organization membership. Legacy login paths and the alias API remain available.

### M3 editor and login

The Authentication section under Users and permissions uses the shared
settings controls and navigation guard. A new ID and redirect URI can be
generated without writing a record. Unsaved fields remain in the editor
during the provider test sign-in. A separate browser
window with its opener detached runs the provider flow. The parent polls
the authenticated result endpoint. It never trusts a window message as proof.
Closing or cancelling the editor stops polling. Abandoned transactions expire.

The editor shows saved status separately from test results. A name-only
edit needs no test. Saving disabled skips testing but still validates the
proposal. Enabling or changing the authentication settings of an enabled
registration requires a test. Refresh after conflicts and compare edits
before retrying. The sign-in page reads public metadata from `GET /sso/methods`
and renders the configured name as text on each enabled provider button.
The built-in administrator has no disable, delete or reassignment action.

### M4 authorization and revocation

See the [administrative protocol](administration/sign-in.md#external-membership-administrative-api).
Resolvers reduce signed token claims, subject-bound UserInfo or delegated
Graph responses to configured identifiers. Provider tokens never enter Tower
storage. Graph uses a fixed public endpoint under the transport policy, one
batch at a time, no retries, a ten-second request timeout and a shared
15-second batch deadline. Any error discards all matches. A complete empty
array is valid. Tests use the same resolver before accepting a proof. Provider
revision and normalized source, policy, scope and claim bind the proof.

The externalGroupMapping collection has a unique provider/external ID/group
ID index and a provider/grant index. Each edge has a stable administrative
UUID and an internal random grant UUID rotated on reassignment. Mapping
writes require current administrator permissions. They advance the provider
revision and invalidate pending tests in the audited transaction. Removing a provider removes its edges.
A dangling Tower group ID is inert. Renaming a group preserves its identity.
The externalIdentity latest field is a display snapshot only. The sign-in
transaction records the matched edges there and audits counts and change
status. Failure events omit provider responses and directory memberships.

An expiring SSO AccessToken carries provider ID, security revision and,
when enabled, verified grant references. A missing revision on a legacy
session means zero. Provider security edits advance the security revision
and invalidate expiring sessions. No backfill is required. The request
guard resolves current mapped group IDs and permitted manual names into
Tower roles. Existing model, configuration, secret, search, restore,
promotion, export and delivery checks continue to consume these roles.
Local technical tokens skip provider checks. Never mix old readers with
enabled mapping policies. Roll back using the coordinated backup and key.

Queued executions store the initiating snapshot separately from the token,
excluded from ordinary reads. Claimed work rechecks current account,
provider revision, mappings and Tower permissions. Pre-upgrade SSO jobs
without verified references cannot acquire external grants. Manual retries
use the new initiator. Constant hooks also recheck permissions before sending.

### M5 administration of external membership

M5 adds the interface for M4 and changes no authorization rule or write
operation. Authentication edits how memberships are resolved, Groups edits
which external groups are mapped, and Users explains the result.

Two administrator reads support it, both with `Cache-Control: no-store`.
`GET /authenticationProviders/mappings` returns the mappings of all providers
with their revisions in one snapshot, without user memberships. A null
`groupName` marks a mapping whose Tower group was deleted.
`GET /members/:id/access` returns the provider, the latest successful
resolution and the open sessions of one single sign-on account. Groups and
permissions of a session come from the `effective()` function that also
authorizes requests. It additionally reports which of those groups come from
a mapping. Expired and refused sessions are left out. Neither response
contains session IDs, tokens, subjects or grant references. The sign-in time
tells sessions apart. Other account types get 400, since their groups alone
decide and they have no session-specific grants.

The existing mapping operations persist independently of group roles. The
interface says so and uses no client-side transaction. Every mapping write,
including a new label, advances the provider revision and drops pending tests. Duplicates and stale revisions both return 409. The
interface reloads the mappings and reports a duplicate only when it finds
one, otherwise a general conflict. Group deletion does not cascade. Orphaned
mappings are inert because grants resolve by group ID, and can be removed
in Authentication.

Failed lookups have no per-user record. A failure leaves `latest` unchanged
and is found in Audit. The interface distinguishes never resolved, resolved
without matches and a failed request.

### Entra group lookup in the mapping dialog

Search uses a separate authorization-code transaction with state, nonce and
PKCE. It requests delegated Microsoft Graph `Group.ReadBasic.All` only for
this operation. Tower rechecks the initiating administrator session before
the exchange and the Graph read. It validates the ID token for the selected
tenant and sends the delegated access token only to Microsoft Graph.
The short-lived result is encrypted and readable only from the same
administrator session and provider revision. Neither Entra tokens nor
directory search terms and result names enter audit records. A search creates
no Tower session or mapping and cannot serve as a provider enablement test.

### Verification boundaries

Provider-dependent tests use fictional credentials, simulated OAuth and a
local signing and exchange fixture. The isolated test transport permits that
fixture only in the protocol tests. Production trust validation has independent
tests. See the
[release owner's live-provider sign-off](performance-4.1-release-readiness-followup.md#live-provider-sign-off)
for the Entra ID and Generic OpenID Connect results.
Migration of other application settings remains deferred.

Run the backend regression setup on a disposable MongoDB replica set. For
focused verification from `backend`, use
`yarn test --runTestsByPath test/membership.spec.ts test/providers.e2e-spec.ts test/providerPolicy.spec.ts test/sso.spec.ts test/oauth.spec.ts test/membersLogin.spec.ts test/keysCli.e2e-spec.ts`.
Two testing modules with independent pools exercise one-time startup and
cross-instance changes. A temporary audit validator simulates a required
write failure. See the [release report](performance-4.1-release-readiness-followup.md)
for the milestone results and remaining verification.
