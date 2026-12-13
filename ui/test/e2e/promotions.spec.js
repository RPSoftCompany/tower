import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

/**
 * Three values of Environment, named for this run: a promotes to b
 */
const setUp = async () => {
	const token = await getAdminToken();
	const id = Date.now().toString(36);
	const names = ['a', 'b', 'c'].map((el) => `pr${id}-${el}`);
	for (const name of names) {
		await api(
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
	}

	await api(
		'POST',
		'/promotions',
		{ base: 'Environment', fromModel: names[0], toModels: [names[1]] },
		token,
	);

	return { token, id, names };
};

const routesFrom = async (token, source) => {
	const promotions = await api('GET', '/promotions', null, token);
	return promotions
		.filter((el) => el.base === 'Environment' && el.fromModel === source)
		.flatMap((el) => el.toModels)
		.sort();
};

const open = async (page, id, source) => {
	await loginAsAdmin(page);
	await page.goto('/settings/promotions');
	await page
		.getByRole('list', { name: 'Bases' })
		.getByRole('button', { name: /Environment/ })
		.click();
	await chooseSource(page, source);
	await page.getByLabel('Filter destinations').fill(`pr${id}`);
};

const chooseSource = async (page, source) => {
	await page.getByLabel('Source value').fill(source);
	await page.getByRole('option', { name: source, exact: true }).click();
};

const row = (page, name) =>
	page.locator('.tower-value-row').filter({ hasText: name });

test('adds and removes routes of one source, then saves them', async ({
	page,
}) => {
	const { token, id, names } = await setUp();
	const [a, b, c] = names;
	await open(page, id, a);

	// The source is not one of its own destinations
	await expect(row(page, a)).toHaveCount(0);
	await expect(page.getByRole('checkbox', { name: b })).toBeChecked();
	await expect(page.getByRole('checkbox', { name: c })).not.toBeChecked();

	await page.getByRole('checkbox', { name: c }).check();
	await page.getByRole('checkbox', { name: b }).uncheck();
	await expect(row(page, c)).toContainText('Route added');
	await expect(row(page, b)).toContainText('Route removed');
	await expect(
		page.locator('.tower-save-bar').getByText('2 unsaved changes'),
	).toBeVisible();

	// Filtering by state keeps a row changed under it until the filter changes
	await page.getByRole('radio', { name: /^Allowed/ }).check({ force: true });
	await expect(row(page, b)).toHaveCount(0);
	await page.getByRole('checkbox', { name: c }).uncheck();
	await expect(row(page, c)).toBeVisible();
	await page.getByRole('checkbox', { name: c }).check();
	await page.getByRole('radio', { name: /^All \(/ }).check({ force: true });

	// Changing back is no change
	await page.getByRole('checkbox', { name: b }).check();
	await expect(
		page.locator('.tower-save-bar').getByText('1 unsaved change'),
	).toBeVisible();

	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(
		page.getByText('Promotion routes saved successfully'),
	).toBeVisible();
	await expect.poll(() => routesFrom(token, a)).toEqual([b, c].sort());
	// No reverse route was made
	expect(await routesFrom(token, c)).toEqual([]);
	await expect(page.locator('.tower-save-bar')).toHaveCount(0);
});

test('asks before leaving a source with unsaved routes', async ({ page }) => {
	const { token, id, names } = await setUp();
	const [a, b, c] = names;
	await open(page, id, a);

	await page.getByRole('checkbox', { name: c }).check();
	await page.getByLabel('Source value').fill(b);
	await page.getByRole('option', { name: b, exact: true }).click();
	await expect(
		page.getByText('Unsaved changes', { exact: true }),
	).toBeVisible();
	await page.getByRole('button', { name: 'Keep editing' }).click();
	await expect(page.getByRole('checkbox', { name: c })).toBeChecked();

	// Saved from the dialog, then the other source opens
	await chooseSource(page, b);
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Save changes' })
		.click();
	await expect.poll(() => routesFrom(token, a)).toEqual([b, c].sort());
	await expect(page.getByRole('checkbox', { name: a })).not.toBeChecked();
	await expect(page.locator('.tower-save-bar')).toHaveCount(0);
});

test('shows every route of the base in the overview', async ({ page }) => {
	const { id, names } = await setUp();
	const [a, b, c] = names;
	await open(page, id, a);
	await page.getByRole('checkbox', { name: c }).check();

	await page.getByRole('radio', { name: 'Overview' }).check({ force: true });
	await page.getByLabel('Filter sources').fill(`pr${id}`);
	const source = page.locator('.tower-route-source').filter({ hasText: a });
	await expect(source).toContainText('2 routes');
	await expect(source).toContainText(b);
	await expect(source.locator('li').filter({ hasText: c })).toContainText(
		'Route added',
	);
	// Only the source that has routes, unless all are asked for
	await expect(page.locator('.tower-route-source')).toHaveCount(1);
	await page.getByRole('radio', { name: /All sources/ }).check({ force: true });
	await expect(page.locator('.tower-route-source')).toHaveCount(3);

	// Back to editing the same source keeps the change
	await page.getByRole('button', { name: `Edit routes from ${a}` }).click();
	await expect(page.getByRole('radio', { name: 'Edit routes' })).toBeChecked();
	await expect(
		page.locator('.tower-save-bar').getByText('1 unsaved change'),
	).toBeVisible();
});

test('keeps the changes when saving fails', async ({ page }) => {
	const { id, names } = await setUp();
	const [a, , c] = names;
	await open(page, id, a);
	await page.route('**/promotions/*', (route) =>
		route.request().method() === 'PATCH'
			? route.fulfill({ status: 500, body: '{}' })
			: route.continue(),
	);

	await page.getByRole('checkbox', { name: c }).check();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Error saving promotions data')).toBeVisible();
	await expect(row(page, c)).toContainText('Route added');
	await expect(
		page.locator('.tower-save-bar').getByText('1 unsaved change'),
	).toBeVisible();
});

test('starts a configuration without versions from a promotion candidate', async ({
	page,
}) => {
	const { token, names } = await setUp();
	const [a, b] = names;
	const source = await api(
		'POST',
		'/configurations',
		{
			Environment: a,
			basedOnVersion: 0,
			variables: [{ name: 'greeting', type: 'string', value: 'promoted' }],
		},
		token,
	);
	await api('POST', `/configurations/${source._id}/promote`, null, token);

	await loginAsAdmin(page);
	await page.goto(`/configuration/${b}`);
	await expect(page.getByText('No variables yet')).toBeVisible();
	await page.getByRole('button', { name: 'Promotion candidates' }).click();
	await page.getByText(`${a} Environment`).click();
	await page.getByRole('button', { name: /^Version 1,/ }).click();
	await page.getByRole('button', { name: 'Promote' }).click();
	await expect(page.getByLabel('Value of greeting')).toHaveValue('promoted');

	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Version #1')).toBeVisible();
	expect(await api('GET', `/v1/${b}`, null, token)).toBe('greeting=promoted;');
});
