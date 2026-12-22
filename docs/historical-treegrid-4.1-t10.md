# T10 Tree in Archive, Time Archive and comparison

Archive and Time Archive show their variables as a **Table**, as before, or as a **Tree** of the groups in their names. Up to four configurations share one tree: a variable is one row, with a column for each configuration. Everything is read-only. The comparison itself, the requests, the API and what is stored on the server are as they were.

It builds on [T6](configuration-treegrid-4.1-t6.md), [T7](constants-treegrid-4.1-t7.md), [T8](variable-creation-4.1-t8.md) and [T9](variable-actions-4.1-t9.md). A manual pass with a screen reader and a real phone is still outstanding (see [Not verified](#not-verified)).

![Tree of four configurations in Archive](images/tower-4.1-archive-tree-four-1440-light.png)

![Table of the same configurations](images/tower-4.1-archive-table-four-1440-light.png)

More: [Tree, dark](images/tower-4.1-archive-tree-four-1440-dark.png), [one configuration in Archive](images/tower-4.1-archive-tree-one-1440-light.png), [Time Archive](images/tower-4.1-time-archive-tree-1440-light.png) and [dark](images/tower-4.1-time-archive-tree-one-1440-dark.png), [separator of a comparison](images/tower-4.1-archive-separator-1440-light.png), [menu](images/tower-4.1-archive-actions-1440-light.png), [Details](images/tower-4.1-archive-details-1440-light.png); on a phone: [Tree](images/tower-4.1-archive-tree-375-light.png), [dark](images/tower-4.1-archive-tree-375-dark.png), [Details](images/tower-4.1-archive-details-375-dark.png).

## Before

Archive and Time Archive were already one component, `comparisonWorkspace.vue`, with one to four configurations. There is no other comparison page. So the Tree was added once.

| Part                                            | Before                           | Now                                                |
| ----------------------------------------------- | -------------------------------- | -------------------------------------------------- |
| Names compared, what matches the filter         | `comparison.ts`                  | The same functions, for both views                 |
| Values, differences, "Not compared", missing    | Written out in Table and Stacked | One `compareCell.vue`, for Table, Stacked and Tree |
| Headings, dragging and removing a configuration | In the Table                     | `compareHeader.vue`, for Table and Tree            |
| Looking a variable up by its name               | A search through the list        | An index for each saved version                    |
| View: Auto, Table or Stacked                    | How wide the columns are         | The same, and it applies to the Tree as well       |

## Parts

| Part                                                                                      | Role                                                            |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| [useComparisonTree.ts](../ui/src/components/comparison/useComparisonTree.ts)              | One tree from the names of all configurations. Knows names only |
| [comparisonSeparator.ts](../ui/src/components/comparison/comparisonSeparator.ts)          | Whether every configuration has the same saved separator        |
| [compareTree.vue](../ui/src/components/comparison/compareTree.vue)                        | The rows, in the treegrid of T6 and T7                          |
| [compareStackedVariable.vue](../ui/src/components/comparison/compareStackedVariable.vue)  | A variable with its configurations one under another            |
| [variableDetailsValue.vue](../ui/src/components/variableActions/variableDetailsValue.vue) | A value in Details, for one or several versions                 |

The tree, keyboard, virtual rows, grouping menu, actions menu and Details are those of T6 to T9.

## One tree

- It is made of the names the server sent for the versions compared: each exact name once. A name the user may not see is not sent, so it is in no row, count, filter or menu, and nothing stands for it.
- The columns are read by name and configuration, never by position. Each cell is under its heading; tests measure that with one to four columns, while scrolling and with a visible scrollbar.
- A group row has a name and a number of variables. It has no value, no status and no difference.
- Another version or time replaces the names and values. Groups with the same path stay expanded. They are forgotten when the comparison is empty, or with another separator.
- The view is remembered for Archive and for Time Archive apart, and apart from Configuration and Constants.

### What a cell says

| In the configuration | Table                                                                      | Tree        |
| -------------------- | -------------------------------------------------------------------------- | ----------- |
| No such variable     | Variable doesn't exist in this version                                     | The same    |
| Empty text           | An empty cell, as before                                                   | Empty value |
| `false`, `0`         | `false`, `0`                                                               | The same    |
| Password             | Dots; beside another version, Not compared when it was not compared before | The same    |

## Separator

In this order:

1. **Custom**: chosen for this comparison. It is in memory only.
2. **Saved**: the one saved for every configuration compared, when it is the same for all of them.
3. **Auto**: found in the names of all of them together.

| Event                                          | The separator chosen for the comparison |
| ---------------------------------------------- | --------------------------------------- |
| Another version or time, order, filter or view | Stays                                   |
| A configuration is added or removed            | Forgotten                               |
| **Reset**, leaving the page, reloading         | Forgotten                               |

It never changes the separators saved for the configurations. One configuration alone is not a comparison: there a separator is saved for its path, the same one as on the Configuration page, for every version of it.

## Read-only

- A variable has **Details** and **Copy variable name**. A group has Expand and Collapse descendants and **Copy group path**. No editor, draft, bin or Save is in the page.
- Details has a part for each version compared, with its letter, path and version or time, then the type and value there. None is shown as if it stood for the others.
- The menu and Details close when a configuration, version or time changes.

## Passwords and late answers

- No request to reveal a password is sent by these pages. They did not have one, and got none.
- Filtering does not read the value of a password: a unit test has passwords whose value throws when it is read, and compares, filters and describes them.
- The tree has names only. The Details of a password say that it is there, not what it is.
- A browser test has a server that wrongly sends a password with its value, and looks for it in the markup, attributes included, in both views, Details, browser storage and what was copied.
- An answer is taken only by the column that asked, and only if it was the last thing that column asked for.

### Defects found and fixed

- **Archive kept the place of a column while it loaded.** When another was removed or moved meanwhile, the answer went to the wrong column. It now goes by the identity of the column.
- **Archive, two versions asked for quickly:** the earlier answer could replace the later one. A version that failed to load left the column loading for good. Now the version shown before stays.
- **Headings of the Table** were up to 10 px beside their cells.

## Performance

Production build, headless Chrome on Linux, answers in place of the server's, four configurations that each miss a tenth of the variables. One run of T9 and one of T10 for each size, on the same machine, so small differences say nothing.

| Milliseconds                        |   100 | 1,000 |  5,000 | 10,000 |
| ----------------------------------- | ----: | ----: | -----: | -----: |
| Rows of the tree, all expanded      |   116 | 1,139 |  5,689 | 11,376 |
| Table, adding all four, T9          |   444 |   831 |  5,559 |  8,427 |
| Table, adding all four, T10         |   444 |   858 |  5,849 |  9,963 |
| Table, filter, T9                   |    30 |   318 | 10,032 | 38,928 |
| Table, filter, T10                  |    30 |    60 |    282 |    429 |
| Table, clearing the filter, T9      |    40 |   196 |  1,253 |  2,005 |
| Table, clearing the filter, T10     |    37 |   196 |  1,260 |  2,237 |
| Table to Tree                       |    20 |    40 |    208 |    286 |
| Tree to Table                       |    36 |   219 |  1,338 |  1,907 |
| Tree, expand all                    |    20 |    29 |     27 |     30 |
| Tree, collapse all                  |    30 |    31 |     28 |     25 |
| Tree, filter                        |    29 |    33 |     48 |     68 |
| Tree on opening, last of four added |     – |     – |      – |    278 |
| Elements, Table T9                  |   763 | 5,263 | 25,263 | 50,263 |
| Elements, Table T10                 | 1,057 | 7,357 | 35,357 | 70,357 |
| Elements, Tree                      |   545 |   545 |    545 |    545 |

The Tree mounts 16 rows and 48 cells of them, whatever the size.

Other shapes, T10: flat names (10,000, two configurations), few large groups (5,000, three), six levels deep (5,000, four), values of many heights (2,000 and 5,000, four) and one configuration (10,000):

| Milliseconds         |    Flat |   Large |    Deep | Uneven, 5,000 |     One |
| -------------------- | ------: | ------: | ------: | ------------: | ------: |
| Table to Tree        |     209 |     139 |     318 |           159 |     111 |
| Expand all           |      30 |      33 |      28 |            21 |      20 |
| Filter in the Tree   |      37 |      33 |      37 |            52 |      32 |
| Rows / cells mounted | 17 / 32 | 20 / 54 | 17 / 32 |       13 / 36 | 19 / 14 |

Scrolling the Tree by wheel, fast wheel, touch, changes of direction, scrollbar and keys, with 2,000 to 10,000 variables: no blank frame, no late one, the longest gap 27 px (less than a row), at most 29 rows mounted, 17 ms a frame at the 95th percentile and 33 ms while the scrollbar is dragged. In one of the fast wheel runs (deep) there was one stall of 93 ms.

- **The filter of the Table** took 39 seconds with 10,000 variables: each value was searched for in the whole list. The index made for the Tree fixed that.
- **The Table itself is not virtual**, as before. The ⋮ button adds an element or more to each of its rows, and adding four configurations of 10,000 was 1.5 s (18%) slower in the one run made. The Tree does not have that cost. A Table that draws only what is in view would be work of its own.
- **Configuration and Constants**, 10,000 variables, T9 and T10: Table 128–150 and 133–151 ms, 345–367 and 365–371 ms; Tree 30–59 and 28–60 ms, 54–73 and 56–74 ms. Scrolling is the same.

## Accessibility and small screens

- The tree is a treegrid with levels, positions, column headings and names as in T6. Each heading says which letter and path it is; a cell belongs to its heading, also when only a letter is seen.
- The arrow keys, Home, End, Page Up, Page Down and Enter work as in Configuration. A test uses them.
- In a narrow window each variable lists its configurations one under another, in Table and Tree. With **Table** chosen in View, the columns scroll sideways, names stay in sight, and the headings move with them.
- Looked at 320, 375, 667, 900, 1,280 and 1,440 px, in both themes on the widths of a phone and of a desktop, with four configurations, missing and different values, a long name six levels deep, a password and a text of several lines: nothing goes over the side.

## Tests

- [comparison.spec.ts](../ui/test/unit/comparison.spec.ts): 7 tests of the separator, late answers, missing and empty, passwords and Details.
- [comparison-tree.spec.js](../ui/test/e2e/comparison-tree.spec.js): 16 tests in Archive and Time Archive.
- [comparison-tree-scroll.spec.js](../ui/test/e2e/comparison-tree-scroll.spec.js): six ways of scrolling with four columns.
- Seven tests of small windows, in Chrome and WebKit, in [comparison.spec.js](../ui/test/responsive/comparison.spec.js).
- The desktop references of the two pages were replaced: Table and Tree beside the filter and a ⋮ button for each variable are new. All that was there still is, in the same colours, up to 10 px from where it was, as the bar is 4 px higher and the headings are over their cells.

**The WebKit test that failed at times in Archive** chose the wrong path. It looked for an option with "web" in it, and its region is called `CMP-WEBKIT-…`, so every option had it. It now looks for whole values. Tower was right.

On the final code: 113 unit tests, 307 functional tests, 13 of the tutorials, 25 of scrolling, 356 of small windows and WebKit, and 10 of the T5 prototype pass. `vue-tsc` reports the 12 errors it did before. Three tests failed once in the full run and passed when repeated: a tutorial that waited 5 s for a save, a T8 test that types faster than the list of groups follows (then 11 times without a failure), and the scrolling test with keys, where the test chose a value before its menu was open. That last one was corrected and then passed 15 times.

The measurements were made before the last change of the final code, a least width for the column of names.

## Not verified

No screen reader or touch device was used. Besides the lists of [T6](configuration-treegrid-4.1-t6.md#not-verified), [T7](constants-treegrid-4.1-t7.md#not-verified), [T8](variable-creation-4.1-t8.md#not-verified) and [T9](variable-actions-4.1-t9.md#not-verified), to do by hand:

- [ ] A screen reader reads a cell of the tree with its variable and its configuration, and tells missing, empty and not compared apart.
- [ ] It reads a group as a group, without a value for any configuration.
- [ ] It reads the parts of Details with their letter, path and version.
- [ ] It says that Table and Tree is a choice other than View.
- [ ] A phone and a tablet: scrolling sideways keeps headings over their columns, also while it slows down.
- [ ] High contrast and 200% zoom with four configurations.

## Known limitations

- The Table is not virtual (see [Performance](#performance)).
- An empty text is an empty cell in the Table, as before, and **Empty value** in the Tree.
- Another separator forgets which groups were expanded, as in Configuration.
- The filter finds what it found before: names and values, not groups by themselves. A saved password is found by its name only.
