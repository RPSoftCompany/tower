# Security

Tower holds the configurations of applications, and their secrets: who can reach it, and who can change it, matters as much as how it stores them.

## The sources

- [Security policy](policy.md): how to report a vulnerability, what Tower protects and how, and the limits it accepts on purpose.
- [Cryptography of Tower 4.0](../cryptography-4.0.md): the design of the keys, the encryption of stored secrets and the signing of tokens.
- [Managing keys with tower-keys](../tower-keys.md): rotating the keys.

This page does not repeat them: it lists what to set up, with links to the details.

## Checklist for an installation

### Network

- Serve Tower over **HTTPS**: with `SSL_KEY_PATH` and `SSL_CERT_PATH`, or behind a proxy that does, with `TRUST_PROXY` set so that limits of failed sign-ins apply to the clients, not to the proxy. See [Installing Tower](../operations/installation.md#https-and-access-from-other-computers).
- Keep `ALLOW_QUERY_TOKEN` at `false`: tokens in URLs end up in logs.
- Keep `CORS` at `false`, and `ENABLE_SWAGGER` at `false` with `NODE_ENV=production`.
- Limit the hosts Hooks can call with `HOOKS_ALLOWED_HOSTS`, and keep `HOOKS_ALLOW_LINK_LOCAL` at `false`.

### Keys and database

- Generate `TOWER_MASTER_KEY` for this installation, keep it in a secret store, out of version control and images, and **with the backups** of the database. See [Backups and restore](../operations/backups.md).
- Give the database credentials only to Tower: write access to the database is full access to Tower.
- Protect the server log like the database: it may hold values of failed requests.

### Users and permissions

- Change the password of `admin` at the first sign-in, and give other administrators their own accounts.
- Keep `BLOCK_USER_AFTER_INVALID_PASS` on, and `LOGIN_FAILURES_LIMIT` above `0`.
- Restrict production values with [custom permissions](../administration/users-and-groups.md#custom-permissions), and give their modify permissions to few groups. See [Access per team and application](../guides/access-per-team.md).
- Give each application its own technical user, with only the view permissions it needs; give it a new token when it may have leaked.
- Prefer access tokens to Basic authentication for applications.

### Secrets

- Use separate credentials per environment for Vault, AWS and Azure, with **allowed prefixes**. See [Keeping secrets](../guides/keeping-secrets.md).
- Give each connection the least privilege its page describes: [Vault](../integrations/vault.md#permissions), [AWS Secrets Manager](../integrations/aws-secrets-manager.md#permissions), [Azure Key Vault](../integrations/azure-key-vault.md#permissions), [Kubernetes](../integrations/kubernetes.md#permissions), [SCP](../integrations/scp.md#permissions).
- Enter the fingerprint of SCP servers, rather than trusting the first connection.
- Keep Hooks on **Without sensitive values** unless the receiver needs passwords.
- Protect where configurations end up: Kubernetes Secrets, uploaded files, and the logs of applications that print their configuration.

### Records

- Set `AUDIT_TTL` to the retention your organization requires: the Docker image keeps audit records **one day**. See [Audit log](../administration/audit-log.md#how-long-records-are-kept).
- Review the audit log for revealed passwords and exports with passwords.

## Reporting a vulnerability

Do not open a public issue: use [a private report](https://github.com/RPSoftCompany/tower/security/advisories/new), as the [security policy](policy.md) says.
