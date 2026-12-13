import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

// Three bases: Environment (of every test), then two made here and removed
// after these tests, with their models. The tests run in order.
const COUNTRY = 'Qa Country';
const TENANT = 'Qa Tenant';
let made = [];

const model = async (token, base, name, extra = {}) => {
	const saved = await api(
		'POST',
		'/configurationModels',
		{
			base,
			name,
			rules: [],
			restrictions: [],
			options: { hasRestrictions: false, forceComment: false },
			...extra,
		},
		token,
	);
	made.push(saved._id);
	return saved;
};

const save = (token, path, variables, basedOnVersion = 0) =>
	api('POST', '/configurations', { ...path, basedOnVersion, variables }, token);

test.beforeAll(async () => {
	const token = await getAdminToken();
	made = [];
	await api(
		'POST',
		'/baseConfigurations',
		{ name: COUNTRY, sequenceNumber: 1, icon: 'sym_o_flag' },
		token,
	);
	await api(
		'POST',
		'/baseConfigurations',
		{ name: TENANT, sequenceNumber: 2, icon: 'sym_o_apartment' },
		token,
	);
	await model(token, 'Environment', 'NAVPROD');
	await model(token, 'Environment', 'NAVSTAGE');
	// Its configurations have no country
	await model(token, 'Environment', 'NAVTPL', {
		options: { hasRestrictions: false, templateEnabled: true },
		template: [true, false, true],
	});
	await model(token, COUNTRY, 'spain');
	await model(token, TENANT, 'globex');
	// Only for production
	await model(token, TENANT, 'acme', {
		options: { hasRestrictions: true },
		restrictions: [{ Environment: 'NAVPROD', __id: 'r1' }],
	});
	await save(
		token,
		{ Environment: 'NAVPROD', [COUNTRY]: 'spain', [TENANT]: 'globex' },
		[{ name: 'color', type: 'string', value: 'red' }],
		// Saved already when a worker ran these before a retry
	).catch(() => undefined);
});

test.afterAll(async () => {
	const token = await getAdminToken();
	for (const id of made) {
		await api('DELETE', `/configurationModels/${id}`, null, token);
	}
	const bases = await api('GET', '/baseConfigurations', null, token);
	for (const base of bases.filter((el) => el.name.startsWith('Qa '))) {
		await api('DELETE', `/baseConfigurations/${base._id}`, null, token);
	}
});

const changeValue = async (page, base, value) => {
	await page.getByRole('button', { name: `Change ${base} value` }).click();
	await page
		.getByRole('listbox', { name: `Values of ${base}` })
		.getByRole('option', { name: value, exact: true })
		.click();
};

test('changes one value and keeps the rest of the path', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/configuration/NAVPROD/spain/globex');
	await expect(
		page.getByRole('heading', { name: 'Configuration', exact: true }),
	).toBeVisible();
	await expect(page.getByText('color', { exact: true })).toBeVisible();

	// Only the bases chosen, each with its name
	const path = page.getByRole('region', { name: 'Configuration path' });
	await expect(path.getByText(COUNTRY, { exact: true })).toBeVisible();
	await expect(
		path.getByRole('button', { name: /^(Add|Select) / }),
	).toHaveCount(0);

	await changeValue(page, 'Environment', 'NAVSTAGE');
	await expect(page).toHaveURL('/configuration/NAVSTAGE/spain/globex');
	await expect(page.getByText('Not saved yet')).toBeVisible();
	await expect(page.getByText('color', { exact: true })).toHaveCount(0);

	// Empty value is a value: it keeps its place
	await changeValue(page, COUNTRY, 'Empty value');
	await expect(page).toHaveURL('/configuration/NAVSTAGE/_/globex');
	await expect(path.getByText('Empty value', { exact: true })).toBeVisible();
	await expect(
		page.getByRole('heading', { name: 'Configuration', exact: true }),
	).toBeVisible();

	// Back and forward follow the path
	await page.goBack();
	await expect(page).toHaveURL('/configuration/NAVSTAGE/spain/globex');
	await expect(path.getByText('spain', { exact: true })).toBeVisible();
});

