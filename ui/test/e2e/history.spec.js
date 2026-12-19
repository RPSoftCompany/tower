import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

test('restores an earlier version from the history', async ({ page }) => {
	const token = await getAdminToken();
	await api(
		'POST',
		'/configurationModels',
		{
			base: 'Environment',
			name: 'HIST',
			rules: [],
			restrictions: [],
			options: { hasRestrictions: false, forceComment: false },
		},
		token,
	);
	for (const [index, value] of ['one', 'two'].entries()) {
		await api(
			'POST',
			'/configurations',
			{
				Environment: 'HIST',
				basedOnVersion: index,
				variables: [{ name: 'greeting', type: 'string', value }],
			},
			token,
		);
	}

	await loginAsAdmin(page);
	await page.goto('/configuration/HIST');
	await expect(page.getByLabel('Value of greeting')).toHaveValue('two');

	await page.getByRole('button', { name: 'History' }).click();
	const history = page.getByRole('complementary', { name: 'History' });
	const latest = history.getByRole('option', { name: /Version #2/ });
	await latest.focus();
	await latest.press('ArrowDown');
	await expect(
		history.getByRole('option', { name: /Version #1/ }),
	).toHaveAttribute('aria-selected', 'true');
	await expect(history.getByText('Modified', { exact: true })).toBeVisible();

	await history.getByRole('button', { name: 'Restore this version' }).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Restore version' })
		.click();
	await expect(page.getByLabel('Value of greeting')).toHaveValue('one');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Version #3')).toBeVisible();

	expect(await api('GET', '/v1/HIST', null, token)).toBe('greeting=one;');
});
