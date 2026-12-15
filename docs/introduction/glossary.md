# Glossary

Some parts of Tower have one name in the interface and another in the API. This page lists both.

| Term | In the API | Meaning |
|---|---|---|
| Base | Base configuration, `/baseConfigurations` | A dimension of the configuration hierarchy, such as `Environment`. Managed under Settings → Configuration → Base models. |
| Base model | Base configuration | The settings page's name for a base. |
| Value | Configuration model, `/configurationModels` | A value of a base, such as `PROD`. Managed in the Bases section. |
| Path | The base fields of a configuration | A list of values in the order of the bases, such as `PROD / eu-west / billing-api`. |
| Level | The base fields of a constant variable | A path that is shorter than the whole hierarchy, such as `PROD`, where constant variables are set. |
| Configuration | Configuration, `/configurations` | The versioned list of variables of one path. |
| Variable | An item of `variables` | A name, a type and a value. |
| Constant variable | Constant variable, `/constantVariables` | A variable set at a level and applied to the configurations below it. |
| Forced | `forced` | A constant that replaces a variable of the same name. |
| Add if missing | `addIfAbsent` | A constant added to configurations that do not have the variable. |
| Effective configuration | The answer of an endpoint | A configuration with constant variables applied and secrets read. |
| Version | `version` | The number of a saved state of a configuration or of the constants of a level, from 1. |
| Endpoint | REST configuration, `/restConfigurations` | A URL pattern under `/v1/`, with a template and a response type. |
| Template (of an endpoint) | `template` | A Liquid template that writes a configuration in the format an application expects. |
| Template (of a value) | `template`, `options.templateEnabled` | On a value of the first base: which bases its configurations are made of. |
| Validation rule | `rules` | A condition that variables must meet for a configuration of a value to be saved. |
| Restriction | `restrictions`, `options.hasRestrictions` | A combination with values of earlier bases that a value allows. |
| Promotion | Promotion, `/promotions` | Which value's configurations may be copied to which other value. |
| Connection | Connection, `/connections` | Settings of an external system: LDAP, Vault, AWS, Azure, Kubernetes, SCP. |
| Delivery | Execution, `/executions` | A write of a saved configuration to a Kubernetes Secret or a file over SCP. |
| Hook | Hook, `/hooks` | An HTTP request sent before or after a change. |
| Group | Group, `/groups` | A set of users with roles. |
| Permission | Role, `/roles` | A permission given to groups, such as `configuration.view`. |
| Technical user | Member with `technicalUser` | An account for an application, with an access token that does not expire. |
| User | Member, `/members` | An account. |
| Master key | `TOWER_MASTER_KEY` | The key that protects the keys of a Tower installation. |
