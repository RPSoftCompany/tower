import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

/*
 * Tests of the whole Tower in a browser. They need a build of the backend, with
 * a build of the UI in backend/client (npm run test:ui in the main directory
 * prepares them), Google Chrome and a MongoDB replica set:
 *
 * MONGO_URL="mongodb://127.0.0.1:27017/?replicaSet=rs0" npm test
 *
 * Every run uses a new database, removed at the end.
 */
if (!process.env.MONGO_URL) {
	throw new Error('Set MONGO_URL to the address of a MongoDB replica set');
}

// This file is loaded also by the workers, which inherit the variables
process.env.TOWER_TEST_DATABASE ??= `tower_ui_test_${Date.now()}`;
// A new master key for the new database
process.env.TOWER_TEST_MASTER_KEY ??= randomBytes(32).toString('base64');

const databaseUrl = new URL(process.env.MONGO_URL);
databaseUrl.pathname = `/${process.env.TOWER_TEST_DATABASE}`;

const port = 3140;
const url = `http://localhost:${port}`;

export default defineConfig({
	testDir: './test/e2e',
	globalSetup: './test/e2e/globalSetup.js',
	globalTeardown: './test/e2e/globalTeardown.js',
	// The tests share a database
	workers: 1,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: 'list',
	use: {
		baseURL: url,
		channel: 'chrome',
		screenshot: 'only-on-failure',
	},
	webServer: {
		command: `node -r ${JSON.stringify(
			fileURLToPath(new URL('./test/e2e/fakeProviders.cjs', import.meta.url)),
		)} dist/main.js`,
		cwd: '../backend',
		url: `${url}/health`,
		reuseExistingServer: false,
		env: {
			NODE_ENV: 'production',
			DATABASE_URL: databaseUrl.href,
			HOST: 'localhost',
			PORT: `${port}`,
			TOWER_MASTER_KEY: process.env.TOWER_TEST_MASTER_KEY,
			ADMIN_PASSWORD: 'admin-password',
			TTL: '3600',
			AUDIT_TTL: '1',
			TOKEN_HEADERS: '["Authorization"]',
			LOG_LEVEL: '["error"]',
			LOGIN_FAILURES_LIMIT: '0',
			// Empty, so that they are not read from backend/.env
			SSL_KEY_PATH: '',
			SSL_CERT_PATH: '',
			TOWER_PUBLIC_URL: url,
			TOWER_IDP_TRUST: '[]',
			OIDC_CLIENT_ID: '',
			OIDC_SECRET: '',
			OIDC_ISSUER_BASE_URL: '',
			OIDC_USERNAME_SOURCE_FIELD: '',
			OIDC_SECRET_PRIVATE_KEY: '',
			OIDC_CALLBACK_HOST_OVERWRITE: '',
			OIDC_CALLBACK_HOST: `localhost:${port}`,
			SSO_GOOGLE_CLIENT_ID: 'google-id',
			SSO_GOOGLE_CLIENT_SECRET: 'provider-secret',
			SSO_GOOGLE_ALLOWED_DOMAINS: 'example.com',
			SSO_GITHUB_CLIENT_ID: 'github-id',
			SSO_GITHUB_CLIENT_SECRET: 'provider-secret',
			SSO_GITHUB_ALLOWED_ORGANIZATIONS: 'example',
		},
	},
});
