# Filters

API operations that list records take a `filter` parameter: a JSON object, in the URL, that selects, orders and pages them. Some count operations take only its `where` part. The syntax follows LoopBack's.

```sh
curl -fsS -G -H "Authorization: Bearer $TOWER_TOKEN" \
  --data-urlencode 'filter={"where":{"Environment":"PROD"},"order":"version DESC","limit":5}' \
  http://localhost:3000/configurations
```

| Field | Meaning |
|---|---|
| `where` | Which records: see below |
| `order` | `"version DESC"`, `"name ASC"` or `"name"` (ascending), or an object such as `{"version": -1}` |
| `limit` | At most this many records |
| `skip` | Leave out this many first |
| `fields` | Only these fields: `{"name": true, "version": true}` |

A filter that is not valid JSON is refused with 400.

## where

Each field of `where` is a condition on the field of that name; all must hold.

| Condition | Matches |
|---|---|
| `"Environment": "PROD"` | Equal |
| `"Environment": null` | Missing, or `null`: no value for the base |
| `"name": {"like": "^billing"}` | Matching the regular expression, case-sensitive |
| `"name": {"ilike": "api$"}` | Matching the regular expression, ignoring case |
| `"or": [{…}, {…}]` | Any of the conditions |
| `"and": [{…}, {…}]` | All of the conditions |
| `"version": {"$gte": 3}` | Other values are MongoDB query operators, of those listed below |

- `like` and `ilike` take at most 1,000 characters, and apply only at the top level of `where`, not inside `or` and `and`.
- Conditions name only the fields listed below, and `order` too. Others are refused with 400.
- The operators accepted are `$eq`, `$ne`, `$gt`, `$gte`, `$lt`, `$lte`, `$in`, `$nin`, `$and`, `$or`, `$nor`, `$not`, `$exists`, `$type`, `$all`, `$elemMatch`, `$size`, `$mod`, `$regex` and `$options`. Any other, such as `$expr` or `$where`, is refused with 400: it could run code in MongoDB, or tell values the user may not see.

## Fields to filter by

| Records | Fields |
|---|---|
| Configurations | A field for each base, such as `Environment`, also as `__metadata.Environment`; `version`, `effectiveDate`, `createdBy`, `promoted`, `draft`, `comment`; `variables.name`, `variables.type`, `variables.valueKey` |
| Constant variables | A field for each base, also as `__metadata.Environment`; `version`, `effectiveDate`, `createdBy`; `variables.name`, `variables.type`, `variables.valueKey`, `variables.forced`, `variables.addIfAbsent` |
| Values of bases | `base`, `name`, `deleted`, `rules`, `options.hasRestrictions`, `options.forceComment`, `options.templateEnabled` |
| Bases | `name`, `sequenceNumber`, `icon` |
| Endpoints | `url`, `returnType`, `sequenceNumber`, `template` |
| Promotions | `base`, `fromModel`, `toModels` |
| Users | `username`, `display`, `type`, `blocked`, `temporaryBlocked`, `technicalUser`, `newUser`, `isAdmin`, `lastInvalidLoginAttemptDate`, `invalidLoginAttempts`, `groups` |
| Groups | `name`, `roles` |
| Roles | `name` |
| Hooks | `model`, `method`, `hooks._id`, `hooks.url`, `hooks.method` |
| Connections | `system`, `enabled`, `name`, `url`, `host`, `port` |
| Deliveries | `bases.Environment`, for each base; `correlationId`, `trigger`, `integration`, `connectionId`, `definition`, `destination`, `destinationKey`, `sequence`, `configurationId`, `version`, `revision`, `userId`, `outcome`, `error`, `createdAt`, `startedAt`, `endedAt` |

All accept `_id` too. Lists, such as `variables`, can be in conditions but not in `order`. Values of variables can be returned, with `variables` in `fields`, but not searched: to find where a value is used, see [the API](api.md). Promotion candidates, and constant variables by date, take the values of bases only: a text, or `null`.

Configurations and constant variables that the user may not see, because of custom permissions, are never returned, whatever the filter. They cannot be told from counts, pages or errors either. The audit log has its own fields, which its operations name: see the [HTTP API](api.md).
