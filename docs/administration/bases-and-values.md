# Bases and their values

The **bases** are the dimensions configurations are organized by, such as Environment, Region and Application; their **values**, such as `PROD`, `eu-west` and `billing-api`, make the paths of configurations. See [Core concepts](../introduction/concepts.md).

Acme Logistics uses three bases, in this order: `Environment`, `Region`, `Application`.

## Defining the bases

Administrators define the bases in **Settings → Configuration → Base models**:

1. Select **Add base model**, enter its **Name** and select **Add**. It is added at the end of the hierarchy; **Change icon** chooses its icon.
2. Drag the bases, or use the arrows, to change their order.
3. Select **Save changes**. Tower lists what changes, and asks to confirm.

The order matters: constant variables are inherited along it, from the first base, so changing it changes which constants apply to which configurations. Paths are written in this order, and endpoints with **Use full configuration hierarchy** follow it.

Adding a base changes nothing for existing configurations: they have no value for it. Their versions and history stay; connections keep matching them as before.

::: warning Deleting a base
Its values are not deleted, but no longer shown. Configurations saved with a value of the base can no longer be found by it, and may become inaccessible.
:::

## Values

The values of a base are managed under **Bases** in the menu, by users with the permission **Modify base values**. **View base values** lets users see them.

- **New value**: enter the **Name** and select **Create value**.
- Select a value to see and change its rules, restrictions and options, and delete it.

Each value has these settings, which apply to every configuration that uses it.

### Rules

Rules check the variables of a configuration when it is saved. A rule chooses variables by their name, type or value, exactly or with a regular expression, and says what their name, type or value must be. For example:

> Variables whose **name** matches `\.port$` must have a **value** that matches `^\d+$`, otherwise show "Ports must be numbers".

The editor checks the rules while users type, and Tower checks them again when saving: a configuration that breaks one is not saved, and the message names the variable and the rule's message. Rules check the variables of the configuration itself, not the constant variables it inherits.

### Restrictions

With **Restrictions are on**, a configuration can use the value only together with one of the listed **combinations** of values of the other bases; **Any** in a combination matches every value. For example, `billing-api` may be allowed only with `eu-west` and `us-east`.

A configuration outside the combinations cannot be saved, and the Configuration page says **This path cannot be opened**. Restrictions on with no combination block every configuration using the value.

### Require a comment

With **Require a comment**, saving a configuration that uses the value asks for a comment describing the change. Comments are kept with the version.

### Use a template

Only for values of the first base. **Use a template** chooses which bases the configurations of the value are made of, such as only `Environment` and `Application`, without `Region`. The first base is always included. Bases left out are not offered on the Configuration page for paths starting with that value.

## Permissions of values

A value can be hidden from everyone except administrators and the groups given its permissions: see [Custom permissions](users-and-groups.md#custom-permissions).
