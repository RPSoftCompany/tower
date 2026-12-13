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
constant-variables save it has them decrypted (see Open decisions).

Saving a configuration and saving constant variables deliver the same content
for the same saved state: both resolve with `incorporateAll`, and both match
definitions against `configurationBasesOf` (every base, `null` when the
configuration does not use it).

The resolution uses the roles of the user whose save started it, so constant
variables that user cannot see are not delivered (see Open decisions).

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

| Integration | `null` | Base without a value (missing) | Configuration does not use a base |
|---|---|---|---|
| Kubernetes Secret definitions | any value | matches no configuration | only `null` matches |
| SCP uploads | exactly "no value" | matches no configuration | only `null` matches |
| AWS Secrets Manager, Azure Key Vault rules | any value | any value | the base is not checked |
| Vault tokens of base values | — | — | base value pairs; the first found is used |

Only bases that exist are compared: a value of a deleted base is ignored, so a
definition limited by it matches more configurations. A definition saved before
a base was added has no value for it: Kubernetes and SCP definitions then match
nothing until a value (or Any value for Kubernetes) is chosen. Missing values
are never treated as Any value. The base model page lists these effects before
saving, and the Kubernetes and SCP pages mark such definitions with "Matches no
configuration".

The order of the bases does not change matching or Secret names; it changes
constant variable inheritance.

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

## Open decisions

These are left as they are; each needs a decision.

1. **Bases added after definitions were saved.** Kubernetes and SCP
   definitions match nothing until updated. Options: (a) keep, with the
   warnings above (current); (b) a migration that sets `null` (Any value for
   Kubernetes, "no value" for SCP), which makes definitions match again and can
   send configurations where they were not sent before; (c) refuse to add a base
   until definitions are updated. Recommended: (a), and (b) only as an explicit
   action of an administrator, per connection.
2. **Missing values in Secrets Manager and Key Vault rules mean any value,**
   and values of bases a configuration does not use are not checked. Changing
   it would stop secrets from resolving in existing installations. Recommended:
   keep, document, and show it in the UI (done).
3. **Resolution with the roles of the user who saved.** Constants a user cannot
   see are missing from deliveries started by that user's save. Options: resolve
   deliveries with all constants (a system resolution), or keep. Recommended:
   resolve deliveries without role filtering, since the content is not shown to
   the user; it changes what is delivered, so it needs approval.
4. **Hook payloads** have encrypted `password` values after a configuration
   save and decrypted ones after a constant-variables save. Options: always
   decrypted (sends secrets to hook receivers, as `before*` hooks do already) or
   always masked. Needs a decision.
5. **Delivery history and status.** Outcomes are in the audit log, which expires
   with `AUDIT_TTL` and is admin-only. A per-configuration delivery status
   (endpoint and UI) needs a new collection with its own retention.
6. **Retries, replay and rollback** of deliveries are not done. They need
   decisions on idempotency, ordering and conflicting destinations.
7. **Headers of hooks** (often tokens) are still returned by `GET /hooks`.
   Making them write-only needs the same model as connections and a change of
   the hooks page.
8. **Concurrent saves.** Each delivery uses the version saved and constants as
   they are when it runs. Two quick saves can deliver in either order.
