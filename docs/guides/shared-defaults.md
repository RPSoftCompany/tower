# Shared defaults with constant variables

A value used by many configurations, such as the address of a mail server, should be set once. Constant variables do that: they are set at a level, such as `PROD`, and apply to every configuration below it. See [Constant variables](../user-guide/constant-variables.md).

The two switches give four patterns.

## A default that configurations can change

**Forced** off, **Add if missing** on. Configurations without the variable get it; those with their own value keep it.

Acme Logistics sets `metrics.enabled` = `true` at `PROD`: every production application reports metrics, unless its configuration says otherwise.

## A value nobody can change below

**Forced** on, **Add if missing** on. Every configuration below has the constant's value, whatever it sets, and constants of deeper levels cannot replace it.

Acme Logistics forces `log.level` = `warn` at `PROD`. Users see it in production configurations marked **Forced constant**, and cannot change it there.

## A correction, only where the variable is used

**Forced** on, **Add if missing** off. Configurations that have the variable take the constant's value; the others do not get it.

Use it for a value that must change everywhere it is used, such as the host name of a database that moved, without adding it to applications that do not use it.

## Overriding by region

A constant of a deeper level replaces one of the same name from above, unless that one is forced. Acme Logistics sets `smtp.host` at `PROD` for most regions, and again at `PROD / us-east` for the region with its own mail server.

## Checking the result

Open a configuration below the level: each constant is listed with its level, such as **Constant · Environment: PROD**. An application reading it gets the same values.

## Things to know

- A change applies at once to every configuration below the level, the next time it is read: configurations are not saved again. Choose the level, and review, accordingly.
- Configurations delivered to Kubernetes or over SCP are delivered again, with the new values.
- Reading an earlier version with `?version=` uses the **current** constants, not those of that time. [Time Archive](../user-guide/comparing.md#time-archive) shows them as they were.
- Constants of a value can be limited to some groups, with **Modify constants of** that value: see [Custom permissions](../administration/users-and-groups.md#custom-permissions).
