import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';

// Manual profiling harness. It uses synthetic, fictional API results and is
// opt-in so ordinary browser regression runs remain deterministic and light.
const profileSize = Number(process.env.TOWER_UI_PERF_SIZE ?? 1_000);

test(`profiles Find variable with ${profileSize} synthetic matches`, async ({
	page,
}) => {
	test.skip(
		!process.env.TOWER_UI_PERF,
		'Set TOWER_UI_PERF=1 to run UI profiling',
	);
	await page.emulateMedia({ colorScheme: 'light' });
	await page.addInitScript(() => {
		localStorage.setItem('theme', '__q_strn|system');
		window.__towerLongTasks = [];
		new PerformanceObserver((entries) => {
			window.__towerLongTasks.push(
				...entries.getEntries().map((entry) => entry.duration),
			);
		}).observe({ type: 'longtask', buffered: true });
	});
	await loginAsAdmin(page);
	await page.goto('/findVariable');
	await expect(page.locator('body')).toHaveClass(/body--light/);

	const records = Array.from({ length: profileSize }, (_, index) => ({
		Environment: `PERF-${String(index).padStart(6, '0')}`,
		variables: [
			{
				name: 'application.endpoint',
				type: 'string',
				value: `https://service-${index}.example.invalid`,
			},
		],
	}));
	await page.route('**/configurations/findVariable**', (route) =>
		route.fulfill({ json: { variables: records, constantVariables: [] } }),
	);

	const start = await page.evaluate(() => performance.now());
	await page.getByLabel('Variable name').fill('application.endpoint');
	await page.getByLabel('Variable name').press('Enter');
	await expect(page.locator('.tower-find__summary')).toContainText(
		`${profileSize} matching variables`,
		{ timeout: 120_000 },
	);
	const hierarchyReady = await page.evaluate((started) => {
		const perf = performance;
		return {
			elapsedMs: perf.now() - started,
			heapUsedBytes: perf.memory?.usedJSHeapSize ?? null,
			domNodes: document.getElementsByTagName('*').length,
			longTasksMs: [...window.__towerLongTasks],
		};
	}, start);
	await page.screenshot({
		path: `/tmp/tower-find-${profileSize}-hierarchy-light.png`,
	});
	const tree = page.getByRole('tree');
	const renderedItems = await tree.getByRole('treeitem').count();
	expect(renderedItems).toBeLessThan(profileSize);
	const firstNode = tree.getByRole('treeitem').first();
	await firstNode.focus();
	const navigationStart = await page.evaluate(() => performance.now());
	await page.keyboard.press('End');
	await expect(
		tree.getByRole('treeitem', {
			name: `PERF-${String(profileSize - 1).padStart(6, '0')}`,
		}),
	).toBeVisible();
	const navigationMs = await page.evaluate(
		(started) => performance.now() - started,
		navigationStart,
	);
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(page.locator('body')).toHaveClass(/body--dark/);
	await page.screenshot({
		path: `/tmp/tower-find-${profileSize}-hierarchy-dark.png`,
	});

	const tableStart = await page.evaluate(() => performance.now());
	await page.getByText('Table', { exact: true }).click();
	await expect(
		page.getByRole('table', { name: 'Matching variables' }).getByRole('row'),
	).toHaveCount(Math.min(profileSize, 50) + 1);
	const table = await page.evaluate(
		(started) => ({
			elapsedMs: performance.now() - started,
			heapUsedBytes: performance.memory?.usedJSHeapSize ?? null,
			domNodes: document.getElementsByTagName('*').length,
		}),
		tableStart,
	);

	console.log(
		'TOWER_UI_PERF ' +
			JSON.stringify({ profileSize, hierarchyReady, navigationMs, table }),
	);
	await expect(
		page.getByText(`Page 1 of ${Math.ceil(profileSize / 50)}`),
	).toBeVisible();
	if (profileSize > 50) {
		await page.getByRole('button', { name: 'Next' }).click();
		await expect(page.getByText('Page 2 of')).toBeVisible();
	}
});
