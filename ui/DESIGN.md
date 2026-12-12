# Tower design system

Tower's interface is calm and dense: warm neutral surfaces, one cobalt accent,
monochrome primary buttons and monospaced technical values. This file explains
where the system lives and how to use it.

## Where it lives

| File                            | What it holds                                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `src/css/tokens.css`            | **All** colors, sizes, radii and durations, as `--tower-*` CSS variables, for both themes. Change values here only. |
| `src/css/tailwind.css`          | Tailwind 4 setup and the semantic color names (`tw:bg-workspace`, `tw:text-muted`, ...) mapped to the tokens.       |
| `src/css/app.scss`              | How Quasar components look with the tokens, plus the shared `tower-*` classes.                                      |
| `src/css/quasar.variables.scss` | Fallback brand colors for Quasar's Sass; the real values come from the `--q-*` variables set in `tokens.css`.       |

Themes are switched by Quasar (`body.body--light` / `body.body--dark`). Dark is
the default; the user's choice is kept in local storage.

## Tailwind

Tailwind 4 with the `tw` prefix written as a variant: `tw:flex`,
`tw:lg:w-60`, `tw:hover:bg-hover`. Utilities are loaded without a cascade layer
so they win over Quasar's styles. Use the semantic colors, not Tailwind's
palette:

| Class part                                          | Use                                     |
| --------------------------------------------------- | --------------------------------------- |
| `app`, `workspace`, `sidebar`, `subtle`, `elevated` | surfaces                                |
| `hover`, `selected`, `nav-active`                   | states of rows and items                |
| `ink`, `secondary`, `muted`                         | text, from strongest to weakest         |
| `line`, `line-strong`                               | borders                                 |
| `accent`                                            | links, selection, focus, modified marks |
| `action`, `action-ink`                              | primary button background and text      |
| `positive`, `warning`, `negative`, `negative-soft`  | status                                  |

Class names built at run time (`tw-grid-cols-${n}`) cannot be seen by Tailwind;
`app.scss` defines `.tw-grid-cols-1` ... `.tw-grid-cols-24` for them.

## Type

- Interface: **Inter** (variable). Technical content (names, values,
  versions, URLs, JSON): **IBM Plex Mono**, via `.tower-mono` or
  `.tower-mono-input`.
- Scale: page title 26 px, dialog title 20 px, section heading 16 px, body
  14 px, controls 13 px, labels 12 px, overline 11 px.
- One `<h1>` per page. Field labels sit above their controls.

## Layout and sizes

- 4 px spacing grid. Controls are 32 px high (40 px for the large buttons on
  pre-login pages); table rows 36 px; navigation items 34 px.
- Radii: 3 px labels, 6 px buttons and inputs, 8 px menus, 10 px the save bar,
  12 px dialogs.
- Sidebar: 240 px wide from 1024 px up; icons only (with tooltips) below.

## Components

- **Buttons.** Primary: `class="tw:bg-action"` on a flat `q-btn`, at most one
  per area. Secondary: `class="tower-btn-secondary"` (outlined). Icon-only
  buttons need an `aria-label`. In a dialog the last action is styled as the
  primary one; a `color="negative"` last action becomes a destructive button.
- **Tables of variables.** `.tower-table-header` for the header row,
  `.tower-row` for rows. Inputs inside rows look like text until hovered or
  focused. Modified rows get `.tower-modified` (a cobalt dot, with a hidden
  "Modified" text for screen readers); errors `.tower-row--error`.
- **Types** are shown as plain text ("Number", "Password"), not icons.
- **Diffs.** `.tower-diff-removed` and `.tower-diff-added`.
- **Save bar.** `savePanel.vue` floats at the bottom of the page only while
  there are unsaved changes, errors or a save in progress.
- **Tabs.** `.tower-tabs` (underlined, first level) and `.tower-subtabs`
  (filled pill, second level).
- **Settings panels.** `.tower-panel` with a `.tower-panel__title` heading:
  sections separated by a line, not cards.
