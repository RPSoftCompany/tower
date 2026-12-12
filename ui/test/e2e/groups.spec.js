import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

/**
 * Two groups, a permission for one base value and one Tower does not know
 */
const setUp = async () => {
	const token = await getAdminToken();
	const id = Date.now().toString(36);
	const value = `QA${id}`;
	const unknown = `legacy.reports-${id}`;
	for (const name of [
		`configurationModel.Environment.${value}.view`,
		unknown,
	]) {
		await api('POST', '/Roles', { name }, token);
	}

	const editors = `editors-${id}`;
	const readers = `readers-${id}`;
	await api(
		'POST',
		'/groups',
		{ name: editors, roles: ['configuration.view', 'configuration.modify'] },
		token,
	);
	await api('POST', '/groups', { name: readers, roles: [] }, token);

	return { token, editors, readers, value, unknown };
};

const openGroup = async (page, name) => {
	await loginAsAdmin(page);
	await page.goto('/settings/groups');
	if (name) {
		await groupButton(page, name).click();
		await expect(page.getByRole('heading', { name })).toBeVisible();
	}
};

const permissionBoxes = (page) =>
	page.locator('.tower-permission-list').getByRole('checkbox');

const groupButton = (page, name) =>
	page.getByRole('list', { name: 'Groups' }).getByRole('button', { name });

const rolesOf = async (token, name) => {
	const groups = await api('GET', '/groups', null, token);
	return groups.find((el) => el.name === name).roles.sort();
};

test('finds groups, and says so when none match', async ({ page }) => {
	const { editors } = await setUp();
	await openGroup(page);

	await expect(
		page.getByText('Select a group to view and manage its permissions.'),
	).toBeVisible();
	await page.getByLabel('Find group').fill(editors);
	await expect(page.getByText(/^1 of \d+ groups$/)).toBeVisible();
	await expect(groupButton(page, editors)).toContainText('2 permissions');

	await page.getByLabel('Find group').fill('no-group-has-this-name');
	await expect(page.getByText('No groups match your search.')).toBeVisible();
	await page.getByRole('button', { name: 'Clear search' }).click();
	await expect(groupButton(page, editors)).toBeVisible();
});

test('shows every permission once, in categories, with its identifier', async ({
	page,
}) => {
	const { token, editors, value, unknown } = await setUp();
	await openGroup(page, editors);

	// Defined ones, and any a group still has after it was deleted
	const roles = await api('GET', '/Roles', null, token);
	const groups = await api('GET', '/groups', null, token);
	const names = new Set([
		...roles.map((el) => el.name),
		...groups.flatMap((el) => el.roles),
	]);
	await expect(permissionBoxes(page)).toHaveCount(names.size);
	for (const name of names) {
		await expect(
			page.locator('.tower-permissions').getByText(name, { exact: true }),
		).toHaveCount(1);
	}

	await expect(page.getByText(/^2 of \d+ permissions granted$/)).toBeVisible();
	await expect(
		page.getByRole('checkbox', { name: /View configurations/ }),
	).toBeChecked();
	await expect(
		page.getByRole('button', { name: /Configuration\s+2 of 2 granted/ }),
	).toBeVisible();
	await expect(
		page.getByRole('checkbox', { name: new RegExp(`View ${value}`) }),
	).not.toBeChecked();
	await expect(
		page.getByRole('button', { name: /Environment values/ }),
	).toBeVisible();
	await expect(
		page.getByRole('button', { name: /Other permissions/ }),
	).toBeVisible();
	await expect(page.getByRole('checkbox', { name: unknown })).toBeVisible();
});

