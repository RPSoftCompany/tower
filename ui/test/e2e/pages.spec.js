import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';

test('opens every page without errors', async ({ page }) => {
	test.setTimeout(120000);
	const errors = [];
	page.on('pageerror', (e) => errors.push(`${page.url()} ${e.message}`));
	page.on('response', (response) => {
		if (response.status() >= 400) {
			errors.push(`${page.url()} ${response.status()} ${response.url()}`);
		}
	});

	await loginAsAdmin(page);

	for (const path of [
		'/configuration',
		'/archive',
		'/timeArchive',
		'/bases/Environment',
		'/findVariable',
		'/settings/users',
		'/settings/groups',
		'/settings/permissions',
		'/settings/authentication',
		'/settings/connections/ldap',
		'/settings/connections/vault',
		'/settings/connections/scp',
		'/settings/connections/aws',
		'/settings/connections/azure',
		'/settings/connections/kubernetes',
		'/settings/models',
		'/settings/promotions',
		'/settings/hooks',
		'/settings/endpointsAndTemplates',
		'/settings/logs',
	]) {
		await page.goto(path);
		await page.waitForLoadState('networkidle');
		await expect(page).toHaveURL(path);
	}

	expect(errors).toEqual([]);
});
