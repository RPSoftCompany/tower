# Troubleshooting

Start with the log of Tower: it says why it does not start, and logs failed requests. `LOG_LEVEL=["log","error","warn","debug"]` adds details. See also the troubleshooting sections of each [integration](../integrations/index.md).

## Tower does not start

| Message | Cause and fix |
|---|---|
| `TOWER_MASTER_KEY is not set` | Set it: see [The master key](installation.md#the-master-key) |
| `TOWER_MASTER_KEY must be 32 bytes in standard Base64` or `… is not a canonical Base64 encoding of 32 bytes` | The key was changed while copying it: use the value of `openssl rand -base64 32`, 44 characters ending with `=` |
| `TOWER_MASTER_KEY does not match this database` | The database was created with another key: use that one, or the one of the backup |
| `DATABASE_URL is not set` | Set it |
| `Tower is not compatible with a single node MongoDB deployment: use a replica set` | Run MongoDB as a replica set, even of one member, and name it in `DATABASE_URL`, such as `?replicaSet=rs0` |
| `This database was created by Tower 3.x or has no keyring…` | Tower 4.0 needs a new database: see [Before you update](https://github.com/RPSoftCompany/tower/blob/master/CHANGELOG.md#before-you-update) |
| `An offline key operation is incomplete: run tower-keys status`, or a key with a status to check | A key rotation was interrupted: see [Managing keys with tower-keys](../tower-keys.md) |

The Docker image's health check, `GET /health`, answers 503 while the database cannot be reached.

## Nobody can sign in

| Symptom | Cause |
|---|---|
| Every request with a token answers 401 | `TOKEN_HEADERS` is not set: set it to `["Authorization"]` |
| Signing in fails, or tokens do not work as they should | `TTL` is not set: set it, such as to `86400` |
| `Too many sign-in attempts` | Failed sign-ins from that address exceeded `LOGIN_FAILURES_LIMIT` in 15 minutes. Behind a proxy without `TRUST_PROXY`, every client has the proxy's address |
| One user is refused with a valid password | The user is blocked for `BLOCK_USER_AFTER_INVALID_PASS_TIMEOUT_SECONDS` after failed attempts, or blocked by an administrator |
| The password of `admin` is lost | Another administrator resets it in **Settings → Users and permissions → Users** |

## Single sign-on

| Symptom | Cause |
|---|---|
| No **Sign in with SSO** button | One of `OIDC_ISSUER_BASE_URL`, `OIDC_CLIENT_ID`, `OIDC_SECRET`, `OIDC_SECRET_PRIVATE_KEY`, and `OIDC_CALLBACK_HOST` or `OIDC_CALLBACK_HOST_OVERWRITE`, is missing |
| No Google or GitHub button | Its client ID, secret or allowed domains or organizations, or the callback host, is missing |
| `SSO username is missing, check OIDC_USERNAME_SOURCE_FIELD` | The claim named there is not in the provider's token |
| The provider refuses the redirect | The callback URL registered at the provider differs from Tower's: see [Sign-in methods](../administration/sign-in.md#single-sign-on) |
| The user signs in, but sees nothing | New single sign-on users are in no group: add them to groups |

## The interface

| Symptom | Cause |
|---|---|
| `Cannot GET /` | `NODE_ENV` is not `production`, so the interface is not served |
| `Tower cannot be reached` | Tower is not running, or a proxy does not forward to it |
| A configuration or value is missing | The user lacks its custom permission: see [Roles](../reference/roles.md#roles-of-values) |

## Applications

See the answers of `/v1` in [Endpoints and templates](../administration/endpoints-and-templates.md#checking-an-endpoint), and [Configuration resolution](../introduction/resolution.md) for each step.

## Deliveries and Hooks

The outcome and the reason of each delivery are on the **Deliveries** page. Hooks that are not recorded there, the before Hooks and those of values and constant variables, are written to the log.
