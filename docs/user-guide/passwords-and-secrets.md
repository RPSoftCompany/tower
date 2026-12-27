# Passwords and secrets

There are two ways to keep a secret in a configuration:

- A **Password** variable keeps the value in Tower, encrypted.
- A **Vault**, **AWS** or **Azure** variable keeps only the name of a secret stored in that system. Tower reads the secret when an application reads the configuration, or when it is delivered. Its value is never shown in Tower.

## Password variables

The value of a password is hidden, shown as `••••••••`. Tower does not send it to your browser when it shows the configuration.

- **Show it:** select **Show value**, the eye. Tower sends the value, only for that variable, and records that you revealed it. **Hide value** hides it again.
- **Replace it:** select **Replace**, and enter the new value. **Keep the saved value** cancels and keeps the saved one.
- **Keep it:** do nothing. Saving other changes keeps the password as it is.

Passwords inherited from constant variables can be shown the same way.

Anyone who can see a configuration can show its passwords: give the permission to view configurations accordingly.

### A password that cannot be decrypted

If Tower cannot decrypt a saved password, for example because the keys of the installation were replaced without it, the variable says **Cannot be decrypted**. Tower then refuses to save the configuration until you replace that password, or remove it: **1 password cannot be decrypted: replace or remove**.

### Passwords elsewhere in Tower

- **History**, **Archive** and **Time Archive** keep password values masked and identify added or removed password variables. When both compared entries contain a password, Tower says **Not compared** because it does not determine whether the values are equal. Non-password variables continue to be compared as before.
- **Find variable** can find a password by its exact value, without showing it: see [Finding variables](finding-variables.md).
- Files exported **without passwords** leave them out; **Export with passwords…** writes them in plain text, after a confirmation. See [Importing and exporting variables](importing-and-exporting.md).

## Secrets of other systems

A **Vault**, **AWS** or **Azure** variable holds a reference:

| Type | Value |
|---|---|
| Vault | The API path of the secret, then the name of the value in it. For the value `password` of the secret `billing/db` in the KV version 2 engine mounted at `secret`: `secret/data/billing/db/password` |
| AWS | The name of the secret, and in **key**, the field of the secret's JSON to use |
| Azure | The name of the secret |

Tower reads the secret through a connection that an administrator has set up for the configuration's values, which may allow only some secrets, such as those below `secret/data/billing/`. When you save, Tower refuses a reference outside the secrets allowed, naming the variable. It does not check that the secret exists: if it does not, the application reading the configuration gets an error, and nothing is delivered.
