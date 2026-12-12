import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

/**
 * Three values of Environment, named for this run; the first one selected
 */
const setUp = async () => {
	const token = await getAdminToken();
	const id = Date.now().toString(36);
	const names = ['a', 'b', 'c'].map((el) => `cp${id}-${el}`);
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

	for (const name of roleNames(names[0])) {
		await api('POST', '/Roles', { name }, token);
	}

	return { token, id, names };
};

const roleNames = (value) => [
	`configurationModel.Environment.${value}.view`,
	`configurationModel.Environment.${value}.modify`,
	`constantVariable.Environment.${value}.modify`,
];

const rolesOf = async (token, value) => {
	const roles = await api('GET', '/Roles', null, token);
	return roles
		.map((el) => el.name)
		.filter((el) => el.includes(`.${value}.`))
		.sort();
};

const openEnvironment = async (page, id) => {
	await loginAsAdmin(page);
	await page.goto('/settings/permissions');
	await expect(
		page.getByText('Select a base to manage its custom permissions.'),
	).toBeVisible();
	await page
		.getByRole('list', { name: 'Bases' })
		.getByRole('button', { name: /Environment/ })
		.click();
	await page.getByLabel('Filter values').fill(id);
};

const box = (page, name) => page.getByRole('checkbox', { name, exact: true });

test('shows the values of a base and what is selected', async ({ page }) => {
	const { id, names } = await setUp();
	await openEnvironment(page, id);

	await expect(
		page.getByRole('heading', { name: 'Environment' }),
	).toBeVisible();
	await expect(box(page, names[0])).toBeChecked();
	await expect(box(page, names[1])).not.toBeChecked();
	await expect(page.getByText(/^\d+ of \d+ values selected$/)).toBeVisible();

	await page.getByLabel('Filter values').fill(`${id}-nothing`);
	await expect(page.getByText('No values match your filter.')).toBeVisible();
	await page.getByRole('button', { name: 'Clear filter' }).click();
	await expect(box(page, names[0])).toBeVisible();
});

test('marks changes, filters on them and discards them', async ({ page }) => {
	const { id, names } = await setUp();
	await openEnvironment(page, id);

	await box(page, names[1]).check();
	await expect(page.getByText('Newly selected')).toBeVisible();
	await box(page, names[1]).uncheck();
	await expect(page.getByText('Newly selected')).toHaveCount(0);
	await expect(page.getByText(/unsaved change/)).toHaveCount(0);

	await box(page, names[1]).check();
	await box(page, names[0]).uncheck();
	await expect(page.getByText('2 unsaved changes')).toBeVisible();
	await expect(
		page.getByRole('list', { name: 'Bases' }).getByRole('button', {
			name: /Environment/,
		}),
	).toContainText('2 unsaved');

	// Selected, with the text filter: the deselected one stays to be undone
	await page.getByRole('radio', { name: /^Selected/ }).check({ force: true });
	await expect(box(page, names[1])).toBeVisible();
	await expect(box(page, names[0])).toBeVisible();
	await expect(page.getByText('Deselected')).toBeVisible();
	await expect(box(page, names[2])).toHaveCount(0);

	await page.getByRole('button', { name: 'Discard' }).click();
	await expect(box(page, names[0])).toBeChecked();
	await expect(box(page, names[1])).toHaveCount(0);
	await expect(page.getByText(/unsaved change/)).toHaveCount(0);
});

test('saves after confirming, creating and deleting permissions', async ({
	page,
}) => {
	const { token, id, names } = await setUp();
	await openEnvironment(page, id);

	await box(page, names[1]).check();
	await box(page, names[0]).uncheck();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(
		page.getByText(`Selected: Environment: ${names[1]}`),
	).toBeVisible();
	await expect(
		page.getByText(`Deselected: Environment: ${names[0]}`),
	).toBeVisible();

	// Cancelled: nothing saved
	await page.getByRole('button', { name: 'Cancel' }).click();
	expect(await rolesOf(token, names[1])).toEqual([]);
	await expect(page.getByRole('dialog')).toHaveCount(0);

	await page.getByRole('button', { name: 'Save changes' }).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Save changes' })
		.click();
	await expect(
		page.getByText('Custom permissions saved successfully'),
	).toBeVisible();
	await expect(page.getByText(/unsaved change/)).toHaveCount(0);

	expect(await rolesOf(token, names[1])).toEqual(roleNames(names[1]).sort());
	expect(await rolesOf(token, names[0])).toEqual([]);
	await expect(box(page, names[1])).toBeChecked();
});

test('keeps the changes when saving fails', async ({ page }) => {
	const { token, id, names } = await setUp();
	await openEnvironment(page, id);

	await page.route('**/Roles', (route) =>
		route.request().method() === 'POST'
			? route.fulfill({ status: 500, body: '{}' })
			: route.continue(),
	);
	await box(page, names[2]).check();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Save changes' })
		.click();

	await expect(page.getByText('Error saving permissions')).toBeVisible();
	await expect(page.getByText('1 unsaved change')).toBeVisible();
	await expect(box(page, names[2])).toBeChecked();
	expect(await rolesOf(token, names[2])).toEqual([]);
});
