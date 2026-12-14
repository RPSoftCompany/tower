# What Tower is

Tower is an open-source configuration server. It stores the configurations of applications, keeps every version of them, checks them before they are saved, controls who can see and change them, and provides them to applications through an API or by delivering them to other systems.

<img class="screenshot only-light" src="../images/configuration-light.png" alt="The Configuration page of Tower: the configuration of Environment PROD, Region eu-west and Application billing-api at version 3, with variables of several types, and constants added from Environment PROD and Region eu-west, one of them forced.">
<img class="screenshot only-dark" src="../images/configuration-dark.png" alt="The Configuration page of Tower: the configuration of Environment PROD, Region eu-west and Application billing-api at version 3, with variables of several types, and constants added from Environment PROD and Region eu-west, one of them forced.">

## Problems Tower addresses

Applications usually need different configurations for different situations: an environment, a region, a customer, a component. Kept in files next to each application, these configurations are repeated, change without a record, and expose passwords to everyone who can read the files.

Many configuration servers solve part of this, but expect configurations to fit a structure of their own, such as an application and a profile. In Tower, the organization defines the structure: which dimensions a configuration depends on, and in which order.

## Tower in short

- **A hierarchy of your own.** The organization chooses the dimensions its configurations depend on, such as `Environment → Region → Application`, and their values.
- **Versioned configurations.** Each configuration is a list of typed variables for one path of the hierarchy, such as `PROD / eu-west / billing-api`. Every save is a new version.
- **Constant variables.** Variables set once at a level, such as for all of `PROD`, and applied to every configuration below it, as defaults or forced.
- **Checks before saving.** Validation rules and allowed combinations, per value.
- **Secrets.** Passwords encrypted in Tower, or references to HashiCorp Vault, AWS Secrets Manager and Azure Key Vault, read when a configuration is served.
- **Delivery to applications.** Endpoints that write configurations in the format each application expects, and deliveries to Kubernetes Secrets and to files over SCP.
- **Access control and audit.** Users from LDAP or single sign-on, permissions per group and per value, technical users for applications, and an audit log.

[Core concepts](concepts.md) explains each of these, and [Conceptual architecture](architecture.md) how Tower fits with the systems around it.

## Versions of Tower

This documentation describes Tower 4. Tower 4.0 changed how stored secrets are encrypted and does not run on a database of Tower 3.x; see [Before you update](https://github.com/RPSoftCompany/tower/blob/master/CHANGELOG.md#before-you-update).

## Next steps

- [Quick start](../getting-started/quick-start.md): run Tower with Docker.
- [Your first configuration](../getting-started/first-configuration.md): set up a hierarchy, a configuration and an application's access, step by step.
- [Core concepts](concepts.md)
