# Rotating a leaked secret

A database password was pasted into a chat. It must be replaced everywhere it is used, quickly, and nothing must keep the old one.

## 1. Find where it is used

In **Find variable**, choose **Password values**, enter the leaked password, and **Search**. Tower lists the configurations and constant variables whose latest version has a password with exactly that value, without showing any. See [Finding variables](../user-guide/finding-variables.md).

Only what you may see is searched: ask an administrator to search too.

## 2. Change it at the source

Change the password in the database first, or add a second valid password, depending on what the database allows.

## 3. Replace it in Tower

For each result, select **Open**, select **Replace** on the password, enter the new one, and **Save changes**. For constant variables, the change applies to every configuration below them.

Applications reading through `/v1` get the new value at their next read. Configurations delivered to Kubernetes or over SCP are delivered again when saved: check their outcome in **Deliveries**.

## 4. Restart what keeps it

Applications that read their configuration only at start keep the old value until they restart.

## If the secret is in a secret store

Change it in Vault, AWS Secrets Manager or Azure Key Vault: nothing changes in Tower. Applications reading through `/v1` get the new value at their next read. Kubernetes Secrets and uploaded files keep the old value until they are delivered again: on each configuration that uses it, open **Deliveries** and **Deliver again**.

## What remains

- Earlier versions of the configurations keep the old password: versions are never changed. Once it is replaced at the source, it opens nothing.
- Files exported with passwords before the change hold it too.
