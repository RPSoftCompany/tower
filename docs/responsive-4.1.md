# Tower 4.1 responsive layout: M5.1 investigation and proposal

Status: **approved; phases 1 (tests and desktop references) and 2 (shell) of
6 complete, phase 2 awaiting approval**. M6 stays paused. Branch `feat/performance-4.1-optimization`; investigated at `fda1907`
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

Emulated results, including WebKit on Linux, do not count for these steps.
