---
layout: home

hero:
  name: Tower
  text: Configuration server
  tagline: An open-source configuration server whose configuration hierarchy is defined by each organization, with versioning, validation, access control, secrets and delivery in one service.
  image:
    light: /brand/tower-icon.svg
    dark: /brand/tower-icon-light.svg
    alt: Tower logo
  actions:
    - theme: brand
      text: Get started
      link: /getting-started/quick-start
    - theme: alt
      text: Core concepts
      link: /introduction/concepts
    - theme: alt
      text: GitHub
      link: https://github.com/RPSoftCompany/tower

features:
  - title: Introduction
    details: What Tower is, its concepts and architecture, and how it resolves a configuration.
    link: /introduction/what-is-tower
    linkText: Read the introduction
  - title: Getting started
    details: Run Tower with Docker, create your first configuration and read it from an application.
    link: /getting-started/quick-start
    linkText: Start Tower
  - title: Guides and patterns
    details: Design the hierarchy, share defaults, promote to production, keep secrets and separate teams.
    link: /guides/
    linkText: Read the guides
  - title: User guide
    details: Find, edit, compare and restore configurations, and work with constant variables and passwords.
    link: /user-guide/finding-configurations
    linkText: Read the user guide
  - title: Administration
    details: Bases and values, users and permissions, sign-in, endpoints, promotions and the audit log.
    link: /administration/bases-and-values
    linkText: Administer Tower
  - title: Connecting applications
    details: Read secrets from Vault, AWS and Azure, and deliver configurations to Kubernetes and servers.
    link: /integrations/
    linkText: Connect applications
  - title: Installation and operations
    details: Install Tower with Docker or on Kubernetes, and manage its keys with tower-keys.
    link: /operations/installation
    linkText: Run Tower on Kubernetes
  - title: Security
    details: The security policy, a checklist for installations, and how Tower encrypts stored secrets and manages its keys.
    link: /security/
    linkText: Secure an installation
  - title: Reference
    details: Environment settings, the HTTP API, roles, variable types, filters and files of variables.
    link: /reference/environment
    linkText: Read the reference
---

::: warning Tower 4.0 needs a new database
Tower 4.0 does not upgrade Tower 3.x installations. It does not run on a Tower 3.x database, does not migrate its data, and neither changes nor deletes it. See [Before you update](https://github.com/RPSoftCompany/tower/blob/master/CHANGELOG.md#before-you-update) in the changelog.
:::
