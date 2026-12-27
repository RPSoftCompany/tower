# Azure Key Vault

Configurations can hold **Azure** variables: references to secrets of an Azure Key Vault. Tower reads the secret each time the configuration is read or delivered; the value is never stored in Tower.

## Before you start

- A Key Vault, and a Microsoft Entra application, with a client secret, that Tower authenticates as.

## Setting it up

In **Settings → Connections → Key Vault**:

1. Select **Add connection**, and enter the **Key Vault name**, such as `acme-prod`. The **Key Vault URL** follows: **Use standard URL** writes `https://acme-prod.vault.azure.net` for the public cloud.
2. Under **Application credentials**, enter the **Directory (tenant) ID**, the **Application (client) ID** and the **Client secret**: its value, not its identifier.
3. **Test** requests a secret that does not exist: it checks the credentials, not access to your secrets.
4. Under **Configuration rules**, **Add rule** for the configurations that use this Key Vault. Optionally, enter **Allowed secret prefixes**.
5. Select **Save changes**.

A connection without rules is not used.

## The variables

An **Azure** variable has the name of the secret, such as `billing-db-password`. Tower reads its current version. Names have only letters, digits and `-`; anything else is refused with 400.

## Permissions

Give the application only reading secrets, on this Key Vault:

- with Azure RBAC, the role **Key Vault Secrets User**, scoped to the Key Vault;
- with access policies, the secret permission **Get**.

## How it behaves

- Tower uses the first connection, in the list's order, with a rule that matches the configuration, and does not try the others.
- **Azure** variables are read at the same time, after Vault variables.
- All secrets of a configuration together have 5 seconds, set with `SECRETS_TIMEOUT`. Retries for an Azure that is busy or failing can take longer: the answer is then 504.

## When it fails

- No connection matches the configuration: the variable keeps its value, the **name of the secret**.
- The secret does not exist: reading the configuration answers 400, and deliveries fail.
- Azure refuses the application or the access, or is not available: reading the configuration answers 502, and deliveries fail.
- Azure, or the sign-in of Microsoft Entra, does not answer in time: reading the configuration answers 504, and deliveries fail.
- A reference outside the allowed prefixes: saving answers 400, naming the variable.

These answers name the variable, and do not repeat Azure's message. The server log has the connection and the kind of failure.

## Troubleshooting

| Symptom | Check |
|---|---|
| The application gets the secret's name | A rule of an enabled connection matches the configuration |
| 502, access was denied | The client secret is valid and has not expired; the application's role or access policy on this Key Vault |
| 400, the secret does not exist | The name of the secret, and the Key Vault of the connection |
| The test fails at sign-in | The tenant, the client ID, and that the secret is its value and has not expired |

## Security

- Use one Key Vault, or at least one connection with its own application, per environment.
- Use **Allowed secret prefixes** on each rule: without them, users who can change a configuration can refer to any secret the application can read. A prefix is the beginning of the name, whatever its case, so end it with a separator: `prod` also allows `production-db`.
- Client secrets expire: replace them in Tower before they do.
