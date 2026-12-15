# Audit log

Tower records the requests made to its API: who made them, when, and with what result. Administrators read them in **Settings → Audit → Logs**.

## What is recorded

Each event holds the time, the user, the HTTP method and path, the query and body of the request, and the outcome, with its status code and a summary of the error. Requests of applications reading configurations through `/v1` are recorded too.

Before a record is saved, Tower removes what must not be kept, and again whenever it is read:

- the values of **Password**, **AWS** and **Azure** variables;
- fields whose name says they hold a credential, such as `password`, `token`, `secret` or `authorization`, the headers of Hooks, and the texts searched with Find variable;
- text that looks like a token or a key.

Removed values read `[REDACTED]`. The values of other variables are kept, so the audit log can show what a save changed.

Revealing a password records the configuration and the name of the variable; exporting with passwords records how many passwords were included. Neither records the values.

## Reading the log

- **Time range** and **Quick filters**: **All requests**, **Exclude GET**, **Failed requests**.
- **Filters**: by **Entity**, **Method**, **Outcome**, **HTTP status code** and user; **No user (anonymous requests)** for requests without one.
- **Search audit events** searches the paths, entities and user names of the events.
- Select an event for its details: **Request details**, and buttons to copy its ID, its path and its time in UTC.

Times are shown in your time zone, which the page names.

## How long records are kept

Records are kept indefinitely, unless `AUDIT_TTL` sets a number of days: MongoDB then deletes records once they are older. Removing `AUDIT_TTL` later stops the deletion; setting it deletes the records already older.

::: warning Updating from Tower 4.0.0
The Docker image of Tower 4.0.0 sets `AUDIT_TTL=1`: records are kept one day. From 4.0.1 it sets nothing, and records are kept: set `AUDIT_TTL` if your organization requires a limit. See the [changelog](https://github.com/RPSoftCompany/tower/blob/master/CHANGELOG.md#401).
:::

Records of deliveries are separate, and kept `EXECUTION_TTL` days, 30 by default: see [Deliveries](../user-guide/deliveries.md).
