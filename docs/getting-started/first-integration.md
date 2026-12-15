# Your first application integration

In this tutorial, the `billing-api` application of Acme Logistics reads its configuration from Tower when it starts, as JSON. You add an endpoint for it, read the configuration from a small Node.js program, see how a new version reaches the application, and how the application should fail.

::: tip Verified example
These steps continue from [Your first configuration](first-configuration.md), and are run with it by `npm run docs:tutorials`, including the program and the commands on this page.
:::

## Before you start

You need what you built in [Your first configuration](first-configuration.md): the configuration `PROD / eu-west / billing-api`, the constants of `PROD`, and the access token of the technical user `billing-api`. To run the program you also need Node.js 20 or later.

## How an application reads its configuration

An application reads its configuration with one HTTP request, usually when it starts:

- **Where:** an endpoint of Tower, whose URL names the configuration, such as `/v1/json/PROD/eu-west/billing-api`.
- **As whom:** a technical user, with an access token that gives only the permission to view configurations, and only those of the application. The token goes in the `Authorization` header.
- **What comes back:** the effective configuration, in the format of the endpoint's template, with constant variables applied and secrets of other systems read. See [Configuration resolution](../introduction/resolution.md).

Tower does not notify applications of changes. An application that should use a new version reads the configuration again, usually when it is restarted.

## 1. Add a JSON endpoint

1. Open **Settings → API → Endpoints and templates** and select **Add endpoint**.
2. Set the URL pattern to `json/{Environment}/{Region}/{Application}`.
3. Set **Response type** to **JSON**.
4. Paste this template:

   ```liquid
   {
   {% for variable in variables %}  "{{ variable.name }}": {% if variable.type == "number" or variable.type == "boolean" %}{{ variable.value }}{% else %}"{{ variable.value }}"{% endif %}{% unless forloop.last %},{% endunless %}
   {% endfor %}}
   ```

5. Select **Save changes**.

**Result:** a second endpoint, `/v1/json/{Environment}/{Region}/{Application}`. It writes each variable as a member of a JSON object: numbers and booleans as they are, everything else as a string. With the JSON response type, Tower escapes double quotes in the values of string and password variables, so that a value with quotes stays valid JSON.

The new endpoint does not change the first one: a path matches a URL pattern only with the same number of segments, so `/v1/PROD/eu-west/billing-api` is still answered by the properties endpoint.

## 2. Give the application its token

The application needs the token, and nothing else, to read its configuration. Give it the way it receives its other secrets, such as an environment variable set from a secret store, a Kubernetes Secret or the secret variables of a pipeline. Do not write it in the application's source code or image.

This tutorial uses environment variables:

```sh
export TOWER_URL=http://localhost:3000
export TOWER_TOKEN='<the access token of billing-api>'
```

## 3. Read the configuration from the application

This program reads the configuration, stops if it cannot, and prints a few of the values:

<<< @/examples/read-configuration.mjs{js}

Save it as `read-configuration.mjs` and run it:

```sh
node read-configuration.mjs
```

**Result:**

```text
Port 8080, log level warn, metrics on
```

The answer of Tower is the JSON object:

```json
{
  "db.url": "postgres://billing-db.eu-west.internal:5432/billing",
  "db.password": "Fictional-Secret-1",
  "http.port": 8080,
  "log.level": "warn",
  "metrics.enabled": "true"
}
```

`metrics.enabled` is a string, because the constant was added with the type String in the first tutorial. A constant of the type Boolean would be written as `true`.

## 4. Change the configuration

1. Open the configuration `PROD / eu-west / billing-api`.
2. Change the value of `http.port` to `8090`.
3. Select **Save changes**.

**Result:** the page shows **Version #2**. Run the program again: it prints `Port 8090, …`. A running application keeps the configuration it read until it reads it again.

An earlier version can be read with the parameter `version`, for example to compare, or to go back while a fix is prepared:

<<< @/examples/read-configuration-version.sh{sh}

This answers with version 1, where `http.port` is `8080`. The constant variables are always the current ones, also for an earlier version.

## 5. Fail clearly

An application should not start with a configuration it could not read. The program above stops with the status and the reason Tower gave:

| Answer | Meaning | What to check |
|---|---|---|
| `401` | No token, or a token that is not valid | The token, and that the user is still a technical user: revoking it, or setting it again, replaces the token |
| `403` | The user does not have the permission to view configurations | The groups of the user |
| `404` | No configuration at this path that the user may see: a value that does not exist, no configuration yet, a version that does not exist, or no permission for one of its values | The path, the version, and the permissions of the user's groups |
| `400` | A `version` that is not a number, or a secret reference the configuration is not allowed | The URL; the settings of the secret store's connection |
| `5xx` | Tower could not answer, for example because a secret store did not answer, or the template could not be rendered | The log of Tower |

The body of an error never contains the configuration. Retry `5xx` answers and network errors a few times, with a pause between them; do not retry `4xx` answers, which need a change of the request or of Tower's settings.

## Security checklist

- The technical user has only `configuration.view` and the view permission of its own application, as in [step 7 of the first tutorial](first-configuration.md#_7-give-the-application-access-to-its-own-configuration-only).
- Each application has its own technical user, so that a token can be replaced, and its use audited, without affecting other applications.
- The token is kept like a password, and replaced if it may have been exposed.
- Applications read Tower over HTTPS, except on `localhost`.
- The application does not log its configuration: it contains passwords.

## Next steps

- [Configuration resolution](../introduction/resolution.md): the exact steps of a read, and the filters you can use in templates.
- [Core concepts](../introduction/concepts.md): delivering configurations to Kubernetes Secrets instead of reading them.
