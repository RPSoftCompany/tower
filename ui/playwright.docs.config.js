import { defineConfig } from '@playwright/test';
import base from './playwright.config.js';

/*
 * Screenshots of the documentation, taken from the application with the
 * fictional data of test/docs/fixture.js, on a new database like the tests:
 *
 * MONGO_URL="mongodb://127.0.0.1:27017/?replicaSet=rs0" npm run docs:screenshots
 *
 * (in the main directory, which builds Tower first). They are written to
 * docs/images.
 */
export default defineConfig({
	...base,
	testDir: './test/docs',
	globalSetup: './test/docs/globalSetup.js',
	retries: 0,
	use: {
		...base.use,
		viewport: { width: 1440, height: 860 },
		locale: 'en-US',
		timezoneId: 'UTC',
		screenshot: 'off',
	},
});
