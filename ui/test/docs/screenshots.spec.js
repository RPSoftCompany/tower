import { expect, test } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { loginAsAdmin } from '../e2e/helpers.js';
import { BILLING_PROD_PATH } from './fixture.js';

const images = fileURLToPath(new URL('../../../docs/images/', import.meta.url));

// Every date the application shows is this one, so that a screenshot taken
// again differs only when the application does
const MOMENT = '2026-03-02T09:30:00.000Z';
const freezeDates = (value) => {
	if (Array.isArray(value)) {
		return value.map(freezeDates);
	}
	if (value && typeof value === 'object') {
		return Object.fromEntries(
			Object.entries(value).map(([key, el]) => [
				key,
				key === 'effectiveDate' ? MOMENT : freezeDates(el),
			]),
		);
	}
	return value;
};

test.beforeEach(async ({ page }) => {
	await page.route('**/*', async (route) => {
		const type = route.request().resourceType();
		if (type !== 'fetch' && type !== 'xhr') {
			return route.fallback();
		}
		const response = await route.fetch();
		if (!(response.headers()['content-type'] ?? '').includes('json')) {
			return route.fulfill({ response });
		}
		return route.fulfill({
			response,
			json: freezeDates(await response.json()),
		});
	});
});

/*
 * Each screenshot: the page, what to do on it first, if anything, what shows
 * that it is ready, and its file name in
 * docs/images, written once for the light and once for the dark theme
 * (<name>-light.png, <name>-dark.png).
 */
const SCREENSHOTS = [
	{
		name: 'configuration',
		path: BILLING_PROD_PATH,
		ready: (page) => page.getByLabel('Value of db.url'),
	},
	{
		name: 'constants',
		path: '/configuration/PROD',
		ready: (page) => page.getByText('metrics.enabled', { exact: true }),
	},
	{
		name: 'history',
		path: BILLING_PROD_PATH,
		prepare: async (page) => {
			await page.getByRole('button', { name: 'History' }).click();
			await page
				.getByRole('complementary', { name: 'History' })
				.getByRole('option', { name: /Version #2/ })
				.click();
		},
		ready: (page) =>
			page
				.getByRole('complementary', { name: 'History' })
				.getByText('Selected: Version #2'),
	},
	{
		name: 'archive',
		path: '/archive',
		prepare: async (page) => {
			const choose = async (base, value, how) => {
				const name = {
					first: `Select ${base}`,
					next: `Add ${base} to the path`,
					change: `Change ${base} value`,
				}[how];
				await page.getByRole('button', { name }).click();
				await page
					.getByRole('listbox', { name: `Values of ${base}` })
					.getByRole('option', { name: value, exact: true })
					.click();
			};
			const add = page.getByRole('button', { name: 'Add to comparison' });
			await choose('Environment', 'PROD', 'first');
			await choose('Region', 'eu-west', 'next');
			await choose('Application', 'billing-api', 'next');
			await add.click();
			await choose('Region', 'us-east', 'change');
			await add.click();
			await choose('Environment', 'TEST', 'change');
			await choose('Region', 'eu-west', 'change');
			await add.click();
		},
		ready: (page) => page.getByText('3 of 4'),
	},
	{
		name: 'find-variable',
		path: '/findVariable',
		prepare: async (page) => {
			await page.getByLabel('Variable name').fill('db.pool');
			await page.getByRole('button', { name: 'Search', exact: true }).click();
			await page.getByText('Table', { exact: true }).click();
		},
		ready: (page) =>
			page
				.getByRole('table', { name: 'Matching variables' })
				.getByRole('row')
				.nth(3),
	},
];

for (const shot of SCREENSHOTS) {
	test(shot.name, async ({ page }) => {
		await loginAsAdmin(page);
		for (const theme of ['light', 'dark']) {
			await page.evaluate(
				(value) => localStorage.setItem('theme', `__q_strn|${value}`),
				theme,
			);
			await page.goto(shot.path);
			await shot.prepare?.(page);
			await expect(shot.ready(page)).toBeVisible();
			// Away from anything that reacts to the pointer
			await page.mouse.move(0, 859);
			// After the fade-in of the page
			await page.waitForTimeout(1500);
			await page.screenshot({ path: `${images}${shot.name}-${theme}.png` });
		}
	});
}