test('opens the constants of a level, and extends the path again', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('color', { exact: true })).toBeVisible();

	// The value opens its level; its own button changes it
	await page
		.getByRole('button', { name: `Open constants at ${COUNTRY}: spain` })
		.click();
	await expect(page).toHaveURL('/configuration/NAVPROD/spain');
	await expect(
		page.getByRole('heading', { name: 'Constant variables', exact: true }),
	).toBeVisible();
	await expect(
		page.getByText(`Manage constants defined at ${COUNTRY}: spain`),
	).toBeVisible();

	// The next base is added by its name, without choosing for the user
	const add = page.getByRole('button', { name: `Add ${TENANT} to the path` });
	await expect(add).toContainText(TENANT);
	await add.click();
	await expect(page.getByRole('option', { name: 'Empty value' })).toBeVisible();
	await page.getByRole('option', { name: 'globex', exact: true }).click();
	await expect(page).toHaveURL('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('color', { exact: true })).toBeVisible();
});

test('marks a value its restrictions no longer allow, and opens nothing', async ({
	page,
}) => {
	const token = await getAdminToken();
	await save(
		token,
		{ Environment: 'NAVPROD', [COUNTRY]: 'spain', [TENANT]: 'acme' },
		[{ name: 'size', type: 'string', value: 'large' }],
	);
	await loginAsAdmin(page);
	await page.goto('/configuration/NAVPROD/spain/acme');
	await expect(page.getByText('size', { exact: true })).toBeVisible();

	await changeValue(page, 'Environment', 'NAVSTAGE');
	// Shown under the path, and said to screen readers
	await expect(
		page
			.locator('.tower-navigator__problems')
			.getByText(
				`${TENANT}: acme is only available with Environment: NAVPROD.`,
			),
	).toBeVisible();
	// Nothing of the configuration before is shown for the new path
	await expect(page).toHaveURL('/configuration/NAVPROD/spain/acme');
	await expect(page.getByText('size', { exact: true })).toHaveCount(0);
	await expect(page.getByText('This path cannot be opened')).toBeVisible();
	const path = page.getByRole('region', { name: 'Configuration path' });
	await expect(path.getByText('NAVSTAGE', { exact: true })).toBeVisible();
	await expect(path.getByText('spain', { exact: true })).toBeVisible();

	// Correcting the value opens the path
	await page.getByRole('button', { name: `Change ${TENANT} value` }).click();
	await expect(page.getByRole('option', { name: 'acme' })).toHaveAttribute(
		'aria-selected',
		'true',
	);
	await page.getByRole('option', { name: 'globex', exact: true }).click();
	await expect(page).toHaveURL('/configuration/NAVSTAGE/spain/globex');

	// Back to the path that was open
	await changeValue(page, 'Environment', 'NAVPROD');
	await changeValue(page, TENANT, 'acme');
	await changeValue(page, 'Environment', 'NAVSTAGE');
	await page.getByRole('button', { name: /^Back to NAVPROD/ }).click();
	await expect(page.getByText('size', { exact: true })).toBeVisible();
});

test('leaves out a base its template does not use, and brings it back', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('color', { exact: true })).toBeVisible();

	await changeValue(page, 'Environment', 'NAVTPL');
	await expect(page).toHaveURL('/configuration/NAVTPL/globex');
	const path = page.getByRole('region', { name: 'Configuration path' });
	await expect(path.getByText(COUNTRY)).toHaveCount(0);
	await expect(
		page.getByRole('heading', { name: 'Configuration', exact: true }),
	).toBeVisible();

	await changeValue(page, 'Environment', 'NAVPROD');
	await expect(page).toHaveURL('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('color', { exact: true })).toBeVisible();
});