test('filters by label and identifier, and by granted ones', async ({
	page,
}) => {
	const { editors, readers } = await setUp();
	await openGroup(page, editors);

	await page.getByLabel('Filter permissions').fill('constantVariable.modify');
	await expect(permissionBoxes(page)).toHaveCount(1);
	await page.getByLabel('Filter permissions').fill('modify configurations');
	await expect(permissionBoxes(page)).toHaveCount(1);
	await page.getByLabel('Filter permissions').fill('nothing-is-called-this');
	await expect(
		page.getByText('No permissions match your filter.'),
	).toBeVisible();
	await page.getByRole('button', { name: 'Clear filter' }).click();

	await page.getByText('Granted only').click();
	await expect(
		page.getByRole('checkbox', { name: /configuration/ }),
	).toHaveCount(2);

	// Revoked: stays in view, so it can be granted again
	await page.getByRole('checkbox', { name: /Modify configurations/ }).uncheck();
	await expect(page.getByText('Will be revoked')).toBeVisible();
	await page.getByRole('checkbox', { name: /Modify configurations/ }).check();
	await expect(page.getByText('Will be revoked')).toHaveCount(0);
	await expect(page.getByText(/unsaved change/)).toHaveCount(0);

	await page.getByRole('button', { name: 'Discard' }).waitFor({
		state: 'detached',
	});
	await groupButton(page, readers).click();
	await expect(
		page.getByText('This group has no granted permissions.'),
	).toBeVisible();
});

test('saves to the group being edited, and discards', async ({ page }) => {
	const { token, editors, readers } = await setUp();
	await openGroup(page, editors);

	await page.getByRole('checkbox', { name: /Modify configurations/ }).uncheck();
	await page
		.getByRole('checkbox', { name: /Modify constant variables/ })
		.check();
	await expect(page.getByText('2 unsaved changes')).toBeVisible();
	await page.getByRole('button', { name: 'Discard' }).click();
	await expect(
		page.getByRole('checkbox', { name: /Modify configurations/ }),
	).toBeChecked();

	// Switching asks; saving from there saves the group that was edited
	await page
		.getByRole('checkbox', { name: /Modify constant variables/ })
		.check();
	await groupButton(page, readers).click();
	await page.getByRole('button', { name: 'Keep editing' }).click();
	await expect(page.getByRole('heading', { name: editors })).toBeVisible();
	await groupButton(page, readers).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Save changes' })
		.click();
	await expect(page.getByRole('heading', { name: readers })).toBeVisible();

	expect(await rolesOf(token, editors)).toEqual([
		'configuration.modify',
		'configuration.view',
		'constantVariable.modify',
	]);
	expect(await rolesOf(token, readers)).toEqual([]);
});

test('keeps the changes when saving fails', async ({ page }) => {
	const { editors } = await setUp();
	await openGroup(page, editors);

	await page.route('**/groups/*/role*', (route) =>
		route.fulfill({ status: 500, body: '{}' }),
	);
	await page
		.getByRole('checkbox', { name: /Modify constant variables/ })
		.check();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Error saving group data')).toBeVisible();
	await expect(page.getByText('1 unsaved change')).toBeVisible();
	await expect(
		page.getByRole('checkbox', { name: /Modify constant variables/ }),
	).toBeChecked();
});

test('confirms administrator access before saving it', async ({ page }) => {
	const { token, readers } = await setUp();
	await openGroup(page, readers);

	await page.getByRole('checkbox', { name: /Administrator/ }).check();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(
		page.getByText(`Grant Administrator to ${readers}?`),
	).toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();
	expect(await rolesOf(token, readers)).toEqual([]);

	await page.getByRole('button', { name: 'Save changes' }).click();
	await page.getByRole('button', { name: 'Grant and save' }).click();
	await expect(page.getByText('Group data saved successfully')).toBeVisible();
	await expect(page.getByText(/unsaved change/)).toHaveCount(0);
	expect(await rolesOf(token, readers)).toEqual(['admin']);
});

test('adds and deletes a group', async ({ page }) => {
	const { editors } = await setUp();
	await openGroup(page);

	await page.getByRole('button', { name: 'Add group' }).click();
	await page.getByLabel('Group name').fill(editors);
	await expect(
		page.getByText('A group with this name exists already').first(),
	).toBeVisible();

	const name = `${editors}-new`;
	await page.getByLabel('Group name').fill(name);
	await page.getByRole('checkbox', { name: /View configurations/ }).check();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByRole('heading', { name })).toBeVisible();
	await expect(groupButton(page, name)).toContainText('1 permission');

	await page.getByRole('button', { name: `More actions for ${name}` }).click();
	await page.getByRole('menuitem', { name: 'Delete group' }).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Delete group' })
		.click();
	await expect(groupButton(page, name)).toHaveCount(0);
});
