# Tower 4.0 import and export of variables

Status: **implemented** (P-1 to P-5 as proposed), part of Phase D of
[cryptography-4.0.md](cryptography-4.0.md). Decisions are marked **[P-n]**
and listed at the end.

Implementation: `ui/src/components/configuration/variablesFile.ts` (format,
checks, export without passwords), `backend/src/crypto/variablesFile.ts` and
the `export` handlers of the configuration and constant-variable controllers
(export with passwords). The audit record of an export with passwords has the
body `{ "included": n, "omitted": m }` in place of the request body. An
exported file also carries `valueKey` of `AWS SM` variables, which 3.x
exports left out.

## 1. Today

- **Export** (Configuration page, More actions, Export to a file) runs in the
  browser: it writes the variables loaded in the editor, unsaved edits
  included, to `configuration-<models>.json` or `constVariables-<models>.json`:

  ```json
  { "configurationVariables": [{ "name": "DB_PASSWORD", "type": "password", "value": "plain text" }] }
  { "constantVariables": [{ "name": "X", "type": "string", "value": "1", "forced": false, "addIfAbsent": true }] }
  ```

  Reads return passwords decrypted, so **every exported file holds the
  passwords in plain text**, without confirmation or audit record.
- **Import** reads a `.json` file in the browser and replaces all variables
  of the editor with those of the file. Nothing is saved until the user saves.
  The file is not checked beyond the presence of the list.

Phase D stops sending passwords in reads (reveal on demand), so the browser no
longer has them to export. Export and import must change with it.

## 2. File format

```json
{
  "format": "tower/variables/2",
  "kind": "configuration",
  "exportedAt": "2026-12-13T10:00:00.000Z",
  "source": { "models": { "Environment": "PROD", "Project": "billing" }, "version": 12 },
  "passwords": "omitted",
  "variables": [
    { "name": "DB_URL", "type": "string", "value": "jdbc:..." },
    { "name": "DB_PASSWORD", "type": "password", "valueOmitted": true },
    { "name": "API_KEY", "type": "Vault", "value": "secret/billing#key" }
  ]
}
```

- `kind`: `configuration` or `constantVariables`; constant variables also
  carry `forced` and `addIfAbsent`.
- `source`: where the variables come from, shown at import. Informational: it
  never decides where they are imported.
- `passwords`: `omitted` or `included`. With `omitted`, every password has
  `valueOmitted: true` and no `value`. A password that cannot be decrypted is
  always omitted, with `"valueState": "unreadable"`.
- `Vault`, `AWS SM` and `AZURE keyVault` variables are references, not
  secrets: exported as they are.
- Files of 3.x (`configurationVariables` / `constantVariables` lists) are still
  imported **[P-4]**.

## 3. Export

### 3.1 Without passwords (default)

Stays in the browser, from the editor, unsaved edits included, as today. Every
password is written as `valueOmitted`. No request, no audit record (nothing
secret leaves the server).

### 3.2 With passwords **[P-2]**

- Menu item **Export with passwords…**, which opens a confirmation: "The file
  will contain the passwords in plain text. Anyone who gets it can read them."
- Done by the server, never by the browser, from the **saved** version (the
  dialog says unsaved changes are not included):
  `POST /configurations/:id/export` and `POST /constantVariables/:id/export`,
  body `{ "passwords": "included" }`. `POST`, so that it is never prefetched,
  cached or put in a link.
- Allowed to whoever may reveal the passwords of that record (the reveal
  model, section 12.2 of cryptography-4.0.md: models they may view; admin). It discloses nothing a
  user could not reveal one by one, but at once, so it is deliberate and
  recorded.
- Audit record: entity, record id, number of passwords included. Never values.
- Response `Cache-Control: no-store`, `Content-Disposition: attachment`.
- A password that cannot be decrypted does not fail the export: it is omitted
  as unreadable, and the dialog says how many.

## 4. Import

Into the editor only, as today: nothing is sent until the user saves, and the
save goes through the Phase D save contract (keep, replace or remove each
password). The file never makes Tower accept ciphertext.

### 4.1 Checks (in the browser)

- Valid JSON, at most 5 MiB, at most 10,000 variables.
- `kind` matches the page: a configuration file on the constant-variables page
  is refused, and the reverse.
- Names: non-empty strings, unique. Types: the known ones. Values converted by
  type as today; a value that does not fit its type is refused with its name.
- Unknown fields are ignored. On any error nothing is imported, and the
  message names the first problem.

### 4.2 Passwords **[P-3]**

| In the file | The record being edited has a saved password of that name | Result |
|---|---|---|
| Value | either | **New value** (replace) |
| `valueOmitted` | yes | **Kept**: the saved password stays ("Saved password kept") |
| `valueOmitted` | no | **Value required**: the variable is marked, and saving is refused until a value is entered or the variable removed |
| `valueState: unreadable` | either | As `valueOmitted` |

So a file exported without passwords and imported back into the same
configuration keeps every password; imported into another configuration, each
password must be entered.

### 4.3 Summary before replacing

The import shows what will change before replacing the editor: source,
variables added, changed and removed, passwords kept, replaced and required.
Cancel leaves the editor as it was.

## 5. Not proposed

- Encrypting export files with a passphrase: a file with passwords is as
  sensitive as the passwords; protecting it is up to its owner.
- Server-side import, or importing several configurations at once.
- Export of connections, Hooks or keys: credentials stay write-only.

## 6. Decisions

| # | Decision | Proposal |
|---|---|---|
| P-1 | Default export | Passwords omitted (`valueOmitted`), in the browser, unsaved edits included |
| P-2 | Export with passwords | Offered: server-side, saved version only, same permission as reveal, confirmation, audit record, `no-store` |
| P-3 | Omitted passwords at import | Kept if the record has a saved password of that name, otherwise required before saving |
| P-4 | Files of 3.x | Imported; their password values are new values |
| P-5 | Checks | 5 MiB, 10,000 variables, kind, names, types; all or nothing |
