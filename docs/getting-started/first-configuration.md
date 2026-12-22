# Your first configuration

In this tutorial you set up Tower for Acme Logistics, the fictional organization of this documentation, from a new installation to an application reading its configuration. It takes about 15 minutes.

You will:

1. Sign in and change the administrator's password.
2. Create the configuration hierarchy.
3. Add the values of each base.
4. Create a configuration.
5. Add constant variables.
6. Add an endpoint.
7. Give an application access to its own configuration only.
8. Read the configuration as the application.

::: tip Verified example
These steps are followed in a browser, on a new installation, by `npm run docs:tutorials`, which also runs the command of step 8.
:::

## Before you start

You need a new Tower, with an empty database, running at `http://localhost:3000`, and the password of the user `admin` that it printed when it started. The [Quick start](quick-start.md) gives you both.

## 1. Sign in

Open `http://localhost:3000` and sign in as `admin`, with the password from the log.

Tower asks you to choose a new password, because the first one was printed in a log. Enter a new password twice, select **Change password**, then sign in again with the new password.

**Result:** Tower opens **Settings → Configuration → Base models**, because there is no hierarchy yet.

## 2. Create the hierarchy

Acme Logistics configures its applications per environment, then per region, then per application. Each of these is a **base**.

1. Select **Add base model**, enter `Environment` and press <kbd>Enter</kbd>.
2. Do the same for `Region`, then `Application`.
3. Select **Save changes**.

**Result:** the three bases are listed in this order, and appear under **Bases** in the menu. The order is the order of configuration paths: `Environment / Region / Application`. Base names may contain only letters and spaces.

## 3. Add the values

Each base needs its values.

1. In the menu, open **Bases → Environment**.
2. Select **New value**, enter `DEV` and press <kbd>Enter</kbd>. Add `TEST` and `PROD` the same way.
3. Open **Bases → Region** and add `eu-west` and `us-east`.
4. Open **Bases → Application** and add `billing-api`, `checkout-web` and `inventory-sync`.

