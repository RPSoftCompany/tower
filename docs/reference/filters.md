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
- The operators accepted are `$eq`, `$ne`, `$gt`, `$gte`, `$lt`, `$lte`, `$in`, `$nin`, `$and`, `$or`, `$nor`, `$not`, `$exists`, `$type`, `$all`, `$elemMatch`, `$size`, `$mod`, `$regex` and `$options`. Any other, such as `$expr` or `$where`, is refused with 400: it could run code in MongoDB, or tell values the user may not see.

## Fields to filter by

| Records | Fields |
|---|---|
| Configurations | A field for each base, such as `Environment`; `version`, `effectiveDate`, `createdBy`, `promoted` |
| Constant variables | A field for each base; `version`, `effectiveDate` |
| Values of bases | `base`, `name` |
| Bases | `name`, `sequenceNumber` |
| Users | `username`, `type`, `blocked`, `technicalUser`, `groups` |

Configurations and constant variables that the user may not see, because of custom permissions, are never returned, whatever the filter. The audit log and the deliveries accept only some fields, which their operations name: see the [HTTP API](api.md).
