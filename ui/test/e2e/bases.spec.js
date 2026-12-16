import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

test('creates a value, gives it a rule and enforces it', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/bases/Environment');

	await page
		.getByRole('complementary', { name: 'Values of Environment' })
		.getByRole('button', { name: 'New value' })
		.click();
	await page.getByLabel('Name').fill('PROD');
	await expect(
		page.getByText('Environment already has a value called PROD'),
	).toBeVisible();
	await page.getByLabel('Name').fill('STAGE');
	await page.getByLabel('Name').press('Enter');

	const values = page.getByRole('complementary', {
		name: 'Values of Environment',
	});
	await expect(values.getByText('STAGE', { exact: true })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'STAGE' })).toBeVisible();

	await page.getByRole('button', { name: 'Add rule' }).click();
	await page.getByLabel('Variable name', { exact: true }).fill('port');
	await page.getByLabel('How the value is compared').click();
	await page.getByRole('option', { name: 'that matches' }).click();
	await page.getByLabel('Required value', { exact: true }).fill('^\\d+$');
	await page
		.getByLabel('Error message', { exact: true })
		.fill('Port must be a number');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Unsaved changes')).toBeHidden();

	const token = await getAdminToken();
	await expect(
		api(
			'POST',
			'/configurations',
			{
				Environment: 'STAGE',
				basedOnVersion: 0,
				variables: [{ name: 'port', type: 'string', value: 'abc' }],
			},
			token,
		),
	).rejects.toThrow('Port must be a number');
});

test('asks before discarding unsaved changes', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/bases/Environment');

	const values = page.getByRole('complementary', {
		name: 'Values of Environment',
	});
	await values.getByText('TEST', { exact: true }).click();
	await page.getByRole('button', { name: 'Add rule' }).click();
	await values.getByText('PROD', { exact: true }).click();

	await page.getByRole('button', { name: 'Keep editing' }).click();
	await expect(page.getByRole('heading', { name: 'TEST' })).toBeVisible();

	await values.getByText('PROD', { exact: true }).click();
	await page.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page.getByRole('heading', { name: 'PROD' })).toBeVisible();
	await expect(page.getByRole('tab', { name: 'Rules (0)' })).toBeVisible();
});

test('says what the page shows, and when values cannot be loaded', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto('/bases/Environment');
	await expect(
		page.getByText(
			'The values of Environment, each with the rules its configurations must follow and the combinations it allows.',
		),
	).toBeVisible();
	await expect(page.getByText('Choose a value')).toBeVisible();

	// A failure is not shown as a base without values
	await page.route('**/configurationModels?*', (route) => route.abort());
	await page.reload();
	await expect(
		page.getByText('The values of Environment could not be loaded'),
	).toBeVisible();
	await expect(page.getByText('has no values yet')).toHaveCount(0);
	await page.unroute('**/configurationModels?*');
	await page.getByRole('button', { name: 'Try again' }).click();
	const values = page.getByRole('complementary', {
		name: 'Values of Environment',
	});
	await expect(values.getByText('PROD', { exact: true })).toBeVisible();
});