test('is used with the keyboard', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('color', { exact: true })).toBeVisible();

	const change = page.getByRole('button', { name: `Change ${TENANT} value` });
	await change.focus();
	await page.keyboard.press('Enter');
	// The value chosen has the focus
	const values = page.getByRole('listbox', { name: `Values of ${TENANT}` });
	await expect(values.getByRole('option', { name: 'globex' })).toBeFocused();
	await page.keyboard.press('Home');
	await expect(
		values.getByRole('option', { name: 'Empty value' }),
	).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await expect(values.getByRole('option', { name: 'acme' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL('/configuration/NAVPROD/spain/acme');
});

test('filters a long list of values', async ({ page }) => {
	const token = await getAdminToken();
	for (let i = 0; i < 10; i++) {
		await model(token, 'Environment', `NAVMANY${i}`);
	}
	await loginAsAdmin(page);
	await page.goto('/configuration/NAVPROD/spain/globex');
	await page.getByRole('button', { name: 'Change Environment value' }).click();
	const filter = page.getByLabel('Filter Environment values');
	await expect(filter).toBeFocused();
	await filter.fill('navstage');
	const values = page.getByRole('listbox', { name: 'Values of Environment' });
	await expect(values.getByRole('option')).toHaveCount(1);
	await page.keyboard.press('ArrowDown');
	await expect(values.getByRole('option', { name: 'NAVSTAGE' })).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL('/configuration/NAVSTAGE/spain/globex');
});

// Last: it saves a new version
test('finds a saved path by its values, and opens it', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/configuration');
	await page.getByRole('button', { name: 'Find path' }).click();

	const finder = page.getByRole('dialog', { name: 'Find path' });
	const field = finder.getByRole('combobox', { name: 'Values or base names' });
	await expect(field).toBeFocused();
	await field.fill('navprod glob');
	const results = finder.getByRole('listbox');
	await expect(results.getByRole('option')).toHaveCount(1);
	await expect(results.getByRole('option')).toContainText('spain');

	await field.fill('nothing-is-called-this');
	await expect(finder).toContainText('No saved path matches');

	// One base only (its name without spaces), then the keyboard
	await field.fill(`environment:navprod qatenant:globex`);
	await expect(results.getByRole('option')).toHaveCount(1);
	await field.press('Enter');
	await expect(finder).toHaveCount(0);
	await expect(page).toHaveURL('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('color', { exact: true })).toBeVisible();

	// The shortcut opens it anywhere, empty
	await page.goto('/deliveries');
	await page.locator('body').click();
	await page.keyboard.press('Control+k');
	await expect(finder).toBeVisible();
	await expect(field).toHaveValue('');
	await page.keyboard.press('Escape');
	await expect(finder).toHaveCount(0);
});

test('browses the hierarchy on a draft, and opens it at once', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('color', { exact: true })).toBeVisible();

	const browser = page.getByRole('dialog', { name: 'Browse hierarchy' });
	const column = (base) =>
		browser.getByRole('listbox', { name: base, exact: true });
	const choose = (base, value) =>
		column(base).getByRole('option', { name: value, exact: true }).click();
	const confirm = (name) => browser.getByRole('button', { name, exact: true });

	// Cancel changes nothing
	await page.getByRole('button', { name: 'Browse hierarchy' }).click();
	await choose('Environment', 'NAVSTAGE');
	await browser.getByRole('button', { name: 'Cancel' }).click();
	await expect(browser).toHaveCount(0);
	await expect(page).toHaveURL('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('color', { exact: true })).toBeVisible();

	// Starts from the path; several changes, then one transition
	await page.getByRole('button', { name: 'Browse hierarchy' }).click();
	await expect(
		column(TENANT).getByRole('option', { selected: true }),
	).toContainText('globex');
	await choose(TENANT, 'acme');
	// The rest is kept; a value its restrictions no longer allow is marked
	await choose('Environment', 'NAVSTAGE');
	await expect(
		column(TENANT).getByRole('option', { selected: true }),
	).toContainText('acme');
	await expect(browser).toContainText('Qa Tenant: acme is only available');
	await expect(confirm('Open configuration')).toBeDisabled();
	await choose(TENANT, 'globex');
	await choose(COUNTRY, 'Empty value');
	await expect(page).toHaveURL('/configuration/NAVPROD/spain/globex');
	await expect(browser).toContainText('NAVSTAGE / Empty value / globex');
	await confirm('Open configuration').click();
	await expect(browser).toHaveCount(0);
	await expect(page).toHaveURL('/configuration/NAVSTAGE/_/globex');

	// Ended at a base: different from Empty value
	await page.getByRole('button', { name: 'Browse hierarchy' }).click();
	await browser
		.getByRole('button', { name: `End the path at ${COUNTRY}` })
		.click();
	await expect(browser).toContainText('NAVSTAGE / Empty value');
	await expect(confirm('Open')).toBeDisabled();
	await browser
		.getByRole('button', { name: 'End the path at Environment' })
		.click();
	// The next base can be added again
	await expect(column(COUNTRY)).toBeVisible();
	await expect(
		column(COUNTRY).getByRole('option', { selected: true }),
	).toHaveCount(0);
	await confirm('Open constants').click();
	await expect(page).toHaveURL('/configuration/NAVSTAGE');
	await expect(
		page.getByRole('heading', { name: 'Constant variables', exact: true }),
	).toBeVisible();

	// The keyboard: across columns, and down a column
	await page.getByRole('button', { name: 'Browse hierarchy' }).click();
	await expect(
		column('Environment').getByRole('option', { name: 'NAVSTAGE' }),
	).toBeFocused();
	await page.keyboard.press('ArrowRight');
	await expect(
		column(COUNTRY).getByRole('option', { name: 'Empty value' }),
	).toBeFocused();
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('Enter');
	await expect(
		column(COUNTRY).getByRole('option', { selected: true }),
	).toContainText('spain');
	await page.keyboard.press('Escape');
	await expect(page).toHaveURL('/configuration/NAVSTAGE');
});

