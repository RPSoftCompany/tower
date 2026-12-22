# T6 hierarchical treegrid in Configuration

Configuration shows its variables as a Table (the default) or as a Tree grouped by their names. Both are views of the same edited variables. Nothing about a name, a payload or the server changed: groups exist only on the page.

The gap T5 left open, blank areas during sustained scrolling, is resolved and has a regression test that also proves it can fail. A manual pass with a screen reader, a real input method and a real phone is still outstanding (see [Not verified](#not-verified)).

## Parts

| Part                                                                                                                                                         | Role                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| [virtualRows.ts](../ui/src/components/treegrid/virtualRows.ts)                                                                                               | Renders the rows near the viewport: offsets, measured heights, anchoring, scrolling to a row. Knows nothing about variables.                    |
| [useVariableTree.ts](../ui/src/components/treegrid/useVariableTree.ts)                                                                                       | The visible rows of a hierarchy and which groups are expanded. Holds names only.                                                                |
| [variableTreegrid.vue](../ui/src/components/treegrid/variableTreegrid.vue)                                                                                   | The treegrid: roles, keyboard, focus, input methods. The editor of a variable comes in a slot.                                                  |
| [treegridName.vue](../ui/src/components/treegrid/treegridName.vue)                                                                                           | The label of a row, its whole path, count and copy button.                                                                                      |
| [useVariableGrouping.ts](../ui/src/components/configuration/useVariableGrouping.ts), [groupingMenu.vue](../ui/src/components/configuration/groupingMenu.vue) | The view and the separator of a path: saved, detected or typed.                                                                                 |
| [configurationPanel.vue](../ui/src/components/configuration/configurationPanel.vue)                                                                          | Owns the variables, drafts, validation and saving, as before. Gives the tree identities and names, and the slot the same row the Table renders. |

Reused as they were: the parser and hierarchy (T1, T2), separator detection (T3), preferences in the browser (T4), the password-safe filter (T4.1) and the password lifecycle guards (T5). `configurationVariableRow.vue` is the one editor of both views; it gained optional cell roles and a slot for the name.

## State

| State                           | Owner                                   | Lifetime                                                                                                                                              |
| ------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Values, types, removals, errors | `configurationPanel.vue`                | Until saved or discarded; independent of rows being rendered and of the view                                                                          |
| Expanded groups                 | `useVariableTree`                       | While the page shows this configuration and separator. Not saved; never an unsaved change                                                             |
| Expansion while filtering       | `useVariableTree`, apart from the above | Every group with a match is open; one closed by hand stays closed until the filter changes. Clearing the filter brings back the user's own expansion  |
| View; custom separator          | `localStorage` through T4               | Per user; the separator also per configuration path                                                                                                   |
| Detected separator              | `useVariableGrouping`                   | Once per path. Kept over saves and edits, so that adding a variable does not regroup the others; detected again after an import, restore or promotion |
| Focus position                  | `variableTreegrid.vue`, by identity     | Also while its row is not rendered                                                                                                                    |
| Revealed password               | The password cell only                  | Until hidden or the row stops being rendered                                                                                                          |

A variable is identified by its exact name (a second one of the same name gets a suffix that no key shows), a group by the T2 symbol of its path and separator. A variable and a group of the same path are two rows. No index or label is a key.

Configuration has no sort control and no row selection. Rows keep the order of the Table (by name), within each group. A password is never a sort key.

## Lifecycle of an editor

- Only rows near the viewport mount one. At most two and a half viewports of rows are rendered.
- A focused editor about to be removed (scroll, collapse, filter, separator, view) loses the focus to the grid first. Its field then hands over what was typed, and the draft is stored before the row goes. The change handlers of the row are synchronous for this: with the usual ones, text typed less than 300 ms before the row went was lost.
- When its row was filtered out or collapsed, the focus goes to the nearest group still shown, otherwise to the grid. It never moves to a neighbour. Enter returns to the editor of the same variable.
- Rendering a row is no edit. Before, a row emitted its own value on mounting, a fresh copy for a list, which recomputed the whole configuration for each row scrolled in.
- Text being composed with an input method holds its row, wherever the rows scroll, and holds back changes of the rows and of the view until it ends. `compositionend` alone is not relied on: Chrome was seen to drop a composition without one, so a plain input or losing the focus also ends it.

## Blank areas while scrolling

**Cause.** Quasar's virtual scroll moves its window from a trailing `debounce` of 35 ms with no longest wait. Scroll events arrive every 17 ms, so each one postpones it and the window does not move until scrolling stops. More overscan only delays the blank.

**Resolution.** Tower's own window, about 200 lines and no dependency:

1. The window moves inside each scroll event, which the browser delivers before it paints the frame.
2. It renders 0.75 viewports ahead and 0.25 behind; none on a jump of more than a viewport, where every row is replaced anyway. The rest follows 120 ms after.
3. The rendered block is `position: sticky`. If the browser scrolls before the page can answer, the nearest rows stay in view instead of empty space.

**Measure** ([treeScroll.js](../ui/test/e2e/treeScroll.js)). Two independent views of the same scroll:

- _Painted frames_: every frame the browser presents is captured. A gap is a run of pixel lines with nothing drawn; a gap of 72 px (two rows) fails, one of 90% of the viewport is a blank frame. Text rows alone leave up to 51 px.
- _Page_: after each frame, the part of the viewport covered by rows, the number of rows and editors, and whether the rows are _late_: held in view more than half a viewport from their place.

Reproduce from `ui`, after the build that `npm run test:ui` makes in the main directory:

```sh
MONGO_URL="mongodb://127.0.0.1:27017/?replicaSet=rs0" npm test -- configuration-tree-scroll
```

It covers wheel, fast wheel, touch swipes, changes of direction, dragging the scrollbar and held keys over 2,000 variables. A control test puts the 35 ms debounce back and must see late rows, then also removes the sticky block and must see blank frames. In that control the wheel gave 122 blank frames of 137, and the scrollbar 89 of 94. With the CPU slowed 6 times the grid showed no gap either, though single tasks took up to 660 ms.

## Performance

The production page and build, in headless Chrome 159 on Linux, 1,440 × 900, Node 26, AMD Ryzen 9 5900X, 94 GiB, nothing slowed down. One page at a time with nothing else running. The variables are synthetic, answered in place of the server's, so its time is not included. Each range covers four shapes of names, measured once each: almost flat, groups of eight, four large groups, ten levels. All mix every type, with passwords, lists and multi-line text (rows of different heights). Validation errors were tested, but not profiled.

Times run from the action to the frame after its result, so they come in steps of 17 ms and small ones are near the floor of 33 ms. The 300 ms a field waits before handing over what is typed are left out. _Table before_ is the code before this change (cb0244b), measured the same way; at 10,000 variables with one shape only, as it takes a minute each.

| Milliseconds                               | 100 variables | 1,000 variables | 5,000 variables | 10,000 variables |
| ------------------------------------------ | ------------: | --------------: | --------------: | ---------------: |
| Table before: first rows                   |       100–111 |       669–1,285 |   13,533–24,365 |           63,463 |
| Table: first rows                          |       101–112 |         122–158 |         283–325 |          455–618 |
| Tree: first rows                           |        19–109 |          48–112 |         103–163 |          203–386 |
| Table before: edit, until shown as unsaved |            33 |           25–33 |           56–77 |              177 |
| Table: edit, until shown as unsaved        |            33 |           33–34 |           70–83 |          126–161 |
| Tree: edit, until shown as unsaved         |         33–34 |           33–34 |           34–42 |           72–106 |
| Table before: filter                       |            50 |              50 |           54–83 |              116 |
| Table: filter                              |            50 |              50 |           50–63 |           99–106 |
| Tree: filter                               |         32–33 |           32–33 |           32–33 |            47–52 |
| Table before: clear the filter             |         33–35 |           36–45 |           80–96 |              193 |
| Table: clear the filter                    |         33–34 |           34–36 |           88–97 |          164–211 |
| Tree: clear the filter                     |         33–36 |           34–39 |           33–39 |            36–44 |
| Switch Table to Tree                       |            33 |           32–34 |           33–69 |            61–78 |
| Switch Tree to Table                       |         42–53 |           39–56 |          93–120 |          201–232 |
| Tree: expand a group                       |         33–35 |           25–58 |           33–63 |            33–50 |
| Tree: collapse a group                     |            33 |              33 |           30–33 |               33 |
| Tree: expand all                           |         50–58 |           50–56 |           33–53 |            50–67 |
| Tree: collapse all                         |            33 |              33 |              33 |               33 |
| Detect the separator                       |       0.4–0.6 |         1.3–5.2 |        3.1–12.7 |         5.1–23.2 |
| Build the hierarchy                        |       0.1–0.3 |         0.7–0.9 |         2.5–4.7 |          3.7–9.1 |

| Rendered at rest | 100 variables | 1,000 variables | 5,000 variables | 10,000 variables |
| ---------------- | ------------: | --------------: | --------------: | ---------------: |
| Table: elements  |       560–568 |     1,452–1,464 |     5,452–5,464 |    10,452–10,464 |
| Tree: elements   |     710–1,076 |       701–1,076 |       701–1,076 |        701–1,076 |
| Table: editors   |            14 |              14 |              14 |               14 |
| Tree: editors    |         10–23 |           10–23 |           10–23 |            10–23 |
| Tree: rows       |         19–25 |           16–25 |           16–25 |            16–25 |

| While scrolling the Tree                   | 100 variables | 1,000 variables | 5,000 variables | 10,000 variables |
| ------------------------------------------ | ------------: | --------------: | --------------: | ---------------: |
| Wheel: longest gap, px                     |         50–51 |           23–51 |           21–51 |            21–51 |
| Wheel: blank frames                        |             0 |               0 |               0 |                0 |
| Wheel: late frames in a row                |             0 |               0 |               0 |                0 |
| Wheel: most a row was off, px              |             0 |               0 |               0 |                0 |
| Wheel: most rows                           |         28–36 |           29–36 |           28–36 |            22–36 |
| Wheel: most editors                        |         23–35 |           22–36 |           23–36 |            22–36 |
| Wheel: tasks over 50 ms                    |             0 |               0 |               0 |                0 |
| Wheel: longest task, ms                    |             0 |               0 |               0 |                0 |
| Wheel: frame interval, 95th percentile, ms |            17 |              17 |              17 |               17 |
| Scrollbar: longest gap, px                 |         50–51 |           50–51 |           50–51 |            50–51 |
| Scrollbar: blank frames                    |             0 |               0 |               0 |                0 |
| Scrollbar: late frames in a row            |             0 |               0 |               0 |                0 |
| Scrollbar: most a row was off, px          |             0 |          74–119 |          57–151 |           43–201 |
| Scrollbar: most rows                       |         28–36 |           26–36 |           26–29 |            26–29 |
| Scrollbar: most editors                    |         22–34 |           20–36 |           20–29 |            20–29 |
| Scrollbar: tasks over 50 ms                |             0 |             0–2 |             0–3 |              0–2 |
| Scrollbar: longest task, ms                |             0 |            0–52 |            0–74 |             0–61 |

The first rows of the Table came sooner because its lookups by name went through the whole list for each variable; they now use a map. That is a fix to shared code, not an effect of the tree. Filtering, editing and clearing changed little in the Table, and the differences are within the noise of single runs.

The Table renders a place for each variable, the Tree a constant number of rows. The T5 figures come from a separate prototype that mounts every editor, and must not be compared with these.

Reproduce with `TOWER_TREE_PROFILE=1 npm test -- configuration-tree-profile`; `TOWER_TREE_SIZES` and `TOWER_TREE_SHAPES` choose fewer datasets. It takes about a minute for each size.

## Passwords and permissions

- The tree receives identities and names, never values. Filtering uses the T4.1 filter, unchanged. Scrolling, grouping, filtering and switching send no reveal request (tested by counting them).
- A password rendered again starts masked, also a replacement typed and shown before. An answer that arrives after its row is gone is dropped, success or failure.
- A revealed row up to 0.75 viewports out of view can still be rendered, and keeps its reveal until it is removed. This is the open question of T5, decided so: hiding it sooner would mask a value when the page moves by a few lines.
- The tests look for saved and drafted synthetic secrets in the markup of the grid. Groups, counts and separators come only from the variables the server sent to this user.

## Accessibility

`treegrid` with `row`, `rowheader`, `gridcell` and `columnheader`; level, position, set size, expanded state, and row counts that include rows not rendered. One tab stop. Arrows, Home, End, Page Up and Page Down move by row; Right and Left open, close and go to the parent; Enter or F2 edits, Escape returns to the row. Focus is always visible. A group is named by its whole path and its count.

Checked automatically: roles, names, levels, positions, cell counts, keyboard and focus. The project has no accessibility scanner such as axe, and none was added.

### Not verified

No screen reader, no operating system input method and no physical touch device was used. Composition was simulated through Chrome's debugging protocol, which reproduces the events but not a candidate window, nor other browsers. Touch was simulated the same way. To do by hand:

- [ ] NVDA with Firefox and Chrome, VoiceOver with Safari: a group is read with its path, count, level and state; expanding is announced.
- [ ] Moving past the rendered rows keeps reading the right row and position.
- [ ] Entering and leaving a value switches between browse and focus mode; errors are read.
- [ ] After collapsing or filtering with the focus inside, the new place is read.
- [ ] A Japanese or Chinese input method: compose, scroll away, choose a candidate, switch the view.
- [ ] A phone: fling scrolling, the on-screen keyboard over a value, reading a revealed password.

## Known limitations

- On a small screen the tree scrolls in a frame of three quarters of the window, inside the page.
- The browser's own search (Ctrl+F) finds only rendered rows. The filter finds all of them.
- A row just rendered can be off by up to about 200 px during a drag of the scrollbar through thousands of rows, until its height is measured in the next frame.
- Each edit still works out the whole configuration again, in both views (see the edit times above).
- With a long count, or in the Tree with its separator menu, the toolbar takes one more line below about 830 px.
- Constants had only their table here. They got the same tree in [T7](constants-treegrid-4.1-t7.md), which also moved the glue between the rows and the tree from `configurationPanel.vue` to `useVariableViews.ts`, and gave each of the two pages its own Table or Tree.
