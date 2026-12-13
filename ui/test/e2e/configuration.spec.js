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

test('says which deliveries saving started', async ({ page }) => {
	const token = await getAdminToken();
	const model = await api(
		'POST',
		'/configurationModels',
		{
			base: 'Environment',
			name: 'QADELIVERY',
			rules: [],
			restrictions: [],
			options: { hasRestrictions: false, forceComment: false },
		},
		token,
	);
	// Not reachable: the delivery fails in the background, after the save
	const connection = await api(
		'PATCH',
		'/connections',
		{
			system: 'KubernetesConnection',
			enabled: true,
			url: 'https://k8s.qa.invalid',
			namespace: 'qa-delivery',
			token: 'qa-delivery-token',
			items: [
				{
					Environment: 'QADELIVERY',
					__mode__: 'Full',
					__secretName__: 'qa-app',
				},
				{ Environment: null, __mode__: 'Full', __secretName__: 'Not_Valid' },
			],
		},
		token,
	);

	try {
		await loginAsAdmin(page);
		await page.goto('/configuration/QADELIVERY');
		await page.getByRole('button', { name: 'Add first variable' }).click();
		await page.getByLabel('New variable name').fill('color');
		await page.getByLabel('New variable value').fill('blue');
		await page.getByRole('button', { name: 'Add', exact: true }).click();
		await page.getByRole('button', { name: 'Save changes' }).click();

		const notice = page.getByTestId('delivery-notice');
		await expect(notice.getByText('Version #1 saved')).toBeVisible();
		await expect(notice.getByRole('status')).toHaveText(
			'1 delivery started, 1 not sent.',
		);
		await expect(notice.getByText('qa-delivery/qa-app')).toBeVisible();
		await expect(notice.getByText('Started', { exact: true })).toBeVisible();
		await expect(
			notice.getByText(/Not sent: "not_valid" is not a valid Secret name/),
		).toBeVisible();
		await expect(notice).not.toContainText('qa-delivery-token');
		await expect(
			notice.getByRole('link', { name: 'Settings › Logs' }),
		).toBeVisible();

		// Stays until dismissed, also after the toast
		await notice
			.getByRole('button', { name: 'Dismiss the delivery summary' })
			.click();
		await expect(notice).toBeHidden();
	} finally {
		await api('DELETE', `/connections/${connection._id}`, null, token);
		await api('DELETE', `/configurationModels/${model._id}`, null, token).catch(
			() => undefined,
		);
	}
});
