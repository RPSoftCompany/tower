# Configuration resolution

This page describes what Tower does when an application reads a configuration at an endpoint, such as:

```sh
curl -H "Authorization: Bearer $TOWER_TOKEN" \
  https://tower.example.com/v1/PROD/eu-west/billing-api
```

The steps below follow the implementation of Tower 4 (`backend/src/modules/v1`), in that order. The terms are explained in [Core concepts](concepts.md).

```mermaid
flowchart TD
  A["GET /v1/..."] --> B{"Authenticated, with the role<br/>configuration.view?"}
  B -- no --> R401["401 or 403"]
  B -- yes --> C{"version a number,<br/>if given?"}
  C -- no --> R400["400"]
  C -- yes --> D["Endpoints whose URL pattern<br/>matches the path, in their order"]
  D --> E{"Next endpoint"}
  E -- none left --> R404["404"]
  E --> F{"Every value in the path exists?"}
  F -- no --> E
  F -- yes --> G{"A configuration of these values<br/>that the user may see?"}
  G -- no --> E
  G -- yes --> H["Apply constant variables"]
  H --> I["Read secrets: Vault,<br/>AWS Secrets Manager, Azure Key Vault"]
  I --> J["Render the endpoint's template"]
  J --> K["200, with the endpoint's content type"]
```

The diagram shows the order of the steps and where a request ends with an error. Each step is described below.

## 1. Authentication and the role

The request must be authenticated, with an access token (`Authorization: Bearer …`) or a username and password (`Authorization: Basic …`). A token in the URL (`?access_token=…`) is accepted only when the setting `ALLOW_QUERY_TOKEN` is `true`, because URLs are often written to logs. The user must have the permission `configuration.view`, from one of their groups. Administrators have every permission: the user `admin`, and users of groups with the permission **Administrator** (`admin`).

Without valid credentials, or for a blocked user, the answer is `401`; without the role, `403`.

## 2. The version

Without parameters, the latest version of the configuration is served. With `?version=2`, version 2 is served. A `version` that is not a whole number is refused with `400` (`Version has to be a number`).

## 3. Matching endpoints

Tower takes the endpoints in their order, as shown under **Settings → API → Endpoints and templates**, and keeps those whose URL pattern matches the whole path after `/v1/`. In a pattern, each `{Base}` stands for one path segment, which may be empty.

With no endpoints at all, the answer is `404`.

## 4. Finding the configuration

For each matching endpoint in order, Tower reads the values of the bases from the path. For the pattern `{Environment}/{Region}/{Application}` and the path `PROD/eu-west/billing-api`, these are `Environment: PROD`, `Region: eu-west` and `Application: billing-api`. A base that is not in the pattern, or whose segment is empty, has no value: the configuration must not have one either.

- If the path names a value that does not exist, the next matching endpoint is tried.
- Otherwise Tower looks for the configuration of exactly these values: the latest version, or the version asked for. Configurations of values the user may not see (see [Per-value permissions](#per-value-permissions)) are not found.
- If there is no such configuration, the next matching endpoint is tried. If none is left, the answer is `404`.

The first endpoint that finds a configuration answers the request: its template and response type are used in the following steps.

## 5. Applying constant variables

Tower applies the constant variables of each level above the configuration, from the first base down. For `PROD / eu-west / billing-api`, those of `PROD`, then those of `PROD / eu-west`.

1. **Collecting.** At each level, the latest version of its constant variables is used. A constant of a deeper level replaces a constant of the same name from a level above, unless that one is forced.
2. **Applying.** For each collected constant:
   - if the configuration has a variable of that name, and the constant is **forced**, the variable takes the constant's type and value;
   - if the configuration does not have it, and the constant has **Add if missing**, it is added at the end;
   - otherwise the configuration's variable stays as it is.

The constants are always the latest ones, also when an earlier version of the configuration is asked for with `?version=`. Constants of values the user may not see are not applied.

The stored configuration is not changed: Tower works on a copy.

### Example

Acme Logistics has these constants, and the configuration `PROD / eu-west / billing-api` has `log.level` set to `debug` and no `metrics.enabled` or `smtp.host`:

| Level | Constant | Forced | Add if missing |
|---|---|---|---|
| `PROD` | `log.level` = `warn` | yes | yes |
| `PROD` | `metrics.enabled` = `true` | no | yes |
| `PROD / eu-west` | `smtp.host` = `smtp.eu-west.example.com` | no | yes |

The effective configuration has `log.level` = `warn` (forced over the configuration's `debug`), and `metrics.enabled` = `true` and `smtp.host` = `smtp.eu-west.example.com` added. A configuration with its own `metrics.enabled` keeps its value, because that constant is not forced.

## 6. Checking passwords

If a password variable cannot be decrypted with the keys Tower has, the request fails, and the configuration is not served without it. See [Cryptography of Tower 4.0](../cryptography-4.0.md).

## 7. Reading secrets from other systems

Variables that refer to secrets kept in other systems are replaced with the secrets' values, in this order:

1. **Vault** variables, through the HashiCorp Vault connection.
2. **AWS** variables, through the AWS Secrets Manager connections whose rules match the configuration's values. The variable's key selects a field of the secret, which is JSON.
3. **Azure** variables, through the Azure Key Vault connections whose rules match the configuration's values.

A connection can limit which secrets the configurations of a value may refer to. A reference outside those secrets fails the request with `400`. If no connection applies, a Vault variable becomes empty, and an AWS SM or Azure Key Vault variable keeps the secret's name.

If a secret cannot be read, the request fails and the configuration is not served without it: with `400` if the secret does not exist, `502` if the other system refuses access or is not available, and `504` if it does not answer within `SECRETS_TIMEOUT`, 5 seconds for all secrets of the configuration.

Secret values read this way are not stored in Tower.

## 8. Rendering the template

The endpoint's template is rendered with [LiquidJS](https://liquidjs.com/). The template sees the effective configuration: `variables`, the list of its variables, each with `name`, `type` and `value`, and a field for each base, such as `Environment`.

When the response type is JSON, every value of text is escaped as the inside of a JSON string, double quotes, backslashes and line breaks included: the values of every type except numbers and booleans, and each item of a list. The values can then be written between quotes in the template. If the template cannot be rendered, the answer is `500`, with the reason.

Besides the standard Liquid filters, Tower adds:

| Filter | Result |
|---|---|
| `tower_toBase64` | The value, encoded in Base64 |
| `tower_toString` | The value, as text |
| `tower_getVariableByName: "name"` | The variable of that name, used on `variables` |
| `tower_random`, `tower_random: from, to` | A random whole number, from 1 to 100, or from `from` to below `to` |

## 9. The answer

The rendered template is the body of the answer, with the `Content-Type` of the endpoint's response type:

| Response type | Content-Type |
|---|---|
| JSON | `application/json` |
| Plain text | `text/plain` |
| XML | `text/xml` |

The request is recorded in the audit log.

## Per-value permissions

A value can have permissions of its own, enabled under **Settings → Users and permissions → Custom permissions**. When the permission to view a value exists, only users whose groups have it can see configurations and constant variables of that value; for everyone else, they do not exist. Administrators see everything.

## Deliveries

A delivery, after a configuration is saved, makes the effective configuration with the same steps 5 to 7, with the roles of the user who saved it. A file uploaded over SCP is then rendered with an endpoint's template, as in step 8; a Kubernetes Secret is written from the variables, or from a template if its delivery has one.
