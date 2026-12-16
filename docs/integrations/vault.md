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
- Vault variables are read one after another, before **AWS** and **Azure** variables.

## When it fails

The variable gets an **empty value**, without an error, when:

- Vault is turned off, or no token applies to the configuration;
- the server cannot be reached, or refuses the token;
- the secret, or the value in it, does not exist.

A reference outside the allowed paths is refused: saving the configuration answers 400 and names the variable, and reading it answers 400. So is a reference that is not valid. Nothing is requested from Vault then, for any variable of the configuration.

Tower follows a redirect only to the same secret on the same server, or from `http` to `https` on the same host. A standby server of a cluster that redirects to the active one is not followed: use the address of a load balancer or of the active server, or Vault's request forwarding.

## Troubleshooting

| Symptom | Check |
|---|---|
| The value is empty | The path includes `/data/` after the mount; the last part is the name of a value of the secret; the token's policy allows `read` on it |
| Only some configurations get it | A token exists for one of their values; with a shared token, that it is turned on |
| Saving says a secret is not allowed | The path is one of the token's allowed secret paths, or below one |
| Saving says a reference is not valid | The path is written as it is in Vault, with the name of the value at the end |

## Security

- Prefer **per-base-value tokens**: a token for `PROD` cannot be used by `TEST` configurations.
- **Allowed secret paths** limit what variables can refer to, separated by commas, such as `secret/data/prod/`. They compare whole parts of the path: `secret/data/prod` allows everything below it, but not `secret/data/production`; `*` is not a pattern. Until 4.0.2 they compared text, so `secret/data/prod` did allow `secret/data/production`: before updating, see [Updating from 4.0.0–4.0.2](https://github.com/RPSoftCompany/tower/blob/master/SECURITY.md#updating-from-400402). Without them, a user who can change a configuration can refer to any secret the token can read, and read it through Tower.
- Tokens are encrypted in Tower's database, and never shown again.