**Result:** each value is listed under its base as soon as you add it. A value can also have validation rules and restrictions, which this tutorial does not use; see [Core concepts](../introduction/concepts.md#values).

## 4. Create a configuration

Now create the configuration of the `billing-api` application in production, in the `eu-west` region.

1. Select **Configuration** in the menu, then **Browse hierarchy**.
2. Choose `PROD` under Environment, `eu-west` under Region and `billing-api` under Application, then select **Open configuration**.
3. Add these variables one at a time: select **Add first variable**, then **Add variable** for each of the others. Fill in the full variable name, choose the type, fill in the value and select **Add variable**:

   | Name | Type | Value |
   |---|---|---|
   | `db.url` | String | `postgres://billing-db.eu-west.internal:5432/billing` |
   | `db.password` | Password | `Fictional-Secret-1` |
   | `http.port` | Number | `8080` |
   | `log.level` | String | `debug` |

4. Select **Save changes**.

**Result:** the page shows **Version #1**. Each later save creates a new version; this one stays as it is. The value of `db.password` is stored encrypted, and is hidden until you choose to show it.

## 5. Add constant variables

Acme Logistics wants every production application to log at the `warn` level, whatever its configuration says, and to have metrics enabled unless it says otherwise. Both are **constant variables** of `PROD`.

1. In the **Configuration path** at the top of the page, select the value `PROD`. This opens the constant variables of the level `Environment: PROD`.
2. Select **Add first variable**. Enter the full variable name `log.level` and the value `warn`. Leave **Forced** and **Add if missing** on, and select **Add variable**.
3. Select **Add variable**. Enter the full variable name `metrics.enabled` and the value `true`. Turn **Forced** off, leave **Add if missing** on, and select **Add variable**.
4. Select **Save changes**.

**Result:** open the configuration `PROD / eu-west / billing-api` again. It now shows `log.level` with the value `warn`, marked **Forced constant · Environment: PROD**, and `metrics.enabled`, marked **Constant · Environment: PROD**. The configuration itself is unchanged: the constants are applied when it is read. `log.level` is replaced because the constant is forced; `metrics.enabled` is added because the configuration does not have it.

## 6. Add an endpoint

Applications read configurations at endpoints. Add one that writes the configuration as a properties file.

1. Open **Settings → API → Endpoints and templates** and select **Add endpoint**.
2. The URL pattern is already `{Environment}/{Region}/{Application}`: keep it. The configuration of `PROD / eu-west / billing-api` will be at `/v1/PROD/eu-west/billing-api`.
3. Set **Response type** to **Plain text**.
4. Replace the template with this one, by pasting it:

   ```liquid
   {% for variable in variables %}{{ variable.name }}={{ variable.value }}
   {% endfor %}
   ```

5. Select **Save changes**.

**Result:** the endpoint is listed as `/v1/{Environment}/{Region}/{Application}`. The template writes one line per variable. Templates use the [Liquid](https://shopify.github.io/liquid/) language.

::: warning Paste the template
<span v-pre>The template editor adds closing braces as you type `{{` or `{%`.</span> If you type the template, check that it has no extra braces: a template that cannot be read makes the endpoint answer with an error.
:::

## 7. Give the application access to its own configuration only

The `billing-api` application gets a **technical user**, with an access token that does not expire, in a group that may read only the configurations of `billing-api`.

First, make access to each application's configurations a permission of its own:

1. Open **Settings → Users and permissions → Custom permissions** and select **Application**.
2. Select `billing-api`, `checkout-web` and `inventory-sync`.
3. Select **Save changes**, and confirm with **Save changes**.

**Result:** Tower creates permissions to view and to modify the configurations of each of the three values. From now on, users see the configurations of an application only if one of their groups has its view permission. Administrators still see everything.

::: info Why all three applications
A value is restricted only when its permission exists. If only `billing-api` had one, the other applications' configurations would stay readable by every user with the permission to view configurations, including the new technical user.
:::

Then create a group with only the permissions the application needs:

1. Open **Settings → Users and permissions → Groups** and select **Add group**.
2. Enter the group name `billing-api-readers`.
3. Select **View configurations** (`configuration.view`) and **View billing-api** (`configurationModel.Application.billing-api.view`).
4. Select **Save changes**.

Finally, create the technical user:

1. Open **Settings → Users and permissions → Users** and select **Add user**.
2. Enter the username `billing-api` and select **Save changes**. Tower shows a temporary password: the application does not need it.
3. In **Groups**, type `billing` and choose `billing-api-readers`.
4. Select **Set as technical user**, and confirm with **Set as technical user**.
5. Select **Save changes**.

**Result:** the user shows an **Access token**. Select **Show token** or **Copy token** to get it. Treat it as a password: whoever has it can read the configuration, including `db.password`.

## 8. Read the configuration

In a terminal, set two variables, with the token from step 7:

```sh
TOWER_URL=http://localhost:3000
TOWER_TOKEN='<the access token>'
```

Then read the configuration as the application does:

<<< @/examples/read-configuration.sh{sh}

**Result:**

```properties
db.url=postgres://billing-db.eu-west.internal:5432/billing
db.password=Fictional-Secret-1
http.port=8080
log.level=warn
metrics.enabled=true
```

This is the effective configuration: the variables of version 1, with `log.level` replaced and `metrics.enabled` added by the constants of `PROD`, written by the endpoint's template.

With the same token, the configuration of another application, such as `/v1/PROD/eu-west/checkout-web`, is not found (`404`), even when it exists. Without a token, the answer is `401`.

## What you have built

```mermaid
flowchart LR
  H["Hierarchy<br/>Environment / Region / Application"] --> C["Configuration<br/>PROD / eu-west / billing-api, version 1"]
  K["Constants of PROD"] --> E
  C --> E["Endpoint<br/>/v1/{Environment}/{Region}/{Application}"]
  T["Technical user billing-api<br/>group billing-api-readers"] -- "token" --> E
```

The diagram shows the configuration and the constants of `PROD` being read through the endpoint by the technical user of the `billing-api` application.

## Next steps

- [Your first application integration](first-integration.md): read the configuration from an application, in the format it needs.
- [Configuration resolution](../introduction/resolution.md): what happens at each read, in detail.
- [User guide](../user-guide/finding-configurations.md): everything else you can do with configurations in the interface.
