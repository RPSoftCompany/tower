# Comparing configurations

The **Archive** section of the menu has two pages to compare configurations side by side, without changing them.

## Archive

**Archive** compares saved versions of up to four configurations.

1. Choose the path of a configuration in the **Configuration path** bar, as on the Configuration page.
2. Select **Add to comparison**. The configuration is added as a column, with its latest version.
3. Choose another path, and add it the same way.

In each column:

- **Previous version** and **Next version** show another version of that configuration.
- **Remove from comparison** removes the column.

Each column is compared with the first one: differences between non-password values are highlighted as before. Password values remain masked. Added and removed password variables are identified, but when both sides contain a password Tower says **Not compared**; it does not claim that their values are the same or different. **Filter variables** shows only some variables, and the button next to it turns the highlighting off and on.

The comparison shows the variables saved in each configuration, without constant variables.

### Table and Tree

**Table** lists the variables by their full names. **Tree** groups them by the parts of their names, as on the [Configuration page](editing-configurations.md). There is one tree for all the configurations compared: each variable is one row, with a value for each configuration. Where a configuration does not have it, the row says so. Archive and Time Archive each remember your choice.

The filter keeps working when you switch. In the Tree it opens the groups that have a match, and closes them again when you clear it.

The button beside **Tree** shows what separates the groups:

- With one configuration it is the same separator as on the Configuration page. A separator you choose is saved for that configuration, in this browser.
- With more, Tower uses the separator you saved, if it is the same for all of them. Otherwise it finds one in the names. A separator you choose here is only for this comparison: it changes nothing that you saved, and it is forgotten when you add or remove a configuration, or leave the page. **Reset** forgets it at once.

### Details of a variable

The menu (⋮) of a variable has **Details** and **Copy variable name**. Details shows its type and whole value in each configuration compared, one after the other, with the path and version each value comes from. Passwords are not shown there. Nothing can be changed in Archive or Time Archive.

## Time Archive

**Time Archive** compares configurations as they were at given moments.

1. Choose a path, and select **Add to comparison**.
2. In the column, select its date, and choose the date and time in **Choose configuration date**, then **Ok**.

The column shows the version that was the latest at that moment, with the constant variables that applied then. If the configuration did not exist yet, it says **Configuration didn't exist at that time**. Columns are added and removed as in Archive; each keeps its own path and moment. **Table**, **Tree** and **Details** work as in Archive.

Use it to answer questions such as "what did production have on Monday morning?".
