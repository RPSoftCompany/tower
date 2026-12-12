# Changelog

## 4.0.0

### Before you update

- **The UI needs a newer browser:** Chrome or Edge 111, Firefox 128, Safari 16.4.

### Changed

- New look of the UI, in both the light and the dark theme.
- NestJS 12, Tailwind CSS 4, and TypeScript 7 for type checks.

## 3.8.0

### Before you update

- **Update to 3.7.0 first.** 3.7.0 can read secrets saved by 3.8.0, older versions cannot, so after the update it is possible to go back only to 3.7.0.

### Added

- Login with Google and GitHub, limited to Google Workspace domains and GitHub organizations. See `SSO_GOOGLE_*` and `SSO_GITHUB_*` in [.env_template](backend/.env_template).
- Logins, and all changes of users, are saved in the audit log.
- `GET /health` and a health check of the Docker image.

### Changed

- Secrets are encrypted with AES-256-GCM. Already saved secrets are still readable and are changed to the new format when they are saved again.
- The login page shows only configured login methods.
- New SSO users are told that an administrator has to give them access.
- The UI tells apart an unavailable server and a missing encryption key.
- Tower finishes current requests when it is being stopped.

### Fixed

- The first variable of an empty configuration can be added in the UI.

## 3.7.0

Fixes security issues, update as soon as possible.

### Before you update

- Back up the database and keep the current value of `SECRET`.
- All users have to log in again.
- Set `TRUST_PROXY` if Tower is behind a reverse proxy.

### Changed

- The UI keeps the session in a cookie which scripts cannot read. API clients use tokens as before.
- `?access_token=` in URLs is not accepted, unless `ALLOW_QUERY_TOKEN=true`.
- `/explorer` is not available in production, unless `ENABLE_SWAGGER=true`.
- `POST /configurations/initialize` is not available, unless `ALLOW_HTTP_INITIALIZATION=true`. Set `SECRET` instead.
- URLs of endpoints are matched exactly and are no longer regular expressions.
- SCP connections use the configured port and remember the key of the server after the first transfer.
- Secrets are not saved in the audit log. Older entries may contain them: remove these entries and change the secrets.
- The password of `admin`, if `ADMIN_PASSWORD` is not set, is random and written to the log when Tower is started for the first time.

### Fixed

- `GET /v1/...?version=N` returns the selected version.
