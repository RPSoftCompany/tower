# Backups and restore

Everything Tower knows is in its MongoDB database: configurations and their history, users, settings, connections, the audit log and the **keyring**, the keys that encrypt secrets and sign tokens. The keyring is encrypted with the **master key**, `TOWER_MASTER_KEY`, which is not in the database.

A backup is useful only with the master key it was made with. See [Backups and recovery](../cryptography-4.0.md#_11-backups-and-recovery) in the cryptography design.

## What to back up

| What | Where | Why |
|---|---|---|
| The database | MongoDB | All the data, and the keyring |
| The master key | Your secret store | Without it, no secret of the backup can be read, and Tower does not start on it |
| Retired master keys | Your secret store | Backups made before a rotation need the key of their time |
| The settings | Your deployment: environment, `.env`, Kubernetes manifests | To start Tower the same way |
| Certificates | `SSL_KEY_PATH`, `SSL_CERT_PATH`, the OpenID Connect key | Kept outside the database |

Keep the master key **separately** from the database backups: someone who has both can read every secret.

## Backing up

Use the tools of MongoDB, such as `mongodump`, or the backups of your MongoDB service:

```sh
mongodump --uri "$DATABASE_URL" --gzip --archive=tower-$(date +%F).archive.gz
```

`mongodump` copies the collections one after another: a save during the copy can be in one collection of the backup and missing from another. For a consistent copy, stop Tower during the backup, or use the snapshots of your MongoDB service.

Write down, with each backup, which master key was in use.

## Restoring

1. Stop Tower.
2. Restore the database into an empty one, such as with `mongorestore --uri "$DATABASE_URL" --gzip --archive=tower-2026-03-02.archive.gz`.
3. Start Tower with the master key of the backup.

Tower rebuilds what it can derive, such as the index of passwords for search, at start. Users sign in again if their tokens were issued after the backup.

## Testing restores

Restore a backup into a new database from time to time, start a separate Tower on it with its master key, and read a configuration that holds a password. It proves the backup, the key and the procedure.

## After rotating keys

`tower-keys` changes the keyring in the database: backups taken before need the previous master key, and the data keys erased later are only in older backups. Keep the retired master key as long as those backups. See [Managing keys with tower-keys](../tower-keys.md).
