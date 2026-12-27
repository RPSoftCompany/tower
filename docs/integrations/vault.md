# HashiCorp Vault

Configurations can hold **Vault** variables: references to secrets in a HashiCorp Vault key/value store, version 2. Tower reads the secret each time the configuration is read or delivered; the value is never stored in Tower.

## Before you start

- A Vault server that Tower can reach, with a KV version 2 secrets engine.
- One token, or one per value of a base, such as one per environment, with a policy that reads the secrets Tower needs.

## Setting it up

In **Settings → Connections → Vault**:

1. Turn on **Allow Tower to read Vault variables**.
2. Enter the **URL** of the server, such as `https://vault.acme.example:8200`. **Test** checks that it responds; it does not check tokens.
3. Choose the tokens, under **Tokens**:
   - **Shared token**: one token for every configuration.
   - **Per-base-value tokens**: **Add token**, choose a base and a value, such as `Environment: PROD`, and enter its token. Configurations use the tokens of their values.
4. Optionally, enter **Allowed secret paths** for each token: see [Security](#security).
5. Select **Save changes**.

## The variables

The value of a Vault variable is the API path of the secret, then the name of the value in it. For the value `password` of the secret `billing/db`, in the engine mounted at `secret`:

```
secret/data/billing/db/password
```

Tower requests `GET <URL>/v1/secret/data/billing/db` with the token, and uses the value `password` of the secret's data.

Write the path as it is in Vault, not encoded: a space is a space. Tower refuses, with 400, a reference that could be read in more than one way: with `.` or `..` as a part, an empty part (`//`, or `/` at the start or the end), `%`, `\`, `?`, `#` or control characters.

## Permissions

Each token needs only to read the secrets of its configurations. For production:

```hcl
path "secret/data/prod/*" {
  capabilities = ["read"]
}
```

## How it behaves

- With per-base-value tokens, Tower tries the tokens of the configuration's values one after another, and uses the first that returns the value.
- Vault variables are read up to 10 at the same time, before **AWS** and **Azure** variables.
- All secrets of a configuration together have 5 seconds, set with `SECRETS_TIMEOUT`.

## When it fails

A secret that cannot be read fails the whole configuration: nothing is served, and nothing is delivered, so a destination keeps what it has. The answer names the variable, and the delivery records the same reason:

| Status | Reason |
|---|---|
| 400 | The secret, or the value in it, does not exist |
| 502 | Vault refuses the token, or the token may not read the secret. Vault also answers this way for a path that no policy of the token covers, such as a mistyped one |
| 502 | Vault is not available: no connection, a certificate that is not trusted, too many requests, a server error, or a sealed Vault |
| 504 | Vault did not answer in time |

With several tokens, this happens only when none of them returns the value. The server log has the connection and the reason, never the path.

The variable gets an **empty value**, without an error, only when Vault is turned off, or no token applies to the configuration. A value that is empty in Vault is served as it is.

Until 4.1.0, all of these gave an empty value.

A reference outside the allowed paths is refused: saving the configuration answers 400 and names the variable, and reading it answers 400. So is a reference that is not valid. Nothing is requested from Vault then, for any variable of the configuration.

Tower follows a redirect only to the same secret on the same server, or from `http` to `https` on the same host. A standby server of a cluster that redirects to the active one is not followed: use the address of a load balancer or of the active server, or Vault's request forwarding. Otherwise Vault is not available, with 502.

## Troubleshooting

| Symptom | Check |
|---|---|
| The value is empty | Vault is turned on, and a token applies to the configuration; the value is not empty in Vault |
| 400, the secret does not exist | The path includes `/data/` after the mount; the last part is the name of a value of the secret |
| 502, access was denied | The token is valid; its policy allows `read` on the path |
| 502, not available, or 504 | Tower reaches the server, and trusts its certificate; Vault is not sealed |
| Only some configurations get it | A token exists for one of their values; with a shared token, that it is turned on |
| Saving says a secret is not allowed | The path is one of the token's allowed secret paths, or below one |
| Saving says a reference is not valid | The path is written as it is in Vault, with the name of the value at the end |

## Security

- Prefer **per-base-value tokens**: a token for `PROD` cannot be used by `TEST` configurations.
- **Allowed secret paths** limit what variables can refer to, separated by commas, such as `secret/data/prod/`. They compare whole parts of the path: `secret/data/prod` allows everything below it, but not `secret/data/production`; `*` is not a pattern. Until 4.0.2 they compared text, so `secret/data/prod` did allow `secret/data/production`: before updating, see [Updating from 4.0.0–4.0.2](https://github.com/RPSoftCompany/tower/blob/master/SECURITY.md#updating-from-400402). Without them, a user who can change a configuration can refer to any secret the token can read, and read it through Tower.
- Tokens are encrypted in Tower's database, and never shown again.
