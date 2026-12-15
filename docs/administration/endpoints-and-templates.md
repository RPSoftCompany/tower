# Endpoints and templates

Applications read configurations over HTTP, at `/v1/` followed by a path. **Endpoints** say which paths are answered, which configuration each one reads, and what the answer looks like. Administrators manage them in **Settings → API → Endpoints and templates**. How a request is answered, step by step, is described in [Configuration resolution](../introduction/resolution.md).

## Adding an endpoint

1. Select **Add endpoint**.
2. Enter the **Endpoint URL pattern**: the path after `/v1/`, with a **placeholder** for each base, such as `{Environment}/{Region}/{Application}`. **Insert** adds a placeholder at the cursor; **Use full configuration hierarchy** writes all the bases, in their order.
3. Choose the **Response type**: **JSON**, **XML** or **Plain text**. It sets the `Content-Type` of the answer.
4. Write the **Response template**, with [LiquidJS](https://liquidjs.com/). **Reference** lists what it can use.
5. Select **Save changes**.

Each placeholder takes its value from the same place in the request's path. With the pattern above, `/v1/PROD/eu-west/billing-api` reads the configuration `PROD / eu-west / billing-api`. A pattern can leave out bases, and add fixed parts: `{Environment}/{Application}/config.json` reads configurations without a region.

## Order

Requests are compared with the endpoints in their order: the first endpoint whose pattern matches the path, and that finds a configuration, answers. **Reorder endpoints** changes the order: drag the handles, or use the arrows, then **Finish reordering** and save. Put the most specific patterns first.

A path naming a value that does not exist is not for that endpoint either: the next one is tried, and the answer is 404 only when none is left.

## The template

The template is rendered for each request, with the configuration as it is then, constant variables included, and the secrets of Vault, AWS Secrets Manager and Azure Key Vault read. It can use:

- `variables`: the list of variables, each with `name`, `type` and `value`;
- a field for each base, such as `Environment`;
- the filters of LiquidJS, and those of Tower: `tower_toBase64`, `tower_toString`, `tower_getVariableByName` and `tower_random`. See [Rendering the template](../introduction/resolution.md#_8-rendering-the-template).

A new endpoint starts with a template that writes every variable as a JSON property, by its type:

```liquid
{
	{%- for var in variables -%}
	{% case var.type -%}
	{% when "string", "password" %}
	"{{ var.name }}":"{{ var.value }}"{%- if forloop.last != true -%},{%- endif -%}
	{% when "number", "boolean" %}
	"{{ var.name }}":{{ var.value }}{%- if forloop.last != true -%},{%- endif -%}
	{% when "list" %}
	"{{ var.name }}":[{% for listVar in var.value -%}"{{ listVar }}"{%- if forloop.last != true -%},{% else %}]{%- endif -%}{%- endfor -%}{%- if forloop.last != true -%},{%- endif -%}
	{% else %}
	"{{ var.name }}":"{{ var.value }}"{%- if forloop.last != true -%},{%- endif -%}
	{% endcase -%}
	{%- endfor %}
}
```

A template that cannot be read, such as one with a tag that is not closed, is refused when you save, with the reason and its place in the template.

::: warning Escaping
For JSON, Tower escapes every value of text as the inside of a JSON string: double quotes, backslashes and line breaks included, for every type except numbers and booleans, and for each item of a list. Write such values between quotes, as the template above does. For XML and plain text, values are written exactly as stored: check that the answer stays valid for values your configurations can hold.
:::

## Checking an endpoint

Read it as an application would, with a token of a user who can view configurations:

```sh
curl -fsS -H "Authorization: Bearer $TOWER_TOKEN" \
  http://localhost:3000/v1/PROD/eu-west/billing-api
```

| Answer | Cause |
|---|---|
| 200 | Found and rendered |
| 401 / 403 | Token missing, expired or blocked; or without View configurations |
| 404 | No endpoint matches; a value does not exist; or no configuration at the path that the user may see |
| 400 | `version` is not a number, or a secret is outside the allowed paths |
| 500 | The template cannot be rendered: the answer says why |

Deleting an endpoint changes nothing in configurations: requests to its paths are no longer answered by it.
