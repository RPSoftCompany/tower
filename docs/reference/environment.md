<!-- Written by docs/scripts/env-reference.mjs from backend/.env_template and docs/scripts/env-notes.json: change those, then run npm run env-reference. -->

# Environment settings

Tower is set up with environment variables. It also reads them from a file `.env` in its working directory, if there is one; variables already set take precedence. `backend/.env_template` lists them with comments, and the Docker image uses it as its `.env`: its values apply unless you set others.

For each setting: its value in the template, so in the Docker image, and what Tower does when it is not set at all, as verified in the code. Settings marked **Required** or **Keep it set** must have a value.

`npm run env-reference -- --check`, in `docs/`, fails when the backend reads a setting this page does not list, when it lists one the backend no longer reads, or when the page is out of date. The continuous integration runs it.

## Server

| Setting | In the template | When not set |
|---|---|---|
| `PORT`<br>Tower port. Port on which tower will be exposed | `3000` | `3000` |
| `HOST`<br>Tower host. Host on which tower will be exposed. 0.0.0.0 listens on every network interface, which a container needs | `0.0.0.0` | `::1`: only this computer. The template, so the Docker image, sets `0.0.0.0`: every network interface. |
| `SSL_KEY_PATH`<br>SSL key path path to the ssl key | Not set | HTTP. HTTPS needs both `SSL_KEY_PATH` and `SSL_CERT_PATH`. |
| `SSL_CERT_PATH`<br>SSL cert path path to the ssl certificate | Not set | HTTP. HTTPS needs both `SSL_KEY_PATH` and `SSL_CERT_PATH`. |
| `TRUST_PROXY`<br>Trust proxy. Set it if Tower is behind a reverse proxy, otherwise all clients have the IP address of the proxy. Number of proxies in front of Tower or their IP addresses, see https://expressjs.com/en/guide/behind-proxies.html | Not set | No proxy is trusted. A number of proxies, `true`, or addresses. |
| `MAX_REQUEST_SIZE`<br>Largest request. Largest body of a request, in MiB. A reverse proxy in front of Tower has a limit of its own | Not set | `10` MiB, enough to save a file of variables at the limit of an import (5 MiB). A larger request is refused with 413. Tower does not start if it is not a positive number. A configuration is a document of MongoDB, which can hold at most 16 MB. |
| `SECRETS_TIMEOUT`<br>Time for secrets. Longest time to read all secrets of a configuration from Vault, AWS Secrets. Manager and Azure Key Vault, in seconds. After it, the configuration is not served or delivered | Not set | `5` seconds. The request is answered with 504 after it. Reads still open when Tower is told to stop end after at most 3 seconds, whatever this is set to. Tower does not start if it is not a positive number, at most 3600. |
| `CORS`<br>CORS. Enables or disables Cross-origin resource sharing (CORS) | `false` | Off, unless `NODE_ENV` is `development`. Only `true` turns it on. |
| `ENABLE_SWAGGER`<br>Enable the API documentation (/explorer) in production | `false` | `false`. `/explorer` is also available whenever `NODE_ENV` is not `production`. |
| `LOG_LEVEL`<br>Log level array. Available levels are log, error, warn, debug, verbose | `["log","warn","error"]` | `["log","warn","error"]` |
| `NODE_ENV`<br>Not in the template. `production` serves the web interface from `client/` and hides `/explorer` unless `ENABLE_SWAGGER` is `true`; `development` turns on CORS for the interface's development server. The Docker image sets `production`. | Not listed | `/explorer` is available, and the web interface is not served. |

## Database and keys

| Setting | In the template | When not set |
|---|---|---|
| `DATABASE_URL`<br>Mongo database url. Uses standard mongodb connection string format https://www.mongodb.com/docs/manual/reference/connection-string | `mongodb://127.0.0.1:27017/Test` | **Required.** Tower does not start. MongoDB must be a replica set. |
| `TOWER_MASTER_KEY`<br>Master key. Required 32 random bytes in Base64, generate it with: openssl rand -base64 32. It protects the keys that encrypt secrets and sign tokens: keep it out of version control and logs, and keep it with the backups of the database. All instances use the same key. Without the key the data cannot be read. Tower does not start if it is missing, invalid or not the database's key | Not set | **Required.** Tower does not start. Exactly 32 bytes in standard Base64: 44 characters, ending with `=`. |
| `ADMIN_PASSWORD`<br>Admin password. Password of the user admin, used only when Tower is started for the first time | Not set | A random password, written once to the log. Used only when the database is new. |
| `SECRET`<br>Not in the template. The setting of Tower 3.x: Tower 4.0 ignores it, warns at start, and removes it from its environment. | Not listed | Nothing |

## Tokens

| Setting | In the template | When not set |
|---|---|---|
| `TTL`<br>Time to live. Number of seconds all access tokens are valid | `86400` | `86400`, one day. Tokens of technical users never expire. Tower does not start if it is not a whole number of seconds. |
| `TOKEN_HEADERS`<br>Token headers array. Array of HTTP headers, where Tower will search for authorization tokens, besides Authorization, which it always searches | `["Authorization"]` | Only `Authorization`, which is always read, besides the headers listed. Tower does not start if it is not a JSON array of names. |
| `ALLOW_QUERY_TOKEN`<br>Allow tokens in URLs (?access_token=...). They are often saved in logs | `false` | `false` |

