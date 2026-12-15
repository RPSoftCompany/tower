# Finding variables

**Find variable**, in the **Archive** section of the menu, searches the latest versions of configurations and constant variables for variables by name, value or type.

<img class="screenshot only-light" src="../images/find-variable-light.png" alt="The Find variable page: a search of variable names containing db.pool, with three results in a table, db.pool.size in three configurations of billing-api, with its value in each and an Open button.">
<img class="screenshot only-dark" src="../images/find-variable-dark.png" alt="The Find variable page: a search of variable names containing db.pool, with three results in a table, db.pool.size in three configurations of billing-api, with its value in each and an Open button.">

## Searching

1. In **Search in**, choose what to compare:
   - **Variable names** or **Variable values**;
   - **Variable types**, then the type;
   - **Password values**: finds passwords whose value is exactly the one you enter, without showing any.
2. In **Matching mode**, for names and values, choose:
   - **Contains**: any part of the name or value, ignoring case;
   - **Exact match**: the whole name or value, with the same case;
   - **Regular expression**.
3. Enter what to search for, and select **Search**.

Under **Search scope**, **All accessible contexts** searches everything you may see. **Specific configuration hierarchy** searches only the configurations and constant variables at a path and below it: choose the path first.

## Results

**Results** says how many variables match, in how many configurations. Show them as:

- **Hierarchy**: a tree of the paths; select one to list its matching variables.
- **Table**: one row per variable, which can be sorted by a column.

**Open** shows the variable in its configuration, or in its constant variables.

Use **Password values** to find where a password that must be replaced is still used, such as after a leak.
