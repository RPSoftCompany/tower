import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

// Find variable: criteria, results as a tree and as a table, and opening a
// result at the variable (DESIGN.md, Find variable)

// Each test its own values and names: configurations stay after their
// values are deleted
const setUp = async (prefix) => {
	const token = await getAdminToken();
	const models = [];
	const v = prefix.toLowerCase();
	for (const [index, name] of [`${prefix}A`, `${prefix}B`].entries()) {
		models.push(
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
			),
		);
		await api(
			'POST',
			'/configurations',
			{
				Environment: name,
				basedOnVersion: 0,
				variables: [
					{ name: `${v}.host`, type: 'string', value: `${v}-host-${index}` },
					{ name: `${v}.port`, type: 'number', value: 8080 + index },
					{ name: `${v}.flags`, type: 'list', value: [`${v}x`, 'y'] },
					{ name: 'other', type: 'string', value: `${v}-value` },
				],
			},
			token,
		);
	}
	return () =>
		Promise.all(
			models.map((model) =>
				api('DELETE', `/configurationModels/${model._id}`, null, token).catch(
					() => undefined,
				),
			),
		);
};

const summary = (page) => page.locator('.tower-find__summary');

const search = async (page, text) => {
	const field = page.getByLabel('Variable name');
	await field.fill(text);
	await field.press('Enter');
};

test('shows the criteria with visible labels, and the first state', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto('/findVariable');
	await expect(
		page.getByRole('heading', { name: 'Find variable' }),
	).toBeVisible();
	await expect(
		page.getByText('Find variables across your configuration hierarchy.'),
	).toBeVisible();
	await expect(page.getByLabel('Search in')).toBeVisible();
	await expect(page.getByLabel('Matching mode')).toBeVisible();
	await expect(page.getByLabel('Variable name')).toBeVisible();
	await expect(
		page.getByRole('radio', { name: 'All accessible contexts' }),
	).toBeChecked();
	await expect(
		page.getByText('Find a variable across configurations'),
	).toBeVisible();

	// Nothing to search for: said at the field, nothing sent
	await page.getByRole('button', { name: 'Search', exact: true }).click();
	await expect(page.getByText('Enter what to search for')).toBeVisible();
});

test('finds variables, shown as a tree and as a table', async ({ page }) => {
	const remove = await setUp('QAFT');
	try {
		await loginAsAdmin(page);
		await page.goto('/findVariable');
		await search(page, 'QAFT.');
		await expect(summary(page)).toHaveText(
			'6 matching variables in 2 configurations',
		);

		// The first context is chosen; its variables are listed
		const tree = page.getByRole('tree');
		await expect(tree).toContainText('QAFTA');
		await expect(tree).toContainText('QAFTB');
		const panel = page.getByRole('region', { name: 'Matching variables' });
		await expect(panel).toContainText('QAFTA');
		await expect(panel.getByRole('row')).toHaveCount(4);
		await expect(panel).toContainText('qaftx, y');
		await tree.getByText('QAFTB').click();
		await expect(panel).toContainText('qaft-host-1');

		// The same results as a table, sorted by a column
		await page.getByText('Table', { exact: true }).click();
		const table = page.getByRole('table', { name: 'Matching variables' });
		await expect(table.getByRole('row')).toHaveCount(7);
		const header = table.getByRole('columnheader', { name: 'Variable' });
		await header.getByRole('button').click();
		await expect(header).toHaveAttribute('aria-sort', 'ascending');
		await expect(table.getByRole('row').nth(1)).toContainText('qaft.flags');
		await header.getByRole('button').click();
		await expect(header).toHaveAttribute('aria-sort', 'descending');
		await expect(table.getByRole('row').nth(1)).toContainText('qaft.port');

		// Opening a result shows the variable in its configuration
		await table.getByRole('link', { name: 'Open qaft.port in QAFTB' }).click();
		await expect(page).toHaveURL('/configuration/QAFTB');
		await expect(
			page.locator('.tower-row-highlight[data-variable="qaft.port"]'),
		).toBeVisible();
	} finally {
		await remove();
	}
});

