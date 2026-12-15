# Variable types

Each variable of a configuration or of constant variables has a name, a type and a value. The type is shown in the interface by its label, and written in the API, in files of variables and in templates by its name.

| Label | Name | Value | Kept as |
|---|---|---|---|
| String | `string` | One line of text | Text |
| Text | `text` | Text of several lines | Text |
| Number | `number` | A number | Number |
| Boolean | `boolean` | `true` or `false` | Boolean |
| List | `list` | Several texts | Array of strings |
| Password | `password` | A secret | Encrypted text |
| Vault | `Vault` | The API path of a secret in HashiCorp Vault, then the name of its value: `secret/data/billing/db/password` | Text |
| AWS | `AWS SM` | The name or ARN of a secret in AWS Secrets Manager; `valueKey` holds the key of its JSON | Text |
| Azure | `AZURE keyVault` | The name of a secret in Azure Key Vault | Text |

## In templates

A template sees `variables`, each with `name`, `type` and `value`, the type by its name:

```liquid
{% for var in variables %}{% if var.type == "list" %}{{ var.name }}={{ var.value | join: "," }}{% endif %}{% endfor %}
```

When a configuration is read or delivered, **Password** variables hold their decrypted value, and **Vault**, **AWS** and **Azure** variables the value read from the secret store: see [Configuration resolution](../introduction/resolution.md).

For JSON endpoints, Tower escapes double quotes in values of `string`, `password` and `list` variables, and nothing else: see [Endpoints and templates](../administration/endpoints-and-templates.md#the-template).

## In Kubernetes Secrets

With **All variables**, each variable is a key of the Secret, and its value is written as text: `true`, `30`, and a list as its items separated by commas.

## Sensitive types

**Password**, **AWS** and **Azure** values are left out of the audit log. **Password**, **Vault**, **AWS** and **Azure** variables are left out of Hook payloads, unless the Hook sends **All variables**. See [Passwords and secrets](../user-guide/passwords-and-secrets.md).

## In files

Files of variables use the names, and `valueKey` for **AWS** variables: see [Files of variables](../import-export-4.0.md).
