# Audit log

Tower records the requests made to its API: who made them, when, and with what result. Administrators read them in **Settings → Audit → Logs**.

## What is recorded

Each event holds the time, the user, the HTTP method and path, the query and body of the request, and the outcome, with its status code and a summary of the error. Requests of applications reading configurations through `/v1` are recorded too.

Before a record is saved, Tower removes what must not be kept, and again whenever it is read:

- the values of password, AWS SM and Azure Key Vault variables;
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

`AUDIT_TTL` sets the number of days records are kept; without it, they are kept indefinitely. Records are deleted by MongoDB once they are older.

::: warning The Docker image keeps one day
The Docker image sets `AUDIT_TTL=1`: records are kept one day unless you set a longer time. See [Installing Tower](../operations/installation.md).
:::

Records of deliveries are separate, and kept `EXECUTION_TTL` days, 30 by default: see [Deliveries](../user-guide/deliveries.md).