- **List and details.** A page editing a list of items (the values of a
  base) shows the list on the left, with a search field and a "New …"
  button, and the chosen item on the right, with its name as a heading and
  rarely used or destructive actions in a "⋯" menu. Switching items with
  unsaved changes asks first.
- **Creating** happens in a small dialog that checks the name as it is typed,
  accepts Enter, and saves at once.
- **Surfaces**: the page canvas is `--tower-surface-app` (warm neutral).
  Functional containers are `--tower-surface-workspace` with a 1 px
  `--tower-border`, an 8 px radius, no shadow, about 16 px of padding and 16 px
  between them. Containers group functions; they are not decoration, and
  single controls or table rows get none.
- **Pages showing data for a combination of bases** have three zones: a
  context container (`base-toolbar` with `context`: pickers on two lines,
  the base name small above the value, all 15rem wide whatever is chosen, `›` before each one after the first, wrapping together
  with its picker; long names end with an ellipsis; below them a footer on
  `--tower-surface-subtle`, separated by a border, always holding the latest
  version: number at 13 px medium, date and author at 12 px secondary, with
  thin separators), a data
  container (`.tower-data-card`: toolbar, a separator, column headings, rows)
  and the floating save bar.
- **Toolbar of a data container**: finding (filter) and creating (the primary
  "Add variable", `tw:bg-action`) on the left; actions on everything shown
  (History, Promotion candidates, ⋯) together on the right, wrapping as one.
- **Variable rows**: name (flexible, at most 26rem or 30%), type (9rem), value
  (the rest), actions (fixed 4.25rem). Pointing at a row tints it and shows the
  outline of the fields that can be edited; values that cannot are muted. Row
  buttons have 16 px icons and 32 px targets; delete turns red on hover.
- **Page description** under the title says what is shown: the effective
  configuration, or the constant variables of a level and value.
- **Provenance labels** name the base: "Forced constant · Country: spain".
- **Constant variable settings** (Forced, Add if missing) are switches in
  labelled columns, explained once in the column heading with an info button
  (`components/basic/infoTip.vue`) whose tooltip also opens on keyboard focus
  and states the real inheritance rule.
- **Column headings** sit on a subtle band (`--tower-surface-subtle`, 600
  weight), apart from the toolbar and the editable rows.
- **Row actions sit next to what they act on**: the password reveal next to
  the masked value (password fields are at most 16rem), the lock next to a
  read-only value; delete stays in the actions column.
- **Read-only values** read as values, not disabled editors: plain text, a type
  without a dropdown arrow, and for forced constants a lock explaining where
  they are set.
- **Variable count** next to the filter: "44 variables", or "5 of 44
  variables" while filtering.
- **Long tables** scroll inside their container; the context, toolbar, count
  and column headings stay in place.
- **The configuration being edited** is the deepest chosen picker
  (`.tower-picker--current`), and the footer flashes briefly when the
  combination changes (not with reduced motion).
- **Empty, no results and error states** use `components/basic/emptyState.vue`:
  what happened, and a button for what to do next. A configuration that failed
  to load shows "Try again" and nothing that could save over it.
- **Sizes** checked in the browser: title 26 px, navigation and pickers 14 px,
  tables 13 px, metadata 12 px, controls 32 px high, rows at least 36 px.
- **Navigation groups** remember being opened or closed (local storage); their
  pages sit on a guide line.
- **History** of versioned data opens in a side panel
  (`components/configuration/historyPanel.vue`) on an inspector surface: a
  48 px header, the versions (newest first, at most 40% of the height,
  scrolling on their own), a comparison of the chosen version with the current
  values (summary counts, "Only differences", − old and + new lines, and
  states for select, loading, no differences and unavailable) and a footer
  with the actions, always in view. 400 px wide by default, resizable from
  320 px to 60% by dragging its edge or with the arrow keys. The comparison names its sides ("Historical Version #1 →
  Current Version #2", or "Current values" when the table has unsaved
  changes); counts are muted when zero; each change has labelled "Previous"
  and "Current" lines, and selecting it scrolls the table to the variable and
  highlights it. Restore is a secondary button that opens a confirmation
  (the only filled button), which says saving creates a new version. Passwords are
  compared without ever being shown. The table always compares with the latest
  saved version.
