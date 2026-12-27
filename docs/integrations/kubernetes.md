# Kubernetes Secrets

Tower can write configurations to **Kubernetes Secrets** when they are saved, for applications that read their configuration from a Secret, as environment variables or files. Tower writes to the Kubernetes API with a token; nothing runs in the cluster.

To run Tower itself on Kubernetes, see [Running Tower on Kubernetes](../kubernetes.md).

## Before you start

- The URL of the cluster's Kubernetes API, reachable from Tower, with a certificate Tower trusts.
- A namespace, and a service account token allowed to write Secrets in it.

## Setting it up

In **Settings → Connections → Kubernetes**:

1. Select **Add connection**. Enter the **Cluster URL**, such as `https://api.k8s.acme.example:6443`, the **Namespace**, such as `billing-prod`, and the **Access token**.
2. **Test** lists the Secrets of the namespace: nothing is written, and the permissions to write are not checked.
3. **Add Secret** for each Secret to write. Each definition has:
   - its **Configuration scope**: a value, **Any value** or **Empty value only**, for each base;
   - the **Secret name** (optional): lowercase letters, digits and dashes, where `{Base}` is replaced with the configuration's value, such as `{Application}-config`. Left empty, the name is the value of the configuration's last base, such as `billing-api`;
   - the **Secret data**: **All variables**, each variable a key of the Secret; or **One key from a template**: a **Key**, such as `config.json`, holding an endpoint's template rendered for the configuration.
4. Select **Save changes**. Saving writes nothing: Secrets are written when configurations are saved.

## Permissions

Allow only Secrets, in this namespace:

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: tower-writer
  namespace: billing-prod
rules:
  - apiGroups: [""]
    resources: ["secrets"]
    verbs: ["get", "list", "create", "update", "patch"]
```

Bind it to the service account whose token Tower uses. `list` is needed only by **Test**; `create` cannot be limited to some names.

## Example

Acme Logistics writes each production application's configuration to a Secret named after it. With the scope `Environment: PROD`, **Region**: `eu-west`, **Application**: any value, and the data **All variables**, saving `PROD / eu-west / billing-api` writes:

```yaml
apiVersion: v1
kind: Secret
metadata:
  name: billing-api
  namespace: billing-prod
  annotations:
    tower-update-timestamp: "2026-03-02T09:30:00.000Z"
type: Opaque
stringData:
  db.url: jdbc:postgresql://db.eu-west.acme.example/billing
  db.pool.size: "30"
```

Secret keys may contain letters, digits, `-`, `_` and `.`: variable names with other characters cannot be written with **All variables**.

## How it behaves

- Every matching definition of every Kubernetes connection writes, in the order of the list.
- With **All variables**, values are written as text, and the data of an existing Secret is **replaced**: keys of variables that were removed disappear. Labels and annotations set by others are replaced too.
- With **One key from a template**, only that key of an existing Secret changes.
- A Secret that does not exist is created.
- Values are those of the configuration as the application would read it: with constant variables, and with secrets of Vault, AWS Secrets Manager and Azure Key Vault read.
- Requests time out after 30 seconds.

## When it fails

The save is kept; the delivery is **Failed**, with the reason, or **Unknown** when no answer arrived. Typical reasons: the token is refused (401) or not allowed (403), the namespace does not exist, the Secret name is not valid, the template no longer exists or cannot be rendered.

## Troubleshooting

| Symptom | Check |
|---|---|
| Nothing is delivered | The scope of a definition matches the configuration, including **Empty value only** for bases it has no value for |
| Rejected with 422 or another status | The reason of the cluster is not shown, because it could repeat values: look in its audit log, or check the names of the variables (see above) and the size of the Secret, at most 1 MiB |
| 403 | The Role allows `get`, `create`, `update` and `patch` on Secrets, in that namespace |
| Not a valid Secret name | The name, or the value it is made of, has only lowercase letters, digits, `-` and `.` |
| A certificate error | Tower trusts the cluster's certificate authority: for a private one, give it to Node.js with `NODE_EXTRA_CA_CERTS` |
| Two configurations overwrite each other | Their definitions resolve to the same Secret: use `{Base}` in the name |

## Security

- Secrets hold the values in clear text for anyone who can read Secrets in the namespace: limit that with RBAC, and consider encryption at rest in the cluster.
- Use a token for each cluster and namespace, not one for the whole cluster.
- Tokens are encrypted in Tower's database, and never shown again.