test('pins paths and lists them with the recent ones', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/configuration/NAVSTAGE');
	await expect(
		page.getByRole('heading', { name: 'Constant variables', exact: true }),
	).toBeVisible();
	await page.goto('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('color', { exact: true })).toBeVisible();

	const pin = page.getByRole('button', { name: 'Pin this path' });
	await expect(pin).toHaveAttribute('aria-pressed', 'false');
	await pin.click();
	const unpin = page.getByRole('button', { name: 'Unpin this path' });
	await expect(unpin).toHaveAttribute('aria-pressed', 'true');

	// Find path, before anything is typed
	await page.keyboard.press('Control+k');
	const finder = page.getByRole('dialog', { name: 'Find path' });
	const pinned = finder.getByRole('group', { name: 'Pinned' });
	const recent = finder.getByRole('group', { name: 'Recent' });
	await expect(pinned.getByRole('option')).toHaveCount(1);
	await expect(pinned.getByRole('option')).toContainText('globex');
	// A pinned path is not listed again as recent
	await expect(recent.getByRole('option').first()).toContainText('NAVSTAGE');
	await expect(
		recent
			.getByRole('option')
			.filter({ hasText: /NAVPROD[\s\S]*spain[\s\S]*globex/ }),
	).toHaveCount(0);

	await finder
		.getByRole('radiogroup', { name: 'What to find' })
		.getByText('Constants')
		.click();
	await expect(pinned).toHaveCount(0);
	await recent.getByRole('option').first().click();
	await expect(page).toHaveURL('/configuration/NAVSTAGE');
	await expect(
		page.getByRole('button', { name: 'Pin this path' }),
	).toBeVisible();

	// Unpinned from the path itself
	await page.goto('/configuration/NAVPROD/spain/globex');
	await page.getByRole('button', { name: 'Unpin this path' }).click();
	await expect(
		page.getByRole('button', { name: 'Pin this path' }),
	).toHaveAttribute('aria-pressed', 'false');
	await page.keyboard.press('Control+k');
	await expect(recent.getByRole('option').first()).toContainText('globex');
	await expect(pinned).toHaveCount(0);
});

