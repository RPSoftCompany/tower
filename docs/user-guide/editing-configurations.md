# Editing a configuration

A configuration is the list of variables of one path. Open it as described in [Finding a configuration](finding-configurations.md). Under the path, Tower shows the version you are looking at, when it was saved and by whom, such as **Version #3**. A configuration that has never been saved says **Not saved yet**.

To change a configuration you need the permission to change configurations, and, if the values of its path have permissions of their own, the permission to change those. Without them, the configuration is read-only: you can read it, but not add, change or remove variables.

## The variables

Each variable has a name, a type and a value:

| Type | Value |
|---|---|
| String | One line of text |
| Text | Text of several lines |
| Number | A number |
| Boolean | **True** or **False** |
| List | Several texts; add an item, or remove one with its button |
| Password | Text kept encrypted; see [Passwords and secrets](passwords-and-secrets.md) |
| Vault | The path of a secret in HashiCorp Vault |
| AWS | The name of a secret in AWS Secrets Manager, and the key of the value in it |
| Azure | The name of a secret in Azure Key Vault |

The variables also include the **constant variables** that apply to the path, marked **Constant** or **Forced constant**, with the level they come from, such as `Environment: PROD`. A forced constant cannot be changed in the configuration; it shows a lock. See [Constant variables](constant-variables.md).

Use **Filter variables** to show only the variables whose name or value contains a text, or whose type is the text; upper and lower case do not matter.

## Adding, changing and removing variables

- **Add a variable:** select **Add variable** (or **Add first variable** in an empty configuration). Enter the name, choose the type, enter the value and select **Add variable**. Names are unique in a configuration. There are two ways to enter the name, with the same result:
  - **Full name:** the whole name, such as `database/primary/timeout`. The dialog shows where it goes in the tree.
  - **Guided:** level by level. Choose the **Parent group**, add **nested groups** if you need new ones, and enter the last part of the name; the dialog puts the separator between them and shows the full name.

  In the Tree, **Add variable** in the menu (⋮) of a group adds a variable to that group. Groups are only a way to show names: one appears with its first variable and goes with its last.
- **Change a variable:** edit its value, or choose another type. Changed variables are marked **Modified**; **Undo changes** puts back the saved value.
- **Remove a variable:** open its menu (⋮), select **Remove variable**, then **Remove**. It stays in the list, crossed out, until you save: **Keep it** brings it back.

The menu (⋮) at the end of each variable also has:

- **Details:** the full name, group, type, state, value and validation rules of the variable. It only shows them. The value of a password is never shown there.
- **Copy variable name:** the full name.
- **Undo changes** or **Recreate variable**, when there is something to undo.

In the Tree, the menu of a group can also expand or collapse all the groups in it, and copy its path.

Nothing is saved until you select **Save changes**. The bar at the bottom says how many changes are not saved.

## Validation

The values of a path can have **validation rules**, such as "ports must be numbers". Tower checks them while you type:

- A value that breaks a rule shows the rule's message under it.
- **Validation errors** above the list says how many there are. **Previous error** and **Next error** move to them, also to variables hidden by the filter, and **Show only invalid variables** hides the rest.
- **Save changes** is disabled until every error is fixed.

Tower checks the rules again when saving.

## Saving

Select **Save changes**. Some values require a comment for every save: Tower then asks for one in **Comment your changes**.

**Result:** Tower saves a new version, such as **Version #4**, and says **Configuration saved successfully**. The versions before it are kept, unchanged: see [Versions and history](history.md).

If the configuration is delivered to Kubernetes or over SCP, a notice also shows the deliveries that the save started, and their outcome. See [Deliveries](deliveries.md).

### When someone else saved first

If another version was saved while you were editing, Tower does not save yours, and says so: **Version #N was saved while you were editing**. Your changes are still on the page, and the notice lists what the other version changed; passwords that changed are said to have changed, never shown. Then choose:

- **Save my changes as version #N+1:** saves the configuration as it is on your page. The changes of the other version are replaced by yours, including the variables it changed.
- **Discard my changes and load version #N:** loads the other version, and drops your changes.

## Promotion candidates

When an administrator allows it, a version of a configuration can be **promoted**: offered to the configurations of another value, such as from `TEST` to `PROD`, with the same values of the other bases. If such versions exist for the configuration you are editing, **Promotion candidates** lists them:

1. Select **Promotion candidates**, then the source and the version. You can preview its variables.
2. Select **Promote**: its variables replace those on the page.
3. Review them, and select **Save changes**.

Promoting saves nothing by itself. How versions are marked for promotion is described in [Versions and history](history.md#marking-a-version-for-promotion).
