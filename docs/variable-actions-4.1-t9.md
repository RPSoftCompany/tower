# T9 variable details and actions

Every variable has one ⋮ button at the end of its row, in Table and Tree, in Configuration and Constants. It opens a menu with what can be done with the variable now. **Details** shows the variable in a read-only dialog, the same one everywhere. Groups in the Tree have a menu of their own. No operation, request or permission is new: the menus call what the pages already had.

It builds on [T6](configuration-treegrid-4.1-t6.md), [T7](constants-treegrid-4.1-t7.md) and [T8](variable-creation-4.1-t8.md). A manual pass with a screen reader, a real input method and a real phone is still outstanding (see [Not verified](#not-verified)).

![The menu of a variable, Table](images/tower-4.1-actions-table-1280-light.png)

![The menu of a group](images/tower-4.1-actions-group-1280-light.png)

More: [Tree, Constants, dark](images/tower-4.1-actions-tree-constants-1280-dark.png), [Details in Configuration](images/tower-4.1-actions-details-1280-light.png), [Details in Constants, dark](images/tower-4.1-actions-details-constants-1280-dark.png), [Details of a password](images/tower-4.1-actions-password-1280-light.png); on a phone: [menu](images/tower-4.1-actions-tree-375-dark.png), [group menu](images/tower-4.1-actions-group-375-dark.png), [details](images/tower-4.1-actions-details-375-dark.png).

## Before

| Action                         | Where it was                                          | Now                                    |
| ------------------------------ | ----------------------------------------------------- | -------------------------------------- |
| Remove                         | A bin in each row, disabled without permission        | In the menu, absent without permission |
| Undo changes                   | A button in the row, while there is something to undo | The same button, and in the menu       |
| Recreate a removed variable    | **Keep it** in the row                                | The same button, and in the menu       |
| Copy the full name             | Tree only, a button shown on hover                    | In the menu, in both views             |
| Copy the path of a group       | Tree only, a button shown on hover                    | In the menu of the group               |
| Add a variable to a group      | Tree only, a plus button shown on hover               | In the menu of the group               |
| Show, replace a password       | In its row                                            | Unchanged. In no menu                  |
| Edit the value, type, switches | In the row                                            | Unchanged. In no menu                  |

## Actions

All are on both pages. None sends a request or saves: what changes the draft is saved with **Save changes**, as before.

| Action               | View        | Shown when                                                   | Draft or saved            | Confirmation      | Sensitive                          | Async     |
| -------------------- | ----------- | ------------------------------------------------------------ | ------------------------- | ----------------- | ---------------------------------- | --------- |
| Details              | Table, Tree | Always, also for forced constants and removed variables      | Reads both                | No                | Says only that a password is there | No        |
| Copy variable name   | Table, Tree | Always                                                       | Reads the name            | No                | The name only                      | Clipboard |
| Undo changes         | Table, Tree | The variable is changed, and may be edited                   | Draft                     | No                | Drops a password entered           | No        |
| Recreate variable    | Table, Tree | The variable is removed and not saved yet, and may be edited | Draft                     | No                | No                                 | No        |
| Remove variable      | Table, Tree | It may be removed: by the same rule that enabled the bin     | Draft                     | The one there was | No                                 | No        |
| Add variable (group) | Tree        | Variables may be added                                       | Draft, from the T8 dialog | No                | See T8                             | No        |
| Expand descendants   | Tree        | The group has groups in it. Also opens the group itself      | Neither                   | No                | No                                 | No        |
| Collapse descendants | Tree        | The group has groups in it. The group itself stays as it is  | Neither                   | No                | No                                 | No        |
| Copy group path      | Tree        | Always                                                       | Neither                   | No                | Names only                         | Clipboard |

There is no action to rename, move, delete or save a group, or to show or copy a password.

## Parts

| Part                                                                                        | Role                                                                           |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| [actionsButton.vue](../ui/src/components/variableActions/actionsButton.vue)                 | The button of a row. All that a row adds                                       |
| [variableActions.vue](../ui/src/components/variableActions/variableActions.vue)             | The one menu and the one dialog of a page                                      |
| [useVariableActions.ts](../ui/src/components/variableActions/useVariableActions.ts)         | Which row the menu is about, when it closes, and where the focus goes          |
| [variableDetails.ts](../ui/src/components/variableActions/variableDetails.ts)               | From a row to what Details shows. The value of a password does not get past it |
| [variableDetailsDialog.vue](../ui/src/components/variableActions/variableDetailsDialog.vue) | Shows it, as text                                                              |

## Details

It shows the full name, group, type, state (saved, new, changed, removed, or from a constant), value, validation error and the validation rules that apply. It has no field, draft or save button. It is worked out from the row while the dialog is open, and sends nothing.

| Only in Configuration                       | Only in Constants         |
| ------------------------------------------- | ------------------------- |
| The constant and base a variable comes from | Forced and Add if missing |
| Validation rules, and errors of rules       |                           |

In a Table the separator may not be known yet. It is then detected for the dialog alone; nothing is stored.

## Identity and lifecycle

- A menu and Details belong to the identity a row has in its page, never to its label, position or index.
- What a menu offers is read from the row while it is open. If the permission to change is lost, Undo and Remove go away.
- The menu closes when its button is removed or leaves the view: scrolling, collapsing, filtering, another separator, view or configuration. It closes when saving starts. A menu that is closing does nothing more.
- Details closes when its variable is gone or the page is loading or saving. It never moves on to another variable.
- The focus returns to the button without scrolling; or else to the row, the nearest group left, or the list. It is not taken from a field that has it.

## Passwords and permissions

- Details says **Saved**, **A new value, not saved yet**, **Empty**, or that it is missing or cannot be decrypted. It never has the value, also while the row shows it.
- The tests use made-up secrets, shown and replaced, and look for them in the whole markup of the menu and the dialog, attributes included, in the browser storage and in what was copied. No request to reveal is sent.
- An action that the row did not allow is not in the menu.

### Differences found

- **Keep it** in Configuration did not look at the permission to change, unlike in Constants. It is now hidden without it.
- A change of only the key of an AWS secret does not mark the row **Modified** in Configuration, though Undo changes is there. That is unchanged; Details says **Changed**.

## Performance

10,000 variables in 1,375 groups, production build, headless Chrome on Linux, answers in place of the server's. Four runs of T8 and four of the final T9, on the same machine one after the other. Lowest to highest.

|                                              | Configuration T8 | Configuration T9 |  Constants T8 |  Constants T9 |
| -------------------------------------------- | ---------------: | ---------------: | ------------: | ------------: |
| Table, first rows (ms)                       |          411–430 |          409–450 |       554–701 |       587–621 |
| Tree, first rows (ms)                        |          195–208 |          192–232 |       140–158 |       146–170 |
| Table, a character in a value (ms)           |          126–130 |          124–140 |         56–93 |         55–91 |
| Table to Tree (ms)                           |               67 |            50–75 |        80–133 |        83–133 |
| Expand all (ms)                              |            50–67 |            50–52 |         50–53 |            50 |
| Table: editors / elements                    |      14 / 10,464 |      14 / 10,464 |   13 / 10,639 |   13 / 10,639 |
| Tree: rows / editors / elements              |    19 / 15 / 790 |    19 / 15 / 657 | 17 / 13 / 913 | 17 / 13 / 794 |
| Wheel: blank frames / late samples           |            0 / 0 |            0 / 0 |         0 / 0 |         0 / 0 |
| Wheel: most rows mounted                     |               29 |               29 |            23 |            23 |
| Wheel: frame, 95th percentile (ms)           |               17 |               17 |            17 |            17 |
| Scrollbar: blank frames / late samples       |            0 / 0 |            0 / 0 |         0 / 0 |         0 / 0 |
| Scrollbar: frame, 95th percentile (ms)       |               50 |               33 |            33 |         33–50 |
| Scrollbar: most out of place in a frame (px) |               77 |            75–77 |           127 |       119–127 |

The ranges overlap: four runs show no cost that stands out. The Tree has fewer elements, as one button took the place of two or three.

New in T9, from the click until it is drawn, five times each:

| Milliseconds                | Configuration, Table | Configuration, Tree | Constants, Table | Constants, Tree |
| --------------------------- | -------------------: | ------------------: | ---------------: | --------------: |
| Open the menu of a variable |                13–22 |                6–16 |            15–20 |            7–16 |
| Open Details                |                18–26 |               16–17 |            18–23 |           14–17 |
| Open the menu of a group    |                    – |                  33 |                – |              33 |

Before a menu is opened there is none in the page. Scrolling 9,000 px with a menu open closes it, with 0 blank frames, 0 late samples and frames of 17 ms at the 95th percentile. Besides blank frames, the samples compare the rows drawn with the scroll position, so rows that lag behind would be counted.

The button must not make a row higher than the tree expects. With 36 px on touch the rows of a wide touch screen grew, and frames while the scrollbar was dragged in Configuration went from 50 to 83–117 ms. It is 32 px everywhere for that reason.

Reproduce from `ui`: `TOWER_ACTIONS_PROFILE=1 npm test -- variable-actions -g measures`, and `TOWER_TREE_PROFILE=1 TOWER_TREE_SIZES=10000 npm test -- configuration-tree-profile`.

## Accessibility and small screens

- The button is always visible, 32 px. The bin it replaces was 24 px. Its name is `Actions for variable <full name>` or `Actions for group <path>`, and it says whether its menu is open.
- Arrow keys, Home and End move in the menu, Enter chooses, Escape and Tab close it. A test uses the menu and Details with the keyboard alone.
- Details has a title that gets the focus, and its terms and values are a description list. Under 600 px it fills the window.
- Looked at 320, 375, 768 and 1,280 px in both themes on both pages, with a long name six levels deep, an error, a password and a text of 30 lines: nothing goes over the side.

## Tests

- [variableDetails.spec.ts](../ui/test/unit/variableDetails.spec.ts): 4 tests of what Details says, with passwords.
- [variable-actions.spec.js](../ui/test/e2e/variable-actions.spec.js): 15 tests on each page, for both views, and one for validation and constants in Configuration.
- Tests that used the bin, the copy buttons or the plus button now use the menus through one helper. For someone who can only view they now check what each menu contains.
- The desktop references of the two pages were replaced: a ⋮ button of 32 px where the bin of 24 px was, and one on forced constants, which had no bin. All else is where it was.

On the final code: 106 unit tests, 291 functional tests, 13 of the tutorials, 19 of scrolling, 343 of small windows and WebKit, and 10 of the T5 prototype pass. One WebKit test of Archive failed once in the full run, choosing a path in **Find path** while the machine was busy. It then passed 16 times alone and with its whole part. `vue-tsc` reports the 12 errors it did before.

## Not verified

No screen reader, input method of an operating system or touch device was used. Besides the lists of [T6](configuration-treegrid-4.1-t6.md#not-verified), [T7](constants-treegrid-4.1-t7.md#not-verified) and [T8](variable-creation-4.1-t8.md#not-verified), to do by hand:

- [ ] A screen reader reads the name of the button, that it opens a menu, and each action.
- [ ] It reads Details from the title on, each term with its value, and the note about passwords.
- [ ] It says that a name was copied, and where the focus is after Remove, Keep it and closing Details.
- [ ] A Japanese or Chinese input method: opening a menu during a composition keeps the text.
- [ ] A phone and a tablet: the button can be pressed without scrolling, a tap beside the menu closes it, and a long value scrolls inside Details.

## Known limitations

- Removing takes one more press than the bin did.
- Expand and Collapse descendants act on the groups shown: with a filter, on those it leaves.
- Copying needs a browser that allows the clipboard, so https or localhost; otherwise a message says that it failed.
- Archive, Time archive and comparison have no menu or Details. That is T10.
