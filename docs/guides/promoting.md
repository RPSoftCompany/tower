# Promoting from test to production

Acme Logistics changes a configuration in `TEST` first, then moves the tested version to `PROD`. Promotions do that with a review: a version is offered, and someone saves it. See [Promotions](../administration/promotions.md).

## Setting it up, once

1. **Keep environment-specific values out of the configurations.** Database hosts, mail servers and other values that differ between environments go into [constant variables](shared-defaults.md) of each environment or region, forced. A promoted version then carries only what the application itself needs, and takes the values of the destination.
2. **Add the route** `TEST` → `PROD` in **Settings → Configuration → Promotions**.
3. **Protect production**: on the value `PROD`, turn on **Require a comment**, and add the rules production values must follow. Restrict who can change `PROD` with its custom permissions.

## Each change

1. In `TEST / eu-west / billing-api`, change the configuration and save it, such as version 7. Test the application.
2. In **History**, select version 7 and **Mark for promotion**.
3. A user allowed to change production opens `PROD / eu-west / billing-api`. **Promotion candidates** offers version 7 of the test configuration.
4. They **Preview** it, and select **Promote**: its variables replace those on the page.
5. They review the differences with the saved version, with the variables marked **Modified**, and select **Save changes**, with a comment.

**Result:** a new production version, checked against the rules of `PROD` like any save, and delivered where production configurations are delivered.

## Things to know

- Promoting copies **every** variable of the version, passwords included: a variable that should differ in production, and is not a forced constant, must be changed before saving.
- Versions are offered only to configurations with the same values of the other bases: `TEST / eu-west / billing-api` to `PROD / eu-west / billing-api`, not to `PROD / us-east / billing-api`. Promote to each region.
- Routes go one way. Add `DEV` → `TEST` for a three-step path.
- To undo a promotion, restore the previous production version from **History**: it is saved as a new version.
