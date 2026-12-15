# Access per team and application

Acme Logistics has two teams, billing and checkout, and a platform team. Each development team may see and change the configurations of its own applications, outside production; only release managers change production. Each application reads only its own configurations.

This guide uses groups and custom permissions: see [Users, groups and permissions](../administration/users-and-groups.md).

## 1. Restrict the values

In **Settings → Users and permissions → Custom permissions**, select:

- under `Application`, **every** application: `billing-api`, `checkout-web` and the others. A value left out is visible to everyone who can view configurations;
- under `Environment`, `PROD`.

Tower creates **View**, **Modify** and **Modify constants of** for each.

## 2. Create the groups

| Group | Permissions |
|---|---|
| `billing-developers` | View configurations, Modify configurations, View billing-api, Modify billing-api |
| `checkout-developers` | View configurations, Modify configurations, View checkout-web, Modify checkout-web |
| `release-managers` | View configurations, Modify configurations, View PROD, Modify PROD, and View and Modify of every application |
| `platform` | View configurations, Modify constant variables, View PROD, Modify constants of PROD, and View of every application |

A configuration is visible only with the View permission of each restricted value in its path, and can be saved only with their Modify permissions too. So:

- billing developers see and change `TEST / eu-west / billing-api`, but do not see `PROD` at all, nor `checkout-web`;
- release managers change production configurations;
- the platform team changes the constants of production, such as the log level. Tower refuses to save constants that apply to configurations the user cannot see, so the team needs View of every application below `PROD`.

Release managers could be given **View PROD** without **Modify PROD**, to read production without changing it.

## 3. A technical user per application and environment

For the production instances of `billing-api`, a technical user `billing-api-prod` in a group `billing-api-prod-readers` with: **View configurations**, **View billing-api**, **View PROD**.

It can read `PROD / eu-west / billing-api`, and nothing of `checkout-web`. A leaked token then exposes one application's configurations; set a new token, which replaces it, and give it to the application.

## Checking

Sign in as a member of each group, or read with each technical user's token, and check what is visible. A configuration that a user may not see answers 404 to them, the same as one that does not exist.
