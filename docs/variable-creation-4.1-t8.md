# T8 group-aware variable creation

**Add variable** opens a dialog in Configuration and Constants. The name is entered level by level (**Guided**) or whole (**Full name**). Either way the result is an ordinary variable with its full name, added to the draft of the page. Groups are still only read out of names: nothing about them is stored or sent, and there is no way to create one alone. The server, names, payloads and permissions are unchanged.

It builds on the tree of [T6](configuration-treegrid-4.1-t6.md) and [T7](constants-treegrid-4.1-t7.md). A manual pass with a screen reader, a real input method and a real phone is still outstanding (see [Not verified](#not-verified)).

![Guided, from the group database](images/tower-4.1-creation-guided-1280-light.png)

![The same name in Full name](images/tower-4.1-creation-full-1280-light.png)

More: [Constants, dark](images/tower-4.1-creation-constants-1280-dark.png), [an error on a phone, dark](images/tower-4.1-creation-error-375-dark.png).

## Before

Each page had its own form above the variables, nearly the same code twice, with one field for the name. The only rule for a name was that it is not empty and not taken. That is still the only rule. Both forms are gone.

## Parts

| Part                                                                                | Role                                                                               |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [newVariableDialog.vue](../ui/src/components/configuration/newVariableDialog.vue)   | The dialog of both pages: the name, its preview and its errors                     |
| [newVariableValue.vue](../ui/src/components/configuration/newVariableValue.vue)     | Type and value, as the two forms had them                                          |
| [guidedName.ts](../ui/src/components/configuration/guidedName.ts)                   | From levels to a full name and back, with the parser of T1 and the hierarchy of T2 |
| [useVariableCreation.ts](../ui/src/components/configuration/useVariableCreation.ts) | Opening the dialog, adding, and showing the new variable                           |

The page decides who may add, which names are taken, and adds the variable with the function it had. Constants put their two switches in the dialog through a slot, with their defaults (both on).

## Entering a name

- **Add variable** opens Guided at the root from the Tree, and Full name from the Table, where names are shown whole. The plus button of a group opens Guided in that group.
- **Parent group** lists the root and every group by its whole path, and is searched by typing. It is made of all the variables the user sees on the page, whatever the filter. Variables are not in it, also when one has the name of a group.
- **Nested groups** exist only in the dialog until the variable is added.
- **Full variable name** under the fields is the very text that is added.
- **Full name** shows the place of the name in the tree, with new groups marked, and empty parts and spaces as they are.

### Names that Guided cannot show

A part that contains the separator would become several levels. Guided shows them and does not add the variable; in Full name the same name is accepted. An empty part, as in `a//b`, cannot be told from a field left empty. When such a group does not exist yet, Guided is disabled with the reason, and the name stays in Full name. These are limits of Guided and not of names.

### Changing between the two

A full name goes into its deepest existing group, the rest becomes nested groups. The joined name is always the same as before: a unit test compares 10,000 names with five separator settings, both ways. Type, value and switches are kept.

## Separator

The dialog uses the separator of the tree, custom or detected, and says which one and where it comes from. In the Table it is detected when the dialog opens. The tree then keeps that one, so that what the dialog showed is what the tree shows.

When the names have no common separator:

- A variable at the root needs none.
- Guided asks for one before it offers groups. It says that it will group these variables in this browser. It is saved as the custom separator only when a variable that uses it is added, not on Cancel.
- One more name can give the others a common separator: `app-two` beside `app-one`. The dialog says so.

A detected separator stays while the page is open, whatever is added. After a reload it is detected again, with the new name among the others, and can differ. The full name is never affected.

## After adding

|                      |                                                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Tree                 | The groups of the variable expand, it scrolls into view and is highlighted, and its row gets the focus                                    |
| Table                | It scrolls into view and is highlighted; the focus is back on Add variable. After Add first variable, which is gone, it goes to the value |
| Hidden by the filter | The filter stays. A message says that the variable was added and that the filter hides it, with **Clear filter**                          |
| Cancel, Escape       | Nothing is added or stored; the focus is back on the button. A click beside the dialog does not close it                                  |

Nothing is saved until **Save changes**, as before. A name that is taken is refused, also when a filter hides its variable. A group with the same path is no obstacle. A removed variable that is not saved yet can be entered again and takes the place of the removed one.

## Passwords and permissions

- The dialog knows identities and names of the others, never values. No reveal request is sent (counted in the tests).
- The password entered is masked. It is in no name, preview, label or browser storage, the filter does not find it, and it is dropped when the dialog closes.
- Without the permission to modify there is neither Add variable nor a plus button, and the dialog does not open. Groups come only from the variables the server sent.

## Performance

10,000 variables in 1,375 groups, production build, headless Chrome 159 on Linux, AMD Ryzen 9 5900X, answers in place of the server's, three runs on each page. From the input until the result is drawn; one frame is 17 ms.

| Milliseconds                                             | Configuration | Constants |
| -------------------------------------------------------- | ------------: | --------: |
| Open the dialog                                          |            28 |     11–13 |
| List the parents (81–87 of 1,376 options rendered)       |         20–33 |     15–17 |
| Search a parent                                          |         30–33 |     31–33 |
| Choose it                                                |            17 |     16–17 |
| A character of the name, Guided                          |         16–17 |     16–17 |
| A character of the name, Full name                       |         16–17 |     16–17 |
| The same without a separator, compared with 10,000 names |         16–17 |     16–17 |
| Add, until the row has the focus                         |       411–413 |   406–409 |

Most of the last line is the closing of the dialog, about 300 ms. The hierarchy is not built again while typing a name. The tree still renders only the rows in view.

Reproduce from `ui` with `TOWER_CREATION_PROFILE=1 npm test -- variable-creation -g measures`.

## Accessibility and small screens

The dialog has a name and keeps the focus. It opens in the field of the name. Every field and button has a label. Errors belong to their field and are announced; the notes are in a status region. The change of mode is a group of radio buttons, the parent a combo box. Adding a nested group moves the focus into it, removing one moves it to the next. A test adds a variable with the keyboard alone.

Under 600 px the dialog fills the window, its fields scroll and its buttons stay in view. Checked at 320, 375, 768 and 1,280 px, with both themes across them, on both pages: nothing is cut off sideways.

## Tests

- [guidedName.spec.ts](../ui/test/unit/guidedName.spec.ts): 6 tests of names.
- [variable-creation.spec.js](../ui/test/e2e/variable-creation.spec.js): 13 scenarios on each page, and the empty configuration.
- Tests that used the old forms now use the dialog through one helper. Two steps that expanded the group of a new variable now check that it is expanded and focused. The phone test waits for the dialog to stop moving before it measures it, and its old Close button is now Cancel.
- The desktop reference of the new variable was replaced. What is behind the dialog is where it is without it.

## Not verified

No screen reader, input method of an operating system or touch device was used. Besides the lists of [T6](configuration-treegrid-4.1-t6.md#not-verified) and [T7](constants-treegrid-4.1-t7.md#not-verified), to do by hand:

- [ ] A screen reader reads the title, the mode, the parent and its options, the full name after the last part, and an error when it appears.
- [ ] It reads the row of the new variable after adding, and the message when the filter hides it.
- [ ] A Japanese or Chinese input method: Enter that ends a composition does not add the variable.
- [ ] A phone: the on-screen keyboard leaves the field and the buttons usable, and the plus button of a group can be pressed.

## Known limitations

- The dialog closes after each variable; the old forms stayed open. In the Table, Enter on Add variable opens it again.
- Every new group in a name needs a name in Guided; others go in Full name.
- For T11: the detection can prefer a hyphen to a slash (`area-1/service-2/key-3`), as in T7, and can change after a reload as described above. The dialog names the separator it uses, and the custom separator is the way out.
- Editing, moving or renaming groups, and the details of a variable, are not part of this.
