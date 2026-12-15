# Versions and history

Every save of a configuration, or of the constant variables of a level, creates a new version, numbered from 1. Versions are never changed or deleted: an earlier state is restored by saving it again as a new version.

## The history of a configuration

Select **History** to open the history beside the variables.

<img class="screenshot only-light" src="../images/history-light.png" alt="The configuration PROD / eu-west / billing-api with its History panel open: three versions, version 2 selected and compared with version 3, with two differences, and the buttons Mark for promotion and Restore version.">
<img class="screenshot only-dark" src="../images/history-dark.png" alt="The configuration PROD / eu-west / billing-api with its History panel open: three versions, version 2 selected and compared with version 3, with two differences, and the buttons Mark for promotion and Restore version.">

- **Versions** lists every version, the latest first, with when it was saved and by whom.
- Select a version to compare it with the current one, under **Comparison**: how many variables were **added**, **modified** and **removed**, and each of them. With **Only differences** off, the variables that did not change are listed too. Passwords that differ are marked **Modified**, without their values.
- If you have unsaved changes, the comparison is with them, **Current values**, rather than with the latest version.

## Restoring a version

1. In **History**, select the version.
2. Select **Restore version**, and confirm with **Restore version**.
3. The variables of that version, passwords included, replace those on the page. Review them, and select **Save changes**.

**Result:** a new version with the variables of the earlier one. The versions in between are kept.

## Marking a version for promotion

An administrator can allow configurations of one value to be promoted to another, such as from `TEST` to `PROD`. A version of a configuration of the first value can then be offered to the configurations of the second, with the same values of the other bases:

1. In **History**, select the version.
2. Select **Mark for promotion**. The version shows **Marked for promotion**.

The version is then listed under **Promotion candidates** in those configurations: see [Editing a configuration](editing-configurations.md#promotion-candidates). Marking needs the permission to change configurations.

## Reading an earlier version from an application

Applications can read an earlier version with the parameter `version`, such as `/v1/PROD/eu-west/billing-api?version=2`. See [Configuration resolution](../introduction/resolution.md#_2-the-version).
