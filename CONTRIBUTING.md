# Contributing to Tower

Thank you for helping. This page says how to run Tower from the source, how
to test a change, and what a pull request needs.

- Security problems: do not open an issue; follow [SECURITY.md](https://github.com/RPSoftCompany/tower/blob/master/SECURITY.md).
- Documentation: see
  [Writing documentation](docs/contributing/documentation.md).

## The repository

| Folder | What |
|---|---|
| `backend/` | The server: NestJS and MongoDB (Mongoose) |
| `ui/` | The web interface: Vue 3, Quasar and Pinia |
| `docs/` | The documentation website: VitePress |
| `docker/` | The Docker image |

`backend/`, `ui/` and `docs/` are separate packages, each with its own
`yarn.lock`: install each one where you work.

## Requirements

- Node.js 26 or newer (`backend/.nvmrc`).
- Yarn 1.22.22: `npx --yes yarn@1.22.22` runs it without installing it.
- MongoDB 8 as a **replica set**: Tower uses transactions. Docker is the
  simplest way.
- Google Chrome, for the browser tests, and the WebKit of Playwright for
  those of small windows: `npx playwright install webkit` in `ui/`.

## Running Tower from the source

1. Start a disposable MongoDB replica set:

   ```sh
   docker run -d --name tower-dev-mongo -p 127.0.0.1:27017:27017 mongo:8 --replSet rs0 --bind_ip_all
   docker exec tower-dev-mongo mongosh --quiet --eval 'rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27017" }] })'
   ```

2. Install the dependencies:

   ```sh
   (cd backend && npx --yes yarn@1.22.22 install --frozen-lockfile)
   (cd ui && npx --yes yarn@1.22.22 install --frozen-lockfile)
   ```

3. Copy the settings, readable only by you, because the file will hold the
   master key:

   ```sh
   install -m 600 backend/.env_template backend/.env
   ```

   Git ignores the file. In development, Tower warns at start when other users
   of the computer can read it. In it set
   `DATABASE_URL` to `mongodb://127.0.0.1:27017/tower?replicaSet=rs0` and
   `TOWER_MASTER_KEY` to the output of `openssl rand -base64 32`. Keep the
   other settings: [Environment settings](docs/reference/environment.md)
   explains each.

4. Start both, from the main folder:

   ```sh
   npm run dev
   ```

   The backend answers at `http://localhost:3000` (its API explorer at
   `/explorer`), the interface at `http://localhost:9000`. The first start
   writes the password of `admin` to the backend's log.

## Checking a change

| What | Where | Command |
|---|---|---|
| Lint | main folder | `npm run lint` |
| Format | `backend/` or `ui/` | `npm run format` |
| Types of the backend | `backend/` | `npm run typecheck` |
| Backend tests | `backend/` | `npm test` |
| One test file | `backend/` | `npm test -- test/configurations` |
| Browser tests | main folder | `MONGO_URL="mongodb://127.0.0.1:27017/?replicaSet=rs0" npm run test:ui` |
| Small windows and WebKit, after `test:ui` | `ui/` | `MONGO_URL="mongodb://127.0.0.1:27017/?replicaSet=rs0" npm run test:responsive` |
| Documentation | main folder | `npm run docs:build` |

Formatting differs: tabs in `ui/`, two spaces in `backend/`.

### The tests change data

**Run them only against a disposable database.**

- The backend tests are mostly end-to-end: `*.e2e-spec.ts` need a backend
  already running at `HOST:PORT`, and also write to `DATABASE_URL`
  directly. They delete configurations, bases and values. Start the backend
  with the settings of the `test` job of
  [the CI workflow](https://github.com/RPSoftCompany/tower/blob/master/.github/workflows/node.js.yml), such as
  `ADMIN_PASSWORD=admin`, then run `npm test` with the same settings.
- Run Jest through `npm test`: it sets `--experimental-vm-modules`, which the
  MongoDB driver needs.
- The browser tests create a new database for each run on the server of
  `MONGO_URL`, and start their own backend.

## Pull requests

- Branch from `master`, and keep a pull request to one change.
- Add or change tests with the behaviour they cover.
- Update the documentation in `docs/` when what users or administrators see
  changes. The checks of the documentation fail when the API or the
  environment settings change without it: see
  [Generated reference pages](docs/contributing/documentation.md#generated-reference-pages).
- The CI lints, type-checks and runs all tests, and builds and checks the
  documentation when it changes: it must pass.

### Versions

The version is written in four places: `package.json`, `backend/package.json`,
`ui/package.json` and `docker/Dockerfile` (`ARG VERSION`). Change them
together. A Docker image is published from `master` when its version is not
published yet.

## License

Tower is released under the GNU General Public License v3.0: see
[LICENSE](https://github.com/RPSoftCompany/tower/blob/master/LICENSE).
