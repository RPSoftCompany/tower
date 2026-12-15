<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="ui/public/tower-icon-light.svg">
  <source media="(prefers-color-scheme: light)" srcset="ui/public/tower-icon.svg">
  <img alt="Tower logo" src="ui/public/tower-icon.svg" width="88" height="88">
</picture>

# Tower

**Configuration server**

A flexible, secure and customizable configuration server.

[![Build](https://github.com/RPSoftCompany/tower/actions/workflows/node.js.yml/badge.svg?branch=master)](https://github.com/RPSoftCompany/tower/actions/workflows/node.js.yml)
[![Docker image](https://img.shields.io/docker/v/rpsofttower/tower?sort=semver&label=docker)](https://hub.docker.com/r/rpsofttower/tower)
[![License: GPL v3](https://img.shields.io/github/license/RPSoftCompany/tower)](LICENSE)

[Getting started](#getting-started) · [Documentation](https://rpsoftcompany.github.io/tower/) · [Changelog](CHANGELOG.md) · [Security](SECURITY.md)

</div>

> [!IMPORTANT]
> **Tower 4.0 does not upgrade Tower 3.x installations.** It requires a new database and does not run on a Tower 3.x database: existing data is not migrated, and the old database is neither changed nor deleted. The encryption formats of Tower 3.x are not supported. The `latest` Docker image is now 4.0; to stay on 3.x, use a 3.x tag such as `rpsofttower/tower:3.7.0`. See [Before you update](CHANGELOG.md#before-you-update).

Tower is an open-source configuration server designed to simplify the management, governance and distribution of application configurations across complex environments.

Rather than imposing a predefined configuration structure, Tower allows organizations to define their own configuration hierarchy and adapt configuration delivery to the needs of their applications.

Tower brings configuration management, versioning, validation, access control, secret management and configuration delivery together in one service.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/configuration-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/configuration-light.png">
  <img alt="The Configuration page of Tower: a configuration path of Environment PROD, Region eu-west and Application billing-api at version 3, with its variables of several types and constants inherited from Environment PROD and Region eu-west, one of them forced." src="docs/images/configuration-light.png">
</picture>

## Why Tower?

Most configuration servers expect configurations to fit a structure they define. In Tower, the structure is defined by the organization.

You choose the levels of the hierarchy, called **bases**, and their order. One organization may use:

`Region → Country → Environment → Division → Application → Component → Tenant`

Another may need only `Environment → Application`, or something entirely different. Tower works with both: the hierarchy above is an example, not a structure Tower requires.

A configuration belongs to one combination of values, such as `PROD / eu-west / billing-api`. Each save creates a new, immutable version that can be validated before it is accepted, compared with other versions and restored. Applications can then read their configuration from Tower in the format they expect, or receive it in a Kubernetes Secret, a file on a server, or a webhook.

## Key capabilities

### Flexible configuration model

- Custom hierarchies with any number of levels.
- Restrictions on which combinations of values are allowed, and templates that choose which levels a value's configurations are made of.
- Constant variables, set at any level of the hierarchy and inherited by every configuration below it.
- Constants that are forced (override the configuration's value) or added only when the configuration does not have the variable.
- Validation rules for each value, checked whenever a configuration is saved.
- Variable types: string, text, number, boolean, list and password, plus references to HashiCorp Vault, AWS Secrets Manager and Azure Key Vault secrets.

### Configuration lifecycle

- Version history of every configuration and set of constant variables, with who saved each version and when.
- Side-by-side comparison of up to four configurations, as saved versions or as they were at a given time.
- Restoration of an earlier version, saved as a new version.
- Promotion of configurations from one value to another, such as from `TEST` to `PROD`, along the paths an administrator allows.
- Import and export of variables, without passwords unless they are explicitly requested.
- Search for a variable by name, value or type across all the configurations a user can see.
- Saves that detect when someone else saved a newer version in the meantime.

### Security and governance

- Roles granted through groups, and permissions for each value of the hierarchy, controlling who can view or modify its configurations.
- Sign-in with local accounts, LDAP, an OpenID Connect provider, Google or GitHub.
- Authenticated encryption of passwords and other stored secrets.
- Passwords of configurations revealed one at a time, on request, and recorded in the audit log.
- Write-only credentials for connections and sensitive Hook headers.
- An audit log of API requests, with credentials and sensitive values removed.

### Configuration delivery and integrations

Tower provides configurations in several ways. Not every integration does everything: the categories below are distinct.

- **Serving configurations.** Applications read their configuration over a REST API. Administrators define endpoints with URL patterns such as `/v1/{Environment}/{Application}` and a [Liquid](https://shopify.github.io/liquid/) template, so each application can receive a properties file, JSON, YAML or any other text format.
- **Resolving external secrets.** Variables can refer to secrets kept in **HashiCorp Vault**, **AWS Secrets Manager** or **Azure Key Vault**. Tower reads them when it serves the configuration; it does not write to these services.
- **Delivering configurations.** When a configuration is saved, Tower can write it to a **Kubernetes Secret** or upload a rendered template to a server over **SCP**. Deliveries are recorded with their outcome and can be repeated.
- **Hooks.** Tower can call **HTTP** endpoints before or after configurations, constant variables and values of the hierarchy are created or changed. A hook called before a save can reject it.
- **Authentication.** **LDAP** and **OpenID Connect** providers, including **Google** and **GitHub**, are used to sign users in, not to store configurations.

### Administration

- A web interface for configurations, the hierarchy, users, permissions and connections.
- Find path (<kbd>Ctrl</kbd>+<kbd>K</kbd> or <kbd>⌘</kbd>+<kbd>K</kbd>) and Browse hierarchy, for opening any configuration directly.
- Pinned and recently opened configuration paths, kept for each user.
- A history of deliveries, with the latest delivery and the latest successful delivery of each destination, and delivery on request.
- A searchable audit log with filters for users, entities, methods and outcomes.
- Light, dark and system appearance.
- Health endpoints for container platforms; see [Running Tower on Kubernetes](docs/kubernetes.md).

## Security architecture

The design is described in detail in [Cryptography of Tower 4.0](docs/cryptography-4.0.md), and summarized in [SECURITY.md](SECURITY.md).

- **Keyring and envelope encryption.** A single master key, supplied in `TOWER_MASTER_KEY`, only wraps a keyring stored in the database. Separate random keys encrypt stored secrets, sign access tokens and index passwords for search; none of them is derived from the master key.
- **Authenticated encryption.** Stored secrets are encrypted with AES-256-GCM. Each value is bound to its record, field and purpose through additional authenticated data, so a value copied to another record cannot be decrypted. Credentials of connections, Vault tokens and Hook headers are also bound to the server they are sent to.
- **Hashed user passwords.** Passwords of local Tower users are hashed with Argon2id, not encrypted.
- **Passwords on request.** Reads of configurations and constant variables never return password values. A user who can see a version can reveal one password at a time, and each reveal is recorded in the audit log.
- **Write-only credentials.** Credentials of connections and sensitive Hook headers can be set or replaced, but are never returned by the API.
- **Password search.** Passwords of the latest versions can be found by their exact value using keyed fingerprints (HMAC-SHA-256), without decrypting them. Partial values and passwords of earlier versions are not searched.
- **Key rotation and recovery.** The [`tower-keys`](docs/tower-keys.md) tool verifies the keyring and every stored secret, and rotates the master key, the token signing key and the data key while Tower is stopped.
- **Audit records without secrets.** Credentials and password values are removed from requests before they are saved in the audit log, and errors are recorded as a summary.

Keep the master key with the backups of the database: encrypted data cannot be recovered without it. Write access to the database is equivalent to full access to Tower.

## Design principles

Tower is built around five principles:

- **Flexibility**: configuration models should adapt to applications and organizations, not the other way around.
- **Security**: sensitive information should be protected throughout its lifecycle.
- **Governance**: configuration management should be controlled, traceable and auditable.
- **Interoperability**: applications should not be unnecessarily coupled to a particular configuration delivery mechanism.
- **Usability**: managing complex configurations should remain intuitive, predictable and accessible.

## Getting started

Tower is published as the Docker image [`rpsofttower/tower`](https://hub.docker.com/r/rpsofttower/tower). It needs:

- **MongoDB running as a replica set**, because saving a configuration uses a transaction. Tower is tested with MongoDB 8.
- **A master key**: 32 random bytes in Base64, the same for every instance of Tower.

The following example starts Tower and a single-node MongoDB replica set on one machine, for evaluation. The same commands are in [`docs/examples/quick-start.sh`](docs/examples/quick-start.sh), which `npm run verify-examples` in `docs/` runs and checks:

<!-- quick-start:begin -->
```sh
docker network create tower
docker run -d --name tower-mongo --network tower mongo:8 --replSet rs0
until docker exec tower-mongo mongosh --quiet --eval 'db.runCommand({ ping: 1 })' >/dev/null 2>&1; do sleep 1; done
docker exec tower-mongo mongosh --quiet --eval \
  'rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "tower-mongo:27017" }] })'

# Generate the master key and keep it safe: without it the data cannot be read
umask 077
openssl rand -base64 32 > tower-master-key

docker run -d --name tower --network tower -p 127.0.0.1:3000:3000 \
  -e DATABASE_URL="mongodb://tower-mongo:27017/tower?replicaSet=rs0" \
  -e TOWER_MASTER_KEY="$(cat tower-master-key)" \
  rpsofttower/tower:4.0.0

# The password of the user admin is printed once, at the first start
docker logs tower
```
<!-- quick-start:end -->

Then open <http://localhost:3000> and sign in as `admin`. To choose the first password instead, set `ADMIN_PASSWORD` when Tower starts for the first time.

For anything beyond evaluation, secure MongoDB, keep the master key in a secret store, and serve Tower over HTTPS. All settings are listed in [`backend/.env_template`](backend/.env_template), and [Running Tower on Kubernetes](docs/kubernetes.md) has an example deployment.

## Documentation

The documentation website, **<https://rpsoftcompany.github.io/tower/>**, has guides for users, administrators and operators, and the reference. Its sources are in [`docs/`](docs/). Among its pages:

- [Quick start](https://rpsoftcompany.github.io/tower/getting-started/quick-start) and [concepts](https://rpsoftcompany.github.io/tower/introduction/concepts)
- [Guides and patterns](https://rpsoftcompany.github.io/tower/guides/): designing the hierarchy, promoting, keeping secrets, access per team
- [Installing Tower](https://rpsoftcompany.github.io/tower/operations/installation), [running it on Kubernetes](https://rpsoftcompany.github.io/tower/kubernetes) and [backups](https://rpsoftcompany.github.io/tower/operations/backups)
- [Environment settings](https://rpsoftcompany.github.io/tower/reference/environment) and the [HTTP API](https://rpsoftcompany.github.io/tower/reference/api)
- [Security](https://rpsoftcompany.github.io/tower/security/), [cryptography of Tower 4.0](https://rpsoftcompany.github.io/tower/cryptography-4.0) and [key management with `tower-keys`](https://rpsoftcompany.github.io/tower/tower-keys)
- [Changelog and notes for updating](CHANGELOG.md)

## Contributing

Contributions, bug reports and feature proposals are welcome. Please use [GitHub Issues](https://github.com/RPSoftCompany/tower/issues) to report a problem or propose a change before starting larger work. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to run Tower from the source and test a change.

## Reporting a vulnerability

Please do not report security vulnerabilities in public issues. Use a [private vulnerability report](https://github.com/RPSoftCompany/tower/security/advisories/new) instead, as described in [SECURITY.md](SECURITY.md).

## License

Tower is licensed under the [GNU General Public License v3.0](LICENSE).
