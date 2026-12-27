# SCP uploads

Tower can upload configurations to a server as files when they are saved, for applications that read their configuration from a file. Tower connects over SSH, with SFTP.

## Before you start

- A server Tower can reach over SSH, and an account that can write the files.
- An endpoint whose template writes the file's content, such as JSON: see [Endpoints and templates](../administration/endpoints-and-templates.md).

## Setting it up

In **Settings → Connections → SCP**:

1. Select **Add connection**, and enter the **Host**, the **Port**, 22 by default, and the **Username**.
2. Choose the **Authentication method**: **SSH key**, with the private key's contents, or **Password**.
3. Optionally, enter the **Server key fingerprint**, such as `SHA256:K7eRz9mP…`. See [Security](#security).
4. **Test** connects and signs in, and checks the server key if a fingerprint is saved. Nothing is uploaded.
5. **Add upload** for each file. Each has:
   - its **Configuration scope**: a value, **Any value** or **Empty value only**, for each base;
   - the **Destination path** of the file, such as `/etc/acme/billing-api/config.json`;
   - the **Template**: an endpoint, whose template is rendered for the configuration.
6. Select **Save changes**. Saving uploads nothing.

## Permissions

Use an account for Tower only, which can write only the destination files: for example, an SFTP-only account, chrooted to the directory of the files, without a shell.

## Example

Acme Logistics uploads the configuration of `checkout-web` in test, with the scope `Environment: TEST`, **Region**: any value, **Application**: `checkout-web`, to `/srv/checkout-web/config.json`, with the template of the JSON endpoint. Saving `TEST / eu-west / checkout-web` replaces the file with the rendered configuration.

## How it behaves

- Every matching upload of every SCP connection runs, in the order of the list.
- The file is replaced on every upload; directories are not created.
- The destination path is used as written: it has no placeholders, so an upload whose scope matches several configurations writes them all to the same file, the last one winning.
- The content is the configuration as an application would read it, with constant variables and secrets read.
- Connecting times out after 3 seconds.

## When it fails

The save is kept; the delivery is **Failed**, with the reason. Typical reasons: the server cannot be reached, signing in is refused, the server key is not the saved one, the directory does not exist or cannot be written, the template no longer exists.

## Troubleshooting

| Symptom | Check |
|---|---|
| Identity of the server is different than saved | The server's key changed. If that is expected, **Reset fingerprint** and save; otherwise, find out why |
| `No such file or directory on the server` | The directory of the destination path exists |
| `Permission denied by the server` | The account can write the file and its directory |
| Several configurations write the same file | Narrow the scope of the upload to one configuration |

## Security

- **Server identity.** Without a fingerprint, Tower accepts the server's key at the first connection and saves its fingerprint: later connections to a different key are refused. Entering the fingerprint, from the server's administrator, protects the first connection too. Changing the host or the port clears the saved fingerprint.
- Prefer an SSH key, for an account used only by Tower.
- Keys and passwords are encrypted in Tower's database, and never shown again.
- The file holds the values in clear text, secrets included: limit who can read it on the server.
