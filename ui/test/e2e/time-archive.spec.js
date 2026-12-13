import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

test('changing the date of the first column loads that column', async ({
	page,
}) => {
	const token = await getAdminToken();
	await api(
		'POST',
		'/configurationModels',
		{
			base: 'Environment',
			name: 'TIMED',
			rules: [],
			restrictions: [],
			options: { hasRestrictions: false, forceComment: false },
		},
		token,
	);
	await api(
		'POST',
		'/configurations',
		{
			Environment: 'TIMED',
			basedOnVersion: 0,
			variables: [{ name: 'greeting', type: 'string', value: 'hello' }],
		},
		token,
	);

	await loginAsAdmin(page);
	await page.goto('/timeArchive');
	await page.getByLabel('Environment', { exact: true }).click();
	await page.getByRole('option', { name: 'TIMED', exact: true }).click();
	await page.keyboard.press('Escape');

	const add = page.getByRole('button', { name: 'Add to comparison' });
	await add.click();
	await expect(page.getByText('hello')).toHaveCount(1);
	await add.click();
	await expect(page.getByText('hello')).toHaveCount(2);

	// Choose a date again for the first column (the bug: it kept loading)
	const comparison = page.getByRole('region', { name: 'Comparison' });
	await comparison.getByRole('button', { name: /\d{4}/ }).first().click();
	await page.getByRole('dialog').getByRole('button', { name: 'Ok' }).click();

	await expect(page.getByText('hello')).toHaveCount(2);
	await expect(comparison.locator('.q-inner-loading')).toHaveCount(0);
});
