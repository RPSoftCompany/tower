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

## Time Archive

**Time Archive** compares configurations as they were at given moments.

1. Choose a path, and select **Add to comparison**.
2. In the column, select its date, and choose the date and time in **Choose configuration date**, then **Ok**.

The column shows the version that was the latest at that moment, with the constant variables that applied then. If the configuration did not exist yet, it says **Configuration didn't exist at that time**. Columns are added and removed as in Archive; each keeps its own path and moment.

Use it to answer questions such as "what did production have on Monday morning?".