## Failed sign-ins

| Setting | In the template | When not set |
|---|---|---|
| `BLOCK_USER_AFTER_INVALID_PASS`<br>Block user after a few invalid login attempts functionality works only if set to "true" | `true` | `true`: on. Only `true` turns it on. |
| `BLOCK_USER_AFTER_INVALID_PASS_ATTEMPTS_COUNT`<br>Number of times a user would need to use invalid password to block the account | `3` | `3` |
| `BLOCK_USER_AFTER_INVALID_PASS_TIMEOUT_SECONDS`<br>How long the account would be blocked in seconds | `900` | `900` |
| `LOGIN_FAILURES_LIMIT`<br>Number of failed logins from one IP address, within 15 minutes, after which new logins from it are rejected. 0 disables the limit | `50` | `50`. `0` turns the limit off. |

## Records

| Setting | In the template | When not set |
|---|---|---|
| `AUDIT_TTL`<br>Audit time to live. Indicates the number of days Tower will store audit data. If not set, audit data is kept indefinitely | Not set | Records are kept indefinitely. Removing it from an installation also removes the expiry of the records kept. Tower does not start if it is not a positive number. |
| `EXECUTION_TTL`<br>Delivery records time to live. Indicates the number of days Tower keeps records of deliveries of configurations to SCP and Kubernetes | `30` | `30` days |

## Hooks

| Setting | In the template | When not set |
|---|---|---|
| `HOOKS_ALLOWED_HOSTS`<br>Hosts that hooks can call, separated with commas | Not set | Any host |
| `HOOKS_ALLOW_LINK_LOCAL`<br>Allow hooks to call link-local addresses, for example, the metadata service of a cloud provider | `false` | `false` |

## Single sign-on

| Setting | In the template | When not set |
|---|---|---|
| `TOWER_PUBLIC_URL`<br>Public HTTPS origin for SSO redirects. HTTP only on loopback. | Not set | Fall back to the legacy callback host settings. Without either origin, SSO is unavailable. |
| `TOWER_IDP_TRUST`<br>Exact HTTPS identity provider origins and optional private network ranges. | Not set | Only built-in endpoints. Generic OIDC requires explicit trust for each origin, including during import. |
| `OIDC_ISSUER_BASE_URL`<br>OIDC provider base URL | Not set | Required only for legacy OIDC import. |
| `OIDC_CLIENT_ID`<br>OIDC client Id | Not set | Required only for legacy OIDC import. |
| `OIDC_SECRET_PRIVATE_KEY`<br>One-time legacy OIDC import. Shared secret or path to a PEM certificate. | Not set | Required only for legacy OIDC import. Selects HS256 (shared secret) or RS256 (PEM). |
| `OIDC_SECRET`<br>Legacy OIDC transaction secret, at least 32 characters | Not set | Required only for legacy OIDC import. |
| `OIDC_CALLBACK_HOST`<br>OIDC callback host | Not set | No legacy host fallback. TLS is inferred from SSL_KEY_PATH and SSL_CERT_PATH. |
| `OIDC_CALLBACK_HOST_OVERWRITE`<br>OIDC base URL, overwrites the callback host /sso/callback is added automatically | Not set | Use OIDC_CALLBACK_HOST for the legacy origin. |
| `OIDC_USERNAME_SOURCE_FIELD`<br>OIDC username source field. Use a claim that is unique and that users cannot edit | Not set | Required only for legacy OIDC import. Use a unique claim controlled by the issuer. |
| `SSO_GOOGLE_CLIENT_ID`<br>One-time import for Google. All 3 variables and the public origin have to be set. Callback URL: &lt;callback host>/sso/google/callback | Not set | Required only for legacy Google import. |
| `SSO_GOOGLE_CLIENT_SECRET`<br>One-time import for Google. All 3 variables and the public origin have to be set. Callback URL: &lt;callback host>/sso/google/callback | Not set | Required only for legacy Google import. |
| `SSO_GOOGLE_ALLOWED_DOMAINS`<br>Comma separated Google Workspace domains whose users can log in | Not set | Required only for legacy Google import. |
| `SSO_GITHUB_CLIENT_ID`<br>One-time import for GitHub. All 3 variables and the public origin have to be set. Callback URL: &lt;callback host>/sso/github/callback | Not set | Required only for legacy GitHub import. |
| `SSO_GITHUB_CLIENT_SECRET`<br>One-time import for GitHub. All 3 variables and the public origin have to be set. Callback URL: &lt;callback host>/sso/github/callback | Not set | Required only for legacy GitHub import. |
| `SSO_GITHUB_ALLOWED_ORGANIZATIONS`<br>Comma separated GitHub organizations whose members can log in | Not set | Required only for legacy GitHub import. |

## Set by the environment

| Setting | In the template | When not set |
|---|---|---|
| `HOSTNAME`<br>Not in the template. Set by the operating system or the container: recorded with the instances that use the keys, to tell them apart. | Not listed | Recorded empty |
