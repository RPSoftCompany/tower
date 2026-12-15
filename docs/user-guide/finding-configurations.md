# Finding a configuration

Every configuration has a **path**: one value for each base of the hierarchy, such as `PROD / eu-west / billing-api` for Acme Logistics. The **Configuration** page shows the path at the top, in the **Configuration path** bar, and the configuration below it. The address of the page contains the path too, so you can bookmark or share it: `/configuration/PROD/eu-west/billing-api`.

<img class="screenshot only-light" src="../images/configuration-light.png" alt="The Configuration page, with the Configuration path bar showing Environment PROD, Region eu-west and Application billing-api, and the variables of version 3 below it.">
<img class="screenshot only-dark" src="../images/configuration-dark.png" alt="The Configuration page, with the Configuration path bar showing Environment PROD, Region eu-west and Application billing-api, and the variables of version 3 below it.">

There are three ways to open a configuration.

## Changing the path

Each value in the **Configuration path** bar has a button to change it, such as **Change Region value**. Choose another value, and Tower opens the configuration of the new path, keeping the other values. With the keyboard, open the list with <kbd>Enter</kbd>, move with the arrow keys, <kbd>Home</kbd> and <kbd>End</kbd>, and choose with <kbd>Enter</kbd>.

Selecting a value itself, rather than its button, opens the **constant variables** of the path up to that value: see [Constant variables](constant-variables.md).

If the path is not complete, the bar shows the next base, such as **+ Region**, to add its value.

## Browse hierarchy

**Browse hierarchy** shows the values of every base in columns. Choose a value in each, then **Open configuration**, or **Open constants** for a shorter path. **Cancel** changes nothing.

## Find path

**Find path**, or <kbd>Ctrl</kbd>+<kbd>K</kbd> (<kbd>⌘</kbd>+<kbd>K</kbd> on macOS) on any page, finds saved configurations and levels of constant variables:

- Type values or base names, separated by spaces, such as `prod billing`. Only paths that exist are found.
- Choose what to find: **All**, **Configurations** or **Constants**.
- Before you type, it lists the paths you **pinned** and those you opened **recently**.

To pin the path that is open, select the star, **Pin this path**; select it again to unpin it.

## Paths that cannot be opened

- **Empty value** is a value of every base: it means that the configuration has no value for that base. Configurations of `DEV`, for example, might not depend on the region.
- A value of the first base can leave out some bases altogether; the bar then does not show them.
- A value can be limited to some values of earlier bases. If the path is not one it allows, Tower says **This path cannot be opened**, and shows nothing until you change a value.

## Unsaved changes

If you have changes that are not saved, Tower asks before opening another path or another page: **Keep editing** stays, **Discard changes** leaves without saving, and **Save changes** saves, then leaves. If saving fails, you stay on the path.
