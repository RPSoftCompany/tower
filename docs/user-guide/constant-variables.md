# Constant variables

Constant variables are set at a **level** of the hierarchy, a path shorter than a configuration's, such as `PROD` or `PROD / eu-west`, and apply to every configuration below it. Acme Logistics sets `log.level` once at `PROD`, rather than in each production configuration.

<img class="screenshot only-light" src="../images/constants-light.png" alt="The Constant variables page of the level Environment PROD: log.level, a string set to warn, forced and added if missing; metrics.enabled, a boolean set to true, not forced and added if missing.">
<img class="screenshot only-dark" src="../images/constants-dark.png" alt="The Constant variables page of the level Environment PROD: log.level, a string set to warn, forced and added if missing; metrics.enabled, a boolean set to true, not forced and added if missing.">

## Opening the constants of a level

- In a configuration, select a value of the **Configuration path**, such as `PROD`, to open the constants of the path up to it.
- Or use **Browse hierarchy** and choose **Open constants**, or **Find path** with **Constants**.

The page is titled **Constant variables**, and says at which level the constants are defined.

## Forced and Add if missing

Each constant has two switches:

- **Forced**: the constant replaces a variable of the same name in the configurations below. It also cannot be overridden by a constant of the same name at a deeper level.
- **Add if missing**: the constant is added to the configurations below that do not have the variable.

| Forced | Add if missing | Effect on a configuration below |
|---|---|---|
| On | On | Always has the constant's value |
| Off | On | A default: has the constant's value, unless it has its own |
| On | Off | Changes the variable if the configuration has it; adds nothing |
| Off | Off | No effect |

A constant of a deeper level, such as `PROD / eu-west`, replaces one of the same name from a level above, such as `PROD`, unless that one is forced.

## Changing constants

You need the permission to change constant variables, and, if the values of the level have permissions of their own, the permission to change their constants.

Add, change and remove constants as variables of a configuration: **Add variable**, then the name, whole or level by level, the type, value and the two switches; new constants are forced and added if missing unless you turn them off. Then select **Save changes**. The menu (⋮) of a constant has the same actions as that of a variable; its **Details** also say whether it is forced and added if missing.

Constants are versioned like configurations: each save is a new version, listed in **History**.

## What a change affects

A change applies at once to every configuration below the level, the next time it is read: configurations are not saved again, and keep their versions. Applications get the new value when they next read their configuration. Configurations delivered to Kubernetes or over SCP are delivered again: see [Deliveries](deliveries.md).

Open a configuration below the level to see the result: each constant is marked with its level, such as **Constant · Environment: PROD**.
