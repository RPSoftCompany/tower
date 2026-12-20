# Small windows and WebKit

Tests of Tower from 320 px to a desktop, with long fictional data
([`seed.js`](seed.js)), on a new database and backend of their own, like the
other browser tests. Build Tower first (`npm run test:ui` in the main folder
does), then in `ui/`:

```sh
npx playwright install webkit   # once
MONGO_URL="mongodb://127.0.0.1:27017/?replicaSet=rs0" npm run test:responsive
```

`--project=chromium` or `--project=webkit` runs one engine, and
`--shard=1/2` half of the tests. Each run makes its own database,
`tower_ui_test_<time>`, and drops it at the end. A run marks its database
and keeps the mark fresh while it runs; a later run drops one left by a run
stopped before its end only when all of these hold
([`cleanup.js`](cleanup.js)): the server is on this machine (or
`TOWER_TEST_CLEANUP=1` says it is disposable), the name is
`tower_ui_test_<13 digits>`, the database carries the mark of these tests,
the mark is more than an hour old, and the run's process is gone. Other
databases, and runs still going, are never touched. Runs in parts
may update `known-defects.json` together: they take turns. Playwright's WebKit is the engine of Safari
on Linux: it is not Safari, and not an iPhone. A phone has to be checked on a
real one (see [the report](../../../docs/responsive-4.1.md)).

| File                                   | What it checks                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`layout.spec.js`](layout.spec.js)     | Each page at nine sizes (three in WebKit), with what it opens kept open while the window changes, and scrolled through: crushed text, narrow fields, controls that cannot be reached or that overlap, panels too small to read, page overflow and target sizes ([`layout.js`](layout.js))                                                                         |
| [`behavior.spec.js`](behavior.spec.js) | What must work on a phone: editing values, passwords, adding a variable, History and restore, import and export, list and detail, Back, Forward and reload, turning the phone, saving above the keyboard, unsaved changes, navigation, field text size, signing in                                                                                                |
| [`shell.spec.js`](shell.spec.js)       | The shell: the header and drawer of a phone, the settings section selector, Back and Forward, Settings only for administrators, focus, the sidebar's names and tooltips from 768 px, page scrolling down to 320×256, unsaved changes through the drawer, the selector, turning and resizing, and the browser's question on reload only while something is unsaved |
| [`entities.spec.js`](entities.spec.js) | The list and details of every settings page on a phone: an entity's address (`?item=`), reload, Back and Forward, the Back action, focus, unknown ids; unsaved changes through Back; a credential replaced at 375 px; the save bar's size and place; long names; a question at 320×256; side by side on a desktop                                                 |
| [`desktop.spec.js`](desktop.spec.js)   | The accepted desktop layouts at 1100 and 1440 px in both themes: place, size and color of every heading, control, field and panel, within 2 px of [`references/`](references)                                                                                                                                                                                     |

## Known defects

[`known-defects.json`](known-defects.json) lists what Tower does not do yet,
for each engine: the kinds of layout defects of each page and size, and the
behaviors (`must` in the tests) that fail. A defect not in the list fails the
tests, and so does one that is gone but still listed: remove it then, so the
list only holds what is left. After a deliberate change, write it again from
what a run finds, and review the difference:

```sh
KNOWN_DEFECTS=update npm run test:responsive -- layout.spec.js behavior.spec.js
```

The list records kinds, not single elements: a new narrow field on a page that
already has one at that size is not noticed. Lists shrink as pages are fixed.
`LAYOUT_REPORT=<file>` appends every defect a layout run measures, element by
element, as lines of JSON, to see which elements a kind stands for.

## Desktop references

They are measurements, not images, so that they do not depend on the machine:
the fonts come with Tower. After a deliberate change of the desktop layout:

```sh
npm run test:responsive -- --project=chromium --update-snapshots=all desktop.spec.js
```

Images can be compared as well, on one machine, before and after a change:
`DESKTOP_IMAGES=<directory>` writes them with `--update-snapshots=all`, and
compares them without it. A missing image fails: it is not written. They are not kept in the repository.
