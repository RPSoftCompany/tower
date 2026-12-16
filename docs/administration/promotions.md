# Promotions

A **promotion** copies a version of a configuration to the configuration of another value of a base, such as from `TEST` to `PROD`, through review: the copy is saved only when someone saves it. Administrators decide which promotions are allowed with **routes**, in **Settings → Configuration → Promotions**.

## Adding routes

1. Choose the base, such as `Environment`, and select **Edit routes**.
2. Choose the source value under **Promote from**, such as `TEST`.
3. Under **Promote to**, select the values its versions can be promoted to, such as `PROD`.
4. Select **Save changes**.

Without **Edit routes**, the page lists every route of the base, by source value.

Routes go one way only: `TEST` to `PROD` does not allow `PROD` to `TEST`.

## What users then do

1. In the configuration `TEST / eu-west / billing-api`, a user marks a version for promotion, in **History**.
2. The configuration `PROD / eu-west / billing-api`, with the same values of the other bases, lists it under **Promotion candidates**.
3. A user who can change that configuration promotes it: its variables replace those on the page, to review and save as a new version.

See [Versions and history](../user-guide/history.md#marking-a-version-for-promotion) and [Editing a configuration](../user-guide/editing-configurations.md#promotion-candidates).

Marking needs **Modify configurations**, and the Modify permissions of the values of the version; promoting, the permissions to save the destination configuration, including those of its values. Saving a promoted version is checked like any save: rules, restrictions, conflicts and secrets.
