# Installing Tower

This page describes a basic installation of Tower with Docker: what it needs, the settings that matter from the start, and what happens at the first start. To try Tower on your computer, the [Quick start](../getting-started/quick-start.md) is shorter; to run it on Kubernetes, see [Running Tower on Kubernetes](../kubernetes.md).

## Requirements

- **The Tower image**, `rpsofttower/tower`, from Docker Hub. Use a version tag, such as `4.1.0`, rather than `latest`, so that Tower is updated only when you choose to.
- **A MongoDB replica set.** Tower refuses to start on a single MongoDB server that is not a replica set, because saving a configuration is a transaction. A replica set of one member is enough to start with; the examples use MongoDB 8.
- **A master key**: 32 random bytes in Base64, which you generate and keep. See [The master key](#the-master-key).

## Installing with Docker Compose

This Compose file runs Tower and MongoDB, with the database in a volume:

<<< @/examples/compose.yaml{yaml}

::: tip Verified example
`npm run verify-examples` starts this file with Docker Compose on a free port, and checks that Tower becomes ready and prints the password of `admin`.
:::

1. Save the file as `compose.yaml`.
2. Generate the master key, readable only by you:

   ```sh
   umask 077
   openssl rand -base64 32 > tower-master-key
   ```

3. Start Tower, with the key:

   ```sh
   TOWER_MASTER_KEY="$(cat tower-master-key)" docker compose up -d
   ```

4. Read the password of the user `admin`:

   ```sh
   docker compose logs tower
   ```

**Result:** Tower answers at `http://localhost:3000`. Sign in as `admin` with the password from the log; Tower then asks you to choose a new one. The port is published only on `127.0.0.1`: see [HTTPS and access from other computers](#https-and-access-from-other-computers) before you open it to others.

Compose refuses to start without `TOWER_MASTER_KEY`, also for commands such as `docker compose logs`: give it the key, or any value for commands that do not start Tower.

## Essential settings

Tower is configured with environment variables. These matter for every installation:

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | none | The [connection string](https://www.mongodb.com/docs/manual/reference/connection-string/) of the MongoDB replica set, with the database name, such as `mongodb://mongo:27017/tower?replicaSet=rs0`. Required. |
| `TOWER_MASTER_KEY` | none | The master key. Required. |
| `ADMIN_PASSWORD` | random, printed in the log | The password of `admin`, used only at the first start. |
| `PORT`, `HOST` | `3000`, `0.0.0.0` | Where Tower listens. |
| `TRUST_PROXY` | not set | Set it when Tower is behind a reverse proxy, so that Tower sees the addresses of the clients: the number of proxies, or their addresses. |
| `SSL_KEY_PATH`, `SSL_CERT_PATH` | not set | Files of a private key and certificate, to serve HTTPS directly. |
| `TTL` | `86400` | How long, in seconds, the access tokens of signed-in users are valid. Tokens of technical users do not expire. |
| `AUDIT_TTL` | Not set: kept indefinitely | How many days audit records are kept. |
| `LOG_LEVEL` | `["log","warn","error"]` | What Tower writes to its log: any of `log`, `error`, `warn`, `debug`, `verbose`. |

`backend/.env_template` in the repository lists every setting, with a description. The Docker image contains this file as its `.env`, so its values are the defaults; variables of the container take precedence.

::: tip Audit retention
Audit records are kept indefinitely. Set `AUDIT_TTL` to the number of days your organization must keep them, if it limits them.
:::

## The master key

The master key protects the keys that encrypt passwords in configurations and credentials of connections, and that sign access tokens. Tower creates those keys at the first start, and stores them in the database encrypted with the master key. The master key itself is never stored by Tower.

- **Keep the key with the backups of the database.** A backup cannot be read without the key it was made with.
- **Keep it out of version control, images and logs.** Give it to Tower from a secret store, such as a Kubernetes Secret or the secrets of your deployment tool.
- **A file that holds it is readable only by its owner**, such as `tower-master-key` above or a `.env` file: create it after `umask 077`, or run `chmod 600` on one that exists.
- **All instances use the same key.**
- **Tower does not start** if the key is missing, is not 32 bytes in Base64, or is not the key of the database.

To replace the master key or the keys it protects, use [tower-keys](../tower-keys.md). The design is described in [Cryptography of Tower 4.0](../cryptography-4.0.md).

## The first start

When Tower starts on an empty database, it:

1. Creates the keys, encrypted with the master key.
2. Creates the user `admin`, an administrator, with the password of `ADMIN_PASSWORD`, or a random one written once to the log: `Tower created the user "admin" with the password: …`.
3. Starts listening.

At the first sign-in, `admin` must choose a new password. As long as there are no bases, Tower opens **Settings → Configuration → Base models** after signing in; [Your first configuration](../getting-started/first-configuration.md) continues from there.

## Checking that Tower runs

Tower answers these without signing in:

| Endpoint | Answers `200` when |
|---|---|
| `GET /health/live` | The process answers |
| `GET /health/ready` | Tower is connected to the database and is not stopping |
| `GET /health` | Tower is connected to the database; used by the health check of the Docker image |

## HTTPS and access from other computers

Applications send their access tokens to Tower, and receive passwords from it: use HTTPS for everything except `localhost`. Either:

- put Tower behind a reverse proxy or load balancer that serves HTTPS, and set `TRUST_PROXY`; or
- give Tower a certificate with `SSL_KEY_PATH` and `SSL_CERT_PATH`.

Then publish the port of Tower, or of the proxy, on the network.

## Backups

Back up the MongoDB database with the tools of MongoDB, such as `mongodump`, and keep the master key with the backups, separately from them. To restore, restore the database and start Tower with the same master key.

## Updating

To update Tower, change the version of the image and start it again. Read the [changelog](https://github.com/RPSoftCompany/tower/blob/master/CHANGELOG.md) first.

::: warning Tower 3.x databases
Tower 4.0 does not run on a database of Tower 3.x. It needs a new database: see [Before you update](https://github.com/RPSoftCompany/tower/blob/master/CHANGELOG.md#before-you-update).
:::

## Related pages

- [Conceptual architecture](../introduction/architecture.md)
- [Running Tower on Kubernetes](../kubernetes.md)
- [Managing keys with tower-keys](../tower-keys.md)
