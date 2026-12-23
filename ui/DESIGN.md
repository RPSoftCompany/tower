# Tower design system

Tower's design system is **Architectural Monochrome**: calm, dense, warm
neutral surfaces, graphite and off-white interaction, monospaced technical
values. Color is for meaning, not decoration: green for success, amber for
warnings and unsaved changes, red for errors. Everything else, including
selection, focus, links, switches and progress, is neutral. This file explains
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

## Color

Each interaction token has one purpose. Some have the same value today; they
stay separate so one can change without the others. There is no general
accent token, and no accent color picker.

| Token                                          | Purpose                                                          | Light                | Dark                 |
| ---------------------------------------------- | ---------------------------------------------------------------- | -------------------- | -------------------- |
| `--tower-text`                                 | primary text                                                     | `#242624`            | `#f2f1ed`            |
| `--tower-text-secondary`                       | secondary text, read methods                                     | `#62655f`            | `#a9aba4`            |
| `--tower-text-muted`                           | hints, placeholders                                              | `#646761`            | `#a3a59e`            |
| `--tower-surface-selected`                     | selected rows and items (never alone, see below)                 | `#e5e5e1`            | `#363835`            |
| `--tower-selection`                            | the 2 px edge of a selected row, current path segment, drop line | `#343734`            | `#dadbd6`            |
| `--tower-focus`                                | keyboard focus ring                                              | `#242624`            | `#f2f1ed`            |
| `--tower-control-on`                           | switch track, checkbox and radio when on                         | `#343734`            | `#dadbd6`            |
| `--tower-control-thumb`                        | switch thumb, checkbox tick                                      | `#ffffff`            | `#202220`            |
| `--tower-switch-off`                           | switch track when off                                            | `#7d807a`            | `#858882`            |
| `--tower-border-control`                       | edges of inputs, checkboxes and radios                           | `#7d807a`            | `#858882`            |
| `--tower-border`, `-strong`                    | separators and containers (decorative)                           | `#e6e5e1`, `#dadbd6` | `#353735`, `#41433f` |
| `--tower-link`                                 | links (always underlined as well)                                | `#242624`            | `#f2f1ed`            |
| `--tower-progress`                             | running, sending and pending states, progress bars               | `#343734`            | `#dadbd6`            |
| `--tower-modified`                             | modified variables and unsaved changes                           | `#855816`            | `#ddb672`            |
| `--tower-success`                              | something that succeeded                                         | `#2f6e4c`            | `#84c69f`            |
| `--tower-warning`                              | warnings                                                         | `#855816`            | `#ddb672`            |
| `--tower-error`                                | errors, failed outcomes, destructive actions                     | `#aa3b3b`            | `#f0a0a0`            |
| `--tower-info`                                 | ordinary information (neutral)                                   | `#62655f`            | `#a9aba4`            |
| `--tower-syntax-key`, `--tower-syntax-literal` | JSON keys; numbers and literals                                  | `#255e73`, `#7a3e87` | `#8cc4d6`, `#d7a8e2` |

Intentional chromatic exceptions: the semantic colors above (with their
`-soft` backgrounds), the save bar's warning and error colors, syntax
highlighting in technical content (JSON in the audit log; Ace editors for
JSON, YAML and Liquid use their own theme) and the Tower logo. Audit HTTP
methods are neutral text: methods that write are in the primary text, reads
in the secondary text, and only the recorded outcome has a semantic color.

Rules:

- A selected item has the selected surface **and** the 2 px selection edge
  (plus `aria-selected`, `aria-current` or `aria-pressed`), never the
  background alone. Selection is never red or green, also for PROD.
- Focus is a 2 px outline in `--tower-focus` with a 2 px offset, so the
  surface shows between the ring and the control: it is independent from the
  selection edge and stays visible on selected rows, primary and secondary
  buttons, inputs and status surfaces. Inside the graphite save bar the ring
  uses the bar's text color. Containers that scroll or clip (the
  `$tower-clipping` list in `app.scss`) would cut off a ring outside their
  content, so inside them, and on list items, the ring is drawn inside the
  edge: 2 px in, or 4 px in on buttons so it stays apart from their border,
  in the button's text color on a primary button. Add a new scrolling
  container to that list. Options moved to with the arrow keys
  (`role="option"`, `tabindex="-1"`) keep their ring; only elements the page
  focuses itself, such as headings, have none.
- An enabled switch is graphite (off-white in dark), not green. A disabled
  control is drawn at 45 % opacity with an unchanged shape, so disabled stays
  distinct from off.
- Modified is amber, with a word or a structural mark as well: the dot before
  a modified value (with a hidden "Modified"), "N unsaved changes", the amber
  edge of a changed permission or hook, "new" on an added group. Added,
  modified and removed keep their own words and marks (`.tower-diff-added`,
  `.tower-diff-removed`, "added / modified / removed" counts), not only color.

## Tailwind

Tailwind 4 with the `tw` prefix written as a variant: `tw:flex`,
`tw:lg:w-60`, `tw:hover:bg-hover`. Utilities are loaded without a cascade layer
so they win over Quasar's styles. Use the semantic colors, not Tailwind's
palette:

| Class part                                                         | Use                                |
| ------------------------------------------------------------------ | ---------------------------------- |
| `app`, `workspace`, `sidebar`, `subtle`, `elevated`                | surfaces                           |
| `hover`, `selected`, `nav-active`                                  | states of rows and items           |
| `ink`, `secondary`, `muted`                                        | text, from strongest to weakest    |
| `line`, `line-strong`                                              | borders                            |
| `selection`, `focus`, `link`, `modified`                           | interaction marks, by purpose      |
| `action`, `action-ink`                                             | primary button background and text |
| `positive`, `warning`, `warning-soft`, `negative`, `negative-soft` | status                             |

Class names built at run time (`tw-grid-cols-${n}`) cannot be seen by Tailwind;
`app.scss` defines `.tw-grid-cols-1` ... `.tw-grid-cols-24` for them.

## Type

- Interface: **Inter** (variable). Technical content (names, values,
  versions, URLs, JSON): **IBM Plex Mono**, via `.tower-mono` or
  `.tower-mono-input`.
- Scale: page title 26 px, dialog title 20 px, section heading 16 px, body
  14 px, controls 13 px, labels 12 px, overline 11 px.
- One `<h1>` per page. Field labels sit above their controls (see Forms).

## Layout and sizes

- 4 px spacing grid. Controls are 32 px high (40 px for the large buttons on
  pre-login pages); table rows 36 px; navigation items 34 px.
- Radii: 3 px labels, 6 px buttons and inputs, 8 px menus, 10 px the save bar,
  12 px dialogs.
- Sidebar: 240 px wide from 1280 px up; icons only (with tooltips) below.

## Components

- **Buttons.** Primary: `class="tw:bg-action"` on a flat `q-btn`, at most one
  per area. Secondary: `class="tower-btn-secondary"` (outlined). Icon-only
  buttons need an `aria-label`. In a dialog the last action is styled as the
  primary one; a `color="negative"` last action becomes a destructive button.
- **Tables of variables.** `.tower-table-header` for the header row,
  `.tower-row` for rows. Inputs inside rows look like text until hovered or
  focused. Modified rows get `.tower-modified` (an amber dot, with a hidden
  "Modified" text for screen readers); errors `.tower-row--error`.
- **Tree of variables.** `treegrid/variableTreegrid.vue` shows the same rows
  as the table, grouped by their names, on Configuration and Constants; Table
  and Tree are a `segmentedControl` in the toolbar, remembered for each of the
  two. A page keeps its variables, its columns and its row in the slots, and
  gets the rest from `treegrid/useVariableViews.ts`. A group is one 36 px line: a chevron, its
  last segment, a count and its actions button. The name of
  a row is its last segment after a muted separator, indented 12 px a level up
  to 6 levels; the whole name is its tooltip and accessible name, and on a
  phone a second line. Only the rows near the viewport are rendered: never
  give this list to `q-virtual-scroll`, which stays blank while it scrolls
  (docs/configuration-treegrid-4.1-t6.md). `stacked` says where the parts of a
  row go below each other, as in the CSS of its table: 34rem, and 50rem for
  the two more columns of Constants. Its classes are
  `.tower-treegrid*`; `.tower-tree` styles Quasar's tree.
- **Adding a variable.** `configuration/newVariableDialog.vue` for
  configurations and constants; fields of one page go in its slot. Guided
  builds the name from a parent group, new nested groups and the last part;
  Full name takes it whole and shows its place in the tree. What the dialog
  shows as the full name is what is added: nothing is trimmed or corrected.
  The menu of a group opens it with that group. A variable the
  filter hides is announced, and the filter stays
  (docs/variable-creation-4.1-t8.md).
- **Actions of a variable or group.** One small ⋮ button at the end of the
  row, always visible (`variableActions/actionsButton.vue`). It opens the one
  menu of the page, which acts on the row it was opened from and closes when
  that row goes away. Offer only what can be done now; Remove comes last, after
  a separator. Quick ways back (Undo changes, Keep it) stay in the row too.
  Details is read-only and never has the value of a password
  (docs/variable-actions-4.1-t9.md).
- **Types** are shown as plain text ("Number", "Password"), not icons.
- **Diffs.** `.tower-diff-removed` and `.tower-diff-added`.
- **Save bar.** `savePanel.vue` floats at the bottom of the page only while
  there are unsaved changes, errors or a save in progress. Over the
  configuration's variables it keeps no line of its own: the list uses the
  whole card and ends at its last variable; while the bar is shown, the list
  ends with room to scroll its last variable, or the focus, above the bar.
  When the page scrolls as a whole, the card grows with the list and the
  bar keeps its line after it, as before.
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
  context container (the configuration path, see Configuration path), with
  below it a footer on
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
  buttons have 16 px icons and 32 px targets; Remove is in the ⋮ menu.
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
- **The configuration being edited** is the last segment of the path
  (`.tower-path-segment--current`: selection border, value in 600 weight,
  `aria-current`), and the footer flashes briefly when the combination
  changes (not with reduced motion).
- **Empty, no results and error states** use `components/basic/emptyState.vue`:
  what happened, and a button for what to do next. A configuration that failed
  to load shows "Try again" and nothing that could save over it.
