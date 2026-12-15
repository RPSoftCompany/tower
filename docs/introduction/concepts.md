# Core concepts

This page explains the parts Tower is made of and how they relate. The examples use Acme Logistics, the fictional organization of this documentation, which configures its applications per environment, region and application.

## The configuration hierarchy

### Bases

A **base** is one dimension a configuration depends on. Acme Logistics uses three, in this order:

```text
Environment → Region → Application
```

The organization chooses the bases and their order; Tower has none of its own. Another organization might use `Environment → Application`, or seven bases. The order matters: it is the order of a configuration's path, and the order in which constant variables are applied (see [Constant variables](#constant-variables)).

In the interface, bases are managed under **Settings → Configuration → Base models**. In the API they are *base configurations* (`/baseConfigurations`).

### Values

Each base has **values**: `DEV`, `TEST` and `PROD` for `Environment`; `eu-west` and `us-east` for `Region`; `billing-api`, `checkout-web` and `inventory-sync` for `Application`. They are managed in the **Bases** section of the interface. In the API, a value is a *configuration model* (`/configurationModels`).

A value carries settings that apply to every configuration it is part of:

- **Validation rules**, checked when a configuration is saved. A rule selects variables by name or type, exactly or with a regular expression, and requires their value or type to be, or to match, something; a configuration that breaks a rule is not saved, and the rule's message says why. Rules check the configuration's own variables.
- **Restrictions**: the combinations with values of earlier bases that the value allows. For example, `inventory-sync` could be allowed only with `Region: eu-west`. A configuration outside every allowed combination is not saved.
- **A template**, on values of the first base only: which bases their configurations are made of. `DEV`, for example, could have configurations without a `Region`. The first base is always included.
- **A required comment**: every save of its configurations must say why.

### Paths

A **path** is a list of values in the order of the bases, such as `PROD / eu-west / billing-api`. A path with a value for each base of the hierarchy (or of a value's template) is the address of a configuration. A shorter path, such as `PROD` or `PROD / eu-west`, is the address of a *level*, where constant variables are set.

## Configurations

A **configuration** is the list of variables of one path. Each variable has a name, a type and a value:

| Type | Value |
|---|---|
| String, Text | Text; Text is edited over several lines |
| Number | A number |
| Boolean | `true` or `false` |
| List | A list of texts |
| Password | Text kept encrypted, and returned only on request (see [Passwords](#passwords-and-secrets)) |
| Vault, AWS SM, Azure Key Vault | The name of a secret kept in another system, read when the configuration is served |

### Versions

Configurations are never changed in place. Each save creates a new **version**, numbered from 1, that records who saved it and when. Earlier versions are kept: they can be compared, and restored by saving their variables as a new version.

A save names the version it is based on. If someone saved a newer version in the meantime, the save is refused, and the interface shows what the other version changed, so that no change is lost unnoticed.

## Constant variables

**Constant variables** are variables set at a level of the hierarchy and applied to every configuration below it. Acme Logistics sets `log.level` once at `PROD`, instead of in every production configuration.

Each constant has two options:

- **Forced**: the constant replaces a variable of the same name that a configuration has.
- **Add if missing**: the constant is added to a configuration that does not have a variable of that name.

A constant with both options always ends up in the configuration, with its own value. With only *Add if missing*, it is a default that configurations can override. With only *Forced*, it changes the configurations that have the variable and adds nothing to the others.

Levels are applied from the first base down: constants of `PROD`, then of `PROD / eu-west`. A constant of a deeper level replaces one of the same name from above, unless the one from above is forced: a forced constant cannot be overridden below its level.

Constant variables are versioned like configurations.

## Stored and effective configurations

A configuration is **stored** as it was saved: only its own variables. The **effective configuration** is what Tower provides to an application: the stored variables, with the constant variables of its levels applied, and secrets of other systems read.

```mermaid
flowchart LR
  S["Stored configuration<br/>PROD / eu-west / billing-api<br/>(its own variables)"]
  C1["Constants of PROD"]
  C2["Constants of PROD / eu-west"]
  E["Effective configuration"]
  X["Vault, AWS Secrets Manager,<br/>Azure Key Vault"]
  S --> E
  C1 --> E
  C2 --> E
  X -. "secret values" .-> E
```

The diagram shows what makes up an effective configuration: the stored configuration, the constants of each level above it, and the values of secrets kept in other systems.

The Configuration page of the interface shows the effective variables, and marks those that come from constants and from which level. [Configuration resolution](resolution.md) describes the exact steps.

## Endpoints and templates

Applications read their effective configuration over HTTP, at an **endpoint**. An endpoint has:

- A **URL pattern**, such as `{Environment}/{Region}/{Application}`, served under `/v1/`: `GET /v1/PROD/eu-west/billing-api` reads the configuration of that path.
- A **template**, in the [Liquid](https://shopify.github.io/liquid/) language, that writes the configuration in the format the application expects: a properties file, JSON, YAML or anything else.
- A **response type**: JSON, plain text or XML, which sets the `Content-Type` of the answer.

Endpoints are tried in their order, and the first one whose pattern matches, and that finds a configuration, answers. They are managed under **Settings → API → Endpoints and templates**; in the API, they are *REST configurations* (`/restConfigurations`).

## Passwords and secrets

There are two ways to keep a secret value in a configuration:

- A **Password** variable keeps the value in Tower, encrypted. Reads of configurations in the interface and the API do not return it; a user who can see the configuration can reveal it, and each reveal is recorded. Endpoints write the value, because the application needs it.
- A **Vault**, **AWS SM** or **Azure Key Vault** variable keeps only the name of a secret stored in that system. Tower reads the secret each time it serves the configuration, through a connection set up under **Settings**. The value is not stored in Tower.

## Delivery

Besides being read at an endpoint, a configuration can be **delivered** when it is saved:

- to a **Kubernetes Secret**, written in a namespace of a cluster;
- to a file on a server, uploaded over **SCP**, written with the template of an endpoint.

Which configurations go where is set in the Kubernetes and SCP connections. Each delivery is recorded with its outcome, and can be repeated. **Hooks** are a related mechanism: HTTP requests that Tower sends before or after configurations, constant variables or values are created or changed; a hook called before a save can stop it.

## Users, permissions and audit

Users sign in with a local account, LDAP, an OpenID Connect provider, Google or GitHub. **Technical users** are accounts for applications, with an access token that does not expire.

What a user may do comes from the **roles** of their **groups**, such as `configuration.view` or `configuration.modify`. Access can also be limited per value: when the permissions of a value are enabled, only the groups that have them can see, or change, configurations of that value.

Requests to the API are recorded in the **audit log**, with credentials and password values removed.

## Related pages

- [Conceptual architecture](architecture.md)
- [Configuration resolution](resolution.md)
- [Glossary](glossary.md)
