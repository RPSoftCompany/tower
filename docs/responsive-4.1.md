# Tower 4.1 responsive layout: M5.1 investigation and proposal

Status: **approved; phases 1 (tests and desktop references), 2 (shell) and 3
(shared pieces) of 6 complete, phase 3 awaiting approval**. M6 stays paused. Branch `feat/performance-4.1-optimization`; investigated at `fda1907`
on 2026-12-20.

Tower stays a desktop-first tool. This report covers what happens on tablets
and phones, why, and how to correct it in shared components.

## Method and limits

- The production UI ran on a separate Tower and database with fictional data:
  long provider names, URLs and group names, three hierarchy levels, 38
  variables per configuration, several versions, connections, a hook and
  audit events.
- 22 pages were opened in local Chrome at 320×667, 375×667, 390×844, 430×932,
  667×375, 768×1024, 900×900, 1100×900 and 1440×900. 390 and 1100 used the
  dark theme. Widths under 800 used touch and mobile emulation.
- Each page was measured for crushed text (four or more lines of fewer than
  seven characters on average), narrow fields, controls outside the window,
  scroll areas and target sizes. Text with no width at all counts as hidden,
  so the check can miss the worst cases.
- Separate scripts then used the pages: adding a variable, opening History,
  comparing, searching, editing a user, going back, rotating, and confirming
  the administrator password.
- The on-screen keyboard was **simulated** with a 375×330 window.

The screenshot mentioned in the request did not arrive with it. The defect was
reproduced from its description.

