# What Tower is

Tower is an open-source configuration server. It stores the configurations of applications, keeps every version of them, checks them before they are saved, controls who can see and change them, and provides them to applications through an API or by delivering them to other systems.

<img class="screenshot only-light" src="../images/configuration-light.png" alt="The Configuration page of Tower: the configuration of Environment PROD, Region eu-west and Application billing-api at version 3, with variables of several types, and constants added from Environment PROD and Region eu-west, one of them forced.">
<img class="screenshot only-dark" src="../images/configuration-dark.png" alt="The Configuration page of Tower: the configuration of Environment PROD, Region eu-west and Application billing-api at version 3, with variables of several types, and constants added from Environment PROD and Region eu-west, one of them forced.">

## Problems Tower addresses

Applications usually need different configurations for different situations: an environment, a region, a customer, a component. Kept in files next to each application, these configurations are repeated, change without a record, and expose passwords to everyone who can read the files.

Many configuration servers solve part of this, but expect configurations to fit a structure of their own, such as an application and a profile. In Tower, the organization defines the structure: which dimensions a configuration depends on, and in which order.

## Core concepts

These concepts are described in detail in the following sections of the documentation; this is an overview.

Bases
: The dimensions of the configuration hierarchy, such as `Environment`, `Region` or `Application`, in an order chosen by the organization. In the API, a base is a *base configuration*; in the interface, it is set up under *Base models*.

Values
: The values of each base, such as `PROD` and `TEST` for `Environment`. Each value can have validation rules, a list of the combinations it allows and a template choosing which bases its configurations are made of. In the API, a value is a *configuration model*.

Configurations
: The variables of one combination of values, such as `PROD / eu-west / billing-api`. Every save creates a new version; earlier versions are kept, can be compared and restored.

Constant variables
: Variables set at a part of the hierarchy, such as for every configuration of `PROD`, and added to each configuration below it when it is read. A constant can be *forced*, replacing the configuration's own value, or added only when the configuration does not have the variable.

Endpoints and templates
: Addresses at which applications read their configurations, such as `/v1/{Environment}/{Application}`, each with a template that writes the configuration in the format the application expects.

Connections
: Settings of external systems: LDAP for signing in; HashiCorp Vault, AWS Secrets Manager and Azure Key Vault for secrets that variables refer to; Kubernetes and SCP for delivering configurations.

Deliveries
: Writes of a saved configuration to a Kubernetes Secret or, over SCP, to a file on a server, recorded with their outcome.

## Versions of Tower

This documentation describes Tower 4. Tower 4.0 changed how stored secrets are encrypted and does not run on a database of Tower 3.x; see [Before you update](https://github.com/RPSoftCompany/tower/blob/master/CHANGELOG.md#before-you-update).

## Next steps

- [Quick start](../getting-started/quick-start.md): run Tower with Docker.
