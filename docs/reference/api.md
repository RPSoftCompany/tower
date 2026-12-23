<!-- Written by docs/scripts/api-reference.mjs from reference/openapi.json and scripts/api-notes.json: change those, then run npm run api-reference. -->

# HTTP API

Every operation of Tower's HTTP API, for scripts and tools. Applications reading configurations need only [`GET /v1/…`](#reading-configurations).

This page is generated from the OpenAPI document of the backend, [openapi.json](https://github.com/RPSoftCompany/tower/blob/master/docs/reference/openapi.json), with texts reviewed for each operation. To try requests, use Tower's own interactive explorer at `/explorer`, available when `NODE_ENV` is not `production` or `ENABLE_SWAGGER` is `true`.

**Authentication.** Send an access token, `Authorization: Bearer <token>`, or a user name and password, `Authorization: Basic …`. Tokens come from `POST /members/login`, or from technical users. See [Configuration resolution](../introduction/resolution.md#_1-authentication-and-the-role).

**Roles.** Each operation lists the roles it needs, all of them; administrators have every role. Operations on configurations, constant variables and values also apply the custom permissions of values: what the user may not see is left out, or answered with 404. See [Roles](roles.md).

**Errors.** 400 for an invalid request, such as a filter that is not JSON; 401 without valid credentials; 403 without a role; 404 when nothing is found; 409 for a conflict, such as a configuration saved by someone else meanwhile; 503 when something Tower depends on is not available, such as the database for `/health`, or a connection being tested.

## Reading configurations

What applications call. See [Configuration resolution](../introduction/resolution.md).

### <span v-pre>GET /v1/{path}</span>

The configuration of the path, rendered by the first endpoint that matches it: see [Configuration resolution](../introduction/resolution.md). `path` is the rest of the URL, such as `PROD/eu-west/billing-api`; `?version=` asks for an earlier version.

**Roles:** `configuration.view`

## Health

For Docker and Kubernetes probes: see [Running Tower on Kubernetes](../kubernetes.md).

### <span v-pre>GET /health</span>

`{ "status": "ok" }` when Tower works and is connected to the database, otherwise 503. The health check of the Docker image. No authentication.

**Roles:** None: no authentication

### <span v-pre>GET /health/live</span>

`{ "status": "ok" }` when the process answers; nothing else is checked. For liveness probes. No authentication.

**Roles:** None: no authentication

### <span v-pre>GET /health/ready</span>

Like `/health`, and 503 while Tower is stopping. For readiness probes. No authentication.

**Roles:** None: no authentication

## Configurations

Versions of configurations. Lists are raw; `/v1` serves them resolved.

### <span v-pre>GET /configurations/initialized</span>

`true` when Tower has loaded its keys and can work. No authentication.

**Roles:** None: no authentication

### <span v-pre>GET /configurations/findVariable</span>

Variables of the latest versions of configurations and constant variables. `target`: name, value or type; `match`: contains (ignores case), exact or regex (ignores case); `text`: what to find (for type, a variable type); `scope`: JSON of the first bases of a path, null for an empty value. A search in values never looks at passwords: use POST /configurations/findPassword. The 3.x parameters `searchText`, `valueOrName` and `isRegex` still work.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `scope` | query | object | no |  |
| `text` | query | object | no |  |
| `match` | query | object | no |  |
| `target` | query | object | no |  |

### <span v-pre>POST /configurations/findPassword</span>

Where a password is the value of a variable of a latest version, among configurations and constant variables the user can see: `{ "password": "...", "scope": {...} }`. Exact and case-sensitive; history is not searched. Results do not hold values. 503 when the password index has to be rebuilt.

**Roles:** `configuration.view`

**Body:** FindPasswordDto

### <span v-pre>GET /configurations</span>

Lists versions of configurations, raw: without constant variables and secrets read, and with the values of passwords left out. `filter` is a JSON filter: see [Filters](filters.md); a field for each base, such as `"Environment": "PROD"`, selects configurations, and `version` a version. Configurations of values the user may not see are left out.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>POST /configurations</span>

Saves a new version of a configuration. `basedOnVersion` is required: the latest version the change is based on, 0 for a new configuration. If another version was saved since, the answer is 409 with `currentVersion`, and nothing is saved or delivered. Where `configurationModel.<base>.<name>.modify` roles exist, the user needs them for every model of the configuration.

**Roles:** `configuration.view` and `configuration.modify`

**Body:** CreateConfigurationDto

### <span v-pre>GET /configurations/count</span>

How many versions of configurations match `filter`, a JSON filter: see [Filters](filters.md).

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>GET /configurations/findByDate</span>

The version of the configuration selected by `filter` that was the latest at `date`, an ISO 8601 time, with the constant variables that applied then. `null` when it did not exist yet.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | yes |  |
| `date` | query | string | no |  |

### <span v-pre>GET /configurations/paths</span>

Saved configurations and levels of constant variables whose path matches `q`, among those the user can see, for **Find path** in the interface. `kind` is `all`, `configuration` or `constants`.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `q` | query | string | no |  |
| `kind` | query | `all`, `configuration`, `constants` | no |  |
| `limit` | query | string | no |  |

### <span v-pre>GET /configurations/{id}</span>

One version of a configuration, by its id.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>GET /configurations/{id}/exists</span>

`{ "exists": true }` when a version with this id exists and the user may see it, otherwise `false`.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>POST /configurations/promotionCandidates</span>

The versions marked for promotion that can be promoted to the configuration given by its base values in the body: see [Promotions](../administration/promotions.md).

**Roles:** `configuration.view`

**Body:** BaseModelStatementDto

### <span v-pre>POST /configurations/{id}/promote</span>

Marks a version for promotion.

**Roles:** `configuration.view` and `configuration.modify`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>POST /configurations/{id}/export</span>

A saved version of configuration as a file with the values of its passwords, body `{ "passwords": "included" }`, for a user who can see it: the same permission as reveal. Recorded in the audit log with the number of passwords included. A password that cannot be decrypted is omitted as unreadable. 404 when the version cannot be found or seen.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** ExportVariablesDto

### <span v-pre>POST /configurations/{id}/reveal</span>

The value of one password of a saved version, `{ "name": "..." }`, for a user who can see the configuration. Reads never return values of passwords. 404 when the version cannot be found or seen, 409 when the value cannot be decrypted.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** RevealPasswordDto

## Constant variables

### <span v-pre>GET /constantVariables</span>

Lists versions of constant variables, raw, with the values of passwords left out. `filter` is a JSON filter: see [Filters](filters.md); a field for each base selects the level, `null` for a base it does not use.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>POST /constantVariables</span>

Saves a new version of the constant variables of these bases. `basedOnVersion` is required: the latest version the change is based on, 0 when there is none. If another version was saved since, the answer is 409 with `currentVersion`. Refused with 403 when the constants apply to configurations the user is not allowed to see.

**Roles:** `configuration.view` and `constantVariable.modify`

**Body:** CreateConstantVariableDto

### <span v-pre>GET /constantVariables/count</span>

How many versions of constant variables match `filter`, a JSON filter.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>GET /constantVariables/findByDate</span>

The constant variables that applied at `date`, an ISO 8601 time, to the levels selected by `filter`.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | yes |  |
| `date` | query | string | no |  |

### <span v-pre>GET /constantVariables/findLatest</span>

The latest version of the constant variables of each level selected by `filter`.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | yes |  |

### <span v-pre>GET /constantVariables/{id}</span>

One version of constant variables, by its id.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>GET /constantVariables/{id}/exists</span>

`{ "exists": true }` when a version with this id exists and the user may see it, otherwise `false`.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>POST /constantVariables/{id}/export</span>

A saved version of constant variables as a file with the values of its passwords, body `{ "passwords": "included" }`, for a user who can see it: the same permission as reveal. Recorded in the audit log with the number of passwords included. A password that cannot be decrypted is omitted as unreadable. 404 when the version cannot be found or seen.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** ExportVariablesDto

### <span v-pre>POST /constantVariables/{id}/reveal</span>

The value of one password of a saved version of constant variables, `{ "name": "..." }`, for a user who can see them. Reads never return values of passwords. 404 when the version cannot be found or seen, 409 when the value cannot be decrypted.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** RevealPasswordDto

## Deliveries

See [Deliveries](../user-guide/deliveries.md).

### <span v-pre>GET /executions</span>

Each delivery of a configuration to an SCP or Kubernetes destination, the newest first. Records never contain values of variables or credentials. `filter` is a filter as for other lists; `limit` is at most 1000.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>GET /executions/count</span>

How many deliveries match `filter`, a JSON filter.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>GET /executions/destinations</span>

`bases` is a JSON object of the base values of the configuration. Answers the latest version, and each destination its definitions match now, with the latest delivery and the latest that succeeded.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `bases` | query | string | yes |  |

### <span v-pre>POST /executions/redeliver</span>

Delivers the latest version of the configuration of `bases` again, to the destination of `destinationKey`, or to all its destinations without it. No version is created. Answers the deliveries started.

**Roles:** `configuration.view` and `configuration.modify`

## Bases

### <span v-pre>GET /baseConfigurations</span>

Lists the bases. Every signed-in user can read them: the interface needs them. `filter` is a JSON filter: see [Filters](filters.md).

**Roles:** Any signed-in user

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>POST /baseConfigurations</span>

Creates a base. Its `sequenceNumber` places it in the hierarchy.

**Roles:** `admin`

**Body:** CreateBaseConfigurationDto

### <span v-pre>PUT /baseConfigurations</span>

With `_id` in the body, replaces that base; without it, creates one. Changing the order changes which constant variables apply to which configurations.

**Roles:** `admin`

**Body:** UpdateFullBaseConfigurationDto

### <span v-pre>PATCH /baseConfigurations</span>

With `_id` in the body, changes the fields given of that base; without it, creates one. Changing the order changes which constant variables apply to which configurations.

**Roles:** `admin`

**Body:** UpdatePartialBaseConfigurationDto

### <span v-pre>GET /baseConfigurations/count</span>

How many bases match `filter`, a JSON filter: see [Filters](filters.md).

**Roles:** Any signed-in user

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>GET /baseConfigurations/{id}</span>

One base, by its id.

**Roles:** Any signed-in user

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>PUT /baseConfigurations/{id}</span>

Replaces a base. Changing the order changes which constant variables apply to which configurations.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** UpdateFullBaseConfigurationDto

### <span v-pre>PATCH /baseConfigurations/{id}</span>

Changes the fields given of a base. Changing the order changes which constant variables apply to which configurations.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** UpdatePartialBaseConfigurationDto

### <span v-pre>DELETE /baseConfigurations/{id}</span>

Deletes a base. Its values are not deleted, but configurations saved with them may become inaccessible: see [Bases and their values](../administration/bases-and-values.md).

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>GET /baseConfigurations/{id}/exists</span>

`{ "exists": true }` when a base with this id exists, otherwise `false`.

**Roles:** Any signed-in user

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

## Values of bases

Called configuration models in the code.

### <span v-pre>GET /configurationModels</span>

Lists values of bases. `filter` is a JSON filter: see [Filters](filters.md). Values the user may not see, because of their custom permissions, are left out.

**Roles:** `configurationModel.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>POST /configurationModels</span>

Creates a value of a base. `base` names its base; `rules`, `restrictions` and `options` are described in [Bases and their values](../administration/bases-and-values.md).

**Roles:** `configurationModel.view` and `configurationModel.modify`

**Body:** CreateConfigurationModelDto

### <span v-pre>PUT /configurationModels</span>

With `_id` in the body, replaces that value of a base; without it, creates one. Where `configurationModel.<base>.<name>.modify` exists, it is needed too.

**Roles:** `configurationModel.view` and `configurationModel.modify`

**Body:** UpdateConfigurationModelDto

### <span v-pre>PATCH /configurationModels</span>

With `_id` in the body, changes the fields given of that value of a base; without it, creates one. Where `configurationModel.<base>.<name>.modify` exists, it is needed too.

**Roles:** `configurationModel.view` and `configurationModel.modify`

**Body:** PartialUpdateConfigurationModelDto

### <span v-pre>GET /configurationModels/count</span>

How many values of bases match `filter`, a JSON filter: see [Filters](filters.md).

**Roles:** `configurationModel.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>GET /configurationModels/{id}</span>

One value of a base, by its id.

**Roles:** `configurationModel.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>PUT /configurationModels/{id}</span>

Replaces a value of a base. Where `configurationModel.<base>.<name>.modify` exists, it is needed too.

**Roles:** `configurationModel.view` and `configurationModel.modify`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** ReplaceConfigurationModelDto

### <span v-pre>PATCH /configurationModels/{id}</span>

Changes the fields given of a value of a base. Where `configurationModel.<base>.<name>.modify` exists, it is needed too.

**Roles:** `configurationModel.view` and `configurationModel.modify`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** UpdateConfigurationModelDto

### <span v-pre>DELETE /configurationModels/{id}</span>

Deletes a value of a base.

**Roles:** `configurationModel.view` and `configurationModel.modify`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>GET /configurationModels/{id}/exists</span>

`{ "exists": true }` when a value of a base with this id exists, otherwise `false`.

**Roles:** `configurationModel.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

## Endpoints and templates

### <span v-pre>GET /restConfigurations</span>

Lists endpoints. `filter` is a JSON filter: see [Filters](filters.md).

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>POST /restConfigurations</span>

Creates an endpoint. An endpoint has a URL pattern (`url`), a response type (`returnType`: `json`, `xml` or `plain text`), a Liquid template and a `sequenceNumber`, the order in which requests are matched. A template that cannot be parsed is refused with 400, here and in changes. See [Endpoints and templates](../administration/endpoints-and-templates.md).

**Roles:** `admin`

**Body:** CreateRestConfigurationDto

### <span v-pre>PUT /restConfigurations</span>

With `_id` in the body, replaces that endpoint; without it, creates one.

**Roles:** `admin`

**Body:** FullUpdateRestConfigurationDto

### <span v-pre>PATCH /restConfigurations</span>

With `_id` in the body, changes the fields given of that endpoint; without it, creates one.

**Roles:** `admin`

**Body:** PartialUpdateRestConfigurationDto

### <span v-pre>GET /restConfigurations/{id}</span>

One endpoint, by its id.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>PUT /restConfigurations/{id}</span>

Replaces an endpoint.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** FullUpdateRestConfigurationDto

### <span v-pre>PATCH /restConfigurations/{id}</span>

Changes the fields given of an endpoint.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** PartialUpdateRestConfigurationDto

### <span v-pre>DELETE /restConfigurations/{id}</span>

Deletes an endpoint.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>GET /restConfigurations/{id}/exists</span>

`{ "exists": true }` when an endpoint with this id exists, otherwise `false`.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

## Promotion routes

### <span v-pre>GET /promotions</span>

Lists promotion routes. `filter` is a JSON filter: see [Filters](filters.md).

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>POST /promotions</span>

Creates a promotion route. A route has the base, the source value (`fromModel`) and the values it can be promoted to (`toModels`).

**Roles:** `admin`

**Body:** CreatePromotionDto

### <span v-pre>PUT /promotions</span>

With `_id` in the body, replaces that promotion route; without it, creates one.

**Roles:** `admin`

**Body:** FullUpdatePromotionDto

### <span v-pre>PATCH /promotions</span>

With `_id` in the body, changes the fields given of that promotion route; without it, creates one.

**Roles:** `admin`

**Body:** PartialUpdatePromotionDto

### <span v-pre>GET /promotions/count</span>

How many promotion routes match `filter`, a JSON filter: see [Filters](filters.md).

**Roles:** `admin`

### <span v-pre>GET /promotions/{id}</span>

One promotion route, by its id.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>PUT /promotions/{id}</span>

Replaces a promotion route.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** FullUpdatePromotionDto

### <span v-pre>PATCH /promotions/{id}</span>

Changes the fields given of a promotion route.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** PartialUpdatePromotionDto

### <span v-pre>DELETE /promotions/{id}</span>

Deletes a promotion route.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>GET /promotions/{id}/exists</span>

`{ "exists": true }` when a promotion route with this id exists, otherwise `false`.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

## Users and signing in

### <span v-pre>GET /members</span>

Lists the users. Passwords are never returned. `filter` is a JSON filter: see [Filters](filters.md).

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>POST /members</span>

Creates a user. For a local user, the interface sends a temporary password and `newUser: true`, so that the user must change it at the first sign-in.

**Roles:** `admin`

**Body:** CreateMemberDto

### <span v-pre>PATCH /members</span>

With `_id` in the body, changes the fields given of that user; without it, creates one.

**Roles:** `admin`

**Body:** UpsertMemberDto

### <span v-pre>GET /members/{id}</span>

One user, by its id.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>PUT /members/{id}</span>

Replaces a user.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** UpdateMemberDto

### <span v-pre>PATCH /members/{id}</span>

Changes the fields given of a user, such as its groups, or `blocked` to block or unblock it.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** UpsertMemberDto

### <span v-pre>GET /members/getTechnicalUserToken</span>

The access token of the technical user `userId`. 400 when the user is not a technical user.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `userId` | query | string | no |  |

### <span v-pre>GET /members/getUserRoles</span>

The roles of the signed-in user, from its groups; `["admin"]` for an administrator.

**Roles:** Any signed-in user

### <span v-pre>GET /members/getUserData</span>

The signed-in user: `username`, `type`, `display`, `groups` and `roles`.

**Roles:** Any signed-in user

### <span v-pre>GET /members/{id}/access</span>

Where the permissions of a single sign-on account come from: its provider and membership policy, the last successful external lookup (`latest`, null when there has never been one) and, for each open session, its groups and effective permissions now. Sessions have no identifiers. 400 for other accounts.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>GET /members/{id}/exists</span>

`{ "exists": true }` when a user with this id exists, otherwise `false`.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>POST /members/changeUserPassword</span>

Changes the password of the signed-in user to `newPassword`. For local users.

**Roles:** Any signed-in user

**Body:** NewPasswordDto

### <span v-pre>POST /members/login</span>

Signs in with `username` and `password`, for a local or LDAP user. Answers the access token in `id`, its validity in seconds in `ttl`, and `userId`; with `include=user`, also the user. Requests of the interface get the token in an httpOnly cookie instead. Failed sign-ins count towards blocking the user and the address: see [Environment settings](environment.md#failed-sign-ins).

**Roles:** None: no authentication

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `include` | query | string | no |  |

**Body:** LoginDto

### <span v-pre>POST /members/logout</span>

Signs out: the access token, or the session of the interface, stops working.

**Roles:** Any signed-in user

### <span v-pre>POST /members/setAsTechnicalUser</span>

Makes the user `userId` a technical user, with an access token that does not expire, or with `isTechUser=false`, an ordinary user again. Either way, its previous technical token stops working.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `userId` | query | string | yes |  |
| `isTechUser` | query | boolean | yes |  |

## Groups

### <span v-pre>GET /groups</span>

Lists the groups, each with its roles. `filter` is a JSON filter: see [Filters](filters.md).

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>POST /groups</span>

Creates a group, with its `name` and `roles`.

**Roles:** `admin`

**Body:** CreateGroupDto

### <span v-pre>GET /groups/findOne</span>

The first group that matches `filter`, a JSON filter.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>GET /groups/count</span>

How many groups match `where`, a JSON filter `where`: see [Filters](filters.md).

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `where` | query | string | no |  |

### <span v-pre>GET /groups/{id}</span>

One group, by its id.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>DELETE /groups/{id}</span>

Deletes a group. Its members lose its roles; the users are not deleted.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>POST /groups/{id}/role</span>

Gives the group the role `role`, which must exist.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |
| `role` | query | string | yes |  |

### <span v-pre>DELETE /groups/{id}/role</span>

Takes the role `role` from the group.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |
| `role` | query | string | yes |  |

## Roles

See [Roles](roles.md).

### <span v-pre>GET /roles</span>

Lists roles. `filter` is a JSON filter: see [Filters](filters.md).

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>POST /roles</span>

Creates a role. Custom permissions are created by the interface as roles named `configurationModel.<base>.<value>.view` and so on: see [Roles](roles.md).

**Roles:** `admin`

**Body:** CreateRoleDto

### <span v-pre>PUT /roles</span>

With `_id` in the body, replaces that role; without it, creates one.

**Roles:** `admin`

**Body:** UpdateRoleDto

### <span v-pre>PATCH /roles</span>

With `_id` in the body, changes the fields given of that role; without it, creates one.

**Roles:** `admin`

**Body:** UpdateRoleDto

### <span v-pre>GET /roles/count</span>

How many roles match `where`, a JSON filter `where`: see [Filters](filters.md).

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `where` | query | string | no |  |

### <span v-pre>GET /roles/findOne</span>

The first role that matches `filter`, a JSON filter.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>GET /roles/{id}</span>

One role, by its id.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>PUT /roles/{id}</span>

Replaces a role.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** UpdateRoleDto

### <span v-pre>PATCH /roles/{id}</span>

Changes the fields given of a role.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** UpdateRoleDto

### <span v-pre>DELETE /roles/{id}</span>

Deletes a role. A custom permission that is deleted no longer restricts its value: see [Roles](roles.md).

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>GET /roles/{id}/exists</span>

`{ "exists": true }` when a role with this id exists, otherwise `false`.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

## Single sign-on

### <span v-pre>GET /sso/login</span>

Starts signing in with the OpenID Connect provider. 404 when it is not set up.

**Roles:** None: no authentication

### <span v-pre>GET /sso/{provider}/login</span>

Start sign-in using an imported alias or a provider ID.

**Roles:** None: no authentication

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `provider` | path | string | yes |  |

### <span v-pre>POST /sso/callback</span>

Where the OpenID Connect provider returns after signing in. Not called directly.

**Roles:** None: no authentication

### <span v-pre>GET /sso/{provider}/callback</span>

Browser return for an authorization code exchange.

**Roles:** None: no authentication

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `provider` | path | string | yes |  |

### <span v-pre>POST /sso/{provider}/callback</span>

Form post for a generic OIDC registration.

**Roles:** None: no authentication

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `provider` | path | string | yes |  |

### <span v-pre>GET /sso/available</span>

`true` when the imported generic OIDC sign-in route is enabled.

**Roles:** None: no authentication

### <span v-pre>GET /sso/providers</span>

The sign-in methods besides passwords, for the sign-in page: `sso`, `google` and `github`, those that are set up.

**Roles:** None: no authentication

### <span v-pre>GET /sso/methods</span>

Enabled methods, their names and sign-in paths, including additional instances.

**Roles:** None: no authentication

## Authentication providers

Requires an expiring Tower administrator session. See [Sign-in methods](../administration/sign-in.md#provider-api) for proposal fields, revisions, callback tests and migration.

### <span v-pre>GET /authenticationProviders</span>

Provider revisions, saved settings, configured flags, generated URLs and members awaiting review. No credentials.

**Roles:** `admin`

### <span v-pre>GET /authenticationProviders/mappings</span>

Every external group mapping, with the provider it belongs to and that provider's revision. `groupName` is null when the Tower group was deleted: the mapping then grants nothing. No user memberships, and no request to an identity provider.

**Roles:** `admin`

### <span v-pre>GET /authenticationProviders/{id}/mappings</span>

Administrator inventory of provider revision, group mappings and latest successful resolutions per member. Historical display only.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>POST /authenticationProviders/reauthenticate</span>

Verify the current local administrator password for five minutes on this session. Provider and mapping changes do not require this endpoint.

**Roles:** `admin`

### <span v-pre>GET /authenticationProviders/new</span>

Generate a provider ID and deployment-derived callback URL without creating a registration.

**Roles:** `admin`

### <span v-pre>POST /authenticationProviders/{id}/test-result</span>

Submit testId in the body from the same administrator session. Returns pending, verified, failed or invalidated.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>POST /authenticationProviders/{id}/test</span>

Start a one-use sign-in with proposed settings. Returns url, testId and expiresAt and sets a separate transaction cookie.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>POST /authenticationProviders/{id}/group-search</span>

Start a delegated Entra group-name lookup from a current administrator session. Submit a display-name prefix in the body. Returns url, searchId and expiresAt for the mapping dialog.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>POST /authenticationProviders/{id}/group-search-result</span>

Submit searchId from the initiating administrator session. Returns status and up to 20 group IDs and display names. More matches are indicated by hasMore.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>POST /authenticationProviders/{id}/{action}</span>

Submit the expected revision for save, delete, associate, mapping or removeMapping. Mapping requires externalId and groupId, optionally displayName and mappingId for updates. Removal requires mappingId. Save includes enabled, configuration, identity on creation and testId when verification is required. Review conflicts before retrying.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |
| `action` | path | string | yes |  |

## Connections

Vault, AWS Secrets Manager, Azure Key Vault, Kubernetes, SCP and LDAP. Credentials are write-only.

### <span v-pre>GET /connections</span>

Each credential is replaced with &lt;field>Configured, true when one is saved and can be decrypted. Vault tokens have tokenConfigured.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>PATCH /connections</span>

Credentials (bindCredentials, globalToken, the token of each Vault token, password, key, secretAccessKey, clientSecret, token) are write-only. Leave one out to keep the saved one, send a new value to replace it, or null to remove it where the connection works without it. An empty string is refused. The response has &lt;field>Configured instead of each credential.

**Roles:** `admin`

**Body:** object

### <span v-pre>GET /connections/{id}</span>

One connection, by its id, with its credentials replaced by `<field>Configured`.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>DELETE /connections/{id}</span>

Deletes a connection, and its rules or definitions. Nothing is deleted at its destinations.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>POST /connections/testConnection</span>

With the _id of a saved connection of the same type, credentials left out are the saved ones. Nothing is saved, and credentials are never in the answer.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `type` | query | string | no |  |

**Body:** object

## Hooks

### <span v-pre>GET /hooks</span>

Lists the Hooks: one record for each model and event, holding its Hooks in `hooks`. Values of sensitive headers are never returned. `filter` is a JSON filter.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>GET /hooks/count</span>

How many records of Hooks match `filter`, a JSON filter.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no |  |

### <span v-pre>GET /hooks/{id}</span>

The Hooks of one model and event, by the id of their record.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>POST /hooks/{id}/hookObject</span>

Adds a Hook to the record `id`: `method`, `url`, `headers`, `template` and `payload`, `nonSensitive` or `all`. See [Hooks](../integrations/hooks.md).

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** AddHookDto

### <span v-pre>PUT /hooks/{id}/hookObject</span>

Changes a Hook of the record `id`, given with its `_id`. A sensitive header without `value` keeps its saved value, unless the URL is now on another origin: then it is refused with 400 until the value is given again.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

**Body:** UpdateHookDto

### <span v-pre>DELETE /hooks/{id}/hookObject/{fk}</span>

Removes the Hook `fk` from the record `id`.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |
| `fk` | path | string | yes |  |

## Audit log

### <span v-pre>GET /audits/events</span>

Returns { items, total }: a page of events, without what the requests contained, and how many match. `q` matches paths, entities and user names, ignoring case. `from` and `to` are ISO 8601 times with a time zone. `user` is a user's id, or none for requests without one. `method` and `notMethod` are HTTP methods. `outcome` is success or failure, as recorded. `statusCode` is a code (404), a family (4xx) or unknown. `sort` is date, user, method, entity or outcome; `order` asc or desc. `limit` is at most 100.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `limit` | query | object | no |  |
| `skip` | query | object | no |  |
| `order` | query | `asc`, `desc` | no |  |
| `sort` | query | `date`, `user`, `method`, `entity`, `outcome` | no |  |
| `statusCode` | query | object | no |  |
| `outcome` | query | `success`, `failure` | no |  |
| `notMethod` | query | object | no |  |
| `method` | query | object | no |  |
| `entity` | query | object | no |  |
| `user` | query | object | no |  |
| `to` | query | object | no |  |
| `from` | query | object | no |  |
| `q` | query | object | no |  |

### <span v-pre>GET /audits/facets</span>

Entities, methods, status codes and users recorded

**Roles:** `admin`

### <span v-pre>GET /audits/events/{id}</span>

Query parameters, body and error are returned without credentials or protected values. What cannot be checked is withheld.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | yes |  |

### <span v-pre>GET /audits</span>

Lists audit records, the older way. Prefer `GET /audits/events`.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no | A filter as for other lists. `where` and `order` accept only `_id`, `entity`, `url`, `method`, `status`, `statusCode`, `date`, `user` and `userId`, with `like`, `ilike` and simple comparison operators; `limit` is at most 1000. Request bodies, query parameters and errors are returned without credentials and cannot be matched. |

### <span v-pre>GET /audits/count</span>

How many audit records match `filter`.

**Roles:** `admin`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `filter` | query | string | no | A filter as for other lists. `where` and `order` accept only `_id`, `entity`, `url`, `method`, `status`, `statusCode`, `date`, `user` and `userId`, with `like`, `ilike` and simple comparison operators; `limit` is at most 1000. Request bodies, query parameters and errors are returned without credentials and cannot be matched. |

## Pinned and recent paths

For the interface.

### <span v-pre>GET /pathPreferences</span>

The pinned and recent paths of the signed-in user, for **Find path**. `kind` selects one of them.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `kind` | query | `configuration`, `constants` | no |  |

### <span v-pre>POST /pathPreferences/pinned</span>

Pins the path in the body, `{ "path": … }`, for the signed-in user.

**Roles:** `configuration.view`

### <span v-pre>DELETE /pathPreferences/pinned</span>

Unpins the path `path`.

**Roles:** `configuration.view`

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `path` | query | string | yes |  |

### <span v-pre>POST /pathPreferences/recent</span>

Records the path in the body as opened recently by the signed-in user.

**Roles:** `configuration.view`

### <span v-pre>POST /pathPreferences/cleanup</span>

Removes the paths of the signed-in user that can never be opened again: deleted bases or values. Paths the user cannot see now are kept.

**Roles:** `configuration.view`
