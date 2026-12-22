# T7 hierarchical treegrid in Constants

Constants show their variables as a Table (the default) or as a Tree grouped by their names, with the treegrid that [T6](configuration-treegrid-4.1-t6.md) built for Configuration. There is no second treegrid. Names, payloads, permissions and the server are unchanged. How the window of rows, the focus and input methods work is described in T6 and not repeated here.

A manual pass with a screen reader, a real input method and a real phone is still outstanding for both pages (see [Not verified](#not-verified)).

## How the two pages differ

|                                    | Configuration                                               | Constants                                                                                           |
| ---------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Rows                               | Own variables, inherited and forced constants, removed ones | Own constants and removed ones                                                                      |
| Columns                            | Name, type, value, actions                                  | Also Forced and Add if missing                                                                      |
| Validation                         | Rules, restrictions and passwords, with a summary           | Passwords that need a value or cannot be decrypted, which hold back saving. No rules, so no summary |
| Cannot edit                        | Values shown as text                                        | The same fields, disabled                                                                           |
| While saving                       | The rows stay, inert                                        | The rows are replaced by the loading state, in both views, and drawn again from the top             |
| Save bar                           | Floats over the rows, counts the changes                    | Keeps a line of its own, no count                                                                   |
| Parts of a row go below each other | Under 34rem                                                 | Under 50rem                                                                                         |
| Text handed over while typing      | After 300 ms, or on losing the focus                        | At once; passwords after 300 ms                                                                     |

Neither has a sort control or row selection. These differences were kept.

## Shared parts

| Part                                                                                                  | Role                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [useVariableViews.ts](../ui/src/components/treegrid/useVariableViews.ts)                              | New. What joins the rows of a page to the tree: identities, names, view, separator, finding a variable. It was inside `configurationPanel.vue`; both panels use it now |
| [variableTreegrid.vue](../ui/src/components/treegrid/variableTreegrid.vue)                            | Its one tie to Configuration was the width at which rows stack. That is now the property `stacked`                                                                     |
| [treegridNameHeader.vue](../ui/src/components/treegrid/treegridNameHeader.vue)                        | New. The heading with Expand all and Collapse all, from `configurationPanel.vue`                                                                                       |
| [firstByName.ts](../ui/src/components/configuration/firstByName.ts)                                   | New. The lookup by name of T6, from `configurationPanel.vue`                                                                                                           |
| `useVariableTree`, `virtualRows`, `treegridName`, parser, hierarchy, detection, filter, password cell | Unchanged                                                                                                                                                              |

The panel of each page still owns drafts, validation, saving, permissions and the life of a variable. [constantVariablePanel.vue](../ui/src/components/constantVariables/constantVariablePanel.vue) gives the tree the same `constantVariableRow.vue` that the table shows. The row gained optional cell roles and a slot for the name, as the one of Configuration did.

Two fixes T6 made in Configuration were missing in Constants and are made here as well:

- Variables were looked up through the whole list for each row. This took seconds with thousands of them, in the Table too.
- Drawing a row handed its own value back to the panel, a fresh copy for a list. That counted as a change and worked everything out again.

The row also hands over changes at once, so that what is typed just before a row is removed is not lost.

## Preferences

The separator of T4 was ready: its entry holds the kind (`configuration` or `constants`), the path, the user and the deployment.

The view was not. T4 kept one Table or Tree for each user, so choosing Tree for Constants would have changed Configuration. The entry of Constants now also holds its kind. The one of Configuration is as it was, so a choice already saved still applies. Constants start with the Table whatever Configuration shows.

Everything stays in `localStorage`, under hashed keys: no names of constants, paths or values.

## Life of an editor

As in T6, checked again here with the switches:

- An edit, including Forced and Add if missing, stays through scrolling away, collapsing its group, filtering it out, another separator, and both views.
- Constants with the same last segment do not affect each other.
- A removed constant keeps its group, so that it can be brought back. The group of a new one goes with it.
- Drafts stay when saving fails and when someone else saved first. After saving, the groups stay expanded and nothing is left to save.
- Text being composed is kept through a scroll and a change of view (simulated).

The debounced password field, and a composition ended by pressing another control, behave as they do in the Table and did before.

## Passwords and permissions

- The tree receives identities and names, never values. The filter is the one of T4.1, unchanged: saved, new, replaced and revealed passwords are not found by value.
- Scrolling, filtering, grouping and changing the view send no reveal request (counted in the tests).
- A row drawn again starts masked. A reveal answered after its row is gone is dropped: a value, a refusal (409) or an error.
- The tests look for the synthetic secrets in the whole markup of the page outside password fields, and in `localStorage`.
- Someone who can only view gets disabled fields and no Add, Remove or Replace. Groups and counts come only from the constants the server sent.

A reveal refused because the value cannot be decrypted marks the row only until it stops being rendered, or until the page is reloaded in the Table. Constants never kept that state, unlike Configuration, and saving is checked by the server as before.

## Blank areas while scrolling

The measure of T6 now runs on both pages ([configuration-tree-scroll.spec.js](../ui/test/e2e/configuration-tree-scroll.spec.js)): wheel, fast wheel, touch, changes of direction, scrollbar and held keys, over 2,000 variables. Constants run twice, the second time with errors and rows of very different heights. No blank frame, and the rows were never late for more than one frame in a row. The control test, which puts back the wait for the scroll to end, still fails the measure as it must.

One race was in the test and not in the grid: a press on the scrollbar could land on the loading cover while it faded out, on either page. The test waits for it now.

## Performance

Measured as in T6, so that the figures can be compared: the production build in headless Chrome 159 on Linux, 1,440 × 900, AMD Ryzen 9 5900X, one page at a time with nothing else running, synthetic variables answered in place of the server's. Times are in steps of 17 ms, with a floor near 33 ms. Each range covers five shapes measured once each: the four of T6, and _uneven_, where one row in six is a password in error and texts and lists have up to 23 elements. _Table before_ is the build of 9ca2530 without _uneven_, and at 5,000 and 10,000 with one shape only (groups of eight).

| Milliseconds                               | 100 variables | 1,000 variables | 5,000 variables | 10,000 variables |
| ------------------------------------------ | ------------: | --------------: | --------------: | ---------------: |
| Table before: first rows                   |        30–105 |         596–963 |          16,358 |           65,314 |
| Table: first rows                          |        98–102 |         131–139 |         305–385 |          564–773 |
| Tree: first rows                           |         15–23 |           25–54 |          77–150 |          107–282 |
| Table before: edit, until shown as unsaved |            33 |              33 |              46 |               76 |
| Table: edit, until shown as unsaved        |            33 |              33 |           33–55 |            38–83 |
| Tree: edit, until shown as unsaved         |         33–34 |              33 |              33 |               33 |
| Table before: filter                       |         49–50 |              50 |              73 |              117 |
| Table: filter                              |            50 |              50 |           64–83 |          100–117 |
| Tree: filter                               |         33–34 |           33–34 |           33–34 |            45–54 |
| Table before: clear the filter             |            33 |           39–51 |             164 |              329 |
| Table: clear the filter                    |            33 |           40–57 |         160–165 |          319–362 |
| Tree: clear the filter                     |            33 |           33–35 |           33–36 |            36–45 |
| Switch Table to Tree                       |            33 |              33 |           50–67 |           68–150 |
| Switch Tree to Table                       |         31–42 |           51–78 |         190–272 |          347–376 |
| Tree: expand a group                       |         30–33 |           26–58 |           33–57 |            33–55 |
| Tree: collapse a group                     |            33 |              33 |              33 |               33 |
| Tree: expand all                           |         50–58 |           50–56 |           33–50 |            50–53 |
| Tree: collapse all                         |            33 |              33 |              33 |               33 |
| Detect the separator                       |       0.4–0.7 |         1.2–4.1 |        3.8–10.1 |         5.1–17.4 |
| Build the hierarchy                        |       0.1–0.2 |         0.4–1.2 |         1.8–4.7 |            3–9.4 |

| Rendered at rest | 100 variables | 1,000 variables | 5,000 variables | 10,000 variables |
| ---------------- | ------------: | --------------: | --------------: | ---------------: |
| Table: elements  |       729–830 |     1,623–1,730 |     5,623–5,730 |    10,623–10,730 |
| Tree: elements   |     680–1,077 |       680–1,077 |       680–1,077 |        680–1,077 |
| Table: editors   |            13 |              13 |              13 |               13 |
| Tree: editors    |          8–17 |            8–17 |            8–17 |             8–17 |
| Tree: rows       |         13–19 |           13–19 |           13–19 |            13–19 |

| While scrolling the Tree                   | 100 variables | 1,000 variables | 5,000 variables | 10,000 variables |
| ------------------------------------------ | ------------: | --------------: | --------------: | ---------------: |
| Wheel: longest gap, px                     |            48 |           25–48 |           25–48 |            25–48 |
| Wheel: blank frames                        |             0 |               0 |               0 |                0 |
| Wheel: late frames in a row                |             0 |               0 |               0 |                0 |
| Wheel: most a row was off, px              |             0 |               0 |               0 |                0 |
| Wheel: most rows                           |         20–27 |           20–27 |           20–27 |            18–27 |
| Wheel: most editors                        |         17–26 |           17–27 |           17–27 |            17–27 |
| Wheel: tasks over 50 ms                    |             0 |               0 |               0 |                0 |
| Wheel: longest task, ms                    |             0 |               0 |               0 |                0 |
| Wheel: frame interval, 95th percentile, ms |            17 |              17 |              17 |               17 |
| Scrollbar: longest gap, px                 |            48 |              48 |              48 |               48 |
| Scrollbar: blank frames                    |             0 |               0 |               0 |                0 |
| Scrollbar: late frames in a row            |             0 |               0 |             0–1 |              0–1 |
| Scrollbar: most a row was off, px          |             0 |          87–203 |          34–297 |          116–298 |
| Scrollbar: most rows                       |         19–27 |           18–23 |           22–23 |            22–23 |
| Scrollbar: most editors                    |         17–26 |           16–23 |           19–23 |            19–23 |
| Scrollbar: tasks over 50 ms                |             0 |               0 |             0–1 |              0–1 |
| Scrollbar: longest task, ms                |             0 |               0 |            0–78 |             0–88 |

No frame interval is given for the scrollbar: during a drag the page's sampler skips frames whose position has already moved on, so its intervals are not those of frames. The browser painted 88 to 113 frames in each drag. With errors and uneven rows the tree stayed within the same limits, but a row could be off by up to 298 px during such a drag, until its height was measured in the next frame.

The first rows of the Table came sooner because of the lookup by name, not because of the tree. What remains slow is the Table with 10,000 constants: clearing a filter and changing to it take about a third of a second, as before.

**Configuration** was measured three times on each build, in turns, with groups of eight:

| Milliseconds         | 1,000: T6 | 1,000: now | 10,000: T6 | 10,000: now |
| -------------------- | --------: | ---------: | ---------: | ----------: |
| Table: first rows    |   122–127 |    113–135 |    412–416 |     416–418 |
| Table: edit          |        33 |         33 |    127–132 |     125–130 |
| Table: filter        |        50 |         50 |     91–100 |      84–100 |
| Tree: first rows     |    33–106 |      36–41 |    184–192 |     196–201 |
| Switch Table to Tree |        33 |         33 |      61–67 |       59–67 |
| Switch Tree to Table |     41–50 |      43–47 |    194–261 |     194–203 |
| Tree: edit           |        33 |      33–34 |      49–51 |       53–66 |
| Tree: filter         |        33 |         33 |      42–46 |       43–44 |
| Tree: expand all     |     50–68 |      55–59 |      50–53 |          50 |
| Tree: collapse all   |        33 |      31–33 |         33 |          33 |

The differences are within those between runs of one build. Rows, editors and gaps while scrolling were the same.

Reproduce from `ui` with `TOWER_TREE_PROFILE=1 npm test -- configuration-tree-profile`; `TOWER_TREE_PAGES`, `TOWER_TREE_SIZES` and `TOWER_TREE_SHAPES` choose fewer.

## Accessibility and small screens

The roles, levels, positions and keys are those of T6, with six columns, tested on Constants too: each row has cells for its six columns, also a removed one, and every control has a name. Tab goes from a value to the switches of the same constant.

The tree was checked at 375, 768, 1,024 and 1,440 px, and by eye in light (768, 1,440) and dark (375, 1,440). The toolbar keeps its height in the Table from 375 px up, except about 22 px more near 768 px with a count of four digits; at 320 px it takes one more line. The separator button of the Tree can take another line below about 830 px, as in Configuration. In the desktop references only the labels Table and Tree were added; nothing moved.

### Not verified

No screen reader, no operating system input method and no physical touch device was used. Besides the list of [T6](configuration-treegrid-4.1-t6.md#not-verified), to do by hand on Constants:

- [ ] A screen reader reads Forced and Add if missing with the name of the constant and their state, and announces a change.
- [ ] It reads the headings of the six columns, and "Removed, will be deleted when you save" for a removed constant.
- [ ] It reads the error of a password that needs a value after an import.
- [ ] A Japanese or Chinese input method: compose a value, then scroll, press a switch, change the view, and save.
- [ ] A phone and a tablet: the switches under a value can be pressed without scrolling the rows, and the on-screen keyboard does not cover the field.

## Known limitations

- Those of T6 that come with the tree: a frame of its own on a small screen, and Ctrl+F finds only rendered rows.
- Saving draws the rows again from the top, in both views, as Constants always did.
- The separator is found by the rules of T3. In names such as `area-1/service-2/key-3` it can choose the hyphen; the custom separator is the way out.
- Archive, Time archive, adding within a group and the details of a variable are not part of this.