- **Rules** read as sentences (`.tower-rule`, `.tower-rule__line`): fixed
  words in secondary text on the left, choices and fields after them.
- **Pre-login pages** use `components/basic/authPanel.vue`.
- **Icons.** Material Symbols Outlined at weight 300. Base icons are stored
  in the database as `sym_o_*` names, so the icon set must stay.

## Motion

100 ms hover, 120 ms buttons, 160 ms expand, 180 ms panels, 200 ms save bar.
Ripple is off. Everything is disabled under `prefers-reduced-motion`.

## Accessibility (WCAG 2.2 AA)

- Text colors meet 4.5:1 on every surface in both themes; control borders
  3:1. Check new colors against all four surfaces.
- Visible focus ring (2 px accent outline) on every interactive element.
- Zoom is allowed (`index.html` has no `maximum-scale`).
- Toggle buttons use `aria-pressed`; expanding navigation uses
  `aria-expanded`; the current page link has `aria-current="page"`.

## Deviations from the specification

- Light muted text is `#696d67` instead of `#71756f`, and light warning
  `#8f601a`, to reach 4.5:1 on the sidebar.
- No inspector panel: Tower has no data to show in it.
- Material Symbols are kept instead of a new icon set (see Icons).
- The orange logo is kept.
- The save bar is hidden when there is nothing to save, instead of showing a
  disabled state.
- Quasar remains the component library; its components are restyled, not
  replaced.

## Browsers

Tailwind 4 needs Chrome or Edge 111, Firefox 128 or Safari 16.4.

## Validation

- Rules of the chosen models are checked in the browser (`checkForErrors` in
  `configurationPanel.vue`). Every failing rule is reported, one message per
  line; a rule about the type is prefixed "Type:". Messages are plain text.
- **Invalid row**: `--tower-invalid-row` background, a 2px
  `--tower-error-border` leading edge, a red field border, the message at
  12 px under the field, wrapping and making the row taller. Focus keeps its
  own ring around an invalid field. The modified dot stays.
- **When**: as the value is typed, after the field's 300 ms debounce; the
  field does not need to be left.
- **Summary** under the toolbar, inside the table area (`role="region"`,
  "Validation errors"), one compact line: "1 validation error · Fix before
  saving." with "Go to error", or "n of N" with previous/next. With several
  errors a second line names the selected error and offers "Show only invalid
  variables". Moving to an error clears a filter that hides it, scrolls to it
  and focuses its field. It disappears, and its filter turns off, when every
  error is fixed.
- **Save bar** has three states with the same geometry, so Save never moves:
  "N unsaved changes" with an amber dot; an error icon with "N validation
  errors" in red and Save disabled; a spinner with "Saving changes…" while the
  table stays visible and locked (`inert`).
- **Messages** are 13 px with 20 px lines. The modified dot sits in the gap
  before the field, never over the text or cursor.
- Tokens: `--tower-error-border`, `--tower-invalid-row`,
  `--tower-error-summary`, in both themes.
- **Other editors** (Bases, Endpoints and templates, Kubernetes, SCP) use the
  same pattern through `components/basic/validationSummary.vue`: the page
  lists every problem (not only the first), the summary sits above the form
  ("Rule 1 needs all of its fields filled in." or "3 problems" with the list),
  and Go to error / previous / next first reveal every field's error (the
  page's `reveal` handler validates its `q-form`, or switches tab) and then
  focus the invalid fields in turn. The save bar (`savePanel.vue`) shows the
  reason in red and "Cannot be saved yet" when nothing is changed.
- Every field's message is 12 px, wraps, and pushes the next field down
  instead of overlapping it.

## Archive and Time archive

Same layout as the configuration page: title and description, the selector
container (`<base-toolbar context>`) whose footer says how full the comparison
is ("1 of 4 · Ready to add", or what to do first) and holds "Add to
comparison", then a `tower-data-card` with the filter as its header and the
comparison table (`.tower-data-card__scroll`), or an empty state.
