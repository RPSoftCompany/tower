import { defineConfig } from '@playwright/test';
import base from './playwright.config.js';

/*
 * The tutorials of the documentation (docs/getting-started), followed step by
 * step in a browser, on a new, empty database:
 *
 * MONGO_URL="mongodb://127.0.0.1:27017/?replicaSet=rs0" npm run docs:tutorials
 *
 * (in the main directory, which builds Tower first). The tests run in order:
 * each tutorial continues from the previous one.
 */
export default defineConfig({
	...base,
	testDir: './test/tutorials',
	// Nothing is prepared: the tutorial starts from a new installation
	globalSetup: undefined,
	retries: 0,
	use: {
		...base.use,
		locale: 'en-US',
		timezoneId: 'UTC',
	},
});
