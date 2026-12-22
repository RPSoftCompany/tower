# TypeScript errors in the UI, Tower 4.1

`vue-tsc` reports 14 errors in the UI on the branch
`feat/performance-4.1-optimization`. None is new in the responsive work: the
same 14 were there before phase 5, and one more before the branch. The build
(Vite) does not type-check, so they do not stop a build; they are recorded
here, separately from the responsive report, so that a new one is noticed.

## How they were counted

```bash
cd ui && npx vue-tsc --noEmit -p tsconfig.json 2>&1 | grep -c "error TS"
```

The older revisions were extracted with `git archive` into a scratch folder,
with the same `node_modules` and the generated `.quasar` folder, and checked
the same way. Messages were compared with and without their line numbers.

| Revision                                   | Errors | Compared with phase 6               |
| ------------------------------------------ | -----: | ----------------------------------- |
| `f757ad06`, where the branch left `master` |     15 | the 14, and one in `MainLayout.vue` |
| `f1d9c09`, before phase 5                  |     14 | identical, at the same lines        |
| `7d963e2`, phase 5 committed               |     14 | identical, at the same lines        |
| Phase 6, with its two fixes                |     14 | identical, at the same lines        |
| After phase 6 (save bar, deliveries name)  |     14 | identical; one is a line lower      |

The error in `MainLayout.vue` (TS2375, the props of a link under
`exactOptionalPropertyTypes`) was fixed on the branch. The error in
`configurationPanel.vue` is the same one at both ends; its message counts one
more property since the branch gave the variable row one.

The save bar's change after phase 6 added a line to `configurationPanel.vue`
above its error, which moved from line 376 to 377; the error is the same.

## The 14

All come from strict options of `tsconfig.json`
(`exactOptionalPropertyTypes`, `strictNullChecks`) or from Quasar's types of
a field's model; none is in code that phase 5 or 6 changed.

| File                                                         | Line(s)                 | Code   | What                                                                                                                      |
| ------------------------------------------------------------ | ----------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------- |
| `src/components/configuration/configurationPanel.vue`        | 377 (376 before)        | TS2379 | The props given to the variable row: optional ones receive `undefined` under `exactOptionalPropertyTypes`.                |
| `src/components/configuration/configurationVariableRow.vue`  | 208, 255, 303, 323, 355 | TS2322 | A variable's value (which may be a boolean or a list) given to a `q-input`, whose model is a string, number or file list. |
| `src/components/configuration/searchToolbar.vue`             | 29                      | TS2322 | The import file's model (`string \| Blob \| null`) given to `q-file`.                                                     |
| `src/components/configuration/searchToolbar.vue`             | 249                     | TS2375 | The import object with an optional property set to `undefined`.                                                           |
| `src/components/configuration/searchToolbar.vue`             | 257                     | TS2412 | `undefined` assigned to a property typed `string`.                                                                        |
| `src/components/constantVariables/constantVariablePanel.vue` | 147                     | TS2379 | As in `configurationPanel.vue`, for the constant variable row.                                                            |
| `src/components/constantVariables/constantVariableRow.vue`   | 597                     | TS2322 | `string \| undefined` given where a string is required.                                                                   |
| `src/components/drawer/expansionLink.vue`                    | 48                      | TS2322 | `RegExp \| undefined` given where a `RegExp` is required.                                                                 |
| `src/pages/TimeArchivePage.vue`                              | 298, 299                | TS2532 | An object that may be `undefined` is used without a check.                                                                |

## Not done

They are not fixed here: each is in code outside the responsive work, and
some (the value given to `q-input`) need a decision about the types rather
than a cast. A fix belongs in a change of its own, checked by the browser
suite, after 4.1's verification.
