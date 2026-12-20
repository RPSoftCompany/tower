# Changelog

## 4.1 (in development)

### Authentication and system settings

- M1 adds typed, versioned settings with conflict detection, transactional security auditing, session-bound local administrator reauthentication and keyring support for write-only credentials.
- M2 moves OIDC, Google and GitHub registrations to MongoDB, preserves legacy callbacks and adds multiple registrations, tenant-specific Entra ID, isolated pre-save tests and offline recovery. Each provider has one saved configuration. LDAP stays under Connections and respects disablement at the next login.
- M3 adds **Settings → Users and permissions → Authentication** and sign-in buttons for all enabled registrations. Test unsaved settings in a separate window. Enabling or changing authentication settings on an enabled registration requires a successful test. A successful save takes effect immediately. The local administrator remains independent.
- M4 adds opt-in external membership through verified OIDC claims, UserInfo or delegated Entra Graph checks. The [administrative API](docs/administration/sign-in.md#external-membership-administrative-api) maps provider-scoped IDs to existing Tower groups. Combined includes manual grants. External only ignores them. Each sign-in has independent grants, checked against current Tower permissions for requests and accepted deliveries. Configure it in the interface (M5) or through the API.
- M5 adds the interface for external membership. **Authentication** sets how groups are resolved, the membership policy and shows mapped groups. **Groups** adds, edits and removes external group mappings, saved immediately. **Users** shows a single sign-on user's provider, last resolved groups and the effective permissions of each open session. Saving a change that ends sessions asks first. An Entra test without mappings says that groups were not checked. New administrator reads: `GET /members/{id}/access` and `GET /authenticationProviders/mappings`. Authorization rules are unchanged. Accounts that use single sign-on are no longer offered technical access, which Tower already refused. See [External group membership](docs/administration/sign-in.md#external-group-membership).
- **Coordinated upgrade required.** Review [sign-in migration](docs/administration/sign-in.md#upgrade-from-environment-settings) before first startup. Configure `TOWER_PUBLIC_URL` and review `TOWER_IDP_TRUST` for generic OIDC. Legacy inputs import once. Ambiguous users need verified association review. Human SSO users cannot receive new technical tokens. Explicitly cut over existing integrations. See the [milestone boundaries](docs/authentication-4.1.md).

### Changed

- Passwords are no longer decrypted implicitly when configuration and constant-variable records are read. Only operations that need plaintext decrypt it explicitly after authorization; History, Archive and Time Archive keep passwords masked and mark existing values as **Not compared**, while retaining added/removed indicators. Authorized reveal, application resolution, deliveries, explicitly sensitive Hooks, and password-inclusive export remain supported. No database migration or cryptographic-format change is required.
- Large administrative configuration-list responses use lean read-only records, and password response sanitization no longer creates a second recursively copied object tree. The API response shape and complete-result behavior are unchanged. See [the Phase 2 performance report](docs/performance-4.1-phase1.md#phase-2--read-path-processing) for the measured local comparison and limitations.
- Find variable now uses target-specific MongoDB filtering: name and type searches no longer convert unrelated values, and matching definitions are filtered before result materialization. Value matching, HMAC password search, complete result retrieval, authorization, and API responses retain their existing semantics. See [the Phase 4 performance report](docs/performance-4.1-phase4.md).
- `GET /configurations` streams its complete authorized JSON array from a MongoDB cursor, reducing backend memory growth for large responses without imposing result limits or changing the response body. Password masking is applied record by record before transmission, and slow clients apply backpressure. Interrupted streams are not completed as valid partial arrays. Streamed responses do not include `Content-Length` or Express's automatic ETag; see [the Phase 6 performance report](docs/performance-4.1-phase6.md) for measurements and proxy limitations.
- Find variable virtualizes large hierarchy trees and keeps immutable search payloads out of deep Vue reactivity; configuration history virtualizes its version list. All authorized results and versions remain available, with keyboard navigation, selection, comparison, and restore behavior preserved. See [the Phase 7 performance report](docs/performance-4.1-phase7.md).
- Dynamic base-model indexes now reconcile through a Tower-owned catalog and renewable MongoDB lease. Only exact, obsolete catalog-owned or explicitly adopted legacy indexes can be pruned; equivalent administrator indexes remain unclaimed. Base-model API writes await reconciliation and report when persistence succeeded but reconciliation did not. Use `tower-indexes inventory` and its read-only `--dry-run` before explicitly adopting a reviewed legacy index; adoption never deletes in the same operation. See [index lifecycle and release-readiness follow-up](docs/performance-4.1-release-readiness-followup.md).
- The base-model settings page now distinguishes a committed base-model change from an incomplete index reconciliation, reloads the persisted hierarchy, and avoids inviting an unsafe repeat submission.

### Operational verification (in progress)

- The accepted disposable NGINX/Caddy matrix remains closed. Final follow-up verification passed 60 backend suites / 1,062 tests and 175 browser tests (two opt-in profiles skipped); Yarn production audits reported zero advisories for both checked lockfiles. The partial-success base-model UI regression passes. A final disposable 4.0.4-to-4.1 upgrade retained administrator and ambiguous legacy indexes, and a post-start stream failure returned an incomplete connection rather than a valid partial array. Tower 4.1 is not release-approved: process termination during an active index build, large index-build resource measurements, the complete controlled paired workload comparison, full upgrade fixture coverage, and manual screen-reader verification remain open. See the [release-readiness follow-up](docs/performance-4.1-release-readiness-followup.md).

## 4.0.4

### Changed

- **Requests can be up to 10 MiB**, set with `MAX_REQUEST_SIZE` (in MiB). Before, JSON bodies were limited to 100 KB, so a large configuration, such as an imported file of variables, could not be saved. A larger request is refused with 413. A reverse proxy in front of Tower may have a lower limit of its own.

### Fixed

- Saving constant variables delivers the configurations they apply to. Their deliveries to Kubernetes, SCP and Hooks failed with "The configuration no longer exists", for configurations saved since Tower started on that database; they now run like the deliveries of a saved configuration. Hooks on saved configurations are therefore also called when constant variables change, with the constant variables in their payload, as documented.

## 4.0.3

### Security

- **Allowed secret paths of Vault could be bypassed.** A Vault variable such as `secret/data/dev/../prod/db` started with an allowed path, but the request sent to Vault was for `secret/data/prod/db`: a user who can save a configuration or constant variables, and read it, could read any secret the Vault token can read. Versions 4.0.0 to 4.0.2 are affected, where allowed secret paths are used. References are now read strictly, and the request is made from what was authorized. Update, then look for variables that were used this way: see [SECURITY.md](SECURITY.md#updating-from-400402).
- **Tower sent the Vault token to wherever a redirect of Vault pointed.** Someone in control of the Vault server, or of a proxy in front of it, could get the token, and with it every secret it can read. All versions are affected. Tower now follows a redirect only to the same secret on the same server, or from `http` to `https` on the same host.
- An AWS secret that is not JSON is no longer quoted in errors, which showed the beginning of it, or all of it, in the server log and in the records of deliveries.
- **Filters could tell values of configurations the user may not see.** With custom permissions on a value, such as `PROD`, a user with **View configurations** only could find out the variables of its configurations, other than passwords, piece by piece: an expression (`$expr`) in a `filter`, or in the request for promotion candidates, failed or not depending on them. The request for promotion candidates could also run JavaScript in MongoDB. Versions before 4.0.3 are affected. Filters now accept only the fields and operators listed in [Filters](docs/reference/filters.md), and conditions are evaluated only on what the user may see.
- `GET /configurationModels/count` with a filter took the filter for the roles of the user: it counted without it, and could count values the user may not see. Duplicate values are refused without the message of the database.
- Marking a version for promotion through the API needs the Modify permissions of its values, as the interface already required.
- Headers of a Hook are no longer sent to another server its destination redirects to.
- Encrypted values of passwords are no longer returned when `fields` of a filter leaves out the type of variables, and a temporarily blocked user is refused with `?access_token=` too.
- **A request of about 100 KB could keep Tower busy for seconds, without signing in.** Tower removes credentials from requests before it records them in the audit log, also requests that are refused. Some of the patterns it used took time in proportion to the square of the length of a text: about 12 seconds for 100 KB, during which Tower answered no other request. Versions 4.0.0 to 4.0.2 are affected. The patterns now take time in proportion to the length, and remove exactly what they removed before.

- Tower sends a strict Content Security Policy: the interface loads and contacts only its own origin, without inline scripts or styles, and answers of the API run nothing when opened in a browser. See [SECURITY.md](SECURITY.md#browser-protections). A reverse proxy that adds scripts to Tower's pages no longer works.
- In development, Tower warns at start when other users of the computer can read its `.env` file. The documentation creates files with the master key readable only by their owner from the start.

### Before you update

- **Allowed secret paths of Vault compare whole parts of the path.** `secret/data/dev` allows `secret/data/dev/db/password`, and no longer `secret/data/development/...`. If you used the beginning of a name, such as `secret/data/billing-`, list the paths it stood for. [SECURITY.md](SECURITY.md#updating-from-400402) has a script that lists, before you update, the references that will be refused.
- **References that can be read in more than one way are refused with 400**, when saved and when read, also in saved versions, which stay as they are. In Vault: `.` and `..`, empty parts (`//`, or `/` at the start or the end), `%`, `\`, `?`, `#`, control characters, and a reference without both a path and the name of a value. Write the path as it is in Vault: a space as a space, not `%20`. In AWS: anything but a name or an ARN of a secret. In Azure: anything but letters, digits and `-`.
- **Redirects of Vault to another server are not followed.** A Vault address that is a standby server of a cluster, which redirects to the active one, no longer works: use the address of a load balancer or of the active server, or Vault's request forwarding (the default in Vault). Its Vault variables are then empty, as when Vault cannot be reached, and the server log says that a redirect was not followed.
- **Allowed prefixes are validated.** A prefix that is not valid, such as `secret/data/dev/*`, an empty one or one with `..`, is refused when saved; one saved before allows nothing. In AWS, a prefix of names no longer allows ARNs: list ARNs with a prefix that starts with `arn:`.
- **Filters accept only listed fields and operators.** Others, such as `$expr`, or a condition on `variables.value`, are refused with 400: see [Filters](docs/reference/filters.md). Scripts that search by values of variables must filter what they get. `POST /configurations/promotionCandidates` and `GET /constantVariables/findByDate` take only names of bases with a text or `null`.
- **Values of bases in saves must be texts**: `{"Version": 1}` is refused with 400, `{"Version": "1"}` is not.

## 4.0.2

### Changed

- The Docker image no longer includes npm, which Tower does not use, nor the vulnerabilities reported for the packages of npm. It has Alpine and Node.js only, and its base images are pinned by digest. Images built from Tower's that run `npm` must install it.
- The UI and the documentation website are neutral: selection, focus, links and switches are graphite or off-white, and color is kept for meaning (green for success, amber for warnings and unsaved changes, red for errors). HTTP methods in the audit log are neutral text.
- The sidebar shows only icons in windows narrower than 1280 px, and the section menu of Settings is above the content in windows narrower than 1440 px, so that lists and details keep their width.

### Fixed

- The focus of the keyboard is visible in menus of values, and is no longer cut off in lists and tables that scroll.
- Fields with a help text take their width in the row: the URL of an endpoint was narrow and left a large empty space above the template.

## 4.0.1

### Before you update

- **Audit records are kept indefinitely unless `AUDIT_TTL` is set.** The Docker image no longer sets `AUDIT_TTL=1`, which kept them one day: an installation that relied on it now keeps them, and its expiry index is removed at start. Set `AUDIT_TTL` to the number of days to keep. An `AUDIT_TTL` that is not a positive number of days stops Tower at start; unset, it no longer does.
- **JSON endpoints escape every value of text.** Values of every type except numbers and booleans are escaped as the inside of a JSON string, backslashes and line breaks included, not only double quotes; text and secrets of Vault, AWS and Azure too. A template that writes a text value without quotes, to insert JSON stored in it, must now parse it instead.

### Changed

- Saving an endpoint whose template cannot be parsed is refused with 400 and the reason; a saved template that cannot be rendered answers `GET /v1` with 500 and the reason. The template editors no longer close braces and quotes as you type.
- A `GET /v1` path that names a value that does not exist tries the next matching endpoint, as one without a configuration does, instead of answering 404.
- `TTL` defaults to 86400 seconds and `TOKEN_HEADERS` to none besides `Authorization`, as `backend/.env_template` describes; without them, sign-in tokens had no valid expiry and header authentication failed. Invalid values stop Tower at start.

### Fixed

- Mongoose no longer warns about duplicate indexes at start.
- The Archive shows dates in your language and time zone, as History does.
- The help of Hooks names the comment of a saved configuration `comment`, not `description`, also for after Hooks.
- The comments of `backend/.env_template` describe `HOST`, which listens on `::1` when not set.

## 4.0.0

### Before you update

- **`TOWER_MASTER_KEY` replaces `SECRET`, and Tower 3.x databases are not used.** Generate a key with `openssl rand -base64 32`, set it on every instance and keep it with the backups of the database: it wraps the keys, stored in the database, that encrypt secrets and sign tokens. Tower does not start without a valid key, with a key that is not the database's, or on a database of Tower 3.x, which it does not change. A conversion of 3.x data is not available yet: start 4.0 with a new database. `SECRET`, `ALLOW_HTTP_INITIALIZATION`, `POST /configurations/initialize`, `GET /configurations/initializationAllowed` and the page that set the key are removed. Access tokens of 3.x are not accepted.
- **Reads no longer return values of passwords.** `GET /configurations`, `/configurations/:id`, `/configurations/findByDate`, `/configurations/findVariable`, `/constantVariables` and their other reads return a password as `{ "name", "type": "password", "valueConfigured": true }` (with `"valueState": "unreadable"` when it cannot be decrypted, otherwise with a `"valueTag"`, equal for equal values, with which History, Archive and save conflicts say whether a password changed), never its value or ciphertext, and are not cached. Get a value with `POST /configurations/:id/reveal` or `POST /constantVariables/:id/reveal` and `{ "name": "..." }`; applications reading configurations keep using `GET /v1/...`, which is unchanged. To keep a password in a save, send `"source": { "id": "<saved version>", "name": "<its name there>" }` instead of `value`; a password with neither, or both, is refused with 400. Inherited constants carry `sourceId`, the version they come from.
- **Files of variables have a new format, without passwords by default.** Export to a file writes `{ "format": "tower/variables/2", "kind", "source", "passwords": "omitted", "variables" }`, each password as `"valueOmitted": true`. Export with passwords… (More actions) asks for a confirmation and is made by the server from the saved version: `POST /configurations/:id/export` or `POST /constantVariables/:id/export` with `{ "passwords": "included" }`, recorded in the audit log. Import checks the whole file first (at most 5 MiB and 10,000 variables; kind, names, types and values) and shows what changes before replacing the variables; a password without a value keeps the saved one of that name, or must be entered before saving. Files of Tower 3 are still imported.
- **Connection credentials, Vault tokens and sensitive Hook headers are bound to their server.** Changing the URL, host, port or user of an LDAP, Vault, SCP or Kubernetes connection, or the server of a Hook, requires entering its credentials again; a test of a connection uses a saved credential only for the server it was saved for.
- **Passwords are limited to 1024 bytes of valid text**, also `ADMIN_PASSWORD`; longer ones are refused with 400, and Tower does not start with such an `ADMIN_PASSWORD`. A value saved as a password is always hashed, also one that looks like a hash: a hash can no longer be copied into a member.
- **Sessions end when their time is up.** The server-side expiry of access tokens never applied before; now a token is refused once `TTL` seconds have passed since it was issued. Technical tokens do not expire.
- **The UI needs a newer browser:** Chrome or Edge 111, Firefox 128, Safari 16.4.
- **Credentials of connections are write-only.** `GET /connections`, `GET /connections/:id` and `PATCH /connections` no longer return LDAP, Vault, SCP, AWS, Azure and Kubernetes credentials, only `<field>Configured` (Vault tokens: `tokenConfigured`), with `<field>State: 'unreadable'` (`tokenState`) when it cannot be decrypted; the settings page then asks to enter it again. Scripts that read credentials back from the API have to keep them elsewhere. In `PATCH /connections`, leave a credential out to keep it, send `null` to remove it; an empty string is refused. See [backend/INTEGRATIONS.md](backend/INTEGRATIONS.md).
- `PATCH /connections` changes only the fields of each connection type, and empty strings of other fields are saved, no longer ignored. An `_id` of a connection of another type, or an unknown type, is refused.
- Kubernetes namespaces and Secret names that are not valid in Kubernetes are refused, and nothing is written for them; before, the request was sent as it was.
- **Saves name the version they are based on.** `POST /configurations` and `POST /constantVariables` require `basedOnVersion`: the latest version the change is based on, 0 when there is none. A change based on an older version is refused with 409 and `currentVersion`, and nothing is saved or delivered; before, the last save won. API clients that save configurations must read the latest version first.
- Saving a configuration needs `configurationModel.<base>.<name>.modify` for its models, where that role exists; before, view was enough.
- Saving constant variables that apply to configurations the user cannot see is refused with 403.
- **One matching rule for Kubernetes, SCP, Secrets Manager and Key Vault definitions:** a value matches only that value, `null` (Any value) matches every value, also none, and a base left out (Empty value only) matches only configurations without a value. Compared with 3.x: SCP `null` no longer means "no value", a Kubernetes definition without a value for a base matches configurations without one, and a Secrets Manager or Key Vault rule without a value matches only configurations without one. API clients must send `null` for Any value. See [backend/INTEGRATIONS.md](backend/INTEGRATIONS.md).

- **Hook headers are write-only when sensitive.** A sensitive header's value is encrypted and `GET /hooks` returns `valueConfigured` instead. In `PUT /hooks/:id/hookObject`, leave `value` out to keep a sensitive one; it must be entered again when the URL moves to another server. Authentication headers are always sensitive.
- **Hooks get no sensitive values by default.** Hooks leave out variables of type Password, Vault, AWS SM and Azure Key Vault; choose All variables on a Hook (`payload: 'all'`) to send them, passwords decrypted. Configuration · After create Hooks also get constant variables now, the same after a configuration save and a constant-variables save.

- **The audit API returns no credentials and matches only metadata.** `GET /audits` and `/audits/count` accept in `where` and `order` only `_id`, `entity`, `url`, `method`, `status`, `statusCode`, `date`, `user` and `userId`, with `like`, `ilike` and simple comparison operators; filters on `body`, `query` or `errorDescription` are refused with 400. Bodies, query parameters, paths and errors are returned without credentials; what cannot be checked is returned as `[REDACTED]`. `GET /audits` returns at most 1000 records, the newest first unless ordered otherwise. Removed values are now `[REDACTED]`, not `***`.
- **Errors are saved in the audit log as a summary:** the class of the error, its code, and its message only when it is one of Tower's own fixed texts. The outcome and HTTP status code are kept.

- **Blocked accounts are refused like a wrong password.** Signing in to a blocked or temporarily blocked account answers 401 "Invalid username or password", after the same work as a password check, instead of "User blocked" or "User temporary blocked", which told anyone that the username exists and is blocked. The server log says why (`Login refused: member <id> is blocked`). `POST /members/login` is sent with `Cache-Control: no-store`.

### Added

- Audit API: `GET /audits/events` (filtered, ordered and paged events, with the total), `GET /audits/events/:id` (an event with its query parameters, body and error, without credentials, saying what was removed or withheld) and `GET /audits/facets` (the entities, methods, status codes and users recorded).
- Audit records keep the name of the user, so events of deleted or renamed users still show who made them.
- Find path (Ctrl+K, or ⌘K on a Mac): finds saved configurations and levels of constant variables by their values or base names, and opens them. `GET /configurations/paths?q=&kind=&limit=` returns at most 50, only of what the user can see, and says when more match.
- Browse hierarchy: choose a path in columns, one per base, change several values before opening it, end it at any base to open its constant variables, and cancel without changing the page.
- Pinned and recent paths, kept for each user: pin the path shown with the star next to it; Find path lists pinned and recently opened paths before anything is typed. Only paths the user can open now are listed. `GET /pathPreferences`, `POST` and `DELETE /pathPreferences/pinned`, `POST /pathPreferences/recent`, and `POST /pathPreferences/cleanup` to remove paths of deleted models.
- When another version was saved while a configuration or constant variables were edited, saving keeps the changes and shows what the newer version changed, to save them over it or load it.
- `POST /connections/testConnection` with the `_id` of a saved connection tests with its saved credentials.
- **Deliveries** to SCP and Kubernetes are recorded, with their outcome (delivered, failed, unknown when no answer arrived, skipped, refused), never with the values sent; records are kept `EXECUTION_TTL` days (30 by default). Saving a configuration answers with `__delivery`, the deliveries it started, which the configuration page follows until they end. A Deliveries panel beside a configuration shows each destination with its latest delivery and the latest that succeeded, and can deliver the latest version again to one destination or all; a Deliveries page lists every delivery of the configurations the user may see. API: `GET /executions`, `GET /executions/count`, `GET /executions/destinations`, `POST /executions/redeliver`.
- Configuration · After create Hooks are recorded as deliveries (integration Hook) and can be delivered again; calls to the same method and URL run in order.
- Deliveries to the same destination run one after another, in the order they were started, also with several backend instances; a user who may no longer deliver a configuration when its delivery runs gets it refused.
- Every base of a connection definition offers Any value, Empty value only, or a value; SCP uploads no longer require a value for every base. Adding a base model changes no match.
- Deleting base models lists the connection definitions they limit before saving.
- **`tower-keys`** (`node dist/cli/keys.js`, also in the Docker image): status and verification of the keyring and of every stored secret, rotation of the master key, of the JWT key and of the data key (every stored secret re-encrypted, resumable), revocation of a retired JWT key, destruction of an unused data or search key, rebuilding the password index and rotating its search key; it runs only while Tower is stopped. Instances record a heartbeat in the new `instance` collection, and stop when the keyring changes under them. See `docs/tower-keys.md`.
- Health endpoints for the probes of Kubernetes: `GET /health/live` (the process answers, without checking the database) and `GET /health/ready` (connected to the database and not stopping). `GET /health` is unchanged. See `docs/kubernetes.md`.
- Vault tokens, the Vault shared token, and Secrets Manager and Key Vault rules can list allowed secret prefixes. Variables of the configurations they serve can refer only to secrets starting with one of them: saving a configuration or constant variables that refer to others is refused with 400, and such secrets are not read. Without prefixes, nothing changes.

### Changed

- The sign-in page is redesigned: the identity and a container centered, "Sign in" throughout, a show/hide button in the password field, messages in the page that tell apart wrong credentials, too many attempts, no connection, an unavailable server, a failed single sign-on and an expired session, and an Appearance choice of Light, Dark or System (also in the application). After an expired session, or opening a page without one, signing in returns to that page with its query.
- Change password, Page not found, You cannot see this page, the return from single sign-on and Connecting to Tower use the frame of the sign-in page. Change password shows and hides the passwords, says at the field what is missing or does not match, and the sign-in page then confirms the change. The values of a base say what the page shows, say when they cannot be loaded instead of showing none, and can save from the unsaved-changes dialog.
- Passwords of members are hashed with Argon2id (64 MiB, 3 passes, 4 lanes) instead of bcrypt, at most 4 at once, so a login needs up to 256 MiB more memory at peak. A failed login takes the same time whether the username exists or not. The `bcrypt` dependency is removed.
- Audit log: a search across all events (paths, entities, user names), filters for time range (Last 7 days at first), user, entity, method, outcome and HTTP status code, and the quick filters All requests, Exclude GET and Failed requests, kept in the URL. Five columns: time in your time zone with milliseconds, user (also deleted or anonymous), method, resource with its path, and the recorded outcome with its HTTP code; where they disagree, both are shown. Pages of 10 to 100 events with the total. Opening an event shows it beside the list (in a dialog in narrow windows): its time in UTC and your time zone, user, status, event ID and path, and its query parameters, request body and error details as read-only text without credentials, with what was removed or withheld said. Values can be copied; there is no way to reveal what was removed.
- New look of the UI, in both the light and the dark theme.
- The configuration page chooses values with a configuration path: only the values chosen are shown, each with its base name. Changing one value keeps the values after it; a value its restrictions no longer allow is marked with the reason, and the path is not opened until it is changed. A value opens the constant variables of its level. Links stay as they were.
- Archive and Time archive use the configuration path too: the path stays after a configuration is added, so the next one differs by one value; adding needs saved versions ("No saved versions" otherwise); Find path and Browse hierarchy select a configuration there instead of opening it.
- Unsaved changes ask with one dialog everywhere: Keep editing, Discard changes, or Save changes where the page can save them.
- NestJS 12, Tailwind CSS 4, and TypeScript 7 for type checks.
- SCP, Kubernetes, Secrets Manager and Key Vault connections with `enabled: false` are not used; ones without the flag are.
- Kubernetes requests time out after 30 seconds.
- **Find variable is redesigned.** Search in variable names, values or types, or in password values, with Contains (not case-sensitive), Exact match (case-sensitive) or a regular expression, in all contexts or within a configuration path. Results are shown as a tree of the configurations and constant-variable levels that match, with the count defined at each level and below it, or as a sortable table; each result opens its configuration or constants with the variable highlighted (`?variable=<name>` on the configuration page). Passwords in results are always `••••••••`, whatever their length.
- **Passwords are found only by Password values**, through fingerprints kept in the new `passwordIndex` collection (HMAC-SHA-256 with the search key of the keyring), by their exact value in the latest versions; their values are never returned. The password is sent in the body of `POST /configurations/findPassword` (`{ "password", "scope" }`), never in a URL, and the audit log records only that a password was searched for. It answers 503 when the index was built with another search key. Tower builds the index at startup when it is missing, before it accepts requests.
- `GET /configurations/findVariable` takes `target` (`name`, `value` or `type`), `match` (`contains`, `exact` or `regex`), `text` and an optional `scope` (JSON of base names to values, `null` for an empty value). A search in values no longer finds passwords, and `passwordValues` is no longer returned. The parameters of 3.x (`searchText`, `valueOrName`, `isRegex`) are still accepted, with their meaning: an exact or regular-expression search. Search text over 1000 characters is refused with 400, and the audit log no longer records it (it may be a value).
- The server log shows errors as their class, code and message, with credentials removed from the message, and the stack only for unexpected errors; error objects, which can hold requests, headers or the values that failed, are no longer logged whole.

### Fixed

- `GET /audits/count` counted records of all users when filtered by `user`.
- Error descriptions in the audit log may contain credentials, also in forms no pattern recognizes: they are now saved as a summary (class, code and only fixed messages), and older ones are withheld.
- With reduced motion requested, dialogs, menus and fades appear at once.
- Archive: changing the version of a column, and Time archive: changing the date of a column, loaded the configuration selected at that moment instead of the column's own.
- Archive and Time archive: a configuration shown at its first version had no column heading (path and version).
- Saving a configuration delivers to Kubernetes with constant variables and with Vault, AWS and Azure secrets resolved, as saving constant variables does.
- Deliveries no longer change the configuration they deliver: SCP and Kubernetes could alter each other's content, and secrets resolved twice were sent to AWS as secret names.
- Saving the first constant variables of a scope delivers the configurations they apply to.
- Kubernetes templates escape quotes in JSON as endpoints do, and `{Base}` is replaced in every place of a Secret name.
- Kubernetes namespaces and Secret names are encoded in URLs.
- Errors of Secrets Manager and Key Vault are reported, and a Key Vault variable without a matching connection no longer fails the request.
- Changes of an unknown connection type are refused; before, they could change a Kubernetes connection.

## 3.8.0

### Before you update

- **Update to 3.7.0 first.** 3.7.0 can read secrets saved by 3.8.0, older versions cannot, so after the update it is possible to go back only to 3.7.0.

### Added

- Login with Google and GitHub, limited to Google Workspace domains and GitHub organizations. See `SSO_GOOGLE_*` and `SSO_GITHUB_*` in [.env_template](backend/.env_template).
- Logins, and all changes of users, are saved in the audit log.
- `GET /health` and a health check of the Docker image.

### Changed

- Secrets are encrypted with AES-256-GCM. Already saved secrets are still readable and are changed to the new format when they are saved again.
- The login page shows only configured login methods.
- New SSO users are told that an administrator has to give them access.
- The UI tells apart an unavailable server and a missing encryption key.
- Tower finishes current requests when it is being stopped.

### Fixed

- The first variable of an empty configuration can be added in the UI.

## 3.7.0

Fixes security issues, update as soon as possible.

### Before you update

- Back up the database and keep the current value of `SECRET`.
- All users have to log in again.
- Set `TRUST_PROXY` if Tower is behind a reverse proxy.

### Changed

- The UI keeps the session in a cookie which scripts cannot read. API clients use tokens as before.
- `?access_token=` in URLs is not accepted, unless `ALLOW_QUERY_TOKEN=true`.
- `/explorer` is not available in production, unless `ENABLE_SWAGGER=true`.
- `POST /configurations/initialize` is not available, unless `ALLOW_HTTP_INITIALIZATION=true`. Set `SECRET` instead.
- URLs of endpoints are matched exactly and are no longer regular expressions.
- SCP connections use the configured port and remember the key of the server after the first transfer.
- Secrets are not saved in the audit log. Older entries may contain them: remove these entries and change the secrets.
- The password of `admin`, if `ADMIN_PASSWORD` is not set, is random and written to the log when Tower is started for the first time.

### Fixed

- `GET /v1/...?version=N` returns the selected version.
