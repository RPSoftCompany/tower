# Conceptual architecture

Tower is a single server application with a web interface, backed by a MongoDB database. This page shows its parts and the systems around it. It describes concepts, not the internal structure of the code.

```mermaid
flowchart TB
  U["Users, in a browser"] --> T
  A["Applications"] -- "GET /v1/..." --> T
  P["Pipelines and scripts"] -- "management API" --> T
  MK["Master key"] -. "given at start" .-> T
  T["Tower<br/>web interface and API"]
  T --> DB[("MongoDB<br/>replica set")]
  T --> S["Sign-in<br/>LDAP, OpenID Connect,<br/>Google, GitHub"]
  T --> SS["Secret stores<br/>Vault, AWS Secrets Manager,<br/>Azure Key Vault"]
  T --> D["Delivery targets<br/>Kubernetes Secrets,<br/>files over SCP"]
  T --> H["Hook receivers<br/>HTTP"]
```

In the diagram, users work in the web interface, which calls the API; applications read configurations from the `/v1` endpoints, and pipelines use the management API. Tower stores its data in MongoDB, reads secrets from external secret stores, signs users in through LDAP or single sign-on providers, delivers configurations to Kubernetes and SCP servers, and calls hooks. The master key, given when Tower starts, unlocks the keys that protect its data.

## Tower

Tower is one process, distributed as the container image `rpsofttower/tower`. It serves:

- **The web interface**, where users manage the hierarchy, configurations, constant variables and settings.
- **The endpoints** under `/v1/`, where applications read their configurations, as described in [Configuration resolution](resolution.md).
- **The management API**, used by the web interface and by automation: everything the interface does can be done through it. Its description can be enabled at `/explorer`.
- **Health endpoints**, `/health/live` and `/health/ready`, for orchestrators; see [Running Tower on Kubernetes](../kubernetes.md).

Several instances can run against the same database, with the same master key.

## MongoDB

Tower keeps everything in one MongoDB database: the hierarchy, every version of configurations and constant variables, users, groups, connections, endpoints and the audit log. The database must be a **replica set**, even of a single member, because saving a configuration is a transaction; Tower does not start otherwise.

## The master key

Passwords in configurations, credentials of connections and the keys that sign access tokens are encrypted in the database. The keys that encrypt them are protected by the **master key**, which Tower receives in the setting `TOWER_MASTER_KEY` when it starts, and which is not stored in the database. Without it, the data cannot be read: keep it with the backups of the database. [Cryptography of Tower 4.0](../cryptography-4.0.md) describes the design, and [Managing keys with tower-keys](../tower-keys.md) the tool to rotate the keys.

## Systems around Tower

| System | What Tower does with it | Set up in |
|---|---|---|
| LDAP | Signs users in with their directory account | Settings → Connections → LDAP |
| OpenID Connect, Google, GitHub | Signs users in through the provider | Settings of the server |
| HashiCorp Vault, AWS Secrets Manager, Azure Key Vault | Reads the secrets that variables refer to, when a configuration is served or delivered | Settings → Connections → Vault, Secrets Manager, Key Vault |
| Kubernetes | Writes configurations to Secrets after they are saved | Settings → Connections → Kubernetes |
| SCP servers | Uploads configurations, rendered with a template, as files after they are saved | Settings → Connections → SCP |
| Hook receivers | Sends an HTTP request before or after changes; one sent before can stop the change | Settings → API → Hooks |

Tower connects to these systems; none of them connects to Tower, except the sign-in providers, which return users to Tower after they sign in.

## Related pages

- [Core concepts](concepts.md)
- [Configuration resolution](resolution.md)
- [Installing Tower](../operations/installation.md)