test('searches values, types and regular expressions', async ({ page }) => {
	const remove = await setUp('QAFV');
	try {
		await loginAsAdmin(page);
		await page.goto('/findVariable');

		// Exact values are case-sensitive and whole
		await page.getByLabel('Search in').click();
		await page.getByRole('option', { name: 'Variable values' }).click();
		await page.getByLabel('Matching mode').click();
		await page.getByRole('option', { name: 'Exact match' }).click();
		const value = page.getByLabel('Variable value');
		await value.fill('qafv-host-1');
		await value.press('Enter');
		await expect(summary(page)).toHaveText(
			'1 matching variable in 1 configuration',
		);
		await value.fill('QAFV-HOST-1');
		await value.press('Enter');
		await expect(page.getByText('No matching variables').first()).toBeVisible();

		// A regular expression the server refuses is said at the field
		await page.getByLabel('Matching mode').click();
		await page.getByRole('option', { name: 'Regular expression' }).click();
		await value.fill('(');
		await value.press('Enter');
		await expect(page.getByText('Invalid regular expression')).toBeVisible();
		await value.fill('^qafv-host-[01]$');
		await value.press('Enter');
		await expect(summary(page)).toHaveText(
			'2 matching variables in 2 configurations',
		);

		// Types: chosen from the types, matched exactly
		await page.getByLabel('Search in').click();
		await page.getByRole('option', { name: 'Variable types' }).click();
		await expect(page.getByLabel('Matching mode')).toBeDisabled();
		await page.getByLabel('Variable type').click();
		await page.getByRole('option', { name: 'List', exact: true }).click();
		await page.getByRole('button', { name: 'Search', exact: true }).click();
		await expect(summary(page)).toContainText('matching variable');
		await expect(
			page.getByRole('region', { name: 'Matching variables' }),
		).toContainText('List');
	} finally {
		await remove();
	}
});

test('searches within a path', async ({ page }) => {
	const remove = await setUp('QAFS');
	try {
		await loginAsAdmin(page);
		await page.goto('/findVariable');
		await page.getByText('Specific configuration hierarchy').click();

		// A scope needs a value
		await search(page, 'qafs.');
		await expect(
			page.getByText('Choose a value of the path to search within.'),
		).toBeVisible();

		await page.getByRole('button', { name: 'Select Environment' }).click();
		await page
			.getByRole('listbox', { name: 'Values of Environment' })
			.getByRole('option', { name: 'QAFSB', exact: true })
			.click();
		// Choosing the scope opens nothing
		await expect(page).toHaveURL('/findVariable');
		await page.getByRole('button', { name: 'Search', exact: true }).click();
		await expect(summary(page)).toHaveText(
			'3 matching variables in 1 configuration',
		);
		await expect(page.getByRole('tree')).not.toContainText('QAFSA');
	} finally {
		await remove();
	}
});

test('an interrupted search shows a recoverable error state', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto('/findVariable');
	await page.route('**/configurations/findVariable**', (route) =>
		route.abort(),
	);
	await search(page, 'network-failure');
	await expect(
		page.getByText('The search could not be completed'),
	).toBeVisible();
	await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test('leaving Find variable cancels its request', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/findVariable');
	let slowStarted;
	const slowRequestStarted = new Promise((resolve) => (slowStarted = resolve));
	const failed = page.waitForEvent('requestfailed', (request) =>
		new URL(request.url()).pathname.endsWith('/configurations/findVariable'),
	);
	await page.route('**/configurations/findVariable**', async (route) => {
		slowStarted();
		await new Promise((resolve) => setTimeout(resolve, 2_000));
		await route
			.fulfill({ json: { variables: [], constantVariables: [] } })
			.catch(() => {});
	});
	await search(page, 'left-page');
	await slowRequestStarted;
	await page.getByRole('link', { name: 'Time Archive' }).click();
	await expect(
		page.getByRole('heading', { name: 'Time Archive' }),
	).toBeVisible();
	await failed;
});