- **Sizes** checked in the browser: title 26 px, navigation and pickers 14 px,
  tables 13 px, metadata 12 px, controls 32 px high, rows at least 36 px.
- **Navigation groups** remember being opened or closed (local storage); their
  pages sit on a guide line.
- **History** of versioned data opens in a side panel
  (`components/configuration/historyPanel.vue`) on an inspector surface: a
  48 px header, the versions (newest first, at most 30% of the height,
  scrolling on their own; the list is virtualized and keeps the full history
  keyboard-reachable with Home, End and arrow keys), a comparison of the chosen version with the current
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
  saved version. The comparison's heading is compact, so that the changes
  have the room: "Comparison" with "Only differences" beside it, the two
  sides on one line, then the count of differences with the added, modified
  and removed counts after it, wrapping as words, never inside one. At 900
  px of height its scroll area shows about 250 px (198 px before), the
  first change in view without scrolling.
- **Rules** read as sentences (`.tower-rule`, `.tower-rule__line`): fixed
  words in secondary text on the left, choices and fields after them.
- **Pre-login pages** use `components/basic/authPanel.vue` (see Sign in).
- **Icons.** Material Symbols Outlined at weight 300. Base icons are stored
  in the database as `sym_o_*` names, so the icon set must stay.

## Motion

100 ms hover, 120 ms buttons, 160 ms expand, 180 ms panels, 200 ms save bar.
Ripple is off. Everything is disabled under `prefers-reduced-motion`.

## Accessibility (WCAG 2.2 AA)

- Text colors, including the semantic ones, meet 4.5:1 on every surface in
  both themes, the selected and pressed surfaces included; control borders,
  the switch track, the selection edge and the focus ring meet 3:1. Check
  new colors against all surfaces. Decorative separators are not raised to
  3:1.
- Visible focus ring (2 px `--tower-focus` outline) on every interactive
  element.
- Zoom is allowed (`index.html` has no `maximum-scale`).
- Toggle buttons use `aria-pressed`; expanding navigation uses
  `aria-expanded`; the current page link has `aria-current="page"`.

## Forms

Visually minimal, structurally explicit, accessible by design.

- **Labels**: every field has a persistent, visible label above it (Quasar's
  `label`, which Tower's CSS places above the box: no floating, no animation,
  never inside the border). The accessible name contains the visible label
  (WCAG 2.5.3).
- **No placeholders.** ESLint rejects `placeholder` and `:placeholder` in
  `.vue` files (`vue/no-restricted-static-attribute`,
  `vue/no-restricted-v-bind`). There are no exceptions today; a new one is
  disabled on its line with the reason.
- **Help text** (`components/basic/fieldHelp.vue`) goes under the field,
  stays visible while the field has a value or an error, and is linked with
  `aria-describedby` from its default slot's `describedBy`. Examples are
  marked "Example:" and set in `<code>`. Quasar's `hint` is not used: it is
  hidden by an error and not linked to the field. Quasar links the error
  message itself (`aria-invalid`, `aria-describedby`, `role="alert"`).
  `field-help` wraps the field and its help in a column, and that column is
  what the row or grid places: layout classes (`tw:flex-1`, a page's width
  class) go on `<field-help>`, not on the field, which only fills the
  column's width. The field has `hide-bottom-space`, so no empty space for an
  error separates it from its help; an error appears between them.
- **Required fields** carry `aria-required="true"` on the control (attributes
  pass through `q-input`, `q-select`, `tower-select`, `secret-input` and
  `credential-field` to the input). The label then shows a muted "Required"
  drawn from that attribute in CSS, left out of the accessible name, so the
  two cannot disagree. Optional fields among required ones say "(optional)" in
  the label. The sign-in form is the exception: both fields are required,
  so it has `aria-required` without the marker after each label.
- **Search and filter fields** use `components/basic/searchField.vue`: a
  `<label for>` above the field, or before it with `inline` in a toolbar,
  where the field moves under its label when there is no room. The search
  icon is decoration (`aria-hidden`). The input is also given its label as
  `aria-label`, because Quasar's own `<label>` around the input would add the
  clear button to the name.
- **Selections** keep their label when a value is chosen; "Any value" is a
  real value, shown as text, not a placeholder.
- **Matching conditions** of connection definitions (Kubernetes, SCP, Secrets
  Manager, Key Vault) are one select per base, labelled with the base, whose
  options are "Any value", "Empty value only", then the values of the base
  (`conditionOptions` in `configurationRules.ts`). The chosen state is the
  text of the field; there is no clear button, so no state is hidden behind
  an empty field. Summaries show a value in mono and "Empty value only" in
  italics, as a condition rather than a value. Any value is saved as `null`,
  Empty value only as a missing key; both are valid, never errors.
- **Tooltips** repeat what a label or the text says; never the only
  instruction.
