# AWS Secrets Manager

Configurations can hold **AWS** variables: references to values of secrets in AWS Secrets Manager. Tower reads the secret each time the configuration is read or delivered; the value is never stored in Tower.

## Before you start

- Secrets stored as JSON, such as `{"password": "…"}`: Tower reads one key of the JSON.
- AWS credentials for Tower: an IAM user's access key, a role Tower can take with a web identity token, or the credentials of the environment Tower runs in.

## Setting it up

In **Settings → Connections → Secrets Manager**:

1. Select **Add connection**, and enter the **AWS region**, such as `eu-west-1`.
2. Choose the **Authentication method**:
   - **Access key**: the **Access key ID** and **Secret access key** of an IAM user.
   - **OIDC web identity**: the **Role ARN**; Tower exchanges a token from a file, such as the one of a Kubernetes service account, with AWS STS for temporary credentials of the role. The role must trust the identity provider that issued the token.
   - **Environment credentials**: the credentials of the environment: environment variables, the shared credentials file, an EKS service account role or Pod Identity, or the instance role.
3. **Test** requests a secret that does not exist: it checks the credentials, not access to your secrets.
4. Under **Configuration rules**, **Add rule** for the configurations that use this connection, such as `Environment: PROD`, **Region**: any value. Optionally, enter **Allowed secret prefixes**.
5. Select **Save changes**.

A connection without rules is not used.

## The variables

An **AWS** variable has the name or ARN of the secret, such as `prod/billing/db`, and in **key**, the key of the JSON to use, such as `password`. Anything but a name or an ARN of a secret is refused with 400.

## Permissions

Allow only reading the secrets of the configurations it serves:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "secretsmanager:GetSecretValue",
      "Resource": "arn:aws:secretsmanager:eu-west-1:123456789012:secret:prod/*"
    }
  ]
}
```

Secrets encrypted with a customer managed KMS key also need `kms:Decrypt` on that key.

## How it behaves

- Tower uses the first connection, in the list's order, with a rule that matches the configuration, and does not try the others.
- **AWS** variables are read at the same time, with the version `AWSCURRENT`.
- All secrets of a configuration together have 5 seconds, set with `SECRETS_TIMEOUT`.

## When it fails

- No connection matches the configuration: the variable keeps its value, the **name of the secret**.
- The secret does not exist, or is scheduled for deletion: reading the configuration answers 400, and deliveries fail.
- AWS refuses the credentials or the access, or is not available: reading the configuration answers 502, and deliveries fail.
- AWS, or its sign-in (STS), does not answer in time: reading the configuration answers 504, and deliveries fail.
- The secret is not JSON: reading the configuration answers 400, naming the variable.
- The key is not in the secret: the variable has no value.
- A reference outside the allowed prefixes: saving answers 400, naming the variable.

These answers name the variable, and do not repeat AWS's message, which can contain accounts and users: the exact reason is in AWS CloudTrail. The server log has the connection and the kind of failure.

## Troubleshooting

| Symptom | Check |
|---|---|
| The application gets the secret's name | A rule of an enabled connection matches the configuration |
| 502, access was denied | The credentials are valid; the policy allows `GetSecretValue` on the secret, and `kms:Decrypt` on its key |
| 400, the secret does not exist | The name, and the region of the connection |
| The value is missing | The key of the variable is a key of the secret's JSON |

## Security

- Prefer **OIDC web identity** or **Environment credentials** to long-lived access keys.
- Use **Allowed secret prefixes**, such as `prod/`, on each rule: without them, users who can change a configuration can refer to any secret the credentials can read. A prefix is the beginning of the text of the name, so end it with a separator: `prod` also allows `production/db`. Prefixes of names do not allow ARNs; to allow those, use the beginning of the ARN, such as `arn:aws:secretsmanager:eu-west-1:123456789012:secret:prod/`.
- Use one connection, with its own credentials, per environment.
