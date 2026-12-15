# Writing documentation

The documentation is a [VitePress](https://vitepress.dev) site in `docs/` of the repository, published to GitHub Pages. It describes the latest version of Tower 4, and changes in the same pull request as the behaviour it describes.

## Commands

Install the dependencies once, in `docs/`:

```sh
cd docs
npx yarn@1.22.22 install --frozen-lockfile
```

| Task | Command (in `docs/`) |
|---|---|
| Write, with the site reloading at each change | `npm run dev` |
| Build the site | `npm run build` |
| Preview the built site | `npm run preview` |
| Check internal links and anchors of the built site | `npm run check-links` |
| Also check links to other sites | `npm run check-links:external` |
| Run and check the examples | `npm run verify-examples` |
| Write the environment settings page | `npm run env-reference` |
| Write the HTTP API page | `npm run api-reference` |

From the main directory, `npm run docs:build` builds the site and checks its links, `npm run docs:screenshots` takes the screenshots, and `npm run docs:tutorials` follows the tutorials in a browser.

The site is served at `/tower/`. To build it for another address, such as a domain of its own, set `TOWER_DOCS_BASE`, for example `TOWER_DOCS_BASE=/ npm run build`.

## Pages

- One Markdown file is one page; its first heading is its title. Add a page to the sidebar in `docs/.vitepress/config.mts`.
- Existing documents in `docs/`, such as `cryptography-4.0.md`, are pages of the site at their own path: they are not copied. Links between pages are relative links to `.md` files.
- Link to files of the repository outside `docs/`, such as `SECURITY.md`, with their address on GitHub.
- Write for the reader of each section: users of the interface, administrators, developers of applications that read configurations, or operators of Tower. Leave internals of Tower to the developer documents (`backend/INTEGRATIONS.md`, `ui/DESIGN.md`).
- Use the terms of the interface, and say once what the API calls them when it differs.
- Describe only what Tower does today, checked in the code.
- Draw diagrams in [Mermaid](https://mermaid.js.org/), in a `mermaid` code block, and say in the text that follows what the diagram shows, for readers who cannot see it.

## Generated reference pages

Two pages of the reference are written by scripts: change their sources, not the pages.

| Page | Sources | Script |
|---|---|---|
| `reference/environment.md` | `backend/.env_template`, and `scripts/env-notes.json`: what each setting does when it is not set, verified in the code | `npm run env-reference` |
| `reference/api.md` | `reference/openapi.json`, exported from the backend, and `scripts/api-notes.json`: a reviewed text for each operation | `npm run api-reference` |

When the backend changes:

- **A setting is added or removed:** change `.env_template`, add or remove it in `env-notes.json`, with its group and what happens when it is not set, and run `npm run env-reference`.
- **An operation is added, removed or changed:** run `npm run build` in `backend/`, then `npm run api-reference -- --export` and `npm run api-reference` in `docs/`. Review the changes of `openapi.json`, and write the text of each new operation in `api-notes.json`; `true` uses the backend's own description, once reviewed.

The continuous integration fails when they drift apart: `env-reference -- --check` when the backend reads a setting the page does not list, or lists one it no longer reads; `api-reference -- --check-export`, in the backend's job, when `openapi.json` differs from the backend; `api-reference -- --check` when an operation has no text, or a page is out of date.

## Screenshots

Screenshots are taken from the application, never drawn. `ui/test/docs/fixture.js` creates the data they show, for Acme Logistics, the fictional organization of the documentation. `ui/test/docs/screenshots.spec.js` lists them; each is written to `docs/images/` twice, `<name>-light.png` and `<name>-dark.png`, at 1440 × 860 pixels, with every date set to the same moment.

Take them again after changing a page they show, and include them in the pull request:

```sh
MONGO_URL="mongodb://127.0.0.1:27017/?replicaSet=rs0" npm run docs:screenshots
```

Like the browser tests, it needs Google Chrome and a MongoDB replica set, and uses a new database that it removes at the end.

Show both versions in a page, each in its theme:

```html
<img class="screenshot only-light" src="../images/configuration-light.png" alt="…">
<img class="screenshot only-dark" src="../images/configuration-dark.png" alt="…">
```

The text of the alternative says what the screenshot shows; the page says in text everything the reader needs.

## Examples

Commands and files that pages show are kept in `docs/examples/`, and included in pages, so that they are written once:

```md
<<< @/examples/quick-start.sh{sh}
```

`npm run verify-examples` runs them against disposable resources: containers and a network with a unique name, removed at the end, also on failure. It never uses an existing Tower or database. It also checks that the quick start in `README.md` is the same as `docs/examples/quick-start.sh`.

The tutorials of `docs/getting-started` are followed step by step in a browser by `ui/test/tutorials/tutorials.spec.js`, on a new installation, which also runs the examples they show. When a step changes, change the test too:

```sh
MONGO_URL="mongodb://127.0.0.1:27017/?replicaSet=rs0" npm run docs:tutorials
```

Say in the page how an example was checked:

- **Verified example**, when `verify-examples` or the tutorials test runs it and checks its outcome.
- **Reviewed, not run**, when it needs a service that the verification does not have, such as a Vault server; say what was checked by hand.

| Example | Checked by |
|---|---|
| `examples/quick-start.sh` | `verify-examples`: Tower becomes ready, serves the sign-in page and accepts the password it printed |
| `examples/compose.yaml` | `verify-examples`: refused without a master key; with one, Tower becomes ready and prints the password of `admin` |
| `examples/read-configuration.sh` | The tutorials test: the answer of step 8 of *Your first configuration* |
| `examples/read-configuration.mjs` | The tutorials test: the output, before and after a new version, and the error without a valid token |
| `examples/read-configuration-version.sh` | The tutorials test: the earlier version is returned |

## Accessibility

The site aims at WCAG 2.2 AA, in light and dark mode:

- Give each screenshot an `alt` text that says what it shows, not "screenshot".
- Keep headings in order, one `#` per page, without skipping a level.
- Write link texts that make sense alone, not "here".
- The site follows Tower's design system, Architectural Monochrome (`ui/DESIGN.md`): neutral branding, navigation, links, buttons and focus, and color only for meaning. Warning and danger blocks keep their colors, and code keeps its highlighting.
- Links in text are underlined and the current page is marked by weight, an edge or an underline, never by color alone.
- Change colors in `.vitepress/theme/tower.css` only with a contrast of at least 4.5:1 for text, also for code and diagrams, and 3:1 for the focus ring. The code uses the high-contrast themes of GitHub for this reason.

To check, run [axe-core](https://github.com/dequelabs/axe-core) on the built pages, such as with its browser extension. It reports one known finding on every page: the search button of VitePress is named "Search", without the keyboard shortcut it shows.

## Publishing

Pull requests that change the documentation build the site and check its links and examples (`.github/workflows/docs.yml`). The tutorials are followed by the browser tests of every pull request (`.github/workflows/node.js.yml`), so that a change of the interface that breaks a tutorial is noticed. The site is published from `master` by running the workflow by hand. It says which version of Tower it describes, and marks it as a development version when that version is not published on Docker Hub yet.