test('keeps the path in Archive after a configuration is added', async ({
	page,
}) => {
	const token = await getAdminToken();
	await save(token, { Environment: 'NAVPROD', [TENANT]: 'globex' }, [
		{ name: 'color', type: 'string', value: 'green' },
	]).catch(() => undefined);

	await loginAsAdmin(page);
	await page.goto('/archive');
	const comparison = page.getByRole('region', { name: 'Comparison' });
	await expect(comparison).toContainText('No configurations selected');
	const add = page.getByRole('button', { name: 'Add to comparison' });
	await expect(
		page.getByText('Select a complete configuration path'),
	).toBeVisible();
	await expect(add).toBeDisabled();

	await page.getByRole('button', { name: 'Select Environment' }).click();
	await page
		.getByRole('listbox', { name: 'Values of Environment' })
		.getByRole('option', { name: 'NAVPROD', exact: true })
		.click();
	// A level of constants is not a configuration to compare
	await expect(
		page.getByText('Choose a value for every base to add its configuration'),
	).toBeVisible();
	for (const [base, value] of [
		[COUNTRY, 'spain'],
		[TENANT, 'globex'],
	]) {
		await page.getByRole('button', { name: `Add ${base} to the path` }).click();
		await page
			.getByRole('listbox', { name: `Values of ${base}` })
			.getByRole('option', { name: value, exact: true })
			.click();
	}
	await expect(page.getByText('Ready to add')).toBeVisible();
	await add.click();
	await expect(comparison.getByText('red', { exact: true })).toBeVisible();
	await expect(page.getByText('1 of 4')).toBeVisible();

	// The path stays: one value changed, the others kept
	const path = page.getByRole('region', { name: 'Configuration path' });
	await expect(path.getByText('globex', { exact: true })).toBeVisible();
	await changeValue(page, 'Environment', 'NAVSTAGE');
	await expect(page.getByText('No saved versions')).toBeVisible();
	await expect(add).toBeDisabled();
	await changeValue(page, 'Environment', 'NAVPROD');
	await changeValue(page, COUNTRY, 'Empty value');
	await expect(page.getByText('Ready to add')).toBeVisible();
	await add.click();
	// Each column names its own configuration
	await expect(
		comparison.getByText('NAVPROD / Empty value / globex'),
	).toBeVisible();
	await expect(comparison.getByText('NAVPROD / spain / globex')).toBeVisible();
	await expect(comparison.getByText('red', { exact: true })).toBeVisible();
	await expect(page.getByText('2 of 4')).toBeVisible();

	// Find path selects a configuration here; it adds nothing
	await page.keyboard.press('Control+k');
	const finder = page.getByRole('dialog', { name: 'Find path' });
	await expect(finder.getByText('Configurations only')).toBeVisible();
	await expect(finder.getByRole('radiogroup')).toHaveCount(0);
	await finder
		.getByRole('combobox', { name: 'Values or base names' })
		.fill('navprod spain globex');
	await finder.getByRole('option').first().click();
	await expect(finder).toHaveCount(0);
	await expect(page).toHaveURL('/archive');
	await expect(path.getByText('spain', { exact: true })).toBeVisible();
	await expect(page.getByText('2 of 4')).toBeVisible();
});

