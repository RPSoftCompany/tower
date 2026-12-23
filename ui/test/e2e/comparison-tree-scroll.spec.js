import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';
import {
	addEnvironments,
	addToComparison,
	serveComparison,
	showAs,
} from './compareData.js';
import { variablesOf } from './treeData.js';
import { gestures, measureScroll } from './treeScroll.js';

// A scrollbar to drag, and a screen to touch
test.use({
	hasTouch: true,
	viewport: { width: 1440, height: 900 },
	launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const ROW_LINES = 72;
const suffix = Math.random()
	.toString(36)
	.replace(/[^a-z]/g, '')
	.slice(0, 6)
	.toUpperCase();
const names = ['A', 'B', 'C', 'D'].map((el) => `WIDE${suffix}${el}`);

let remove;
test.beforeAll(async () => {
	remove = await addEnvironments(api, await getAdminToken(), names);
});
test.afterAll(() => remove?.());

// Rows of many heights, a tenth of them missing in each configuration
for (const [name, gesture] of Object.entries(gestures)) {
	test(`four columns fill the viewport while it is scrolled: ${name}`, async ({
		page,
	}) => {
		await loginAsAdmin(page);
		await serveComparison(
			page,
			Object.fromEntries(
				names.map((el, place) => [
					el,
					[variablesOf(1500, 'uneven').filter((_, i) => i % 10 !== place)],
				]),
			),
		);
		await page.goto('/archive');
		await addToComparison(page, names[0]);
		// The table of all of them is not what is measured
		await showAs(page, 'Tree');
		await addToComparison(page, ...names.slice(1));
		await page.getByRole('button', { name: 'Expand all groups' }).click();
		await expect(page.locator('.q-inner-loading')).toHaveCount(0);
		if (name === 'keyboard') {
			await page.locator('.tower-treegrid__row').first().focus();
		}
		const shown = await measureScroll(page, gesture);
		expect(shown.scrolled).toBeGreaterThan(shown.viewport * 4);
		expect(shown.paintedFrames).toBeGreaterThan(15);
		expect(shown.longestGapPx).toBeLessThan(ROW_LINES);
		expect(shown.leastCovered).toBeGreaterThan(0.99);
		expect(shown.longestLateRun).toBeLessThan(3);
		expect(shown.mostRows).toBeLessThan((shown.viewport / 36) * 2.5 + 3);

		// Every column is still under its heading, with a visible scrollbar
		const off = await page.getByRole('treegrid').evaluate((grid) => {
			const lefts = (from, role) =>
				[...from.querySelectorAll(`[role=${role}]`)].map(
					(el) => el.getBoundingClientRect().left,
				);
			const headings = lefts(grid, 'columnheader').slice(1);
			return Math.max(
				...[...grid.querySelectorAll('[data-variable]')].flatMap((row) =>
					lefts(row, 'gridcell').map((left, i) => Math.abs(left - headings[i])),
				),
			);
		});
		expect(off).toBeLessThan(1);
	});
}
