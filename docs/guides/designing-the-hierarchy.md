# Designing the hierarchy

The bases and their order decide how configurations are found, what constant variables can share, and what permissions can separate. They can be changed later, but each change has effects: decide them before the first configurations. See [Bases and their values](../administration/bases-and-values.md).

## Choosing the bases

A base is something your applications' configurations differ by, with a few values each:

- **Good bases:** environment (`DEV`, `TEST`, `PROD`), region or data center, application or service, tenant.
- **Not bases:** things that differ for each variable, such as a database host; versions of an application, which change too often; anything with hundreds of values that would be typed rather than chosen.

Acme Logistics chose three: `Environment`, `Region`, `Application`. Its configurations are paths such as `PROD / eu-west / billing-api`.

## Choosing the order

Constant variables are shared along the order: a constant set at `PROD` applies to every configuration starting with `PROD`; one set at `PROD / eu-west` to those starting with both. Constants cannot be set for `billing-api` in every environment, because `Application` is last.

Put first what most values are shared by:

| Order | Constants can be set for |
|---|---|
| Environment, Region, Application | an environment; an environment in a region |
| Application, Environment, Region | an application in every environment; an application in an environment |

Acme Logistics shares most values by environment and region, such as the log level and the mail server, so `Environment` is first. Values of an application that are the same in every environment are in each of its configurations, and moved from test to production with [promotions](promoting.md).

The order is also the order of paths in URLs, with **Use full configuration hierarchy**: `/v1/PROD/eu-west/billing-api`.

## Configurations that skip a base

Some configurations do not need every base: a service that runs in one place has no region. Two ways:

- Leave the base empty: the configuration `PROD / — / reporting` has no region. Endpoints whose pattern leaves the region out, such as `{Environment}/{Application}`, read it.
- **Use a template** on a value of the first base, to leave a base out of all its configurations. See [Use a template](../administration/bases-and-values.md#use-a-template).

## Forbidding combinations

If `checkout-web` runs only in `eu-west`, turn on **restrictions** on `checkout-web` with that combination: nobody can create `PROD / us-east / checkout-web` by mistake. See [Restrictions](../administration/bases-and-values.md#restrictions).

## Changing it later

- **Adding a base** changes nothing for existing configurations: they have no value for it. Add it at the end, unless constants should be shared by it.
- **Changing the order** changes which constants apply to which configurations: compare a few effective configurations before and after.
- **Deleting a base** can make configurations saved with its values inaccessible.
