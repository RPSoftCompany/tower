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

test('follows the deliveries saving started, and delivers again', async ({
	page,
}) => {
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
		await expect(notice.getByText('qa-delivery/qa-app')).toBeVisible();
		await expect(
			notice.getByText(/Failed: "not_valid" is not a valid Secret name/),
		).toBeVisible();
		// The outcome follows, once the cluster did not answer
		await expect(notice.getByRole('status')).toHaveText('2 failed.', {
			timeout: 15_000,
		});
		await expect(notice.getByText(/Failed: Could not connect/)).toBeVisible();
		await expect(notice).not.toContainText('qa-delivery-token');
		await expect(
			notice.getByRole('link', { name: 'Deliveries' }),
		).toBeVisible();

		// The destinations of the configuration, beside it
		await page.getByRole('button', { name: 'Deliveries' }).click();
		const panel = page.getByRole('complementary', { name: 'Deliveries' });
		const destinations = panel.getByRole('list', { name: 'Destinations' });
		await expect(destinations.getByRole('listitem')).toHaveCount(2);
		await expect(panel.getByText('Never delivered successfully')).toHaveCount(
			2,
		);
		await expect(
			panel.getByText(/"not_valid" is not a valid Secret name/),
		).toBeVisible();
		// Only the destination that can be sent to
		await expect(
			panel.getByRole('button', { name: /^Deliver again to/ }),
		).toHaveCount(1);

		await panel
			.getByRole('button', { name: 'Deliver again to qa-delivery/qa-app' })
			.click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toContainText('No version is created');
		await dialog.getByRole('button', { name: 'Deliver again' }).click();
		await expect(page.getByText('1 delivery started')).toBeVisible();

		// Every delivery of the configuration, on the page of all of them
		await panel
			.getByRole('link', { name: 'All deliveries of this configuration' })
			.click();
		await expect(page).toHaveURL(/\/deliveries\?bases=/);
		await expect(page.getByText('3 deliveries')).toBeVisible();
		await expect(page.getByText('Delivered again')).toBeVisible();
		await page.getByRole('combobox', { name: 'Started by' }).click();
		await page.getByRole('option', { name: 'Delivered again' }).click();
		await expect(page.getByText('1 delivery', { exact: true })).toBeVisible();
		await page
			.getByRole('button', { name: /^Show all deliveries, not only/ })
			.click();
		await expect(page).toHaveURL(/\/deliveries$/);
	} finally {
		await api('DELETE', `/connections/${connection._id}`, null, token);
		await api('DELETE', `/configurationModels/${model._id}`, null, token).catch(
			() => undefined,
		);
	}
});

// A model of its own, with version 1 saved through the API
const conflictSetUp = async (name) => {
	const token = await getAdminToken();
	const model = await api(
		'POST',
		'/configurationModels',
		{
			base: 'Environment',
			name,
			rules: [],
			restrictions: [],
			options: { hasRestrictions: false, forceComment: false },
		},
		token,
	);
	const save = (basedOnVersion, greeting, secret) =>
		api(
			'POST',
			'/configurations',
			{
				Environment: name,
				basedOnVersion,
				variables: [
					{ name: 'greeting', type: 'string', value: greeting },
					{ name: 'secret', type: 'password', value: secret },
				],
			},
			token,
		);
	await save(0, 'one', 'first-secret');
	return { token, model, save };
};

const addVariable = async (page, name, value) => {
	await page.getByRole('button', { name: 'Add variable' }).click();
	await page.getByLabel('New variable name').fill(name);
	await page.getByLabel('New variable value').fill(value);
	await page.getByRole('button', { name: 'Add', exact: true }).click();
};

test('keeps the draft when another version was saved, and saves it when asked', async ({
	page,
}) => {
	const { token, model, save } = await conflictSetUp('QACONFLICT');
	try {
		await loginAsAdmin(page);
		await page.goto('/configuration/QACONFLICT');
		await expect(page.getByText('Version #1')).toBeVisible();
		await addVariable(page, 'mine', 'draft');

		// Saved by someone else meanwhile
		await save(1, 'two', 'second-secret');
		await page.getByRole('button', { name: 'Save changes' }).click();

		const notice = page.getByTestId('conflict-notice');
		await expect(
			notice.getByText('Version #2 was saved while you were editing'),
		).toBeVisible();
		await expect(notice.getByRole('alert')).toHaveText(
			'Your changes, based on version #1, were not saved. They are still here.',
		);
		await expect(notice.getByText('one → two')).toBeVisible();
		// The password changed too: said, never shown (D-12)
		await expect(notice).toContainText('secret');
		await expect(notice).toContainText('••••••••');
		await expect(notice).not.toContainText('first-secret');
		await expect(page.getByText('second-secret')).toHaveCount(0);
		await expect(page.getByText('mine', { exact: true })).toBeVisible();

		await notice
			.getByRole('button', { name: 'Save my changes as version #3' })
			.click();
		await expect(notice).toBeHidden();
		await expect(page.getByText('Version #3')).toBeVisible();
		const [latest] = await api(
			'GET',
			`/configurations?filter=${JSON.stringify({
				where: { Environment: 'QACONFLICT' },
				order: 'version DESC',
				limit: 1,
			})}`,
			null,
			token,
		);
		expect(latest.version).toBe(3);
		expect(latest.variables.map((el) => el.name).sort()).toEqual([
			'greeting',
			'mine',
			'secret',
		]);
	} finally {
		await api('DELETE', `/configurationModels/${model._id}`, null, token).catch(
			() => undefined,
		);
	}
});

test('drops the draft when the newer version is chosen', async ({ page }) => {
	const { token, model, save } = await conflictSetUp('QACONFLICTTWO');
	try {
		await loginAsAdmin(page);
		await page.goto('/configuration/QACONFLICTTWO');
		await expect(page.getByText('Version #1')).toBeVisible();
		await addVariable(page, 'mine', 'draft');
		await save(1, 'two', 'second-secret');
		await page.getByRole('button', { name: 'Save changes' }).click();

		const notice = page.getByTestId('conflict-notice');
		await notice
			.getByRole('button', { name: 'Discard my changes and load version #2' })
			.click();
		await expect(notice).toBeHidden();
		await expect(page.getByText('Version #2')).toBeVisible();
		await expect(page.getByText('mine', { exact: true })).toHaveCount(0);
		await expect(page.getByText('Unsaved changes')).toBeHidden();
	} finally {
		await api('DELETE', `/configurationModels/${model._id}`, null, token).catch(
			() => undefined,
		);
	}
});
