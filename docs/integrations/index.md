# Connecting applications

Applications get their configurations from Tower in two ways:

- **They read them** over HTTP, from the `/v1` endpoints, when they start or whenever they need. See [Your first application integration](../getting-started/first-integration.md) and [Endpoints and templates](../administration/endpoints-and-templates.md).
- **Tower delivers them** when they are saved: to a [Kubernetes Secret](kubernetes.md), or as a file uploaded to a server over [SCP](scp.md). [Hooks](hooks.md) notify other systems of saves.

Secrets can stay in [HashiCorp Vault](vault.md), [AWS Secrets Manager](aws-secrets-manager.md) or [Azure Key Vault](azure-key-vault.md): configurations hold references to them, which Tower reads when a configuration is read or delivered.

All of them are set up by administrators, in **Settings**.

## Which configurations a connection serves

Connections to AWS Secrets Manager, Azure Key Vault, Kubernetes and SCP have **rules** or **definitions** that choose the configurations they serve, with a condition for each base:

| Condition | Matches |
|---|---|
| A value, such as `PROD` | Configurations with that value |
| **Any value** | Every configuration, also those without a value for the base |
| **Empty value only** | Configurations without a value for the base |

A configuration matches when it meets the condition of every base. A base added later is **Empty value only** in existing rules: they keep matching the configurations they matched.

Vault tokens are chosen by values of bases instead; Hooks serve every configuration.

## Deliveries

Saving a configuration delivers it to every Kubernetes and SCP destination whose definitions match it; saving constant variables delivers again the configurations they apply to. Deliveries run in the background, one after another for each destination, and each is recorded with its outcome: see [Deliveries](../user-guide/deliveries.md).

- A delivery uses the saved version, with the constant variables and secrets as they are when it runs.
- It is checked again when it runs: the user who saved must still be allowed to change the configuration, otherwise it is **Refused**; the definition must still match, otherwise it is **Skipped**.
- Nothing is retried by itself: **Deliver again** sends the latest version again.
- Saving connection settings delivers nothing, and deleting a connection or a definition deletes nothing at the destination.

## Credentials

Credentials of connections, such as tokens, keys and passwords, are encrypted in the database, and never sent back to the browser: the settings say **The credential is hidden.**, with **Replace**. Changing the account, such as the access key ID or the application, keeps the saved secret until you replace it too, and says so.

Give each connection its own credential, allowed only what Tower needs: each page below says what that is.
