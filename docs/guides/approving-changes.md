# Approving changes with a Hook

Acme Logistics requires a change ticket for every change of a production configuration. A **before** Hook asks a small service of theirs before each save; if it refuses, Tower does not save. See [Hooks](../integrations/hooks.md).

## 1. The approval service

It receives a request for each save, and answers:

- **2xx** to accept the save;
- another status to refuse it, such as 422.

Users see that the Hook refused the save and the status, not why: `Error executing Configuration beforeCreate hook: Rejected with 422 (Unprocessable Entity)`. The text of the answer is never shown, because it could repeat values that were sent. Tell users the rule beforehand, such as "start the comment with CHG-", and write the reason to the service's own log.

It must answer within 30 seconds; no answer refuses the save.

## 2. The Hook

In **Settings → API → Hooks**, choose **Configuration**, the event before saving (`beforeCreate`), and **Add hook**:

- **HTTP method** `POST`, **Destination URL** `https://approvals.acme.example/tower`;
- a header `Authorization` with the service's token: it is always sensitive, encrypted and never shown again;
- **Variables in the request body**: **Without sensitive values**;
- the **Request body**:

```liquid
{
  "environment": "{{ Environment }}",
  "region": "{{ Region }}",
  "application": "{{ Application }}",
  "comment": {{ comment | json }},
  "variables": {{ variables | json }}
}
```

<span v-pre>`comment`</span> is the comment of the save, if any. The `json` filter writes it as a valid JSON string. (**Variables you can use** lists it as `description`, which is empty: use `comment`.)

## 3. Asking for comments

On the value `PROD`, turn on **Require a comment**, so that users are asked for one: see [Require a comment](../administration/bases-and-values.md#require-a-comment). The service decides what a valid comment is.

## Things to know

- The Hook runs for **every** configuration saved, restores and promotions included: the service must accept what it does not care about, such as `TEST` configurations.
- If the service is down, nobody can save configurations. Keep it available, or remove the Hook in an emergency.
- Saves of constant variables and of base values have Hooks of their own.
