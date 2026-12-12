import { expect, test } from '@playwright/test';
import { api, getAdminToken, login, loginAsAdmin } from './helpers.js';

test('saves the first version and serves it', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/configuration/TEST');

	await expect(page.getByText('No variables yet')).toBeVisible();
	await page.getByRole('button', { name: 'Add first variable' }).click();
	await page.getByLabel('New variable name').fill('color');
	await page.getByLabel('New variable value').fill('blue');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Version #1')).toBeVisible();

	await page.reload();
	await expect(page.getByText('color', { exact: true })).toBeVisible();
	expect(await api('GET', '/v1/TEST', null, await getAdminToken())).toBe(
		'color=blue;',
	);
});

test('warns about unsaved changes', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/configuration/PROD');

	await page.getByRole('button', { name: 'Add variable' }).click();
	await page.getByLabel('New variable name').fill('unsaved');
	await page.getByLabel('New variable value').fill('value');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.locator('a[href="/settings"]').click();

	await expect(
		page.getByRole('dialog').getByText('Unsaved changes', { exact: true }),
	).toBeVisible();
	await expect(page).toHaveURL('/configuration/PROD');
});

test('is read-only for users who can only view it', async ({ page }) => {
	await login(page, 'viewer', 'viewer-password');
	await expect(page).toHaveURL('/configuration');
	await page.goto('/configuration/PROD');
	await expect(page.getByText('greeting', { exact: true })).toBeVisible();
	await expect(page.getByLabel('New variable name')).toHaveCount(0);
});
