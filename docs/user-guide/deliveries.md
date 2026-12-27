# Deliveries

Administrators can set up Tower to **deliver** configurations when they are saved: to a Kubernetes Secret, or as a file uploaded to a server over SCP. Each delivery is recorded with its outcome. Hooks called after a configuration is saved are recorded the same way, as deliveries to a **Hook**.

## When configurations are delivered

A configuration is delivered when:

- it is saved, if a Kubernetes or SCP definition matches its values;
- the constant variables of a level above it are saved: the configurations below that level are delivered again, with the new constants;
- a user delivers it again.

After a save, a notice under the path says which deliveries started, such as `qa-delivery/billing-api`, and their outcome as it arrives. The save itself is done: a failed delivery does not undo it.

## The deliveries of a configuration

On the Configuration page, select **Deliveries** to see beside the variables where the configuration is delivered, **Destinations**, and the last outcome of each.

To deliver it again, without saving a new version, select **Deliver again to** a destination, and confirm with **Deliver again**. **All deliveries of this configuration** opens the page of its deliveries.

## The Deliveries page

**Deliveries**, in the menu, lists every delivery you may see, the newest first: when it started, the configuration and its version, the destination, what started it and the outcome. Filter them by **Integration**, **Destination**, **Outcome** and **Started by**, and move through them with **Newer** and **Older**.

| Outcome | Meaning |
|---|---|
| Waiting | Waits for earlier deliveries to the same destination |
| Sending | Being sent |
| Delivered | The destination accepted it. It may have changed since, outside Tower |
| Failed | Not delivered; the reason is shown, without the text the destination answered, which could repeat values |
| Unknown | Sent, but no answer arrived. The destination may or may not have it |
| Skipped | Not sent: the definition no longer applies, or its connection is disabled |
| Refused | Not sent: the user who started it may no longer deliver this configuration |

**Started by** is **Configuration saved**, **Constant variables saved** or **Delivered again**.

Records of deliveries are kept for a number of days set by the administrator, 30 by default.