- **Exceptions, justified**:
  - Dense editors in rows (configuration and constant values, hook headers)
    have no label per field: the row shows the variable or header name, the
    table has visible column headings, and each input is named with both, such
    as "Value of app.port" or "Value of header Authorization".
  - Rule rows read as a sentence ("Variables whose [name] [is] [ ] must have
    a …"); the words before each control are its visible label and each
    control has an accessible name built from them. One example sentence
    under the rule, linked to its three inputs, follows the current choices.
  - The Time archive date and time pickers are calendars, not fields: each is
    a `role="group"` named by the visible "Date" or "Time" above it.
- Tests: `test/e2e/form-labels.spec.js` visits every page and fails on a
  placeholder, a field without a name or a description pointing to nothing,
  and checks the required marker, help text and search labels.

## Sign in

`pages/LoginPage.vue` in `components/basic/authPanel.vue`. Every page without
the application around it uses the same frame: Change password, the return
from single sign-on ("Signing in…"), Connecting to Tower / Cannot connect /
Tower is not configured, Page not found, and You cannot see this page / You
have no access yet (moved into `LoginLayout`, so they have the identity and
Appearance too). Their one action is a full-width button in the container.

- **Layout**: one column, at most 408 px wide, centered by margins (so a short
  window scrolls instead of clipping): the logo (42 px) with "Tower" and
  "Configuration server", a container (`--tower-surface-workspace`, 1 px
  border, 10 px radius, 28 px by 24 px padding) with the heading "Sign in"
  (22 px) and "Sign in to your Tower account.", then Appearance. No sidebar.
- **Fields**: Username and Password with labels above, 40 px high,
  `autocomplete="username"` and `current-password`, `name` set, so password
  managers fill them; nothing is trimmed. Empty fields are said at the field
  when signing in ("Enter your username"), and focused.
- **Show password** (`components/basic/passwordField.vue`, also on Change
  password): an icon button in the field (`sym_o_visibility` /
  `sym_o_visibility_off`) named "Show password" or "Hide password". It is not
  a submit button and keeps the focus in the field when clicked.
- **Sign in**: the full-width primary button, 40 px. While waiting it reads
  "Signing in…" with a spinner, the same size, and a second submit is
  ignored. Enabled registrations follow the "or" divider as equal secondary
  buttons. Show "Sign in with" and the configured name as text, with a
  provider-type icon. Key each button by registration ID. Local sign-in cannot be
  turned off, so there is no SSO-only layout.
- **Messages** sit at the top of the container until the next attempt: errors
  as `role="alert"` (border and soft background of the error color, an icon,
  a title and a sentence), information as `role="status"`. Sign-in failed
  (401, and 400 for what cannot be a password: never which part was wrong,
  nor that an account is blocked), Too many sign-in attempts (429; Tower
  gives no retry time, so none is shown), Tower cannot be reached (no
  answer), Tower is unavailable (5xx), Single sign-on failed or Sign-in was
  cancelled (`?ssoError=`), Your session has expired (`?reason=expired`).
  The server's text is never shown. After a failed sign-in the username
  stays, the password is cleared and focused.
- **Session expiry**: a request refused with 401 while signed in opens
  `/login?reason=expired`, once for requests refused together, and the page
  returns there after signing in. Pages opened without a session return
  too, with their query. Return paths are kept in memory only and must be
  paths of Tower (`internalPath` in `stores/navigation.ts`). Signing out
  clears it and says nothing.
- **Change password**: New password and Confirm new password
  (`autocomplete="new-password"`), checked when submitted ("Enter a new
  password", "The passwords do not match", at the field and focused), then
  "Changing password…". A refused password shows Tower's own text at the
  field; no connection or a server failure is a message in the container.
  Done, it opens the sign-in page with "Your password was changed".
- **Messages** of all these pages use `components/basic/authMessage.vue`
  (error, information, success).
- **Waiting** (single sign-on, connecting) is a spinner with a sentence, as
  `role="status"`.
- **Appearance**: Light, Dark and System (`segmentedControl`), the setting of
  the whole application (`components/basic/appearance.ts`, local storage
  `theme`); System follows the operating system as it changes.

## Base values

`pages/BasesPage.vue` (`/bases/<base>`): the list and details pattern (see
Components), with a page description under the title. The details show an
empty state to choose a value, one when the base has no values (with New
value), and an error with Try again when the values cannot be loaded, never
shown as a base without values. Switching values with unsaved changes uses
`unsavedSwitchDialog.vue`, which can also save; deleting a value, a rule or
a combination asks with a question as the title and a destructive button
named after the action ("Delete value").

## Find variable

`pages/FindVariablePage.vue`, with `components/findVariable/findResults.ts`
(contexts, tree, table rows, summary) and `passwordMask.vue`.

- **Criteria** in one container: Search in (Variable names, Variable values,
  Variable types, Password values), Matching mode (Contains, Exact match,
  Regular expression), the field, whose label follows the target ("Variable
  name", "Variable value", "Variable type" as a select of the types,
  "Password to find"), and the primary Search. Help text under the field
  says how it matches. Types and passwords are matched exactly: the mode
  shows Exact match, disabled. A search runs only on Search or Enter.
- **Password to find** is a masked field (`autocomplete="new-password"`,
  with a show button) whose value is sent in a request body, never kept: it
  is cleared when the search is sent, when the target changes and when the
  page is left, and is in no URL, history entry, store or storage. A failed
  password search is not retried; it asks to enter the password again.
- **Scope**: All accessible contexts (default) or Specific configuration
  hierarchy, which shows a configuration path (`configurationNavigator`)
  that opens nothing and records no recent path. It applies to the next
  search: configurations at the path and below it, and constant variables
  of its levels.
- **States** in the results container: the first state ("Find a variable
  across configurations"), searching, no matching variables, criteria
  refused (at the field, such as an invalid regular expression), failure
  ("Try again"), and passwords unavailable until the index is rebuilt. A
  failure is never shown as no results.
- **Summary** under the "Results" heading, live: "12 matching variables in
  5 configurations and 1 level of constant variables". Hierarchy or Table
  (`segmentedControl`) shows the same results without searching again.
- **Hierarchy**: Matching contexts (a `q-splitter`, 340 px, 260 to 520 px)
  as a `.tower-tree` whose nodes are identified by their whole path, never
  by a value alone; each shows its base icon, its value (Empty value in
  italics), the count defined at it and the count below it. The first level
  with matches is chosen and its branch opened. For 100 or more matching
  contexts, Quasar's virtual tree limits rendered rows, not result data; tree
  keyboard navigation scrolls through the full authorized set. Matching variables lists,
  for each context defined at the chosen level, its kind, full path and
  count, Open configuration or Open constants, and a table Name, Type,
  Value; a level with matches only below it says so.
- **Table**: Variable, Context, Type, Value and Open, sorted by any column
  (`aria-sort`), 50 rows a page. Passwords are not sorted by value: they
  come last.
- **Narrow** (the results under 40 rem): one panel at a time. The hierarchy
  has the whole width, its names wrapping, and scrolls with the page; a
  context chosen, by click or Enter, also the one chosen already, opens its
  variables full screen (Space expands or collapses it, as wide) (`findContextDetails.vue`, each a card)
  with Back to results, which closes to the same context, focus and scroll
  position. The table is cards, ordered by Sort by and a direction button,
  50 a page as before. The tree (`findContextTree.vue`), its virtual rows,
  the counts and the password mask are the same components as wide.
- **Variable names** in results are links of at least 24 px (WCAG 2.5.8).
- **Passwords** in results: a lock and `••••••••`, the same for every
  length, read as "Password, value hidden"; nothing to reveal or copy.
- **Opening a result** goes to `/configuration/<path>?variable=<name>`: the
  configuration page scrolls to the variable once it is shown, highlights
  it, removes the parameter, and says so when the variable is not there.

## Deviations from the specification

- Light muted text is `#696d67` instead of `#71756f`, and light warning
  `#8f601a`, to reach 4.5:1 on the sidebar.
- No inspector panel, except in the Audit log: elsewhere Tower has no data
  to show in it.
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

## Configuration delivery

- **Outcomes** read as a word with a dot (`.tower-outcome--<outcome>`), never
  colour alone: Waiting, Sending (progress), Delivered (success), Failed and
  Refused (error, also the word), Unknown (warning), Skipped (muted). Each has
  a tooltip saying what it means; Delivered says the destination may have
  changed since, Unknown that it may or may not have it.
- **After a save** the configuration page shows what saving started
  (`delivery-notice`, above the variables) until it is dismissed or another
  configuration is opened: "Version #n saved", a status line ("1 delivery in
  progress, 1 failed."), one line per delivery (integration, destination,
  outcome with its error), and a link to the deliveries of that save. The
  outcomes follow, every 1.5 s for at most 2 minutes, until none is waiting or
  sending. Something failed, unknown or refused turns it to the warning
  colour and icon.
- **Deliveries panel**: a toolbar button beside History, for a saved
  configuration, opens the destinations in the place of the History panel
  (one of the two at a time), on the same inspector surface. A summary line
  (version, number of destinations, "Deliver all again"), then one item per
  destination: integration and destination, the latest delivery (outcome,
  version, time, user) and its error, the latest success when the latest did
  not succeed ("Never delivered successfully" otherwise), and why a delivery
  now would not be sent when that is something else. "Deliver again" is an
  icon button on the row with its own label, shown to users who may modify
  the configuration, for destinations that can be sent to. Both ask first: the
  version is resolved again with today's constants and secrets, no version is
  created and earlier deliveries stay. Outcomes follow while one runs. The
  footer links to all deliveries of the configuration.
- **Deliveries page** (main navigation, below Configuration): a data card
  with filters (Outcome, Integration, Started by, Destination) and the count;
  a configuration or one save chosen by a link is a removable chip. The table
  (Time, Configuration linking to it, Version with the revision as its title,
  Destination with its integration, Outcome with the error, Started by with
  the user) shows 50 at a time, the newest first, with Newer and Older;
  under 50 rem each delivery is a card (see Narrow panels), its error whole.
  Outcomes follow while one runs.

## Save conflicts

A save names the version it is based on. If another version was saved
meanwhile, the backend refuses it and the configuration or constant
variables page keeps the draft and shows `conflict-notice` above the
variables, in the warning colour: "Version #n was saved while you were
editing", announced (`role="alert"`) as "Your changes, based on version #m,
were not saved. They are still here.", then what version #n changed,
variable by variable (Added, Removed, Changed with before → after; passwords
as a mask), what saving over it means, and two actions: "Save my changes as
version #n+1" (primary) and "Discard my changes and load version #n". The
notice stays until one is chosen or another configuration is opened; there is
no dismiss, since the draft would then fail again. If the newer version cannot
be read, the notice says so and keeps both actions. The previous check, which
reloaded the page and lost the draft, is gone.

## Configuration path

`components/navigator/`, shared by the configuration page (configurations
and constant variables), Archive and Time archive:

- `configurationPath.ts`: the path model. A selection is the values of the
  bases, by base name, and a depth; `segmentsOf` gives the path that applies
  (the first base's template leaves bases out), with what is wrong with each
  value; `kindOf` says whether it is a configuration, the constant variables
  of a level, or nothing. Empty value (`__NONE__`, `_` in URLs) is a value;
  ending the path is a shorter depth.
- `configurationNavigator.vue` (the path bar) and `baseValueMenu.vue` (a
  base's values); `hierarchyBrowser.vue` (Browse hierarchy);
  `pathFinder.vue`, `findPathButton.vue` and `stores/pathFinder.ts` (Find
  path); `pinPathButton.vue` and `stores/pathPreferences.ts` (pinned and
  recent paths); `comparisonNavigator.vue` (Archive and Time archive).
- The components show and edit a path; what it does is the page's: the
  configuration page opens paths (through the unsaved-changes dialog),
  Archive and Time archive select them (`openLabelOf`, `confirmationOf`, and
  a Find path target).

|                              | Configuration page                   | Archive, Time archive           |
| ---------------------------- | ------------------------------------ | ------------------------------- |
| Levels of constant variables | Opened                               | Steps of a selection, not added |
| A value of the path          | Opens its level                      | Nothing to open                 |
| Browse hierarchy             | Open configuration / Open constants  | Apply selection                 |
| Find path, pinned and recent | Configurations and constants, opened | Configurations only, selected   |
| Recent paths                 | Each path shown                      | Each configuration added        |

**Authorization**: the browser only shows; the backend decides. Value lists
come from `/configurationModels`, which leaves out models the user may not
view. `/configurations/paths`, `/pathPreferences` and the count behind "No
saved versions" apply the same model roles as every configuration query, so
a hidden path is never listed, nor said to exist. Opening a path does not
allow saving it: saving checks permissions as before.

**Storage**: pinned (50 at most) and recent (20) paths are kept on the
backend for each user (collection `pathPreference`): base names and values
only. They are checked again when read; paths hidden by permissions are kept,
and `POST /pathPreferences/cleanup` removes only those of deleted bases or
models.

**Compatibility**: URLs are unchanged, so links and bookmarks still work.
`base-toolbar` is removed. New endpoints: `GET /configurations/paths` and
`/pathPreferences` (see Swagger, `/explorer`).

- **The path is the values chosen, in base order**, only those: no empty
  pickers for the bases after it. Each segment shows the base's icon, its name
  (11 px, secondary) and the value (13 px monospace; Empty value in the sans
  font, secondary). Long values wrap instead of being cut, so they are read
  whole. A dashed "+ Base" button adds the next base ("Select Base" when
  nothing is chosen); it is not shown once every base that applies has a
  value.
- **Two actions per segment**: the value opens the path up to it ("Open
  constants at Country: spain"); its own chevron button ("Change Country
  value") opens the list of values. The last value is what is shown: it is
  not a button.
- **Changing one value keeps the others**, their Empty values and the depth,
  and opens the result in one step. A value whose restrictions no longer allow
  it stays, with a red border, an error icon and, under the path, the
  restriction ("Tenant: acme is only available with Environment: prod."); the
  path is not opened and nothing is shown for it, with "Back to <the open
  path>". A base that a template leaves out is hidden; its value comes back
  if the base applies again. Opening a level above, or a path chosen as a
  whole, drops such values.
- **Value list**: a listbox in a menu, Empty value first, then the values the
  restrictions allow. The chosen one has a check and the selected tint. The
  focus starts on it; arrows, Home and End move, Enter or Space choose,
  Escape closes and returns to the button. From 11 values a labelled "Filter
  <base> values" field comes first.
- **Separators** are drawn before each segment; the list is moved left by one
  separator inside a container that clips it, so a row never starts or ends
  with one, whatever wraps.
- **Unsaved changes**: a path change asks only when it opens another path,
  never when a list opens. The page and route changes share one dialog
  (`App.vue`, `unsavedSwitchDialog.vue`): Keep editing, Discard changes, and
  Save changes where the page can save (not with validation errors or when a
  comment is required). After a failed save nothing changes.
- **Find path** (`pathFinder.vue`, opened by the button next to the path's
  heading, which shows its shortcut, or with Ctrl+K, ⌘K on a Mac, anywhere but
  inside a code editor): a dialog at the top of the screen with a labelled
  field (a combobox) whose help text says how words match, All /
  Configurations / Constants, and a list of saved paths, each base name above
  its value, with what it is, its version and its number of variables. The
  field has the focus from the start, so typing right after the shortcut is
  kept. Arrows move, Enter opens; the result opens like any other path, asking
  first about unsaved changes. States: searching, could not search (Try
  again), nothing found ("No saved path matches"), and "Only the first 20 are
  shown" when more match.
- **Pinned and recent paths** (`stores/pathPreferences.ts`, kept per user by
  `/pathPreferences`): a star button before Browse hierarchy, only while a
  path is shown, named "Pin this path" or "Unpin this path", `aria-pressed`,
  filled and in the text colour when pinned (`pinPathButton.vue`). Each
  path shown is recorded as recent. Find path lists them, before anything is
  typed, in two labelled groups of the same list, Pinned then Recent (a
  pinned path is not repeated), following its All / Configurations /
  Constants choice. Only paths the user can open now are listed; the others
  are kept.
- **Browse hierarchy** (`hierarchyBrowser.vue`, the button next to Find
  path): Miller columns in a dialog, one per base of the path and one more for
  the next base ("Not in the path", on the subtle surface). Each column has
  its base heading and icon, Empty value first and the values its
  restrictions allow; the chosen one has a check, the selected tint and
  `aria-selected`, and a value no longer allowed is shown in red with an
  error icon. Columns are 14–22rem wide and scroll sideways when they do not
  fit; only a long list scrolls inside its column, and from 11 values a
  labelled filter comes first. Keyboard: arrows, Home and End in a column,
  Left and Right between columns, Enter or Space choose.
- The browser works on a draft of the path: values after a changed one are
  kept, nothing on the page changes until the selection is applied, and
  Cancel or Escape drops only the draft. "End path here" (named "End the path
  at <base>") removes the values after a base, which is not the same as
  Empty value. Under the columns: the selected path, what it is (a
  configuration, the constant variables of a value, or why it cannot be
  opened, with the restriction), Cancel, and the page's action: "Open
  configuration" or "Open constants" on the configuration page, disabled
  with the reason next to it. Applying is one path change, asking first
  about unsaved changes.
- The URL stays as before: values of the bases that apply, `_` for Empty
  value. A new panel is made for each path, so nothing loaded or edited for
  one path is shown under another.

## Archive and Time archive

Same layout as the configuration page: title and description, the
configuration path (`comparisonNavigator.vue`, the shared path bar, Browse
hierarchy and Find path), then a `tower-data-card` with the filter as its
header and the comparison table (`.tower-data-card__scroll`), or the empty
state "No configurations selected".

- **The path is a selection, not a page**: the values do not open anything
  (no "Open constants"), Browse hierarchy says "Apply selection", and a
  partial path is a step on the way. Its footer says how full the comparison
  is ("1 of 4") and what adding needs: "Select a complete configuration
  path", "Choose a value for every base to add its configuration", "Change
  the values marked above", "Checking saved versions", "No saved versions",
  "Saved versions could not be checked" (with Try again), "You may not view
  this configuration", or "Ready to add"; "Add to comparison" is enabled
  only then. The star pins a complete path.
- **The path stays after it is added**, so the next configuration differs by
  one value. Each column keeps which configuration it is: changing its
  version or date never uses what is selected later. Adding records the
  path as recent.
- **Find path** on these pages finds configurations only ("Configurations
  only" instead of the kind choice), and choosing one selects it: nothing is
  opened or added. Pinned and recent levels of constants are not listed
  there, and stay in the user's lists.

### The comparison workspace

Both pages are `comparison/comparisonWorkspace.vue`, with the page's own
version or time in its `when` slot. The comparison itself is
`comparison/comparison.ts`, shared by both views: the statuses, the letters,
the masked values and the minimum widths come from there only.

- **Two views of the same data.** Table (`compareTable.vue`): one column per
  configuration. Stacked (`compareStacked.vue`): one block per variable with
  its name, type, status and one line per configuration. Only one is
  rendered; changing views, or the window, keeps the configurations, the
  filter and Show differences, and loads nothing.
- **View: Auto, Table or Stacked.** Auto shows the table when the card holds
  it at readable widths (name 8rem, each configuration 11rem, `TABLE`), and
  Stacked otherwise; it is measured on the workspace, not on the window. A
  choice is kept in `localStorage` (`tower.comparison.view`); Auto removes it.
  The choice appears only where it matters: when the table does not fit, or
  once something other than Auto was chosen. So desktop pages look as before.
- **Variables: Table or Tree.** Beside the filter, remembered for Archive and
  for Time archive apart. The tree (`compareTree.vue`) is the treegrid of
  Configuration with read-only rows: one hierarchy of every name compared, a
  row for each name, a column for each configuration, or the lines of the
  stacked view where View says so. A group row has no value and no status.
  The headings, cells and lines are those of the table and the stacked view
  (`compareHeader.vue`, `compareCell.vue`, `compareStackedVariable.vue`); the
  tree says "Empty value" where the table has an empty cell. Column widths
  come from `columnsOf` for both.
- **Separator** (`useComparisonTree.ts`): chosen for this comparison (Custom,
  in memory only); else saved for every configuration compared and the same
  (Saved); else found in all of the names (Auto). The first is forgotten when
  a configuration is added or removed, not for another version, time or
  order. One configuration alone is not a comparison: its separator is saved
  for it, as on the Configuration page.
- **The menu of a variable** has Details and Copy variable name only. Details
  has a part for each version compared, with its letter, path and version;
  none stands for the others.
- **A table that does not fit scrolls sideways in its card**, with the name
  column fixed at the left. Columns are never narrower than their minimum.
- **Letters.** Each configuration keeps its letter (A–D) while it is
  compared: reordering does not change it, and adding takes the first free
  one. The first configuration is the baseline. Every value is named by its
  letter and path for screen readers ("B: EU-WEST-1 / STAGING / web, version
  2").
- **Statuses**, against the baseline: Same; Different; Different types (40
  and "40"); Missing in B, C; Not compared (passwords); joined by "·". Same
  only when every configuration was compared and none differs: a password is
  never Same, and "Not compared: B" names what was left out.
- **Compared** (`comparisonSummary.vue`): in a narrow workspace, and with the
  Stacked view, the configurations are listed with their letter, full path,
  Baseline, and their version (Archive, with previous and next) or time (Time
  archive). Each has a menu: Set as baseline, Move up, Move down, Remove
  configuration. The action runs once the menu has closed, and the focus
  returns to that configuration's button wherever it moved (after a removal,
  to the next one, else Add configuration). Dragging columns stays on the
  desktop table.
- **Column headings** (`comparisonHeader.vue`, wide table): the letter,
  Baseline and remove; the whole path, wrapping; the page's version or time
  (`when`: Previous, Version #n and Next in Archive; As at and the time to
  change in Time archive) and its date in secondary text (Time archive: the
  version found and when it was saved, apart from the time asked for);
  Version details. The columns are a CSS subgrid, so each row is level with
  the same row of the others, and Name sits at the bottom. Neither the
  comment nor the author is shown: an ordinary heading is about 110–120 px,
  whatever the comment. A narrow table keeps the letter and the path only.
  The headings stay at the very top of the scrolling card, over its
  padding, so no row shows above them when scrolled.
- **Version details** (`versionDetails.vue`): the number, path, time asked
  for (Time archive), save time, author and whole comment, from what the
  comparison loaded. A popover by its column, a dialog under 600 px; a long
  comment scrolls inside it, its lines kept. A missing comment or author is
  left out, as in History. Also in Compared, under the version.
- **Add configuration** (narrow): the path bar in a dialog, with Cancel and
  Add to comparison; Cancel changes nothing and returns the focus. At four
  the button is disabled and says why. Archive adds the latest version, Time
  archive the current time, as on the desktop.

## Settings

- **Frame** (`SettingsPage.vue`): title, description, primary tabs (text,
  2 px underline). A category with several sections lists them in
  `components/settings/settingsContextNav.vue`, a 12 rem vertical list with
  icons and `aria-current="page"`. A category with one section (Audit) has no
  list. Under 1440 px it is a row above the content, so that a list and its
  details keep their width next to each other.
- **Master-detail** (Users, Groups): `.tower-master-detail` with a 22 rem
  `.tower-entity-list` (title, count "7 accounts" / "1 of 7 accounts",
  search, `.tower-entity-item` rows with icon, name, type and a status label)
  and a `.tower-detail` workspace (`.tower-entity-header`, then sections that fill the width). The selected row has the selection tint and a 2 px selection edge.
  Up and down move between rows. Every settings page with a list and details
  uses `components/settings/settingsMasterDetail.vue` (Users, Groups, Custom
  permissions, Authentication, Promotions, Hooks, Endpoints, SCP, Secrets
  Manager, Key Vault, Kubernetes). It measures its own width, not the
  window's: under 56 rem the list and the details take turns, with a Back
  action named after the list ("All users"). The panel not shown is not
  rendered for the keyboard or assistive technology (`display: none`), and
  keeps its state: filter, selection, scroll position and unsaved edits. See
  [List and details on a narrow screen](#list-and-details-on-a-narrow-screen).
- **Shared pieces**: `settingsEntityList.vue` (header, count, search, loading,
  error, empty and no-match states, arrow keys), `settingsEntityItem.vue`
  (a row; the open entity with unsaved changes says "Unsaved" in amber),
  `unsavedSwitchDialog.vue` (Keep editing / Discard changes / Save
  changes before another entity is opened).
- **Sections** (`settingsSection.vue`): icon, title, one-line purpose, body.
  Read-only properties use `.tower-meta-grid` (`dl`); operations use
  `settingsActionRow.vue` (what it does on the left, its control on the right).
- **Buttons**: secondary operations are outlined (`tower-btn-secondary`);
  destructive ones are outlined in red (`tower-btn-destructive`), also in
  their confirmation dialog, never filled.
- **Status**: `.tower-status--success|error|warning` (label) and
  `.tower-status-text--*` (dot and word). Colour never carries the meaning
  alone.
- **Pending changes**: Users operations are not applied immediately; they wait
  for Save, as before. A pending one says so under its row
  (`.tower-pending`, "Will be blocked when you save.") with Undo, and the save
  bar counts them and offers Discard (`savePanel.vue` `discardable`). Switching
  to another user with unsaved changes asks first.
- **Groups**: neutral chips; a group added and not saved yet has an amber
  border and the word "new".

### List and details on a narrow screen

- **The address** names the open entity: `?item=<id>` (a user or group id, a
  base or event name, a connection id; `local` for the local sign-in). It is
  an identifier, never a value or a secret. Side by side, choosing another
  entity replaces the address; in turns, opening one adds a step, so that
  Back returns to the list and Forward to the entity. A page's own first
  choice, when nothing was asked for, leaves the address as it was. A link
  or a reload opens the entity once the list is loaded. An id that does not
  exist, was deleted or is not allowed says so ("This user does not exist,
  or cannot be shown.") and shows the list. Groups still accept `?group=`.
- **Unsaved changes** are never dropped or hidden without a question: Back of
  the page and of the browser ask with Keep editing / Discard changes / Save
  changes. Keep editing returns to the
  entity with its changes. The window's width and turning the phone change
  nothing in the editor.
- **Focus and scrolling**: opening an entity moves the focus to its details
  and the page to the top; returning to the list restores the list's scroll
  position and puts the focus on the entity left.

### Narrow panels

Settings panels adapt to their own width (`container: panel` on
`.tower-detail`, `.tower-connection` and `.tower-hierarchy-page`), not to the
window's, so that a panel next to a list behaves like a phone of that width.

- **Text with controls beside it** (`.tower-flow-text`: entity headers,
  sections, action rows, credentials, Test connection) keeps at least 12 rem.
  When the controls do not fit beside it, they move below it, aligned right.
  No text is clipped or broken at arbitrary places for them.
- **Under 30 rem**: section padding is smaller; an entity's name wraps
  instead of ending in an ellipsis; the save bar puts its count on a line of
  its own and Discard and Save side by side below it, each at least 44 px
  high; the Kubernetes context is one column; the Hooks header table gives
  each header a block with Header and Value labels of its own.
- **A control with a line of its own fills it** under 30 rem: buttons of action
  rows, section headers, tests and credentials, and fields that have a
  fixed width on a desktop (HTTP method, Response type, Port). Buttons that
  share a line share its width. Chips that wrap (placeholders of an
  endpoint) keep their size. The same holds outside settings, each part
  measured by its own width: the configuration path (its actions, values and
  Add to comparison) and the filters of Audit and Deliveries. In a narrow search
  toolbar the filter has a line of its own (Show differences stays beside
  it), the count precedes the buttons that fill the next line, and the
  actions on everything shown share the last line, the menu keeping its
  size.
- **Variables in a narrow table** (Configuration under 34 rem of the
  table's width, Constants, with two more columns, under 50 rem): the name,
  then the type and the row's buttons, then the value on a line of its own;
  the column headings are left out, and the switches of a constant are named
  beside them under the value. The save bar puts Save and Discard under its
  text, as in a narrow settings panel. History and Deliveries go above the
  table when there is no room for both side by side (under 40 rem), at the
  full width and three quarters of the window's height, and scroll as a
  whole. Opened there out of view, they are brought into it; their actions
  on a version (Mark for promotion, Restore version) take a line each.
- **A new variable** under 600 px: the dialog fills the window, its fields
  scroll between the title and the buttons, and the buttons are 44 px high.
  Type and value go below each other under 480 px.
- **Tables of records become cards** (`.tower-stack-table` in a container
  named `stack-table`, usually `.tower-stack-frame`; the rules are the mixin
  `tower-stack-table`): Vault's token assignments under 36 rem, Deliveries
  under 50 rem (six columns). A row is a card of its cells, each named by its
  `data-label`, beside its value from 26 rem and above it on a phone; actions
  on a line of their own with 44 px targets; a row's editor continues its
  card. The cells keep their order and content: nothing is left out, and an
  error is shown whole. The column headings stay for screen readers, and the
  table carries explicit roles (`role="table"`, `row`, `cell`…), because a
  display other than a table's drops them in WebKit. A table whose headings
  sort takes its order from Sort by above it instead.
- **Save bars** stay at the bottom of the window when the page scrolls as a
  whole (narrow or short windows), above the safe area of the home
  indicator, and never cover the last field: the page ends below them.
- **Credentials** stay write-only: a saved one says that it is configured,
  with Replace (and, while replacing, Cancel replacement); its value is never
  sent to the browser. When the credential is narrower than 26 rem, its icon,
  text and buttons form a column, aligned left, so that the text keeps the
  whole width.
- **Dialogs** keep Quasar's 24 px margin, or the safe area when it is larger,
  and scroll inside the window; their focus stays within them.

Deviations from the Users specification:

- The authentication label for single sign-on (Google, GitHub, Entra, OpenID
  Connect) is "Single sign-on" in the list, which loads accounts without
  their provider. The details name the provider. LDAP accounts say "LDAP".
- "Add user" is in the list header. Before, it appeared only after typing a
  name that did not exist in the user picker; it creates the same local
  account with a temporary password.
- Confirmations (Block user, Set as / Revoke technical user) change only the
  pending state: nothing reaches the server until Save. Unblocking and Reset
  password are not confirmed: they can be undone before saving.
- Making a user technical ends their sessions (the backend deletes the user's
  tokens before creating the technical one), so the confirmation says so.
- Temporarily blocked accounts (too many failed logins) show "Temporarily
  blocked"; the page cannot lift that state, as before.
- The search filters the list in the browser; the API returns every user.

Groups:

- The permission editor (`components/settings/permissionEditor.vue`) lists
  every permission once, in categories: Administration, Configuration, Base
  values, Constant variables, one per base for the permissions made on the
  Custom permissions page ("Environment values": View PROD, Modify PROD,
  Modify constants of PROD, each saying what it allows), then Other permissions. Labels and categories
  come from `pages/settings/types/permissions.ts` and are presentation only;
  unknown permissions show their identifier as the label. Permissions a group
  still has after the permission itself was deleted are listed too.
- Rows: a native checkbox (`.tower-checkbox`; the reset removes the native
  look, `appearance: auto` restores it), the label, the identifier in mono,
  what it allows. An unsaved change has an amber edge and "Will be granted" /
  "Will be revoked". Category headers (`.tower-permission-category`) toggle
  the category and show "n of m granted", and "n unsaved" when closed. While
  filtering every matching category is open.
- Granted only also keeps permissions changed and not saved, so a revoked one
  does not vanish under the pointer.
- Granting or revoking Administrator is confirmed when saving, not while
  editing. Permissions are read from a user's groups on every request, so the
  confirmation says the change applies from the members' next request.

Deviations from the Groups specification:

- Saving sends one request per granted or revoked permission, as before. If one
  fails, the page reloads the group and keeps the changes that were not saved.
  There is no conflict detection: another administrator's changes to the same
  group are not detected.
- Settings is only for administrators, so the editor has no read-only state.
- The overflow menu holds Delete group, which existed before; groups cannot be
  renamed. Deleting a group does not remove its name from its members, so a
  group created later with the same name applies to them again.
- The group list shows the saved count; the selected group adds "unsaved
  changes" while it has some.

Custom permissions:

- Bases in the order of the configuration model, with their own icons and
  "n selected" (saved, counted from the permissions loaded once, not one
  request per base) and "· n unsaved". No search and no Add: bases are managed
  elsewhere.
- Selecting a value creates its three permissions (View, Modify, Modify
  constants); deselecting deletes them, as before. The section description
  says what that means: once its View permission exists, a value is hidden
  from every non-administrator who does not have it (`getHiddenModels` in the
  backend).
- Values: a list with a header band (Base value / Changes), a native checkbox
  next to each name, a filter and a segmented control
  (`components/basic/segmentedControl.vue`, native radio buttons) for All /
  Selected / Not selected, counting the current state. Changed values have the
  selection tint and "Newly selected" / "Deselected", and stay visible under
  Selected and Not selected until saved or undone.
- Saving is confirmed, listing the values selected and deselected and what
  follows; groups that still list the permissions of a value being selected
  are named, since they get them again.

Deviations from the Custom permissions specification:

- Unsaved selections are kept when switching bases, as before, so switching
  does not ask; the base list shows which bases have unsaved changes, and Save
  and Discard apply to all of them. The save bar therefore shows no base name.
- The selected count in the base list is the saved one; the header and the
  segmented control count the current state.
- Saving creates and deletes permissions one request at a time, as before. If
  one fails, the page reloads the permissions and keeps the changes not saved
  yet. There is no conflict detection.
- Settings is only for administrators, so there is no read-only state.

## Base models

Not a master-detail: the ordered list is the object being edited. One
container of at most 62 rem (`.tower-hierarchy`) with the title, "n hierarchy
levels", the description and Add base model; an inline form for a new one; a
table (handle, Level 01…, icon and name, Changes, actions); a removal list; and
a note on what the order means.

- Everything is staged until Save, as before: adding, deleting, reordering and
  changing icons. Discard restores the saved hierarchy.
- New base models go at the end with a random icon, as before; the icon can be
  changed with the icon button (picker with a filter, keyboard accessible). The
  naming rule is the existing one (letters and spaces); a name already in the
  list is reported before saving, since the backend rejects it.
- Reordering: drag the handle (the row is the drag image; a 2 px selection line
  shows where it goes, before or after the row under the pointer; ending
  without a drop changes nothing), or Move up / Move down, which keep the focus
  on the arrow and announce the new level. "Moved from level n" marks only the
  base models moved on purpose (`movedKeys`, longest run still in saved order,
  preferring the ones the user moved), not those shifted by others.
- Deleting a saved base model is confirmed and staged ("Deleted when you
  save", with Undo). Removing an unsaved one needs no confirmation.
- Saving with deletions or reordered saved levels shows the previous and the
  updated order first. When base models are deleted, the same review lists
  "Effect on connections", worked out from the saved connections as the
  backend matches them: definitions limited by a deleted base (a value or
  Empty value only) that will match more configurations, Secret names that
  use a deleted base, and Vault tokens no longer used. If the connections
  cannot be read, it says the effect could not be checked. Adding a base model
  changes no match, so additions alone are not reviewed.

Deviations from the Base models specification:

- The deletion dialog no longer says the values of the base model are deleted:
  the backend deletes only the base model and its index, so its values stay
  stored but are not shown. Configurations saved with it can no longer be
  chosen by it.
- The note under the table states what the order is used for: constant
  variables are inherited along it, so changing it changes which constants
  apply to which configurations.
- Saving is not atomic, as before: deletions, then every base model with its
  level, one request each. If one fails, the page reloads the hierarchy and
  keeps the changes not saved yet.
- Settings is only for administrators, so there is no read-only state.
- Two existing bugs are fixed: removing one unsaved base model removed every
  unsaved one, and a failed save left the page saving forever.

## Promotions

Master-detail like Custom permissions: bases in their order, each with its
number of routes, then the base with Edit routes / Overview.

What a route means, as the backend does it: a route of a base goes from a
source value to a destination value. A version marked for promotion in a
configuration with the source value is offered under Promotion candidates in
configurations with the destination value, when their other base values match.
It goes one way only; nothing is inferred (no reverse or transitive routes, no
cycle rules).

- All promotions are read in one request (`GET /promotions`), so the route
  counts and the overview are complete without a request per base or source.
- Edit routes: "Promote from" (searchable select) → "Promote to" (filter,
  All / Allowed / Not allowed, checkbox rows with Route added / Route
  removed). Side by side when the editor is at least 40 rem wide (container
  query), stacked otherwise. The source is not offered as its own destination,
  as before. Saved destinations that are no longer values of the base are
  listed and kept unless unchecked.
- A row changed while Allowed or Not allowed is on stays visible until the
  filter changes, so a change does not vanish under the pointer.
- Overview: every source with its routes, with the pending ones of the source
  being edited; With routes / All sources and a filter. Edit routes on a source
  opens it in the editor.
- The save bar names what is being saved ("Environment · from development",
  new `context` prop of `savePanel`).

Deviations from the Promotions specification:

- One source is edited at a time, as before: each source is its own promotion
  document, saved by one request. Switching the source or the base with
  unsaved routes asks to keep editing, discard or save, like Users and Groups.
- No review before saving: adding or removing a route only changes which
  versions are offered as promotion candidates; nothing is copied or deleted.
- The filter is named Allowed / Not allowed, since a route allows promoting.
- Settings is only for administrators, so there is no read-only state.
- If a source has more than one promotion document (there is no unique index),
  the first one is shown and saved, as before.

## Hooks

Master-detail: models with their events (lifecycle methods) on the left, then
the hooks of one event, each an expandable editor.

What the backend does: each model and event is one document, created at
startup, holding its hooks in calling order. Hooks are called one after
another in that order. A `before…` hook gets the submitted data; if it fails or
answers with an error, the change is rejected and the hooks after it are not
called. An `after…` hook is called once the change is made; a failure is only
logged. Configuration · After create is also called for the configurations a
changed constant variable applies to; its calls are deliveries, recorded and
shown in the Deliveries panel and page. The event descriptions say only this.

- All events and their hooks are read in one request (`GET /hooks`), so the
  counts in the list are exact. Models and events are named from their
  identifiers (`ConfigurationModel` → Configuration model, `beforeCreate` →
  Before create), and the identifier is shown under the event's name.
- A hook shows its HTTP method, URL and header count when closed; open, it
  has the HTTP method, Destination URL, HTTP headers (inline table, Add header
  focuses the new name) and Request body (the Liquid template, sent with POST,
  PUT and PATCH only, as the backend does). All properties the page had are
  kept; the Set headers dialog is gone.
- Adding, changing and deleting hooks of one event are staged and saved
  together with the existing requests, one per hook: deletions, then changes
  and additions in order. A new hook goes at the end, as the backend appends
  it. After a failure the page reloads the event and keeps what was not saved.
- URL rules are the ones the page had: not empty, starting with http:// or
  https://, not twice in the event. They are checked on new and changed hooks;
  the save bar says how many hooks need fixing and each hook shows its error
  when closed.
- Switching events with unsaved hooks asks to keep editing, discard or save.
- "Variables you can use" under the request body lists what the template of
  the event gets (`templateVariables`), checked against a running backend:
  before an event, the submitted data (base model values, `variables`, …);
  after it, the saved record too (`id`, `version`, `effectiveDate`,
  `createdBy`, …). A missing value renders as nothing. It links to the
  LiquidJS documentation (introduction and filters): hooks use plain LiquidJS,
  without the `tower_*` filters of endpoints. The URL and header
  values are not templates: the backend sends them as entered, and the page
  says so.
- Headers have a Sensitive checkbox (checked and disabled for authentication
  headers, with a tooltip saying why). A sensitive value is typed in a
  password field; once saved it is shown as a mask with Replace, like a saved
  credential, and leaving it untouched is no change. Clearing Sensitive on a
  saved one opens an empty field: the old value is never shown. A changed URL
  on another server marks the hook with an error until the sensitive values
  are entered again; the save bar says "Fix n hooks" for any error of a hook.
- "Variables in the request body" is a choice of two radio options with a
  description each: Without sensitive values (default) and All variables.

Deviations from the Hooks specification:

- Hooks have no name, so a hook is identified by its HTTP method and URL.
- Deleting a saved hook was immediate; it is now confirmed and staged until
  Save (with Undo), like the other Settings pages.
- Header values are stored and returned in plain text; Tower has no secret
  handling for them, so they are shown as entered. They are not put in
  summaries, dialogs or notifications.
- No header rules were added: names may be empty or repeated, as before. When
  a name repeats, the backend sends the last value.
- Settings is only for administrators, so there is no read-only state.

Fixed along the way: the delete button of the Set headers dialog did nothing,
and the Liquid editors (here and in Endpoints and templates) were empty in
builds, because Quasar turns off Vue's Options API, which vue3-ace-editor uses
to start (`vueOptionsAPI: true` in `quasar.config.js`). The Settings context
navigation wraps long labels instead of cutting them.

## Endpoints and templates

Master-detail: the endpoints in matching order on the left; the selected
endpoint's definition, then its response template, which takes the remaining
height of the page.

What the backend does: an endpoint is a URL pattern under `/v1/`, a response
type and a LiquidJS template. Requests are checked against the endpoints in
`sequenceNumber` order; each `{Base}` placeholder takes its value from the
same place in the request URL, and the first endpoint that matches and finds a
configuration renders it. If the values of the first matching endpoint do not
name existing base model values, the request ends with 404 without trying the
next endpoints. The response type sets the content type (JSON:
`application/json`, XML: `text/xml`, Plain text: `text/plain`).

- The endpoint dropdown, the sequence dialog and the icon buttons are replaced
  by a searchable list with the position (`01`), URL pattern and state of
  each endpoint. A pattern wraps to three lines. "Add endpoint" is the main
  action of the list.
- All changes are staged across endpoints and saved together: deletions, then
  every endpoint in list order, with `POST` for new ones and
  `PUT /restConfigurations/:id` for changed ones and for those whose
  `sequenceNumber` is not their position. The page used `PATCH`, which skips
  falsy fields, so an endpoint could never be moved to position 0. Saving
  stops at the first failure: what was saved becomes the new baseline, the
  rest stays pending. Edits made while saving stay pending as well.
- Since drafts of every endpoint are kept, switching endpoints needs no
  confirmation. Each endpoint has its own editor session, so its undo history,
  cursor and scroll survive switching, and a discard recreates them.
- A new endpoint is added at the end with what the page gave it before: the
  whole hierarchy as URL (`{A}/{B}/…`), JSON, and the sample template.
  Removing a new endpoint cancels it at once; deleting a saved one is
  confirmed and staged until Save, with "Keep endpoint" to undo.
- Reorder mode (from "Reorder endpoints") shows handles and up and down
  arrows; drag and drop works as in Base models. It shows the whole list and
  clears the search. "Position changed" marks only endpoints that moved
  relative to the other saved endpoints (as in Base models), not the ones an
  addition or deletion shifted.
- URL rules are the ones the page had: not empty, unique, with at least one
  base placeholder, and no placeholders next to each other. A saved URL that
  is not changed does not conflict with one being edited: the duplicate error
  goes to the endpoint being edited. Errors show under the field and in the
  list, and the save bar says how many endpoints need fixing.
- Placeholders come from the base models, in hierarchy order. A placeholder
  goes in at the cursor or replaces the selection, and the focus stays in the
  field. "Use full configuration hierarchy" fills an empty field and asks
  before replacing a pattern.
- Template tools: Find (Ace's search box, also Ctrl+F), word wrap (kept in
  `localStorage`, not a change), Copy (the current draft), Reference, and
  full screen. Full screen is the same editor with a class, so nothing is
  lost; Esc leaves it once the editor no longer has the focus. The status bar
  shows the cursor, the indentation setting of the editor and the line count.
  The editor uses Ace's keyboard accessibility mode: Tab moves past it, Enter
  starts editing, Esc stops.
- Template reference (closed by default, remembered) lists what the template
  gets, checked against a running backend: each base model value, `variables`
  (constant variables merged, secrets from connections resolved and written
  in plain text), `version`, `effectiveDate`, `createdBy`, `promoted`,
  `draft`, `id`; the variable properties and types; the four `tower_*`
  filters; and the escaping: for JSON, double quotes in string, password and
  list values are escaped before rendering, other characters such as line
  breaks are not, and the `json` filter escapes those quotes again. For XML
  and Plain text nothing is escaped.

Deviations from the Endpoints and templates specification:

- No Preview response: there is no way to render a draft template. It needs a
  new backend endpoint with its own authorization, a separate feature.
- No template diagnostics: the page checks nothing in the template, and the
  backend reports Liquid errors only when a request is made.
- Endpoints have no name, so the URL pattern is the identity; the response
  type, which the mockup leaves out, stays next to the URL pattern.
- No overflow menu: the only secondary action is delete.
- Settings is only for administrators, so there is no read-only state.

## Connections

LDAP is the reference page; Vault follows it exactly, and SCP, Secrets
Manager, Key Vault and Kubernetes take the same parts around their existing
logic.

- One left-aligned column, at most 60rem wide, that scrolls on its own:
  heading and description, then sections (`settings-section`), then the save
  bar, sticky at the bottom of the column.
- Activation (`connection-activation`) is a section with a switch on the
  right and a state line: "Enabled" or "Disabled" when it matches what is
  saved, "Enabled when you save" or "Disabled when you save" when it does not.
- Credentials are write-only: the backend never sends a saved one to the
  page, only whether one is configured. `credential-field` shows "<Label>
  configured" with Replace (and Remove where the connection works without
  it, such as the LDAP password or the Vault shared token). Replacing opens an
  empty field, "Replacement pending" once something is typed, with Cancel
  replacement; Remove shows "Removed when you save" with Keep. Only a value
  typed in the page can be shown, with the button that shows or hides it;
  showing is not a change. The field keeps its own label as its accessible
  name, so the button does not become part of it. A credential not changed is
  not sent when saving, and a test of a saved connection sends its id
  instead, so the backend uses the saved credential.
- Test connection (`connection-test`) is a row at the end of the section with
  the fields it uses. Its description says what the test checks and what it
  does not. The result appears below the row, announced to screen readers:
  testing, success, or failure with the server's message, and the time.
  Editing a field the test uses marks the result "Result out of date"; a
  second click while a test runs is ignored, and an older response that
  arrives late is dropped. On pages with several connections the result
  belongs to the selected connection, and the test is unavailable, with the
  reason, until the fields it uses are filled in.
- Unsaved changes are counted in the save bar, with Discard on LDAP and
  Vault, and leaving the page asks first.

Deviations from the Connections specification:

- Fields stay editable and testable while a connection is disabled; the old
  LDAP page locked them. A disabled connection is still configured.
- Default LDAP user groups stay a multi-select: LDAP users can be given
  several groups.
- SCP, Secrets Manager, Key Vault and Kubernetes have no activation switch:
  the pages save `enabled: true`, and the backend skips only connections
  saved with `enabled: false` through the API.
- Settings is only for administrators, so there is no read-only state.

### Vault

- Token configuration is a radio group, Shared token or Per-base-value
  tokens, stored as `useGlobalToken` as before. Both modes keep their
  settings: switching shows the other editor and changes nothing else, and
  changes made to the table stay pending, with a note in shared mode.
- Token assignments are a table (Base with its icon, Value, Token, actions)
  in the order they are saved. Vault tries the configuration's base values
  one after another, so the order of the table is not an evaluation order and
  the page does not suggest one.
- Add token opens an inline form: Base (in hierarchy order, with icons),
  Value (loaded for the chosen base; a late answer for another base is
  dropped) and the token. A base value has one token, as before: a second
  one is refused with a message, never replaced silently.
- Replace opens an empty token field under the row, so changing a token does
  not show the old one. Remove of a saved token keeps the row, struck
  through, with "Removed when you save" and Keep; remove of a new one just
  takes it away. Rows show "New token" or "Replacement pending".
- Allowed secret paths: the shared token has a field under it, and each
  token a column ("Any" when empty) with an action that opens the paths under
  the row, like Replace. The add form has the field too. Paths are typed
  separated by commas; what is typed stays as typed while the field is
  edited, and is saved trimmed, without empty ones. A changed row shows
  "Allowed paths change when you save".
- Every added, replaced, removed or limited token counts as one change in the
  save bar.
- The test result says "Vault server responded" and that token validity and
  access to secrets were not checked, which is all the test does.

Deviations from the Vault specification:

- Saved tokens never reach the page (see Connections): the table shows a
  fixed mask for a token that is configured, and the shared token is a
  `credential-field` with Replace and Remove. A token assignment saved
  without a change is sent without its token, so the backend keeps it.
- No read-only state: Settings is only for administrators.
- No base value is preselected and nothing is sorted beyond what the backend
  returns: values come in name order, as before.

### SCP

- Master-detail, like Users: the servers on the left (host, then username,
  port and the number of saved uploads; "Find server" matches host,
  username and port), the chosen one on the right, at most 62rem wide.
  One server is edited at a time; opening another with unsaved changes asks
  to save, discard or keep editing, with the shared dialog.
- Server details: Host, then Username with a narrow Port. Authentication: a
  radio group (SSH key, Password) and the credential of the chosen method.
  A saved credential is shown as "SSH key configured" or "Password
  configured" with Replace; replacing opens an empty field (a text area for
  keys, so line breaks are kept), marked "Replacement pending", with Cancel
  replacement. Switching method keeps the other credential, as the backend
  does, and says so, with Remove the password (or SSH key) to delete it when
  saving.
- Server identity is its own subsection: the fingerprint in monospace, not
  masked, editable as before, with what it means when it is set or empty,
  and Reset fingerprint, confirmed and saved with the other changes. When
  the host or port changes, the page says the backend will clear the saved
  fingerprint on saving.
- The connection test result says whether the server key was checked: with
  a fingerprint in the form it was, without one it was not. It also says
  nothing was uploaded.
- Uploads expand, each showing its destination path and every base value
  (an upload runs only for a configuration with exactly those values, so
  nothing is a wildcard). An upload holds a scope, a destination path and
  the endpoint whose template is rendered; "Edit templates" goes to
  Endpoints and templates. New, modified and removed uploads are marked; a
  saved one stays, struck through, with Keep, until saving.
- A new connection, or a new upload, is incomplete rather than wrong: fields
  turn red once left, and the summary appears after the first one, or with
  Go to error, which also opens the uploads with problems.

Fixed on the way:

- New uploads were saved without the id of their template, because the
  endpoints list has `_id` and the page saved `template.id`; the backend
  skips such uploads. The page now saves the endpoint's id.
- The SSH key field was a single line, which drops the line breaks of a
  pasted private key.

Deviations from the SCP specification:

- The template is a reference to an endpoint, not text of the upload, so
  there is no template editor here; it is edited in Endpoints and templates.
- The backend keeps the old list when the list of uploads is empty, so the
  last upload cannot be removed: the page says so and blocks saving. Delete
  the connection instead.
- The scope of an upload uses the same matching conditions as the other
  connections (Any value, Empty value only, a value); none is required, and a
  new upload starts at Any value for every base, like a new rule. The row
  shows each base and its condition.
- No upload count for a new connection, no overflow menu, no read-only
  state (Settings is only for administrators); deleting a server is
  immediate, after a confirmation, as before.

### Allowed secret prefixes

- Secrets Manager and Key Vault rules have an "Allowed secret prefixes" field
  under the base conditions, with the same comma rule as Vault. A rule with
  prefixes says "Only secret names starting with …" (Secrets Manager: "secret
  names or ARNs") in its summary. A rule without them says nothing: it reads
  what its connection can, as before.

### Secrets Manager

- The same master-detail layout as SCP. A connection has no name, so the
  list shows its AWS region, then the last four characters of the access key
  ID and the number of rules; two connections in one region differ by key.
  "Find connection" matches the region and the access key ID, never the
  secret. The list keeps the order of the backend, which is the order in
  which connections are tried.
- Credentials: AWS region (named so, as a base may be called Region), the
  access key ID in full and in monospace, and the secret access key as a
  credential row with Replace key, as for SCP. Changing the access key ID
  while keeping the saved secret says so, as the backend accepts it.
- The test keeps its meaning: a request for a made-up secret, where "not
  found" counts as success. A note under it, before and after testing, says
  that access to actual secrets is not verified.
- Connection items are shown as "Configuration rules" in
  `components/connections/configurationRules.vue`, which Key Vault can use
  too: its items have the same shape and matching. A collapsed rule lists
  its restricted bases and "All other bases: Any value"; a rule with no
  restriction says "All configurations", in the warning color, since it is
  valid and broad. Each base has a matching condition (see Forms).
- Matching, as the backend does it, is explained under the rules: Any value
  matches every value, also none, Empty value only matches configurations
  without a value, the first connection with a matching rule is used,
  and the others are not tried, even if the secret is missing there. A
  connection without rules is not used.

- Added after the redesign, as a feature: an authentication method per
  connection. "Access key" is the old behaviour and the default of saved
  connections; "OIDC web identity" assumes a role with AWS STS
  AssumeRoleWithWebIdentity, using the OIDC token in a file on the Tower
  server (by default the one named by `AWS_WEB_IDENTITY_TOKEN_FILE`);
  "Environment credentials" uses the default credential chain of the AWS
  SDK. Clients are kept per connection settings, so temporary credentials
  are reused until they expire.

Deviations from the Secrets Manager specification:

- Regions are listed by code only: Tower's list has no names, and the
  specification asks not to keep a second catalog.
- The backend keeps the old list when the list of rules is empty, so the
  last rule cannot be removed: the page says so and blocks saving.
- No overlap detection, no read-only state, no overflow menu; deleting is
  immediate, after a confirmation, as before.

### Key Vault

- Built from the same parts as Secrets Manager: the editing of a list of
  connections with rules (`components/connections/useRuleConnections.ts`:
  selection, validation timing, saving, discarding, deleting, leaving with
  unsaved changes) and the rules section with its matching behaviour
  (`components/connections/connectionRules.vue`). The pages keep only their
  own fields, test and texts. Key Vault matches as Secrets Manager does,
  checked in the backend: an empty base matches any value, and the first
  connection with a matching rule is used, with no fallback.
- The list shows the vault name, then the end of the tenant and client IDs
  and the number of rules. Search matches the name, URL and both IDs.
- Key Vault details (name, URL) come before Application credentials
  (Directory (tenant) ID, Application (client) ID, client secret), each pair
  side by side when there is room. Only the URL is used to read secrets; the
  name is kept as before.
- "Generate standard URL" offers `https://<name>.vault.azure.net`, the
  public Azure cloud, for a valid vault name, and shows it before it is
  applied. It never changes the URL by itself, and is named "Use standard
  URL" when a URL is already set, as for another cloud.
- Changing the tenant or client ID while keeping the saved secret says so.
- A new connection, here and on SCP and Secrets Manager, shows its missing
  fields on the save bar in neutral colors until a field is touched
  (`incomplete` on the save panel).

Deviations from the Key Vault specification:

- No new URL or ID format checks: the old page only required the fields.
- The same limits as Secrets Manager: the last rule cannot be removed, no
  overlap detection, no
  read-only state, and deleting is immediate after a confirmation.

### Kubernetes

Kubernetes uses the Secrets Manager and Key Vault workspace
(`useRuleConnections`, `connection-rules`, `configuration-rules`), with
Secret definitions as its rules.

- The list names a connection by its namespace, with the cluster address
  without its scheme in mono (`detail` on `settings-entity-item`) and the
  number of Secret definitions. Two connections to the same namespace of the
  same cluster also show the end of their ids. The filter, "Filter
  connections", matches the namespace and the cluster URL, never the token.
- Sections: Cluster destination (Cluster URL, wider, and Namespace, side by
  side when there is room), Authentication (the access token in
  `credential-field`, then the test), and Secrets.
- The test lists the Secrets of the namespace with the token and sends only
  the URL, namespace and a new token, or the id of the saved connection. It says, before and after a test, that no
  Secret is written and that permission to create or update Secrets is not
  checked.
- Each Secret definition is a row: the Secret name pattern in mono, or the
  default `{LastBase}` with "Default name", what is written ("All variables",
  or the key and template), then the scope summary. Expanded: Destination
  (Secret name, with the namespace it inherits from the connection, and the
  saved one while a namespace change is unsaved), Secret data (two radios,
  "All variables" and "One key from a template", the existing Full and
  Variable modes, with Key and Template for the second), then the scope, and
  a sentence naming the Secret and namespace written to.
- The matching text is what the backend does: every matching definition of
  every Kubernetes connection writes, in list order, when a configuration or
  one of its constant variables is saved; writes to the same Secret overwrite
  each other ("All variables" replaces the Secret's data, a template key is
  merged into it); saving the settings writes nothing; removing a definition
  or connection deletes no Secret.
- Each base has a matching condition (see Forms). A base missing from a
  definition, such as one added after it was saved, is Empty value only, and
  stays so when the definition is saved.
- At least one Secret definition is required, as before. A new connection
  without one shows a neutral empty state with Add Secret; the requirement is
  listed once a field is touched or a save is tried, and "Go to error" leads
  to the empty state (`data-error-target`, read by `validation-summary`). A
  collapsed definition with a problem shows it on its row; going to the
  error opens the definition.
- Removing a saved definition is pending until saving ("Keep" restores it);
  removing a new one just drops it. Deleting the connection is immediate after
  a confirmation that names the namespace, cluster and number of definitions.

Deviations from the Kubernetes specification and its mockup:

- No chevron on list rows, as on the other connection lists.
- The Secret definition's other existing fields (Secret data, Key, Template)
  are shown; the mockup has none.
- The save bar counts changes ("1 unsaved change") as on the other
  connection pages, instead of naming the kind of change.
- Validation: Cluster URL must contain `http://` or `https://`, the access
  token must be configured, Secret names keep the old rule, and a template
  definition needs its key and template. The namespace must be a valid
  Kubernetes namespace (at most 63 lowercase letters, digits and "-"), as the
  backend now requires.
- The test of a saved connection sends its id and no token; the backend uses
  the saved one.
- The same limits as Secrets Manager: no overlap detection, no read-only
  state.

## Audit log

Settings › Audit (`pages/settings/AuditPage.vue`, `components/audit/`), for
administrators only. A read-only view of recorded API requests.

**Layout.** Heading and description; a filter card; the events card (count,
"Times in <zone>", table, pagination); the inspector beside the table while an
event is open.

**Narrow** (the page under 48 rem). The search, the time range, the quick
filters, Reset filters and Refresh stay in view; User, Entity, Method,
Outcome and HTTP status code are in a dialog, More filters, which counts
those set (full screen on a phone; the same controls, defined once, and the
same URL state: it stays open while the URL changes, and Done returns the
focus to its button). The events are cards: time and outcome, method,
resource and path, user, and Details, which opens the same inspector. Sort by
and a direction button take the place of the sorting headings. The events
scroll with the page, not in a box of their own.

**Filters** (`auditFilters.vue`, `basic/filterSelect.vue`). Row 1: search,
Time range, User, Entity, Method, Outcome. Row 2: HTTP status code, the quick
filters (All requests / Exclude GET / Failed requests, which set Method and
Outcome: one state, not a second one), the custom start and end in your time
zone, Reset filters (disabled at the defaults) and Refresh. Every value has a
visible label. Facets (users, entities, methods, codes) come from
`GET /audits/facets`, without counts; users distinguish names, deleted users
(last recorded name, or the ID) and Anonymous.

**State in the URL.** Filters, sort, page, rows per page and the open event
are query parameters; only values differing from the defaults are written.
A change pushes a history entry (search replaces it), so Back and Forward
work. Unknown or invalid values are dropped, and the URL is corrected.
Defaults: Last 7 days, newest first, 20 rows. Show all history drops the time
limit; retention (`AUDIT_TTL`) is unchanged.

**Search** covers metadata only: path, entity and user name, on the server
over all matching events, at most 200 characters. Request bodies, query
parameters and errors are not searched, and paths of records saved before
redaction existed are not searched where they may contain credentials.

**Table** (`auditTable.vue`). Five sortable columns: Timestamp (local time with
milliseconds, date below), User, Method (neutral text, weight only), Resource
(entity name and path), Outcome (icon and text; the HTTP code and its reason;
a status that disagrees with the code shows both; `-1` is "Unknown status
code"). Headers are buttons with `aria-sort`; the caption names the time zone.
Narrow windows scroll the table inside its card. Empty states say why nothing
is shown (no events, none match, none in the range) with Show all history or
Reset filters; errors keep the filters and offer Try again. Answers to older
requests are discarded.

**Inspector** (`auditInspector.vue`, `auditPayload.vue`). A click on a row or
its Details button opens the event: selected row with the selection tint and a
2 px selection edge, `aria-pressed` on the button, focus moved to the inspector's
heading and back to the button on close (× or Escape). 30 rem beside the
table when the workspace is at least 76 rem wide; otherwise a dialog from the
right, full screen on phones (the table would be unreadable beside it at
1440 px). Contents: summary (method, entity, outcome); event information (local
time, zone with UTC offset, original UTC time, user, entity, method, recorded
status, HTTP status code, event ID); the request path; tabs Query parameters,
Request body, Error details (failed events open on Error details). Payloads
are shown in a read-only `<pre>`, JSON coloured by tokens rendered as text,
never as markup. States: loading, failed to load (Try again; 404 says the
event may have expired), empty, not recorded, withheld (could not be checked
for credentials), unavailable, and recorded with a note saying whether values
were removed before saving, on reading, or both. Copy buttons for the UTC
time, event ID, path and payloads say Copied or Could not copy. No action
reveals what was removed. Details of an event are shown only for the event
open now; the inspector closes when its event leaves the results.

**Sanitization** (`backend/src/helpers/auditSanitizer.ts`). Before saving, the
URL, query and body are sanitized: values of sensitive names (passwords,
secrets, tokens, keys, sessions...) and values of `password` variables become
`[REDACTED]`; text is masked for PEM keys, Bearer/Basic credentials, JWTs, URL
user info, `secret=value` pairs and long opaque tokens. Errors are saved as a
summary: class, code, and the message only when it is in
`PERMITTED_ERROR_MESSAGES` (Tower's literal messages; a unit test compares the
list with the sources). What was changed is recorded in `redaction`
(`errorFormat: 'structured'` marks summaries). On reading, every record is
sanitized again, in the new API and the legacy one; `***` of records from 3.7
is recognised as masked. A payload that cannot be parsed is withheld, and so is
every error description without the structured marker.

The inspector names each case: "Error details withheld. This historical error
description may contain sensitive information and cannot be safely
displayed."; "Error message not recorded." when only the message existed; and
a note when the message of a summary was left out.

**Older records.** Tower 4.0 does not use databases of 3.x, so it has no
audit records saved before 4.0; a record without the structured marker is
still withheld.

**API**, admin only:

- `GET /audits/events`: `q`, `from`, `to` (ISO with zone), `user` (ID or
  `none`), `entity`, `method`, `notMethod`, `outcome`, `statusCode` (a code,
  `Nxx` or `unknown`), `sort`, `order`, `skip`, `limit` (at most 100).
  Unknown parameters are refused with 400. Returns `{ items, total }`.
- `GET /audits/events/:id`: the summary plus `query`, `body` and `error`
  payloads with their state.
- `GET /audits/facets`.
- Legacy `GET /audits` and `/audits/count` remain, limited to metadata fields
  and sanitized output.

**Intentional restrictions.** No search, filter, sort or facet over request
bodies, query parameters or error descriptions; the legacy API refuses them
too. No export. Times are shown in the browser's time zone, which is named in
the table and the inspector, with the original UTC time beside it.

**Limitations.** Counts are exact, so a very large unfiltered range counts
many documents.

## Authentication settings

Under Users and permissions, Authentication uses the shared settings list,
detail panel, section headings, credential fields, unsaved-changes dialog
and sticky save bar. When the page is at least 56 rem wide the list occupies
16 rem and the editor takes the remaining width. Narrower, they take turns,
with an All providers action. Wrap redirect URIs and keep editable long
identifiers within their fields.

The local administrator entry is informational. External registrations show
the persisted name, provider type and saved enabled state. Unsaved providers
are identified separately. Keep the test result in a polite status region,
separate from field validation and operational status. Return focus to the
test action when the external sign-in completes. Keep unsaved fields in the
editor while prompting for the administrator password. A conflict leaves
the edits visible and requires an explicit reload before retrying.

### External group membership

Three pages, each with its own question, and no page of its own:

- **Authentication** (`membershipFields.vue`): how groups are resolved. The
  fields appear only when the switch is on. The policy is a `fieldset` of
  native radio buttons, each described. Below them a summary names the mapped
  Tower groups as links to Groups. It is not a second editor: only mappings
  of deleted groups can be removed there, since Groups cannot show them.
- **Groups** (`groupMappings.vue`): which external groups give the group. Add,
  Edit and Remove are dialogs that save immediately. The section says that
  Save changes and Discard do not concern them, and the save bar never counts
  them. Edit states whether access changes, or only the descriptive name.
- **Users** (`externalAccess.vue`): what a user got. Read-only, from the
  server. The latest resolution and the permissions of each open session are
  separate sections, as one set for the whole user would be wrong. Groups
  assigned in Tower keep their editor, with a note when the External only
  policy makes them inactive.

Never resolved, resolved without a match and not loaded are three different
texts. Effective is green; Inactive is neutral, with its reason in words.

A test that did not ask Microsoft Graph, because nothing is mapped, says
"Authentication successful, groups not checked", not plain success.

The password prompt is `reauthenticationDialog.vue`. Its `run()` sends a
change, asks for the password on 403 and sends it once more. It opens over the
dialog or editor it belongs to, which keeps everything typed. Saving an
enabled provider, except for its name, is confirmed because it ends sessions.

External names and identifiers are plain text. Identifiers are in mono and
wrap; they are never cut, as the end can be what differs.
