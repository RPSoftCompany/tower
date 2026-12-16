# tower-keys: operating the keys of Tower 4.0

`tower-keys` is the offline administration tool of the keyring
([cryptography-4.0.md](cryptography-4.0.md), section 9). It is part of the
backend and of its Docker image:

```sh
node dist/cli/keys.js <command> [options]

# with the Docker image
docker run --rm -it --env-file tower.env --entrypoint node <image> dist/cli/keys.js status
```

Files with the master key, such as `tower.env` above, must be readable only by
you: create them with `umask 077`, and remove them when they are not needed.

It reads `DATABASE_URL` and `TOWER_MASTER_KEY` like Tower: from the
environment, or from `.env` in the working directory (variables already set
take precedence). Its output has counts, key ids and record ids, never key
material or secret values. Exit code 0: done; 1: failed or a problem found;
2: wrong use. `--json` gives the output as JSON.

## Stopping Tower first

Commands that change the keyring (`rotate-*`, `revoke-jwt-key`,
`destroy-key`) run only while no instance of Tower runs:

- Every instance records a heartbeat in the database every 15 seconds, and
  removes it when it stops. `tower-keys` refuses to start while a heartbeat
  is younger than 60 seconds, and lists those instances.
- An instance that was killed leaves its last heartbeat behind: wait a
  minute, or, once you are sure every instance is stopped, add
  `--assume-stopped`.
- While a command runs, Tower does not start. An instance that is still
  running anyway stops at its next heartbeat when it sees the keyring
  changed.
- Start Tower again after the command, with the master key it says.
- On Kubernetes, scale Tower to 0 first ([kubernetes.md](kubernetes.md)).
- `rotate-data-key` takes time in proportion to the number of stored
  versions: plan the downtime for it.

## Commands

| Command | What it does |
|---|---|
| `status` | Master key id (and whether `TOWER_MASTER_KEY` matches), keys with their status and use, an incomplete operation, instances and their heartbeats. Changes nothing. |
| `verify [--all]` | Unwraps every key and decrypts the stored secrets: a sample of 100 documents per collection, or all with `--all`. Lists values that cannot be decrypted (collection, record id, which secret). Changes nothing. |
| `rotate-master-key` | Wraps the same keys with a new master key. The new key comes from `--new-master-key-file <file>` (readable only by its owner: `chmod 600`) or is typed twice on a terminal; never as an argument. No data changes, nobody is signed out. |
| `rotate-jwt-key` | New key for access tokens. The old one is retired: tokens it signed keep working. |
| `revoke-jwt-key <id>` | Erases a retired JWT key: every token it signed stops working, including technical tokens, which must be issued again. |
| `rotate-data-key` | New data key: re-encrypts every stored secret, the history of configurations and constant variables included, in batches, then activates the new key and retires the old one. Run it again to continue after an interruption; values already re-encrypted are skipped. If some values cannot be decrypted, the new key is not activated and they are listed: `abort`, start Tower, replace or remove them, and rotate again; or add `--accept-unreadable`, which activates the new key and keeps the old one retired for them. |
| `rebuild-password-index` | Computes again the fingerprints with which Find variable finds passwords of the latest versions. Needed when `status` or `verify` reports entries of another search key, or a number of entries that does not match. Tower builds a missing index by itself when it starts. |
| `rotate-search-key` | New key for those fingerprints: the index is built again with it, then the new key is activated and the old one retired. |
| `destroy-key <id>` | Erases a retired data key, after checking that no stored value uses it; or a retired search key, after checking that no index entry uses it. |
| `abort` | Ends an incomplete operation. A key it was introducing is kept, retired, so nothing becomes unreadable. Aborting `rebuild-password-index` or `rotate-search-key` empties the password index, which Tower builds again when it starts. |

An interrupted command leaves its operation incomplete (`status` shows it);
Tower does not start until it is run again to finish, or aborted.

Erased keys leave the database, but not its older backups.

## Rotating the master key

```sh
(umask 077 && openssl rand -base64 32 > new.key)
node dist/cli/keys.js rotate-master-key --new-master-key-file new.key
```

Then set `TOWER_MASTER_KEY` to the new key everywhere Tower runs, and start
it. **Keep the old master key as long as backups made before the rotation are
kept**: restoring one of them needs the master key of its time.

## After a suspected compromise

If the master key, or the database together with the master key, may have
been read, re-wrapping is not enough (section 9.4):

1. `rotate-master-key`.
2. `rotate-data-key`, then `destroy-key` the old data key (the database
   still holds it until then; older backups always do).
3. `rotate-jwt-key`, then `revoke-jwt-key` the old key: everyone signs in
   again, and technical tokens are issued again.
4. `rotate-search-key`, then `destroy-key` the old search key: with it,
   guesses of passwords could be checked against the fingerprints.
5. Change the real credentials stored in Tower (configuration passwords,
   connection credentials, Hook headers): whoever read them may still have
   them.
