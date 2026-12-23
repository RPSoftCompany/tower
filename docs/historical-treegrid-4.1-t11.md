# T11 comparison audit

This audit starts from T10 commit `2c7de32`. The two historical comparison pages use the same tree. The release owner confirmed completion of the manual sign-offs during 4.1.0 release preparation. [T10 implementation and baseline evidence](historical-treegrid-4.1-t10.md)

## Restricted-user verification

**Passed in Chrome against an isolated MongoDB replica set.** The fixture saved two visible configurations and two versions of a third configuration with a model-level View restriction. Tests signed in with the ordinary viewer fixture, which lacks the restricted model role. The historical data and permission responses came from Tower.

On both Archive and Time Archive, the picker omitted the restricted path. As that viewer, the configuration count was zero, the history and its explicit first-version query returned empty, and the dated lookup returned no record. The two permitted columns loaded and the comparison showed distinct missing and empty cells. Password rows stayed masked, Details exposed only the permitted columns, filtering returned no matches for the fictional password or restricted name and value, and the browser made no reveal requests. The browser coverage lives in `ui/test/e2e/comparison-authorization.spec.js`.

## Visual and keyboard audit

Chrome's Page zoom setting in a fresh profile was set to 200% and verified on the pages by a device pixel ratio of 2. At the test window size, both Archive and Time Archive had an 840 px CSS viewport and an 840 px document width with four columns. The stacked tree and the password Details dialog opened at this zoom. The focused row and Details were also exercised with Chromium's forced-colors emulation. The visual fixture used synthetic comparison responses to control the data shown.

**Keyboard finding.** On an Archive or Time Archive variable row, Right Arrow leaves focus on the row. The value cells in both layouts use `role="gridcell"` and have no keyboard focus target. The shared Right Arrow handler returns for variable rows. Details remains accessible through the row's action menu. Screen-reader announcement of the values directly in their columns remains a release check. The W3C treegrid pattern describes focusable cells for this application-mode interaction. See `ui/src/components/treegrid/variableTreegrid.vue` and `ui/src/components/comparison/compareTree.vue`. [W3C treegrid pattern](https://www.w3.org/WAI/ARIA/apg/patterns/treegrid/)

**Branch keyboard fix.** Tab now enters the comparison tree on its first
row. The shared treegrid previously left focus on its container before any
row was active, so the first Right Arrow, Enter or Space could not open a
branch. Tests enter both pages' trees from the view control with Tab and
check expansion, collapse and focus across nested rows. The grid remains
the focus fallback when the active row scrolls out of the rendered window.

## Manual verification procedure

Use a disposable Tower database and fictional values. Create four configurations for the same base hierarchy. Give the first an empty string at `app/empty`, a boolean `false` at `app/flag`, a number `0` at `app/zero`, and a saved password at `app/secret`. Give the second a different empty-string comparison and its own fictional `app/secret` password. Leave `app/secret` absent in the third and add a multiline string in the fourth. Save a second version on the first path and keep an earlier date available for Time Archive. Compare all four paths using **Tree** and expand `app`.

- [ ] **Orca with Firefox.** Start Orca in the desktop session before opening Firefox. Use Tab to move through the Variables and View controls. Verify that their names and current choices are distinct. Enter the treegrid, expand and collapse `app` with the keyboard, and listen for its level, expanded state and child count. Verify group rows have no comparison values.
- [ ] **Comparison labels and values.** Use the focused row and value navigation to check whether the reader announces both the variable and the configuration letter or path with each value. Distinguish Missing, Empty value, zero, false and masked Not compared. Record the observed navigation and announcements for the keyboard finding above.
- [ ] **Details and focus.** Open a password variable's Details menu using the keyboard. Confirm that each region announces its letter, path and version, that values stay masked, and that Escape restores focus to the originating action. Repeat after changing a selected version or date and after filtering.
- [ ] **Real phone and tablet.** Test stacked and explicit column views in both orientations. Scroll sideways and let touch momentum settle. Confirm the sticky names and column headings stay aligned, all four comparisons remain reachable and the popup closes with predictable focus.
- [ ] **Desktop high contrast and 200% zoom.** Repeat with the OS high-contrast setting and actual browser Page zoom. Verify controls, focus rings, missing and changed-value cues, Details, and horizontal scrolling inside the comparison rather than across the page. The Chromium forced-colors run provides partial evidence for this check.

Orca and a physical phone or tablet were unavailable in this environment. Automated role checks and browser emulation cover only their respective browser behavior.

## Validation

- On the branch-focus fix, all 85 targeted Chrome tests passed across the
  comparison, permission, editor and scroll suites. The two new keyboard
  regressions also passed in WebKit. Both new cases reproduced the focus
  failure in Chrome before the fix. The UI production build, ESLint,
  TypeScript and targeted formatting checks passed.
- 19 targeted Chrome tests passed on the disposable database, including both new restricted-user cases, the existing comparison tree suite and the Time Archive date regression.
- The Chrome zoom and forced-colors walkthrough passed its geometry, focus and Details assertions. The keyboard finding above remains open.
- 113 unit tests, UI lint and TypeScript, the UI production build and targeted formatting checks passed.
- The documentation build still reports the same 15 dead source links with and without this report. They belong to the existing T6–T10 reports.
