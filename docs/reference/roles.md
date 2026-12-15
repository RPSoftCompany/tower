# Roles

Permissions in Tower are **roles**, given to users through their **groups**. The interface calls them permissions: see [Users, groups and permissions](../administration/users-and-groups.md).

## Built-in roles

Tower creates these roles when it starts, if they do not exist:

| Role | In the interface | Allows |
|---|---|---|
| `admin` | Administrator | Everything, including **Settings** and the operations of the API marked `admin` |
| `configuration.view` | View configurations | Read configurations, constant variables, deliveries and paths; read through `/v1` |
| `configuration.modify` | Modify configurations | With `configuration.view`: save, promote and mark configurations for promotion, and deliver again |
| `configurationModel.view` | View base values | Read the values of bases, with their rules |
| `configurationModel.modify` | Modify base values | With `configurationModel.view`: add, change and delete values |
| `constantVariable.modify` | Modify constant variables | With `configuration.view`: save constant variables |

An operation that lists several roles needs all of them. The [HTTP API](api.md) lists the roles of each operation.

## Roles of values

Custom permissions are roles named after a value of a base:

| Role | Allows, with the built-in role |
|---|---|
| `configurationModel.<Base>.<value>.view` | See the value, its configurations and its constant variables |
| `configurationModel.<Base>.<value>.modify` | Change the value, and save its configurations |
| `constantVariable.<Base>.<value>.modify` | Save constant variables set at the value |

For example, `configurationModel.Application.billing-api.view`.

- A value is restricted **only if its role exists**. Without `configurationModel.Application.billing-api.view` in the database, everyone with `configuration.view` sees `billing-api`.
- With it, only administrators and users with that role see the value: for the others, it does not exist. A configuration is visible only with the view roles of all the restricted values of its path, and can be saved only with their modify roles.
- Constant variables apply only if the user may see their level. Saving constant variables is refused with 403 when they apply to a configuration the user may not see.

**Settings → Users and permissions → Custom permissions** creates and deletes these roles; the API can too, with `POST /roles` and `DELETE /roles/{id}`.

## Administrators

A user is an administrator when it has the flag `isAdmin`, which only the first user `admin` has, or a group with the role `admin`. Administrators have every role, and see every value.

## Technical users

Technical users have roles through groups like other users. They usually need only `configuration.view`, and the view roles of the values they read.
