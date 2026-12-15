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

## Permissions

Each token needs only to read the secrets of its configurations. For production:

```hcl
path "secret/data/prod/*" {
  capabilities = ["read"]
}
```

## How it behaves

- With per-base-value tokens, Tower tries the tokens of the configuration's values one after another, and uses the first that returns the value.
- Vault variables are read one after another, before AWS Secrets Manager and Azure Key Vault variables.

## When it fails

The variable gets an **empty value**, without an error, when:

- Vault is turned off, or no token applies to the configuration;
- the server cannot be reached, or refuses the token;
- the secret, or the value in it, does not exist.

A reference outside the allowed paths is refused: saving the configuration answers 400 and names the variable, and reading it answers 400.

## Troubleshooting

| Symptom | Check |
|---|---|
| The value is empty | The path includes `/data/` after the mount; the last part is the name of a value of the secret; the token's policy allows `read` on it |
| Only some configurations get it | A token exists for one of their values; with a shared token, that it is turned on |
| Saving says a secret is not allowed | The path starts with one of the token's allowed secret paths |

## Security

- Prefer **per-base-value tokens**: a token for `PROD` cannot be used by `TEST` configurations.
- **Allowed secret paths** limit what variables can refer to, separated by commas, such as `secret/data/prod/`. Without them, a user who can change a configuration can refer to any secret the token can read, and read it through Tower.
- Tokens are encrypted in Tower's database, and never shown again.