**Not verified in the investigation:** WebKit, any physical phone, a screen
reader, import and export, restore, password reveal, the authentication test
window, and the editors of Secrets Manager, Key Vault, Hooks and Base models.
Phase 1 covers them, except the physical phone and the screen reader: see
[Phase 1](#phase-1-tests-and-desktop-references).

## Cause of the one-character lines

![Settings at 375 px: credential text one character per line, the save bar cut off, Kubernetes and Vault, and the editor with a simulated keyboard](images/tower-4.1-responsive-before-settings-375.png)

In Authentication at 375 px, the text of the saved client secret is 11 px wide.

| Taken by | Width left |
| --- | --- |
| Window | 375 px |
| Sidebar, 64 px | 311 px |
| Page padding, 32 px | 279 px |
| Detail panel padding and border, 42 px | 237 px |
| Section padding and border, 34 px | 203 px |
| Credential box padding and border, 26 px | 177 px |
| Icon, two gaps and the Replace button, 166 px | **11 px** |

Three rules together turn that into one character per line:

1. `.tower-credential__configured` has `flex-wrap: wrap`, but its text has
   `flex: 1 1 0%` and `min-width: 0`. An item with a zero basis always fits,
   so the button never moves to the next line.
2. The button cannot shrink.
3. `overflow-wrap: anywhere` on the page then allows a break at every letter.

`settingsActionRow.vue` has the same fault and does not wrap at all. The title
takes 20 lines. Height adds to it: headings and two levels of navigation stay
in view, so 207 px remain for 3,448 px of content.

## Functions that fail on a phone

These are observed, not expected.

| Function | Observed | Works from about |
| --- | --- | --- |
| Add a variable | Name and value fields are 0 px wide at 320 and 375 | 700 px |
| Read and edit values | The Value column is outside the visible area at 390 and 430; almost no height is left for rows at 375×667 | 768 px |
| History | Opens at x 301–701 in a 375 px window; its Close button is out of view | 768 px |
| Save or discard settings | The buttons end at x 585 and 441; the panel must be scrolled sideways | 600 px |
| Find variable, details | The pane is 24 px wide up to 430 px | 700 px |
| Edit with a keyboard open | 18 px of the user editor remain (simulated) | — |
| 400% zoom of 1280×1024 (320×256) | The user list is 2 px high and nothing scrolls | — |
| Browser Back from a detail | Leaves Settings | no width |
| "All users" with unsaved edits | Returns to the list without any sign of the edits, which are kept | side by side, from 1100 px |

| Window width | New variable, name / value | History, left–right edge | Find, list / details | Save button, right edge |
| --- | --- | --- | --- | --- |
| 320 | 0 / 0 | 301–701 | 187 / 24 | 585 |
| 375 | 0 / 0 | 301–701 | 242 / 24 | 585 |
| 430 | 22 / 0 | 301–701 | 297 / 24 | 585 |
| 600 | 90 / 20 | 301–701 | 340 / 127 | 585 |
| 700 | 130 / 80 | 301–701 | 340 / 227 | 620 |
| 768 | 158 / 121 | 351–751 | 340 / 295 | 654 |
| 900 | 210 / 200 | 483–883 | 340 / 427 | 720 |
| 1100 | 290 / 320 | 683–1083 | 340 / 627 | 1004 |
| 1280 | 279 / 304 | 847–1247 | 340 / 599 | 1182 |

![Workspaces at 375 px: the new variable row, History opened but out of view, Find variable, Archive and Deliveries](images/tower-4.1-responsive-before-workspaces-375.png)

## Shared causes

1. **The shell.** `MainLayout.vue` is always a sidebar next to a page of
   `100vh`. Most pages cannot scroll as a whole, so each adds its own scroll
   areas, and these get what the headings leave over.
2. **Rows built for desktop.** Fixed columns (`9rem` for a type, `22rem` for
   a list, `20rem` for History, `21rem` for Find), buttons that cannot shrink,
   and text with a zero basis.
3. **Repeated list and detail.** The same `narrow` and `detailOpen` switch is
   in 11 settings pages. It is not in the browser history and does not move
   focus: after opening and after going back, focus is on `body`.
4. **Inconsistent breakpoints.**

   | Breakpoint | Used for |
   | --- | --- |
   | 480, 600 and 699 px | Single components and the Find form |
   | 1099 px in CSS, `< 1100` in script | List and detail in turns |
   | 1100 px | The Find form, one pixel off from the above |
   | 1280 px | Sidebar with labels |
   | 1439 px | Settings sections above the content |
   | 1500 px | Endpoint reference |
   | Container, 40rem | One component |
   | `ResizeObserver` | Audit |

   Most look at the window, although the sidebar, the settings navigation and
   a list take different shares of it.
5. **Touch.** Every field measured has text under 16 px, which is known to
   make iOS Safari zoom on focus. Nothing handles safe areas. Nearly every
   control is under 44 px in one direction.
6. **Tests.** Existing tests check overflow of the page. Except for Vault that
   stays clean, as the damage is inside panels.

## Inventory by page

At 375×667 unless noted. "Shared" means that the corrections below are enough,
as far as observed.

| Page | Observed | Component | Own change |
| --- | --- | --- | --- |
| Login | Good | `authPanel` | No |
| Configuration | See above | `configurationPanel`, `configurationVariableRow`, `newConfigurationVariablePanel` | Yes |
| Constant variables | Same new-variable grid; read in code, not run | `constantVariablePanel` and rows | Yes |
| History | Off-screen | `historyPanel` | Yes |
| Archive | 199 px for the comparison, mostly column headings | `compareTable`, `comparisonNavigator` | Yes |
| Time Archive | 199 px for the comparison | `compareTable` | Yes |
| Find variable | Details pane 24 px | `FindVariablePage` | Yes |
| Deliveries | 180 px table; a destination takes 10 lines | `DeliveriesPage` | Yes |
| Audit | 195 px table, sideways scrolling. The full-screen inspector works well | `auditTable`, `auditFilters` | Yes |
| Base values | Usable; the detail is below the whole list | `BasesPage` | Yes |
| Users | Description in 16 lines, names cut | `settingsActionRow`, entity header | Shared |
| Groups | Description in 23 lines, overlapping filter | `settingsSection`, `permissionEditor` | Filter |
| Custom permissions | Filter and segmented control cut off | `segmentedControl` | Toolbar |
| Authentication | Credential text 11 px | `credentialField` | Shared |
| LDAP | Credential text 25 px | `credentialField` | Shared |
| Vault | The token table makes the page 536 px wide | `tower-token-table` | Yes |
| SCP | Credential 28 px, test text 31 px, rule fields cut off | `credentialField`, `connectionTest`, `configurationRules` | Shared |
| Kubernetes | Credential 15 px; the Delete button covers the heading | Same, entity header | Shared |
| Secrets Manager, Key Vault | List only; editor not opened | Same as SCP | To verify |
| Promotions, Endpoints | Navigation and height only | `.tower-detail` | Shared |
| Hooks, Base models | List only; editor not opened | `.tower-detail`, own rows | To verify |
| Dialogs | Reauthentication, mapping, hierarchy and unsaved changes fit. Reauthentication stays usable at 330 px high and keeps edits on Cancel | `.q-dialog` | Shared |

From 768 px no crushed text was found. At 768, History squeezes the table and
Audit scrolls sideways.

## Proposed architecture

### Breakpoints

The window decides only the shell:

| Window | Shell |
| --- | --- |
| Below 768 px | Header and drawer |
| 768–1279 px | Sidebar with icons, as today |
| From 1280 px | Full sidebar, as today |

1280 px is kept instead of the suggested 1200, so that desktop does not
change. Everything inside a page uses container queries.

### Navigation

- **Phone:** a 48 px header with the menu button, Tower and the account. The
  drawer (`q-drawer`) holds the same navigation component as the sidebar, with
  the same permissions. Escape, Back and choosing a destination close it, and
  focus returns to the button. There is no bottom bar.
- **Settings:** one definition of categories feeds the desktop tabs and, on
  phones, one button with the current page that opens a grouped list. URLs do
  not change. M6 only adds entries.

### List and detail

- One `settingsMasterDetail.vue` replaces the 11 copies. Both panels stay
  mounted once, so rotation keeps edits and there are no duplicate forms or
  IDs.
- Side by side from 900 px of container width. It must stay under 920 px,
  which is what a 1440 px desktop leaves.
- With one panel, opening an entity adds `?item=<id>` to the history. Back
  returns to the list with its filter, scroll position and focus. Unsaved
  edits use the existing dialog.

### Scrolling, save bar and dialogs

- Below 768 px wide **or** 500 px high the page scrolls and panels do not.
  Large virtualized lists keep their own area.
- The save bar has its text above two full-width buttons, at the bottom of the
  window with safe-area padding. The viewport gets
  `interactive-widget=resizes-content` for Android. iOS needs a real device.
- History, the Deliveries panel, Find details and complex dialogs are full
  screen, as the Audit inspector already is. Confirmations stay small.

### Forms and data

- Text beside a button gets a real basis of about 12rem, so that the button
  wraps below it. Nested padding is smaller. On touch, fields have 16 px text
  and controls are 44 px.
- Below about 40rem a variable is a stacked row: name and actions, type, then
  the value at full width. It is the same component and logic.
- Comparisons keep sideways scrolling inside their card, with the name column
  in place and compact headings. Audit and Deliveries show the main columns
  and the rest in an inspector.
- No result limit, pagination or request is added, and no API, permission or
  security behavior changes.

## Accessibility

Against [WCAG 2.2](https://www.w3.org/TR/WCAG22/):

| Criterion | Now | Target |
| --- | --- | --- |
| 1.4.10 Reflow (AA), 320 px wide | Fails: hidden fields, and content that cannot be reached at 320×256 | One direction of scrolling, except for comparison tables |
| 2.5.8 Target size, minimum (AA), 24 px | Some targets are smaller, up to 11 in Groups. Exceptions were not assessed | 24 px or spacing everywhere |
| 2.5.5 Target size, enhanced (AAA), 44 px | Nearly all are smaller | 44 px on touch where practical |
| 1.3.4 Orientation (AA) | Both work, but height is lost in landscape | Page scrolling below 500 px high |
| 2.4.3 Focus order (A) | Focus is on `body` after switching panels | Detail heading, then the same row on return |

## Desktop risks

- Sticky headings can lose the element they scroll in.
- List and detail can change places between 1000 and 1440 px.
- The guard for unsaved changes can react to `?item=`.
- Large lists can become slower when their scroll area changes.

Reference screenshots at 1100 and 1440 px and behavior tests come first. The
existing performance profiles cover the last risk.

## Phases

Each is tested and committed separately.

| Phase | Contents | Size |
| --- | --- | --- |
| 1. Tests | Checks for crushed text, narrow fields, clipped actions and lost edits at all sizes; desktop references | Medium |
| 2. Shell | Header, drawer, settings selector, page scrolling, tokens | Large |
| 3. Shared pieces | Master-detail, save bar, credential, action and rule rows, dialogs | Large |
| 4. Configuration | Variable rows, new variable, constants, History, Deliveries panel | Large |
| 5. Data pages | Archive, Time Archive, Find, Audit, Deliveries, Vault tokens, base values | Medium |
| 6. Verification | All suites, both themes, reflow, keyboard, `ui/DESIGN.md` and guides | Medium |

All of it is frontend, without a new runtime dependency.

## Owner decisions

Approved on 2026-12-20, with these decisions:

1. **Breakpoints.** 1280 px is kept: header and drawer below 768 px, the
   sidebar with icons from 768 to 1279 px, the full sidebar from 1280 px.
   Inside workspaces, container queries decide.
2. **`item` in the URL.** A stable, correctly encoded identifier that is not
   secret. Direct links, reload, Back and Forward, deleted, invalid and
   unauthorized entities must work, existing URLs keep working, and no
   sensitive configuration value goes into a URL.
3. **Unsaved changes.** The existing dialog, with Keep editing, Discard
   changes and Save changes, for navigation in Tower, a change of entity and
   the browser history. Edits are never discarded or hidden without it.
4. **WebKit.** In Playwright, locally and in CI, for targeted responsive and
   critical tests. The complete Chromium suite stays as it is.
5. **Physical devices.** iPhone Safari is proposed as a release acceptance
   requirement, Android Chrome strongly recommended. Emulation is not a
   physical test. The manual screen reader checks stay as they are.

The architecture above is approved. Also: hidden list or detail panels must
not take part in keyboard navigation or look active to assistive technology;
editors, filters, selection and scroll positions are kept; the 900 px
container breakpoint is a starting point, to be checked against real widths.
The 1100 and 1440 px layouts must not change without reason.

## Phase 1: tests and desktop references

The tests are in `ui/test/responsive`, with a
[README](https://github.com/RPSoftCompany/tower/blob/master/ui/test/responsive/README.md).
They run on their own database and backend with long fictional data: three
hierarchy levels, a 41-character application name, 38 variables, a 64-character
user name, a 70-character group, all connections, a hook, a failed and a
skipped delivery, an Entra provider with a mapping, and an OpenID Connect
provider. Audit events and deliveries shown are fixed, so that results do not
depend on other tests.

| Tests | Count | Engines | What they check |
| --- | --- | --- | --- |
| Layout | 36 pages and lists | Chrome at 9 sizes, WebKit at 3 | Crushed text, narrow fields, unreachable and overlapping controls, panels too small to read, page overflow, 24 px targets. Each page is opened at 1440 px, kept open while the window changes, and scrolled through at each size |
| Behavior | 20 tests, 23 requirements that fail today | Chrome and WebKit, with touch | Editing values, passwords, adding a variable, History and restore, import and export, list and detail, Back, Forward and reload, turning the phone, saving above a keyboard (simulated), unsaved changes, navigation, field text size, signing in |
| Desktop | 25 pages at 1100 and 1440 px, both themes | Chrome | Place, size and color of every visible heading, control, field and panel, within 2 px |

What fails today is recorded in `known-defects.json`, for each engine, so the
suite passes now and each phase shows what it fixed: a new defect fails, and so
does a fixed one still listed. Today the list has 259 layout entries in Chrome
(page, size and kind of defect) and 140 in WebKit. At 1100 and 1440 px there
are only three: the History comparison with less than 240 px in sight, and
small targets in the results of Find variable.

### Do the tests detect damage?

The built CSS was damaged on purpose, then restored:

| Damage | Detected by |
| --- | --- |
| Sidebar 5rem wide from 1000 px | Desktop references, at 1100 and 1440 px |
| Save bar hidden below 400 px | Behavior: edits no longer visible after turning the phone |
| List items 420 px wide below 400 px | Layout: controls cut off in the lists (only after lists were measured on their own, which this check led to) |
| Field text 16 px | Behavior: "works now, remove it from the list" |

### Where they ran

| Machine | Result |
| --- | --- |
| This machine (CachyOS), Chrome 159 and WebKit 27.2 | 160 tests pass, twice, in four parallel parts |
| Ubuntu 22.04 in a container, set up like the CI job (`playwright install --with-deps`) | Chrome: all 105 pass, the desktop references included. WebKit: all layout tests pass, after the change described below |
| Existing suite, Chrome | 188 pass, 2 optional profiles skipped (190 in 27 files); tutorials, 13 pass |

The CI workflow has a new job, `test-responsive`, in two parts, which installs
WebKit with its system libraries. It has not run on GitHub yet: nothing was
pushed.

On Ubuntu, WebKit did not show three entries of the configuration page at
375×667: the variables there are below the fold, and Tower renders them only
when they are scrolled to. The layout tests now scroll through each page,
which also found more defects below the fold.

On this machine, Playwright's WebKit lacks `libicu74` and `libxml2` of Ubuntu.
They were copied, from the Ubuntu packages, into the WebKit folder of
Playwright's cache only, and the check of system libraries is skipped with
`PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1`. Nothing was installed on the
system.

### Found in phase 1

Worse than reported above, or new:

- **The values of a configuration cannot be read on a phone.** In the
  investigation they were outside the visible area at 390 and 430 px. In
  fact, from 375 to 430 px the Value column is 0 px wide, and at 375×667 the
  list of variables has 25 px or less: no value can be read, revealed or
  edited. History, when open, does the same up to 900 px.
- **Constant variables:** value fields are 28 px wide at 900 px and 0 px
  below.
- **Reloading or closing a page with unsaved changes drops them** without a
  question; Tower has no `beforeunload` handler. Back to a page outside Tower
  does the same. This falls under decision 3.
- **From the list, Keep editing hides the edits.** After "All users" with
  unsaved changes, choosing another user and then Keep editing leaves the
  list on screen, with the edited user hidden.
- **Navigation is not named on a phone:** the sidebar shows icons without
  labels at every width under 1280 px.
- Many more controls cut off by panels, in all settings editors, including
  Secrets Manager, Key Vault, Hooks and Base models, and in Groups, LDAP, SCP
  and Kubernetes buttons overlap their labels below 430 px.

Works already, in both engines: import and export at 375 px, the
authentication test window and its result, Back with unsaved edits
inside Tower (the dialog appears), the filter and selection of a list after
returning to it, the save bar in portrait and landscape, and signing in at all
sizes.

### Not covered by phase 1

- A physical phone, a real on-screen keyboard and a screen reader.
- Pixel comparison in CI: geometry is compared instead. 100 images of the
  desktop at 1100 and 1440 px in both themes were kept outside the
  repository, for comparison on this machine in phase 6.
- The kinds of defects are recorded, not each element: a new narrow field on
  a page that has one at that size already is not noticed.

## Phase 2: shell, navigation and page scrolling

### What changed

| Width | Before | Now |
| --- | --- | --- |
| From 1280 px | Sidebar with names | Unchanged |
| 768 to 1279 px | Icons only; names only as tooltips of single links | Icons, each named for assistive technology, with a tooltip for every item (groups and the account included) and a bar marking the page shown |
| Below 768 px | The same icon sidebar, taking 64 px of the screen | A header with the menu button and Tower, and a navigation drawer with names |

- **One navigation for every width.** `components/drawer/navigation.ts`
  defines the main areas, the Archive group and the bases. The sidebar and the
  drawer both render it, through the same component (`mainNavigation.vue`), so
  that Settings is shown under the same rule (`hasAdminRights`) everywhere.
- **The drawer** is a dialog, named Navigation. It opens with the focus on the
  page shown and closes with Escape, its close button, the backdrop, a link,
  or Back. Back closes it without leaving the page. The focus then returns to
  the menu button. The menu button is 44 px, and says whether the drawer is
  open.
- **Settings below 768 px** shows a selector instead of the two rows of tabs.
  It names the section shown and its category, and opens a list of all 15
  sections grouped by category, with the current one marked. The sections and
  categories are defined once (`components/settings/settingsNavigation.ts`),
  and the tabs from 768 px are built from the same list. Routes are unchanged.
- **Page scrolling.** Below 768 px wide or 500 px high, the page scrolls as a
  whole instead of each panel within a fixed height. This is what made lists
  and editors 0 to 25 px high on a phone in landscape, with a keyboard, or
  zoomed. The detail panel keeps its own sideways scrolling for content wider
  than it. Above those sizes nothing changes.
- **Viewport.** `viewport-fit=cover` with padding for the safe areas (notch,
  rounded corners, home indicator), and `interactive-widget=resizes-content`,
  so the keyboard makes the page shorter instead of covering it. Zoom is not
  limited. On touch screens, field text is 16 px, so that Safari does not zoom
  in when a field gets the focus.
- **Unsaved changes.** Inside Tower, the existing dialog (Keep editing,
  Discard, Save) still asks, also from the drawer and the section selector.
  For reload, closing the tab and leaving Tower, the browser's own question is
  registered only while there are unsaved changes, and removed when they are
  saved or discarded. Opening the drawer, resizing and turning the phone keep
  the editor and its changes.

### Results

All 184 responsive tests pass in Chrome and WebKit, with the new
`shell.spec.js` (12 tests, both engines). The existing browser suite passes
too: 188 tests, 2 optional profiles skipped, and 13 tutorials.

**Fixed: 12 of the 23 behaviours that failed in phase 1**, removed from
`known-defects.json` because they now pass in both engines:

- Navigation is named and reachable, in portrait and in landscape.
- Every settings area can be found by name.
- Reloading asks before it drops changes.
- Field text is 16 px in configuration, Find variable and Settings.
- An entity has room above the keyboard and in landscape; a list has room at
  667×375 and at 320×256 (400% zoom of 1280×1024).
- The save bar can be reached above the keyboard.

**Layout defects:** 259 → 160 entries in Chrome, 140 → 66 in WebKit.

| Kind | Chrome | WebKit |
| --- | --- | --- |
| Panel too small to read (squeezed) | 69 → 12 | 49 → 5 |
| Controls cut off (clipped) | 60 → 45 | 29 → 21 |
| Crushed text | 52 → 41 | 26 → 13 |
| Overlap | 34 → 22 | 19 → 9 |
| Narrow fields | 28 → 22 | 12 → 10 |
| Page wider than the window | 5 → 4 | 2 → 2 |
| Targets under 24 px | 11 → 14 | 3 → 6 |

Ten page sizes gained a kind of defect. Each is a control that was not
measured before, because its panel could not be scrolled to. On the
configuration page at 375 and 320 px, the list of variables used to be 25 px
high. Now it can be scrolled, and its rows show their own defects: the 8 px
Show value button, and the masked value crushed to 8 lines. In Authentication
and Key Vault at 320 px, the credential rows can now be read, and their text is
crushed. These rows are the subject of phases 3 and 4.

**Remaining for later phases** (11 behaviours, all in both engines unless
noted):

| Phase | Behaviours | Pages with most layout entries |
| --- | --- | --- |
| 3. Shared pieces | The focus moves into the opened entity and back to the list; Back returns to the list and Forward to the entity; reloading keeps the opened entity; returning to the list mentions the changes; Keep editing shows them again; leaving a user offers to save | Settings editors and lists: users, groups, Hooks, Vault, connections |
| 4. Configuration | A value is wide enough to edit; a password can be revealed; a new variable can be typed and added; History is inside the window | Configuration with History (42), configuration (20), new variable (16), constants (13) |
| 5. Data pages | — | Audit (11), Find variable (9), Archive (7), Deliveries (7), Time Archive (4) |

### Desktop

The geometry references at 1100 and 1440 px match in both themes, without
being regenerated. The phase 1 images match at 1440 px. At 1100 px, each
image differs in one place only: a bar of 3×22 px at the left edge, beside
the item of the page shown. This is the intentional selection marker of the
icon sidebar (requirement 2): before, the page shown was marked only by a
background of low contrast. The references and images were not regenerated.

### Screenshots

Before is commit `eb44b61` (phase 1), after is this phase, with the same data
and Chrome. Emulated, not on a phone.

![375×667, dark: Settings before, Settings now, the drawer and the section selector](images/tower-4.1-responsive-phase2-375-dark.png)

![375×667, light: the same](images/tower-4.1-responsive-phase2-375-light.png)

![375×667: configuration before and now (light), a user before and now (dark)](images/tower-4.1-responsive-phase2-375-pages.png)

![768×1024: before and now, unchanged](images/tower-4.1-responsive-phase2-768.png)

![1100×900: before and now, with the selection marker](images/tower-4.1-responsive-phase2-1100.png)

![1440×900: before and now, unchanged](images/tower-4.1-responsive-phase2-1440.png)

### Test runs

- Each run makes its own database and drops it at the end. A database left by
  a run stopped before its end is now dropped by the next run after 12 hours.
  Only names of the form `tower_ui_test_<13 digits>` are dropped; this was
  checked against a database in memory holding other names.
- Runs in parallel parts can update `known-defects.json` together: they take
  turns with a lock.
- On this machine, each part ran with its own MongoDB in memory (no Docker
  volume) and its own network namespace. The database, the processes and the
  container are removed on exit, on Ctrl+C and on SIGTERM; this was checked by
  interrupting runs, which cleaned up within half a second. That script is
  local and not part of the repository. Disk space was checked before each
  large run.
- CI still installs WebKit with `npx playwright install --with-deps webkit`.
  The copied libraries and `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1`
  described under phase 1 are needed on this machine only (CachyOS), and are
  not used in CI or anywhere else.

### Not covered by phase 2

- A physical phone, a real keyboard and a screen reader (see below).
- Browser zoom itself: 400% is simulated with the window size it gives
  (320×256 for 1280×1024).

## Phase 3: shared list and details, rows, save bars and dialogs

### What changed

- **One list and details for every settings page.** Users, Groups, Custom
  permissions, Authentication, Promotions, Hooks, Endpoints, SCP, Secrets
  Manager, Key Vault and Kubernetes each had their own copy of the narrow
  layout (a 1100 px window rule, a Back button, `v-show` on the list). They now
  share `components/settings/settingsMasterDetail.vue`. The pages keep their
  own data, forms, saving and checks; the component only decides what is
  shown, the address, Back, focus and scrolling.
  - It measures **its own width**, not the window's: under 56 rem (896 px)
    the list and the details take turns. At 768 px and 1100 px nothing changes
    on a desktop, because the rule gives the same result there.
  - The panel not shown is `display: none`: it cannot get the focus and is not
    read by assistive technology. It stays in the page, so its filter,
    selection, scroll position and unsaved edits remain.
  - **Back** is a button named after the list ("All users", "All
    connections"), at the top of the details.
- **The address of an entity**, `?item=<id>` (approved decision 2). The id is
  the one the API already uses: a user or group id, a base or event name, a
  connection id, `local` for the local sign-in. Never a value or a secret.
  - In turns, opening an entity adds a step to the history: Back of the
    browser returns to the list, Forward to the entity. Side by side, choosing
    another entity replaces the address and adds nothing to Back.
  - A link and a reload open the entity once the list has loaded.
  - An unknown id (invalid, deleted, or not allowed for this account) shows a
    message ("This user does not exist, or cannot be shown."), removes the id
    from the address and shows the list. The API is unchanged: an entity the
    account may not read is not in its list, so it is treated like a deleted
    one, without saying which.
  - When nothing was asked for, a page's own first choice (Endpoints opens the
    first endpoint) leaves the address as it was, so existing addresses stay
    as they are. Groups still accepts `?group=` from earlier links, and
    replaces it with `?item=`.
- **Unsaved changes** use the dialog of phase 2 (Keep editing, Discard
  changes, Save changes) for every way out of an entity: the Back action, Back
  of the browser, the drawer and the section selector. Keep editing returns to the entity with its changes,
  and Escape counts as Keep editing. Save and Discard clear the changes, and
  with them the browser's question on reload. Changing the window's size or
  turning the phone changes nothing in the editor. The list marks the entity
  with unsaved changes "Unsaved", in amber with the word, on every page; the
  connection pages said "Modified" before.
- **Focus and scrolling.** Opening an entity in turns moves the focus to its
  details and the page to the top. Returning restores the list's scroll
  position, the window's, and the focus on the entity left.
- **Text beside controls** (entity headers, sections, action rows,
  credentials, Test connection) keeps at least 12 rem. When its controls do
  not fit beside it, they move below it, to the right. Before, the text took
  what the controls left, down to one word per line, and Replace or Test
  connection could overlap it. No text is cut or broken at arbitrary places:
  names wrap only when a single word is wider than the panel.
- **Panels adapt to their own width** (CSS container queries on the detail
  panel). Under 30 rem: less padding; long entity names wrap instead of
  ending in an ellipsis; the Kubernetes context is one column; the Hooks
  header table gives each header its own block with Header, Value and
  Sensitive labels. The few other fixes are in shared classes too: the
  segmented filter (Custom permissions) wraps, the SCP upload fields fall to
  one column, and group chips stay within their field.
- **Save bars.** When the page scrolls as a whole (narrow or short windows),
  the save bar stays at the bottom of the window (it used to be inside a
  panel that scrolled on its own), above the home indicator's safe area. The
  page ends below it, so it never covers the last field or message. Under
  30 rem the count of changes has its own line, and Discard and Save share
  the line below, each at least 44 px high.
- **Dialogs** keep Quasar's 24 px margin, or the safe area when that is
  larger (a notch in landscape). Their height already follows the visible
  window, also with a keyboard (Quasar), and they scroll inside it. Focus
  trapping, labels, confirmations and the administrator's reauthentication
  are unchanged.
- **Credentials narrower than 26 rem** put their icon, text and buttons in
  a column, aligned left, instead of one line where the text was left a few
  words wide.
- **Credentials** are unchanged in what they do: write-only, the saved value
  is never sent to the browser, Replace opens an empty field, Cancel
  replacement keeps the saved one.

Nothing changed in the API, in authorization or in which actions are shown
to whom.

### Results

**Fixed: the 7 behaviours left for phase 3**, removed from
`known-defects.json` because they pass in Chrome and WebKit: the focus moves
into the opened entity and back to the list; Back returns to the list and
Forward to the entity; reloading keeps the opened entity; returning to the
list mentions the changes; Keep editing shows them again; leaving a user
offers to save. The 4 left are for phases 4 and 5.

**Layout defects:** 160 → 137 entries in Chrome, 66 → 58 in WebKit. Of the
fourteen settings pages to verify, only Vault has any left, at every phone
size: its token table of five columns is clipped and widens the page. It is
a data table, planned with the other tables for phase 5.

| Kind | Chrome | WebKit |
| --- | --- | --- |
| Controls cut off (clipped) | 45 → 39 | 21 → 19 |
| Crushed text | 41 → 31 | 13 → 9 |
| Overlap | 22 → 15 | 9 → 7 |
| Panel too small to read (squeezed) | 12 → 12 | 5 → 5 |
| Narrow fields | 22 → 22 | 10 → 10 |
| Page wider than the window | 4 → 4 | 2 → 2 |
| Targets under 24 px | 14 → 14 | 6 → 6 |

The entries fixed, by page (Chrome; WebKit has the same at 375 and 390 px):
credentials crushed and Replace overlapping their text in LDAP, SCP, Secrets
Manager, Key Vault, Kubernetes and Authentication; Test connection
overlapping; Users action rows crushed to 13–18 lines and a group's remove
button cut off; the Groups mapping header crushed and Add mapping
overlapping it; Add hook overlapping and the header table's buttons cut off
at every phone size; the permissions filter cut off; Kubernetes' Delete
overlapping its name, and the namespace crushed to 6 lines.

**New defects: none.** No page and size gained a kind of defect, in either
engine. Unlike phase 2, no new control became measurable.

**Uncertain.** The list records kinds of defects for each page and size, not
single elements, so it cannot show a new defect of a kind a page already has.
To close that gap for this phase, every element measured on the settings
pages was listed (`LAYOUT_REPORT`, see the tests' README) before and after:
on the fourteen pages, only Vault's token table remains. Pages outside
settings use few of the changed classes (sections, action rows); their
entries did not change.

### New tests

`entities.spec.js` (28 tests in each engine):

- For each of the eleven pages with a list, on a 375×667 phone: an entity's
  address, reload, Back and Forward of the browser, the Back action, the
  focus moving into the entity and back to it in the list, the list out of
  reach while the entity is open; and an unknown id.
- Unsaved changes: Back of the browser asks; Keep editing keeps the changes
  and the address; the Back action with Discard leaves without them.
- A saved SCP key at 375 px: the text keeps its width, Replace is in sight,
  the new field is empty and has the focus, Cancel replacement is in sight.
- The save bar at 375×667: in sight wherever the page is scrolled, Discard
  and Save at least 44 px high, and the last control of the page above it.
- A 64-character user name is read whole.
- The question at 320×256 (400% zoom): each button can be reached, and Tab
  never leaves the dialog for the page.
- On a desktop: list and details side by side, choosing in place adds nothing
  to Back, a reload opens the entity, and a narrower window keeps it open.

Two existing tests changed with the approved behaviour, without loosening
what they check:

- `test/e2e/authentication.spec.js` expected All providers to hide a new
  provider with unsaved edits without a word; it now expects the question,
  and that Keep editing keeps the edits.
- `shell.spec.js`, "the browser asks only while there are unsaved changes",
  reset a password and saved it, which failed when the database held the
  same reset from an earlier attempt of the same run. It now saves either
  change.

### Desktop

The geometry references at 1100 and 1440 px match in both themes, without
being regenerated. Images were compared with the phase 1 images: at 1440 px
they match; at 1100 px each differs only by the selection marker of phase 2
(3×22 px at the left edge). Phase 3 changes nothing visible on these desktop
pages. The phase 1 images, kept outside the repository, were found missing
during this phase and were made again from commit `eb44b61` (phase 1) with
the same tests, data and browser. The backend and tests are unchanged since
then. With the comparison, a missing image now fails instead of being
written.

Intentional changes, visible only in narrow panels or with unsaved changes:
"Unsaved" instead of "Modified" on connection lists; names that wrap instead
of an ellipsis under 30 rem; controls below their text when they do not fit;
the save bar's layout under 30 rem; the Hooks header table in blocks under
30 rem.

### Screenshots

Before is commit `2ea1570` (phase 2), after is this phase, with the same data
and Chrome, the entity open. Emulated, not on a phone. At 375 px the top of
each page is shown.

![375×667, light: Users, Groups, Custom permissions, Authentication, Hooks, SCP and Kubernetes, phase 2 above, phase 3 below](images/tower-4.1-responsive-phase3-375-light.png)

![375×667, dark: the same](images/tower-4.1-responsive-phase3-375-dark.png)

![375×667, light: Base models, Promotions, Endpoints, LDAP, Vault, Secrets Manager and Key Vault](images/tower-4.1-responsive-phase3-375-pages.png)

![768×1024: Users (light) and Kubernetes (dark), unchanged](images/tower-4.1-responsive-phase3-768.png)

![1100×900: unchanged](images/tower-4.1-responsive-phase3-1100.png)

![1440×900: unchanged](images/tower-4.1-responsive-phase3-1440.png)

### Test runs

- **Leftover test databases.** Phase 2 dropped any database named
  `tower_ui_test_<13 digits>` older than 12 hours. Now each run marks its own
  database and refreshes the mark every minute while it runs. A later run
  drops a leftover only when all of these hold: the server is on this machine
  (or `TOWER_TEST_CLEANUP=1` says it is disposable), the name matches, the
  database carries the mark of these tests, the mark is more than an hour
  old, and, for a run of this machine, its process is gone. A database
  without the mark is never dropped, so leftovers of the e2e suite (which does
  not mark) stay until removed by hand. Checked against a MongoDB in memory
  holding seven databases: only the ended, marked one was dropped; one with
  an old mark of a live process, one with a recent mark, one unmarked, one
  with another mark, one with another name and the run's own were kept. A
  server elsewhere is not touched.
- The other rules of phase 2 are unchanged: each part with its own MongoDB in
  memory and network namespace, cleaned up on exit and interruption; disk
  space checked before large runs; no Docker volume or unrelated database
  removed. CI still installs WebKit with Playwright.

### Not covered by phase 3

- Safe areas: emulation reports none, so only the CSS was checked, not a
  notch. The keyboard is simulated by a shorter window.
- A screen reader. Hidden panels use `display: none`, which removes them from
  the accessibility tree; tested as not visible and not focusable.
- Configuration workspaces, History, data tables (Vault tokens included) and
  the other pages of phases 4 and 5.

## Archive and Time archive

### What changed

Before, at 375 px the comparison had 199 px: one or two characters a line,
the second column out of sight. Now both pages are one workspace
(`ui/src/components/comparison/`, described in `ui/DESIGN.md`, "The
comparison workspace"):

- Two views of the same comparison, **Table** and **Stacked**, and **Auto**,
  the default, which takes the table when the card holds it with a name of
  8rem and 11rem a configuration, and Stacked otherwise. At 1100 and 1440
  that is the table as before, with no new control. A choice of view is kept
  in `localStorage` and can be returned to Auto.
- A table that does not fit scrolls sideways inside its card, its name column
  fixed, instead of being compressed.
- Letters A–D stay with their configurations; the first free one is reused.
- Per variable: Same, Different, Different types, Missing in …, Not
  compared, from one shared function. Passwords stay masked and are never
  Same, also next to compared values ("Different · Not compared: B").
- In a narrow workspace, **Compared** lists the configurations with letter,
  full path, Baseline and version or time, and a menu: Set as baseline, Move
  up, Move down, Remove configuration. **Add configuration** opens the path
  bar in a dialog (Cancel, Add to comparison), disabled at four with the
  reason.
- The comparison logic moved out of `compareTable.vue` unchanged
  (`comparison.ts`); `ArchiveConfig` gained its `reference`.

### Results

- **Fixed in `known-defects.json`**, found fixed by the layout test and
  removed: Archive clipped and crushed at 320, 375 and 390 and crushed at
  430 (Chromium), clipped and crushed at 375 and 390 (WebKit); Time archive
  crushed at 320–430 (Chromium) and its WebKit entries. Nothing was added.
- **New tests**, `ui/test/responsive/comparison.spec.js`, 16 in each of
  Chromium and WebKit, on a Region of its own with four configurations (long
  names and URLs, a list, JSON text, a number in one and a text in another, a
  variable missing in one, an empty value, passwords in all and in some):
  - Auto: the table at 1440, Stacked at 375×667, 667×375 and 390×844; a
    resize keeps the configurations and the filter and makes no request.
  - Each status, the type line, the accessible name of each value, multi-line
    text kept, no password value anywhere in the page.
  - Letters through remove, add, Move up, Set as baseline and Move down; the
    baseline follows; the menus by keyboard too, the focus back on the
    configuration.
  - Add configuration: focus in the dialog, Cancel changes nothing and gives
    the focus back, Add to comparison disabled for a partial path, at four the
    button disabled with its reason; changing a version changes the statuses.
  - Table, Stacked and Auto: by keyboard arrows, kept in `localStorage`, Auto
    again from a wide window; the table scrolls in its card with readable
    widths and the names in sight; no request.
  - Time archive: the times, Change the time, statuses.
  - At 320×568, 375×667, 390×844, 430×932, 667×375, 375×330, 768×1024,
    900×900, 1100×900 and 1440×900: nothing wider than the window, values at
    least 10rem, names at least 12rem, or table columns at their minimum;
    every configuration reachable.
- **Desktop**: the references at 1100 and 1440 are unchanged and pass.

### Screenshots

Before is commit `84fa4c2`, after is this change, same data, Chrome,
emulated. At 375 px: Archive before, Archive (Auto: Stacked), Archive with
Table chosen, Time archive before, Time archive after. Values below the
window are drawn as they come into view, so the full-page captures leave them
out.

![375×667, light](images/tower-4.1-responsive-comparison-375-light.png)

![375×667, dark](images/tower-4.1-responsive-comparison-375-dark.png)

![768×1024: Archive before and after (Auto: the table), Time archive after](images/tower-4.1-responsive-comparison-768.png)

![1100×900, dark: before and after, unchanged](images/tower-4.1-responsive-comparison-1100.png)

### Column headings

An approved change of the desktop: the headings showed the path, version,
date, author, the whole comment and the arrows around all of it, so a long
comment made every column tall. Now each column has its letter, Baseline
and remove; the path; Previous, Version #n and Next together (Time archive:
As at and the time to change); the date, secondary (Time archive: the
version found and when it was saved); and Version details, which has the
author and the whole comment. The rows line up across columns (a CSS
subgrid) and Name is at the bottom. Measured with the test data: 119 px in
Archive, 111 px in Time archive at 1100 and 1440, 127 px for Time archive at
768, where its date wraps.

- **Desktop references**: those of Archive and Time archive at 1100 and 1440
  were written again, after checking that everything above the table is the
  same as before and that the columns are the two configurations meant. The
  others are unchanged. The `compare` helper of the tests could pick the
  option of the previous search; it now waits for the results of what it
  typed and for each configuration to be added.
- **New tests** in `comparison.spec.js`, Chromium and WebKit: headings at
  1440 and 1100 no taller than 120 px with a comment of 14 long lines, each
  row level across columns, Name at the bottom, no comment or author in the
  heading; Previous and Next with their disabled states; remove from the
  heading; Version details by keyboard (Enter, Escape, the focus back), mouse
  and touch, with the whole comment, its lines kept and scrolling inside, and
  nothing for a missing comment; a dialog within the window at 375; Time
  archive's time asked for, version found and Change the time.
- Found on the way: Quasar's `padding` property on a button also removes its
  minimum height, so Version details is padded in CSS to stay 24 px high.

![1100×900, light: Archive before and after, Time archive before and after](images/tower-4.1-responsive-comparison-header-1100-light.png)

![1100×900, dark: the same](images/tower-4.1-responsive-comparison-header-1100-dark.png)

![Version details at 1100: Archive (dark), Time archive (light)](images/tower-4.1-responsive-comparison-details-1100.png)

![375×667: Compared in light and dark, and Version details as a dialog](images/tower-4.1-responsive-comparison-details-375.png)

### Not covered

- No grouping of variables and no differences-only filter: the filter and
  Show differences are as before (owner decision 2).
- The desktop table heading has the letters but no menu: reordering there is
  still by dragging. The menus are in Compared, shown in a narrow workspace
  and with the Stacked view.
- The View choice is shown only when the table does not fit, or a choice
  other than Auto was made.
- A Quasar menu takes the focus itself when it opens; Tab reaches its
  actions, as in every menu of Tower.
- A screen reader and a phone, as in the earlier phases.
- `endpoints.spec.js`, "adds an endpoint, puts it first and saves it", fails
  in this checkout at the call of the saved endpoint (`GET /v1/qa/TEST`: 404)
  after the page saved it correctly; not related to these pages.

## Phase 4: Configuration

### What changed

- **New variable** (Configuration and Constants): in a narrow table the
  name, type and value each have a line of their own, then the switches of a
  constant, Add filling the rest of the line and Close (44 px targets). Wide
  tables keep their columns.
- **The form takes the focus when it appears.** It appears only once the
  user's rights (and for Constants the configuration) are known: pressing
  Add variable before that left it open without the focus, below the part of
  the page shown. Now the focus moves to its name when it appears, and the
  whole form is brought into view. This was a keyboard bug at every size.
- **History and Deliveries** open above the variables in a narrow frame;
  opened out of view, they are brought into view, below the phone's header.
  Beside the variables nothing moves. Mark for promotion and Restore version
  take a line each there, so neither label is cut.
- **Show and hide a saved password** is at least 24 px in a phone's window
  (under 48 rem); its padding property set its minimum to none. The desktop
  keeps its 21 px.

### Results

- **Fixed in `known-defects.json`**, found fixed by the tests and removed:
  the new variable at 320–430 (narrow, clipped, overlap) in Chromium and
  WebKit; History clipped at 320–390 and the 667×375 target; and the three
  behaviour checks "a new variable can be typed and added", "a password can
  be revealed" and "the history is inside the window", in both browsers.
  Nothing was added.
- **A test corrected.** "A password can be revealed" looked for the row of a
  password that is drawn only once in view, and timed out before it was
  drawn. It now brings the row's place into view first, as scrolling does;
  the check itself is unchanged and passes in both browsers.
- **Run 8 times in each browser**, "a variable can be added" passes every
  time: before the focus fix it failed about one time in two.
- **Desktop**: the references at 1100 and 1440 are unchanged and pass.
- **Remaining for Configuration**: on a desktop, History's comparison had
  about 200 px in sight at 768–1440 ("squeezed"); corrected after the
  review of this phase, see "History's comparison on a desktop".

### Screenshots

Before is commit `a3dd884`, after is this phase, at 375×667 in Chrome,
emulated: the new variable (before, after), a new constant (before, after)
and History opened (before: out of view; after).

![375×667, light](images/tower-4.1-responsive-phase4-375-light.png)

![375×667, dark](images/tower-4.1-responsive-phase4-375-dark.png)

### Test runs

Responsive suite: 282 passed in Chromium and WebKit. E2E: all passed but
`endpoints.spec.js`, "adds an endpoint, puts it first and saves it", which
fails at the backend's answer (404) after the page saved it, as before this
phase: a test that depends on data another file saves, failing whenever the
suite is split (see `endpoints-test-4.1-investigation.md`). A comparison test that waited for a lazily drawn block once timed
out with six suites running at once; it now scrolls to the block again
until it is drawn.

## History's comparison on a desktop

Approved after phase 4 as an intentional change of the desktop layout,
limited to History.

### Cause

Height, not width. History fills the workspace below the path and the
toolbar: 539 px of a 900 px window. Before the changes it had, one under
another, the header (48 px), the versions (216 px: at most 40% of the panel),
the footer with the actions (77 px), and the comparison: 198 px, the only
part that scrolls with the changes. Of those 198 px, the comparison's own
heading took 171 px: the title, the two sides on two lines each, the count
with its switch, and the added, modified and removed counts, each split over
two lines in the panel's width. No change was in view without scrolling.
The scroll areas were not nested; the versions and the comparison scroll
each on its own, as before.

### Change

- "Only differences" beside the heading "Comparison", not on a line of its
  own.
- The sides on one line: "Historical **Version #2** → Current **Version
  #3**" (Latest saved, Current values and Includes unsaved changes as
  before).
- The count of differences first in the line of counts, each count kept with
  its word.
- The versions at most 30% of the panel (40% before): two and a half
  versions in view, the list scrolling and keyboard-reachable as before.

The comparison's heading is now 123 px and its scroll area 252 px at
1440×900 and 1100×900, 275 px at 768×1024; the first change is in view.
Version selection, Restore version and Mark for promotion, the footer, the
comparison, password masking ("password values not compared") and the
sides' wording are unchanged. Nothing outside History moved.

### Verification

- "Squeezed" for History is fixed at 1440, 1100, 900 and 768 in Chromium, and
  removed from `known-defects.json` by an update run; WebKit had not listed it.
- The desktop references `configuration-history-1100` and `-1440` were
  regenerated after review of the change: the only elements that differ are
  History's versions section, its comparison section and the comparison's
  heading. All 50 desktop references pass.
- The browser tests of History, its profile and passwords pass (11).

![History at 1440×900, light: before and after](images/tower-4.1-history-comparison-1440-light.png)

![History at 1440×900, dark: before and after](images/tower-4.1-history-comparison-1440-dark.png)

## Phase 5: data-heavy workspaces

Find variable, Deliveries, Audit and Vault, as proposed and approved. Base
values had no defect at any size and is unchanged. SCP and Hooks reuse some
of the token table's classes but have no such table and no defect: they are
unchanged, and pass the layout checks in both browsers.

### Find variable

- **One panel at a time** when the results are under 40 rem: the hierarchy
  at the full width; a context chosen opens its variables full screen, with
  Back to results. Before, the splitter kept at least 260 px for the
  hierarchy, leaving the variables about 80 px on a phone: names broke over
  seven lines and Open configuration was cut off.
- **Back returns to the results as they were**: the context stays chosen and
  focused, and the page keeps its scroll position (restored exactly: giving
  the focus back moved it by 10 px in WebKit). The context chosen already
  opens again.
- **The table is cards**, with Sort by and a direction button; all 270
  results of the test data in pages of 50, as before.
- **The hierarchy, the details, the counts, the password mask and the
  virtual tree** are the same components in both layouts. The performance
  profile with 1,000 contexts passes at 375×667 too, drawing about 300 DOM
  nodes.
- **Variable names are links of 24 px** at every width (17 px before).

### Deliveries

- **Each delivery is a card** under 50 rem, with every field: Time,
  Configuration, Version, Destination, Outcome with its error, and Started
  by. Errors are shown whole and wrap; nothing is truncated, so no separate
  expanded view is needed. Filters, paging and the actions are unchanged.

### Audit

- **Filters**: the search, the time range, the quick filters, Reset filters
  and Refresh stay in view. User, Entity, Method, Outcome and HTTP status
  code moved to More filters, a dialog that counts those set. They are the
  same controls, defined once, changing the same URL state as when wide; the
  dialog stays open while the URL changes, and returns the focus to its
  button.
- **Events are cards**: time and outcome, method with the resource and its
  path, the user, and Details, which opens the existing inspector full
  screen. Sort by and a direction button sort as the headings do.
- **The events scroll with the page.** Before, the filters filled the
  window and the table scrolled in a box of 0 to 230 px, cut at both sides.

### Vault

- **Each token assignment is a card** under 36 rem: Base, Value, Token
  (masked), Allowed secret paths, then Replace, paths and Remove on a line of
  their own (44 px). The replacement and path editors open in the card. The
  page no longer overflows (472 px in a 375 px window before).

### Results

- **`known-defects.json` is empty**: every defect recorded for these pages is
  fixed, in Chromium at nine sizes and WebKit at three, and removed by update
  runs. No new defect appeared on any page.
- **New tests** (`workspaces.spec.js`, 6 in each browser, at 375×667 with
  touch): Find variable's full-screen details by keyboard and touch, with the
  selection, focus and scroll position kept; its table sorted and paged;
  Deliveries' fields and whole error; Audit's More filters by keyboard, its
  count, URL and Reset; Audit's Sort by and inspector; Vault's cards, their
  masked token, Replace, Remove and Keep.
- **Desktop references**: Vault at 1440 and Deliveries at 1100 and 1440 were
  regenerated because their rows now carry `role="row"`, which the
  measurement counts as elements; every other element is identical. Find
  variable at 1100 and 1440 changed only in the height of the variable links
  (17 to 24 px, approved). All other references pass unchanged.
- **Runs**: responsive suite 294 passed (172 Chromium, 122 WebKit); browser
  suite 188 passed, 2 opt-in profiles skipped (both Find variable profiles,
  desktop and phone, passed when run). ESLint and Prettier clean.

Not covered: physical devices and screen readers (see below).

### Screenshots

375×667 in Chrome, emulated; before is commit `f1d9c09`, after is this
phase. Each pair is before, then after.

Find variable: the hierarchy, a context's variables, the table.

![Find variable, light](images/tower-4.1-responsive-phase5-find-light.png)

![Find variable, dark](images/tower-4.1-responsive-phase5-find-dark.png)

Audit: the page, its events, the filters (after: More filters).

![Audit, light](images/tower-4.1-responsive-phase5-audit-light.png)

![Audit, dark](images/tower-4.1-responsive-phase5-audit-dark.png)

Deliveries, and Vault's token assignments.

![Deliveries and Vault, light](images/tower-4.1-responsive-phase5-deliveries-vault-light.png)

![Deliveries and Vault, dark](images/tower-4.1-responsive-phase5-deliveries-vault-dark.png)

## Phase 6: verification

Of the final implementation, phases 1 to 5 and the two fixes below. Every
result here is automated, in emulated browsers on Linux: Chromium and
WebKit (Playwright 1.66) with touch and a phone's user agent where it says
so. Nothing here stands for a physical device or a screen reader; those
checks are listed under Physical device verification and remain to be done.

### Fixes

- **Audit cards lost their column headings for assistive technology**
  (introduced in phase 5). Compact, the table's headings had `display: none`:
  Chromium exposed each event as a row of unlabelled cells with no column
  headings, and nothing kept it a table in WebKit once its rows were grids.
  The headings are now hidden visually only, as text (Sort by sorts), and the
  table has explicit roles while compact. Wide, it is unchanged; its desktop
  references pass as they were.
- **Space did not open Find variable's details** although DESIGN.md said so.
  Quasar's tree stops Space on a node to expand or collapse it, wide and
  narrow, so the handler never ran. It is removed and the documentation says
  click or Enter, which work, including for the context chosen already.

### Automated results

| Check                                                                       | Result                                                                           |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Responsive suite at `7d963e2` (phase 5 as committed)                        | 294 passed (Chromium 172, WebKit 122)                                            |
| Browser suite at `7d963e2`                                                  | 188 passed, 2 opt-in profiles skipped                                            |
| Responsive suite after the fixes, with the new checks                       | 341 passed, 1 failed: Archive at 768×1024 in WebKit, a 30 s timeout under load   |
| That failure again, alone: `comparison.spec.js` in WebKit, 3 times          | 63 passed; not reproduced                                                        |
| Browser suite after the fixes                                               | 188 passed, 2 opt-in profiles skipped                                            |
| Layout and desktop references of Audit and Find variable, after the fixes   | 8 passed, references unchanged                                                   |
| `known-defects.json`                                                        | still empty: no known layout defect in either browser                            |
| ESLint (`src`, `test`)                                                      | clean                                                                            |
| Prettier (`src`, `test`)                                                    | no new warnings: 54 files, all flagged before phase 5 (56 then)                  |
| `vue-tsc`                                                                   | 14 errors, identical to before phase 5; see `typescript-errors-4.1.md`           |

The new checks are `ui/test/responsive/verification.spec.js`, 24 in each
browser. Run against phase 5 as committed, its audit check failed (no column
headings), which is how the first fix was found.

**Assistive technology.** Read from Chromium's accessibility tree (through
the DevTools protocol) and asserted with Playwright's roles:

- Vault's tokens, Deliveries, Audit, Find variable's table and a context's
  details, at 375×667: each is a table with named column headings, every card
  a row with one cell or row heading per column, and nothing in the hidden
  headings that the keyboard can reach. Find variable's tables are named
  ("Matching variables", "Matching variables of EU-WEST-1 / DEV / web"); the
  variable is each row's heading.
- The labels drawn by CSS (`data-label`) are not the only label: the column
  headings give the same name. Chromium includes the drawn label in a cell's
  name too ("Base Application"), so a screen reader may say it twice; whether
  it does is a manual check.
- WebKit's tree cannot be read from Playwright. There, the checks show the
  explicit roles that WebKit relies on once a table's rows are not drawn as a
  table; what VoiceOver says is a manual check.
- Deliveries' table had no name, wide or narrow, as before phase 5. After
  phase 6 it is named Deliveries (see below).

**Keyboard, focus, dialogs and scrolling** (375×667, both browsers):

- Find variable: Enter opens a context's details, and the focus moves into
  them; Escape and Back to results close them, the focus returns to the
  context and the page to the same scroll position; Enter opens the same
  context again.
- Audit: More filters opens by keyboard and closes by Escape and by its
  close button, the focus back on More filters each time. Details opens the
  inspector; Escape and its close button return the focus to the card's
  Details.
- Vault: in a card, Replace, the paths and Remove follow in order, each with
  a visible focus ring. Replace opens an empty password field in the card,
  focused; Escape closes it.
- Nothing is wider than the window in any of the states below.

**Themes.** Light and dark, each at 375×667 and 768×1024, in both browsers:
Vault, Deliveries, Audit with More filters open, Find variable's hierarchy,
a context's details (phone) and table. Every text, the drawn labels included,
measured against what is under it, after animations: 4.5:1, or 3:1 for large
text and icons. No failure. Disabled controls and text hidden for screen
readers are not measured, as WCAG allows.

**Sensitive values and permissions:**

- Find variable, at 375×667: passwords found by name show `••••••••` in the
  cards and the details; the values are nowhere in the page or its address.
- Vault: no token reaches the page; Replace starts from an empty password
  field.
- The same API requests at 375×667 and at 1440×900 for Find variable,
  Deliveries, Audit and Vault: the narrow layouts ask for nothing more.
- A user without administration sees Deliveries as cards. Audit and Vault
  send them to Sign in, as the router does for any administration page, and
  nothing is requested from the audit or connection API.
- Phases 5 and 6 changed no API, backend, route or permission: only
  components, styles and tests of the UI.

### After phase 6

**Changes.**

- **The deliveries table is named Deliveries** (`aria-label`, as its card),
  wide and narrow. The verification spec finds it by that name. Its desktop
  references record the name instead of the text of its headings; every box
  and color is unchanged.
- **The configuration's variables use the whole card.** The save panel kept
  a 4 rem line under the variables, empty when there was nothing to save.
  Where the card has the window's height, the bar now floats over the end of
  the list, where it appeared before; only while it is shown does the list
  end with room to scroll its last variable above it. Measured at 1440×900 in
  both browsers: with nothing to save the last variable ends at the bottom of
  the list; with a change it ends 18 px above the bar. When the page scrolls
  as a whole (phones, short windows), the bar keeps its line after the list,
  as before: floating, it covered the last variable (measured at 375×667,
  then corrected). There, the space reserved for the bar remains at the end
  of the card, as it was.

**Runs with reduced concurrency**, on the final build: one run at a time,
4 workers, no retries (earlier runs had six parts of 12 workers at once).

| Run                                                      | Result                                     |
| -------------------------------------------------------- | ------------------------------------------ |
| Responsive suite, Chromium                               | 196 passed                                 |
| Responsive suite, WebKit                                 | 145 passed, 1 failed (below, now fixed)    |
| Browser suite, its four parts one after another          | 188 passed, 2 opt-in profiles skipped      |
| Desktop references, Chromium                             | 50 passed (after the deliveries name)      |
| ESLint; Prettier                                         | clean; no new warnings                     |
| `vue-tsc`                                                | the same 14 errors, one a line lower       |

- **Archive with four configurations at 768×1024, in WebKit, was unstable**,
  also with reduced concurrency: 3 failures in 20 runs on the final build,
  as on phase 5's (`7d963e2`). The page was right; the test had two races,
  both fixed in the test only:
  - After resizing, it chose between the table and the stacked view at once,
    before Auto had switched (a frame or two later, from the workspace's
    width). It now waits for the layout to settle and for either view.
  - Find path took the first option naming the path's environment and
    application; with each worker comparing a region of its own, that could
    be another worker's. The option must now name the test's region, which
    is also unique when a test is repeated in the same millisecond.
  Afterwards: 50 of 50 at 768×1024 in WebKit, twice; all seven sizes 10
  times each in WebKit, 100 of 100; the whole comparison spec 3 times in
  both browsers, 126 of 126.
- **The browser suite is not safe with 4 workers on one database.** Run in
  one part, 7 tests failed because others changed the hierarchy they use at
  the same time (a base model added under them), on phase 5's build as on
  the final one; the same tests pass alone. In its four parts, each with its
  own database, it passes. A first attempt was also discarded because the
  computer slept during it and every session expired.

### Manual checklist (not done)

None of these has been done; emulated results do not count for them. Use a
Tower with fictional data (`ui/test/responsive/seed.js`), never production
values, and record the device, system, browser and Tower commit.

| #   | Where                          | Check                                                                                                     | Status   |
| --- | ------------------------------ | --------------------------------------------------------------------------------------------------------- | -------- |
| 1   | iPhone Safari, Android Chrome  | The steps under Physical device verification, portrait and landscape                                      | Not done |
| 2   | Phone                          | Find variable: open a context, Back returns to the same context and place; Table, Sort by, page 2        | Not done |
| 3   | Phone                          | Audit: More filters, set an outcome, Done; the count and the address change; Reset; open and close an event | Not done |
| 4   | Phone                          | Vault: a token card; Replace and cancel; paths and cancel; Remove and Keep                                | Not done |
| 5   | Phone and desktop              | Configuration: with a change, the last variable can be scrolled above the save bar; without, no empty line | Not done |
| 6   | VoiceOver (iOS, macOS)         | Cards of Vault, Deliveries, Audit, Find variable: each value read with its column; labels read twice?     | Not done |
| 7   | TalkBack                       | The same as 6                                                                                             | Not done |
| 8   | NVDA or JAWS (Windows)         | The same as 6, in browse and table navigation                                                             | Not done |
| 9   | Each screen reader             | Find variable's details and More filters announced as dialogs; the focus returns when they close          | Not done |
| 10  | Each screen reader             | Hidden panels and headings for cards are not read out of place; the save bar is announced                 | Not done |
| 11  | Tablet with a keyboard         | Tab order and visible focus on the pages above; Escape closes dialogs                                     | Not done |
| 12  | Phone                          | Zoom to 200%: everything reachable; contrast acceptable on the real screen in both themes                 | Not done |

## Physical device verification

To be done on the release candidate, on a Tower with fictional data like that
of the tests (`ui/test/responsive/seed.js`), never with production values.

**Devices.** An iPhone with the current iOS and Safari (required, proposed),
and an Android phone with current Chrome (strongly recommended). Record the
model, system and browser versions, and the Tower version and commit.

**Each step in portrait, then repeated in landscape where it says so.** Note
for each: passed, failed with a screenshot, or not possible.

1. Sign in with a local account. The keyboard must not hide the Sign in
   button, and the page must not zoom when a field gets the focus.
2. Open the menu, go to each area, close the menu with Back and with the
   button. Landscape too.
3. Open a configuration of the long application. Read a value, reveal and
   hide a password, change a value, save. Then add a variable, with the
   keyboard open, and save.
4. Open History, choose a version, compare, restore, save.
5. Export to a file and import it back.
6. In Settings, choose Users, open the long user, reset the password, then
   turn the phone: the change must remain. Return to the list: the change must
   be mentioned. Discard it from the question.
7. With unsaved changes: use Back of the browser and a link in the menu. Each
   must ask, with Keep editing, Discard changes and Save changes. Reload and
   closing the tab must show the browser's own question; without changes,
   and after saving or discarding, they must not.
8. With the keyboard open in an editor: the field being typed in and the save
   bar must be visible, and the page must not jump when the keyboard closes.
9. Open a link to an entity (`?item=`), reload, use Back and Forward.
10. Test an authentication provider: the window opens, returns and shows the
    result.
11. Open Audit, an event, and Deliveries. Archive and Time Archive: compare
    two configurations and scroll the table sideways.
12. Zoom the page to 200% with two fingers: everything stays reachable.
13. iPhone only: with VoiceOver, open the menu, a user and the save bar, and
    check that hidden panels are not read. With the notch or Dynamic Island in
    landscape, nothing is under it. Android: the same with TalkBack.
14. Find variable: search, open a context, go Back: the same context and
    place. Switch to Table, sort with Sort by, go to page 2. Landscape too.
15. Audit: open More filters, set an outcome, Done; the count and the address
    change; Reset filters. Open an event and close it.
16. Vault (in Settings, Connections): read a token card, Replace and cancel,
    change the paths and cancel, Remove and Keep. With VoiceOver and TalkBack,
    each value of a card must be announced with its column.

Emulated results, including WebKit on Linux, do not count for these steps.
