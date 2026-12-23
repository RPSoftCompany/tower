import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.js';

/*
 * Layout and use of Tower from 320 px to a desktop, with realistic data, on a
 * new database like the other browser tests:
 *
 * MONGO_URL="mongodb://127.0.0.1:27017/?replicaSet=rs0" npm run test:responsive
 *
 * It needs the build that npm run test:ui makes, Google Chrome, and the WebKit
 * of Playwright (npx playwright install webkit). See test/responsive/README.md.
 */
export default defineConfig({
	...base,
	testDir: './test/responsive',
	globalSetup: './test/responsive/globalSetup.js',
	// With one worker: lets --shard divide the tests of a file
	fullyParallel: true,
	// Only images of a desktop, kept out of the repository (see desktop.spec.js)
	snapshotPathTemplate: `${process.env.DESKTOP_IMAGES}/{arg}{ext}`,
	// A missing image fails instead of being written: compared with nothing,
	// a run would pass. --update-snapshots=all still writes them.
	updateSnapshots: 'none',
	use: {
		...base.use,
		channel: undefined,
		locale: 'en-US',
		timezoneId: 'UTC',
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'], channel: 'chrome' },
		},
		{
			// The engine of Safari, on Linux: not Safari, and not an iPhone
			name: 'webkit',
			testIgnore: 'desktop.spec.js',
			use: { ...devices['Desktop Safari'] },
		},
	],
	webServer: {
		...base.webServer,
		env: {
			...base.webServer.env,
			// The deliveries of the seed have a fixed date: they must not expire
			EXECUTION_TTL: '20000',
		},
	},
});
