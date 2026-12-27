# Hooks

**Hooks** are HTTP requests that Tower sends when something is saved: to notify a chat channel, start a pipeline, or have another system approve a change before it is saved.

## Events

| Model | Events |
|---|---|
| Configuration | before saving (`beforeCreate`), after saving (`afterCreate`) |
| Configuration model (a value of a base) | before and after creating, before and after changing |
| Constant variables | before saving, after saving |

- A **before** Hook that fails, or answers with an error, **refuses the save**: users see that the Hook refused it and the status it answered with, not its message. Use it for approvals.
- An **after** Hook runs once the save is done; its failure does not undo it. Hooks after saving a configuration are recorded as deliveries, to the destination **Hook**, like Kubernetes and SCP deliveries; also when constant variables are saved, for each configuration they apply to. Other after Hooks are only logged.

## Setting it up

In **Settings → API → Hooks**, select the model and the event, then **Add hook**:

1. Choose the **HTTP method** and enter the **Destination URL**.
2. **Add header** for each header to send, such as a token. Mark it **Sensitive** to keep it encrypted; see [Security](#security).
3. Choose the **Variables in the request body**: **Without sensitive values**, the default, or **All variables**.
4. Write the **Request body**: a Liquid template, sent with POST, PUT and PATCH only. **Variables you can use** lists the data of the event.
5. Select **Save changes**.

Hooks of an event are called one after another, in the order of the list.

## The request body

The template sees the data of the event: the value of each base, such as <span v-pre>`{{ Environment }}`</span>, the `variables`, for configurations the `comment` given when saving, and for after events, `version`, `effectiveDate` and `createdBy`. For example, a message for a chat channel:

```liquid
{"text": "{{ Environment }} / {{ Application }}: version {{ version }} saved"}
```

<span v-pre>`{{ variables | json }}`</span> writes the variables as JSON.

Variables of type **Password**, **Vault**, **AWS** and **Azure** are left out of the data, unless the Hook has **All variables**: passwords are then sent decrypted, and the others as the reference they hold. After saving a configuration, the variables include the constant variables that apply; secrets of Vault, AWS and Azure are never read for Hooks.

## How it behaves

- Requests time out after 30 seconds.
- The URL and headers are sent exactly as entered; only the body is a template.
- A Hook with no answer in time is recorded as **Unknown**: the other system may or may not have acted.

## When it fails

- A before Hook: the save is refused, with `Error executing … hook` and the status answered, such as `Rejected with 422 (Unprocessable Entity)`. The text of the answer is not shown: it could repeat values that were sent.
- An after Hook of a configuration: the delivery is **Failed** or **Unknown**, with the reason, and can be sent again with **Deliver again**.
- Other after Hooks: the error is written to the backend log.

## Troubleshooting

| Symptom | Check |
|---|---|
| Hooks are not allowed to call a host | `HOOKS_ALLOWED_HOSTS` lists it |
| A save is refused by a Hook | The status in the error, and the logs of the other system for its reason; whether it is reachable |
| The body is empty | The method is POST, PUT or PATCH |
| A variable is missing | **All variables**, if it is a password or a secret reference |

## Security

- **Sensitive headers** are encrypted, never shown again, and sent only to the server they were entered for: changing the URL to another server requires entering them again. Authentication headers, such as `Authorization`, `Cookie` and `X-Api-Key`, are always sensitive.
- Keep **Without sensitive values** unless the receiver needs passwords: **All variables** sends them in clear text in the body.
- Hooks cannot call link-local addresses, such as the metadata services of cloud providers, unless `HOOKS_ALLOW_LINK_LOCAL` is `true`. `HOOKS_ALLOWED_HOSTS`, a list separated by commas, limits the hosts Hooks can call; redirects are checked too.
- Only administrators can set up Hooks.