test('asks about unsaved changes only when another path is opened', async ({
	page,
}) => {
	const token = await getAdminToken();
	await loginAsAdmin(page);
	await page.goto('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('color', { exact: true })).toBeVisible();

	await page.getByRole('button', { name: 'Add variable' }).click();
	await page.getByLabel('New variable name').fill('size');
	await page.getByLabel('New variable value').fill('small');
	await page.getByRole('button', { name: 'Add', exact: true }).click();

	// Opening a value list asks nothing
	await page.getByRole('button', { name: 'Change Environment value' }).click();
	await page.keyboard.press('Escape');
	const dialog = page.getByRole('dialog');
	await expect(dialog).toHaveCount(0);

	await changeValue(page, 'Environment', 'NAVSTAGE');
	await expect(dialog).toContainText(
		'The changes to NAVPROD / spain / globex have not been saved',
	);
	await expect(dialog).toContainText('NAVSTAGE / spain / globex');
	await dialog.getByRole('button', { name: 'Keep editing' }).click();
	await expect(page).toHaveURL('/configuration/NAVPROD/spain/globex');
	await expect(page.getByLabel('Value of size')).toHaveValue('small');
	const path = page.getByRole('region', { name: 'Configuration path' });
	await expect(path.getByText('NAVPROD', { exact: true })).toBeVisible();

	// Saved first, then opened
	await changeValue(page, 'Environment', 'NAVSTAGE');
	await dialog.getByRole('button', { name: 'Save changes' }).click();
	await expect(page).toHaveURL('/configuration/NAVSTAGE/spain/globex');
	const saved = await api(
		'GET',
		`/configurations?filter=${encodeURIComponent(
			JSON.stringify({
				where: {
					Environment: 'NAVPROD',
					[COUNTRY]: 'spain',
					[TENANT]: 'globex',
				},
				order: 'version DESC',
				limit: 1,
			}),
		)}`,
		null,
		token,
	);
	expect(saved[0].version).toBe(2);
	expect(saved[0].variables.map((el) => el.name)).toContain('size');

	// Discarded, then opened
	await page.getByRole('button', { name: 'Add first variable' }).click();
	await page.getByLabel('New variable name').fill('gone');
	await page.getByLabel('New variable value').fill('x');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await changeValue(page, 'Environment', 'NAVPROD');
	await dialog.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page).toHaveURL('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('gone', { exact: true })).toHaveCount(0);
});

const addVariable = async (page, name, value) => {
	await page.getByRole('button', { name: 'Add variable' }).click();
	await page.getByLabel('New variable name').fill(name);
	await page.getByLabel('New variable value').fill(value);
	await page.getByRole('button', { name: 'Add', exact: true }).click();
};

test('asks about unsaved changes however another path is opened', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('color', { exact: true })).toBeVisible();
	await addVariable(page, 'temp', 'kept');
	const unsaved = page.getByText('have not been saved');
	const kept = async () => {
		await page.getByRole('button', { name: 'Keep editing' }).click();
		await expect(unsaved).toHaveCount(0);
		await expect(page).toHaveURL('/configuration/NAVPROD/spain/globex');
		await expect(page.getByLabel('Value of temp')).toHaveValue('kept');
	};

	// Find path: a search result, then a recent path
	await page.keyboard.press('Control+k');
	const finder = page.getByRole('dialog', { name: 'Find path' });
	const field = finder.getByRole('combobox', { name: 'Values or base names' });
	await field.fill('environment:navprod qatenant:globex');
	await finder
		.getByRole('option')
		.filter({ hasText: 'Empty value' })
		.first()
		.click();
	await expect(unsaved).toBeVisible();
	await kept();

	await page.keyboard.press('Control+k');
	await finder
		.getByRole('group', { name: 'Recent' })
		.getByRole('option')
		.filter({ hasText: 'Empty value' })
		.first()
		.click();
	await expect(unsaved).toBeVisible();
	await kept();

	// Browse hierarchy: nothing is asked until the selection is applied
	await page.getByRole('button', { name: 'Browse hierarchy' }).click();
	const browser = page.getByRole('dialog', { name: 'Browse hierarchy' });
	await browser
		.getByRole('listbox', { name: 'Environment', exact: true })
		.getByRole('option', { name: 'NAVSTAGE', exact: true })
		.click();
	await expect(unsaved).toHaveCount(0);
	await browser.getByRole('button', { name: 'Open configuration' }).click();
	await expect(unsaved).toBeVisible();
	await kept();

	await changeValue(page, 'Environment', 'NAVSTAGE');
	await page.getByRole('button', { name: 'Discard changes' }).click();
	await expect(page).toHaveURL('/configuration/NAVSTAGE/spain/globex');
});

