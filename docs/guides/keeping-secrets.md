# Keeping secrets

Applications need secrets: database passwords, API keys, certificates. Tower can keep them itself, as **Password** variables, or refer to them in a secret store. See [Passwords and secrets](../user-guide/passwords-and-secrets.md).

## Choosing

| | Password variable | Vault, AWS or Azure variable |
|---|---|---|
| Where the value is | Tower's database, encrypted | The secret store; Tower keeps the reference |
| Who can read it in Tower | Users who can view the configuration, with **Show value**, recorded in the audit log | Nobody: Tower shows the reference |
| Changing it | Save a new version in Tower | Change it in the store; Tower reads the new value at the next read |
| Versions | Each version keeps its value | The store's own versioning |
| Needs | Nothing more | A connection, credentials and permissions in the store |

Acme Logistics keeps production secrets in Vault, so that the security team rotates them without Tower, and nobody reads them in Tower. Test environments use Password variables, which developers may see.

## Secret stores, safely

A user who can change a configuration chooses which secret its variables refer to, and Tower reads it with its own credentials. Without limits, a developer could refer to a production secret from a test configuration, and read it from the test endpoint. Prevent that:

1. **Separate credentials per environment.** In Vault, use **Per-base-value tokens**: a token for `PROD` that only production configurations use. For AWS and Azure, one connection per environment, each with its own credentials, and rules that match only that environment.
2. **Allowed prefixes.** Give each token or rule the paths or names it may read, such as `secret/data/prod/`. Tower then refuses to save, or read, a reference outside them.
3. **Least privilege in the store.** Each credential reads only the secrets of its environment: see the permissions of [Vault](../integrations/vault.md#permissions), [AWS Secrets Manager](../integrations/aws-secrets-manager.md#permissions) and [Azure Key Vault](../integrations/azure-key-vault.md#permissions).

## Password variables, safely

- Restrict who can view configurations with secrets, with [custom permissions](../administration/users-and-groups.md#custom-permissions): viewing a configuration lets a user reveal its passwords.
- Passwords are left out of exports, unless exported with passwords; that export asks for a confirmation and is recorded.
- They are encrypted with the master key of the installation: keep it as safely as the database. See [Installing Tower](../operations/installation.md).

## Where secrets end up

Wherever the configuration goes, the secrets go too, in clear text: in the answers of `/v1` endpoints, in Kubernetes Secrets and in files uploaded over SCP. Protect those destinations, and their logs, as you would protect the secrets.
