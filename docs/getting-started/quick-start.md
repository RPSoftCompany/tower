# Quick start

Run Tower and a MongoDB database on one machine with Docker, then sign in. This setup is for evaluation: it is not secured for use by others.

## Prerequisites

- Docker.
- OpenSSL, to generate the master key.
- Port 3000 of the machine free.

Tower needs:

- **MongoDB running as a replica set**, because saving a configuration uses a transaction. The example starts a replica set of one MongoDB 8 node.
- **A master key**: 32 random bytes in Base64. It protects the keys that encrypt stored secrets and sign access tokens. Every instance of Tower that uses the database needs the same key, and the data cannot be read without it.

## Start Tower

Run these commands in an empty directory:

<<< @/examples/quick-start.sh{sh}

::: tip Verified example
These commands are run by `npm run verify-examples` in `docs/`, which checks that Tower becomes ready, serves the sign-in page and accepts the printed password. See [Writing documentation](../contributing/documentation.md#examples).
:::

The commands:

1. Create a Docker network, `tower`, for the two containers.
2. Start MongoDB as the replica set `rs0`, wait until it answers, and initiate the replica set.
3. Write a new master key to the file `tower-master-key`, readable only by you.
4. Start Tower 4.0.4, listening only on `127.0.0.1:3000`.
5. Show the log of Tower.

## Expected result

The log of Tower includes these lines, once, with a random password:

```text
Tower created the user "admin" with the password: <random password>
It will not be shown again.
```

Open <http://localhost:3000> and sign in as `admin` with that password. Tower asks you to choose a new password first.

To choose the first password instead of a random one, add `-e ADMIN_PASSWORD=...` to the command that starts Tower, before its first start. Tower uses it only when it creates the user `admin`.

## If something goes wrong

- **Tower stops at once.** `docker logs tower` says why. Tower does not start without a valid master key, on a database of another master key, or on a database of Tower 3.x.
- **The password is not in the log.** It is printed only when Tower creates the user `admin`, on an empty database. To start again, remove the containers and the network, and run the commands again:

  ```sh
  docker rm -f tower tower-mongo
  docker network rm tower
  ```

## Next steps

- [Your first configuration](first-configuration.md): continue on this Tower, from the first sign-in to an application reading its configuration.
- [Installing Tower](../operations/installation.md): an installation with Docker Compose, and the settings that matter from the start.
- [Running Tower on Kubernetes](../kubernetes.md): health endpoints and an example deployment.
- Keep the file `tower-master-key` with the backups of the database: without it, the stored secrets cannot be recovered. [Managing keys with tower-keys](../tower-keys.md) explains how to rotate it.