test('stays on the path when saving before leaving fails', async ({ page }) => {
	const token = await getAdminToken();
	const where = {
		Environment: 'NAVPROD',
		[COUNTRY]: 'spain',
		[TENANT]: 'globex',
	};
	const latest = async () =>
		(
			await api(
				'GET',
				`/configurations?filter=${encodeURIComponent(
					JSON.stringify({ where, order: 'version DESC', limit: 1 }),
				)}`,
				null,
				token,
			)
		)[0];

	await loginAsAdmin(page);
	await page.goto('/configuration/NAVPROD/spain/globex');
	await expect(page.getByText('color', { exact: true })).toBeVisible();
	await addVariable(page, 'late', 'mine');

	// Someone else saves meanwhile
	const before = await latest();
	await save(token, where, before.variables, before.version);

	await changeValue(page, 'Environment', 'NAVSTAGE');
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Save changes' })
		.click();
	await expect(page.getByTestId('conflict-notice')).toBeVisible();
	await expect(page).toHaveURL('/configuration/NAVPROD/spain/globex');
	await expect(page.getByLabel('Value of late')).toHaveValue('mine');
	const path = page.getByRole('region', { name: 'Configuration path' });
	await expect(path.getByText('NAVPROD', { exact: true })).toBeVisible();
	expect((await latest()).version).toBe(before.version + 1);
});

test('never shows a slow answer for a path left before it came', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto('/configuration');

	// The configuration of the first path answers late
	let release;
	const released = new Promise((resolve) => (release = resolve));
	await page.route(
		(url) =>
			url.pathname.endsWith('/configurations') &&
			decodeURIComponent(url.search).includes('"NAVPROD"') &&
			decodeURIComponent(url.search).includes('"spain"'),
		async (route) => {
			await released;
			await route.continue();
		},
	);

	await page.goto('/configuration/NAVPROD/spain/globex');
	await changeValue(page, 'Environment', 'NAVSTAGE');
	await expect(page).toHaveURL('/configuration/NAVSTAGE/spain/globex');
	await expect(page.getByText('Not saved yet')).toBeVisible();
	release();
	await page.waitForTimeout(1000);
	await expect(page.getByText('color', { exact: true })).toHaveCount(0);
	await expect(page.getByText('Not saved yet')).toBeVisible();

	// Find path: only the last search is listed
	let releaseSearch;
	const searchReleased = new Promise((resolve) => (releaseSearch = resolve));
	await page.route(
		(url) =>
			url.pathname.endsWith('/configurations/paths') &&
			url.searchParams.get('q') === 'navtpl',
		async (route) => {
			await searchReleased;
			await route.continue();
		},
	);
	await page.keyboard.press('Control+k');
	const finder = page.getByRole('dialog', { name: 'Find path' });
	const field = finder.getByRole('combobox', { name: 'Values or base names' });
	await field.fill('navtpl');
	await page.waitForTimeout(400);
	await field.fill('navprod spain');
	await expect(finder.getByRole('option').first()).toContainText('spain');
	releaseSearch();
	await page.waitForTimeout(500);
	await expect(
		finder.getByRole('listbox', { name: 'Paths matching navprod spain' }),
	).toBeVisible();
	await expect(
		finder.getByRole('option').filter({ hasText: 'NAVTPL' }),
	).toHaveCount(0);
});

test('gives the focus back when a dialog closes', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/configuration/NAVSTAGE');
	const find = page.getByRole('button', { name: 'Find path' });
	await find.click();
	await page.keyboard.press('Escape');
	await expect(find).toBeFocused();

	const browse = page.getByRole('button', { name: 'Browse hierarchy' });
	await browse.click();
	await page.keyboard.press('Escape');
	await expect(browse).toBeFocused();

	const change = page.getByRole('button', { name: 'Change Environment value' });
	await change.click();
	await page.keyboard.press('Escape');
	await expect(change).toBeFocused();
});
