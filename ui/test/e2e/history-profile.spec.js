import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';

const profileSize = Number(process.env.TOWER_HISTORY_PERF_SIZE ?? 100);

test(`profiles configuration history with ${profileSize} versions`, async ({
	page,
}) => {
	test.skip(
		!process.env.TOWER_HISTORY_PERF,
		'Set TOWER_HISTORY_PERF=1 to run history profiling',
	);
	const latest = Array.from(
		{ length: Math.min(profileSize, 20) },
		(_, index) => {
			const version = profileSize - index;
			return {
				_id: `00000000000000000000${String(version).padStart(4, '0')}`,
				__metadata: { Environment: 'PROD' },
				Environment: 'PROD',
				version,
				effectiveDate: new Date(
					1_700_000_000_000 + version * 1000,
				).toISOString(),
				createdBy: { username: 'admin', type: 'local' },
				comment: `Synthetic release ${version}`,
				variables: [{ name: 'endpoint', type: 'string', value: `v${version}` }],
			};
		},
	);
	await page.route(/\/configurations\?filter=/, (route) =>
		route.fulfill({ json: latest }),
	);
	await page.route(/\/configurations\/count\?filter=/, (route) =>
		route.fulfill({ json: profileSize }),
	);
	await page.emulateMedia({ colorScheme: 'light' });
	await loginAsAdmin(page);
	await page.goto('/configuration/PROD');
	await expect(page.getByRole('button', { name: 'History' })).toBeVisible();
	await page.getByRole('button', { name: 'History' }).click();
	const list = page.getByRole('listbox', { name: 'Versions' });
	const renderedVersions = await list.getByRole('option').count();
	expect(renderedVersions).toBeLessThan(profileSize);
	await expect(list.getByRole('option').first()).toHaveAttribute(
		'aria-setsize',
		String(profileSize),
	);
	const selected = list.locator('[aria-selected="true"]');
	await selected.focus();
	await selected.press('End');
	const oldest = list.locator(`[aria-posinset="${profileSize}"]`);
	await expect(oldest).toHaveAttribute('aria-selected', 'true');
	await expect(oldest).toBeFocused();
	const profile = await page.evaluate(() => ({
		heapUsedBytes: performance.memory?.usedJSHeapSize ?? null,
		domNodes: document.getElementsByTagName('*').length,
	}));
	console.log('TOWER_HISTORY_PERF ' + JSON.stringify({ profileSize, profile }));
});
