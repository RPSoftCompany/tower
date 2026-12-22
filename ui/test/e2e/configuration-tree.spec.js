import { expect, test } from '@playwright/test';
import { api, getAdminToken, login, loginAsAdmin } from './helpers.js';
import { serveVariables, variablesOf } from './treeData.js';

const environment = `QATREE${process.pid}`;
const other = `${environment}B`;
const path = `/configuration/${environment}`;
const secret = 'fictional-tree-saved-841';

const variables = [
	{ name: 'application', type: 'string', value: 'shop' },
	{ name: 'application/name', type: 'string', value: 'Shop front' },
	{ name: 'application/port', type: 'number', value: 8080 },
	{ name: 'database/primary/host', type: 'string', value: 'db-one' },
	{ name: 'database/primary/password', type: 'password', value: secret },
	{ name: 'database/secondary/host', type: 'string', value: 'db-two' },
	{ name: 'database//odd', type: 'string', value: 'consecutive' },
	{ name: 'only/child', type: 'string', value: 'alone' },
	{ name: ' Spaced / Name', type: 'string', value: 'kept as it is' },
	{ name: 'plain', type: 'string', value: 'root' },
];

const save = async (Environment, list, token) =>
	api(
		'POST',
		'/configurations',
		{ Environment, basedOnVersion: 0, variables: list },
		token,
	);

test.beforeAll(async () => {
	const token = await getAdminToken();
	for (const name of [environment, other]) {
		await api(
			'POST',
			'/configurationModels',
			{
				base: 'Environment',
				name,
				rules: [
					{
						targetType: 'name',
						targetValue: 'host$',
						targetRegEx: true,
						conditionType: 'value',
						conditionValue: '^db-',
						conditionRegEx: true,
						error: 'Must begin with db-',
					},
				],
				restrictions: [],
				options: { hasRestrictions: false, forceComment: false },
			},
			token,
		);
	}
	await save(environment, variables, token);
	await save(
		other,
		[
			{ name: 'a.b', type: 'string', value: '1' },
			{ name: 'a.c', type: 'string', value: '2' },
		],
		token,
	);
});

const grid = (page) => page.getByRole('treegrid', { name: 'Variables' });
const row = (page, name) => page.locator(`[data-variable="${name}"]`);
const group = (page, name) =>
	grid(page).getByRole('row', {
		name: new RegExp(`^${name}, \\d+ variables?$`),
	});
const value = (page, name) =>
	page.getByLabel(`Value of ${name}`, { exact: true });
const filter = (page) => page.getByLabel('Filter variables', { exact: true });
const view = (page, name) =>
	page
		.getByRole('radiogroup', { name: 'View' })
		.getByText(name, { exact: true });
const names = (page) =>
	grid(page)
		.getByRole('row')
		.evaluateAll((rows) => rows.slice(1).map((el) => el.ariaLabel));
const saveBar = (page) => page.getByRole('button', { name: 'Save changes' });

const openTree = async (page, url = path) => {
	await page.goto(url);
	await view(page, 'Tree').click();
	await expect(grid(page)).toBeVisible();
};
const expandAll = (page) =>
	page.getByRole('button', { name: 'Expand all groups' }).click();

test('the table is shown first; the tree starts collapsed and is remembered', async ({
	page,
}) => {
	await loginAsAdmin(page);
	let loads = 0;
	await page.goto(path);
	await expect(row(page, 'application/name')).toBeVisible();
	await expect(grid(page)).toHaveCount(0);
	page.on('request', (request) => {
		if (/\/configurations\?/.test(request.url())) loads++;
	});
	await view(page, 'Tree').click();
	await expect
		.poll(() => names(page))
		.toEqual([
			' Spaced , 1 variable',
			'application',
			'application, 2 variables',
			'database, 4 variables',
			'only, 1 variable',
			'plain',
		]);
	await expect(saveBar(page)).toHaveCount(0);
	expect(loads).toBe(0);
	await page.reload();
	await expect(grid(page)).toBeVisible();
	await view(page, 'Table').click();
	await expect(row(page, 'application/name')).toBeVisible();
	await page.reload();
	await expect(row(page, 'application/name')).toBeVisible();
	await expect(grid(page)).toHaveCount(0);
});

test('groups by exact names, with a variable and a group of one path', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await openTree(page);
	await group(page, 'application')
		.getByRole('button', { name: /^Expand/ })
		.click();
	await expect(group(page, 'application')).toHaveAttribute(
		'aria-expanded',
		'true',
	);
	await expect(row(page, 'application/port')).toBeVisible();
	await expect(row(page, 'application')).toHaveAttribute('aria-level', '1');
	await expect(row(page, 'application/port')).toHaveAttribute(
		'aria-level',
		'2',
	);
	await expect(row(page, 'application/port')).toHaveAttribute(
		'aria-setsize',
		'2',
	);
	await expandAll(page);
	await expect(group(page, 'database/')).toContainText('(empty)');
	await expect(row(page, ' Spaced / Name')).toBeVisible();
	await page.getByRole('button', { name: 'Collapse all groups' }).click();
	await expect(row(page, 'application/port')).toHaveCount(0);
});

test('a custom separator is literal, kept for its configuration and user, and can be reset', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await openTree(page);
	await filter(page).fill('host');
	await expect(row(page, 'database/primary/host')).toBeVisible();
	await page.getByRole('button', { name: /^Group by/ }).click();
	const form = page.getByRole('form', { name: 'Grouping of variables' });
	await expect(form).toContainText('“/”');
	await form.getByLabel('Custom separator').fill('ary/');
	await form.getByRole('button', { name: 'Apply' }).click();
	await expect(group(page, 'database/prim')).toBeVisible();
	await expect(filter(page)).toHaveValue('host');
	await page.reload();
	await expect(group(page, 'database/prim')).toBeVisible();

	// Another configuration detects its own
	await page.goto(`/configuration/${other}`);
	await expect(
		page.getByRole('button', { name: 'Group by: Auto “.”' }),
	).toBeVisible();

	// Another user has neither the view nor the separator
	await page.context().clearCookies();
	await login(page, 'viewer', 'viewer-password');
	await expect(page).toHaveURL('/configuration');
	await page.goto(path);
	await expect(row(page, 'plain')).toBeVisible();
	await expect(grid(page)).toHaveCount(0);
	await view(page, 'Tree').click();
	await expect(
		page.getByRole('button', { name: 'Group by: Auto “/”' }),
	).toBeVisible();

	await page.context().clearCookies();
	await loginAsAdmin(page);
	await page.goto(path);
	await expect(group(page, 'database/prim')).toBeVisible();
	await page.getByRole('button', { name: /^Group by/ }).click();
	await form.getByRole('button', { name: 'Use automatic' }).click();
	await expect(
		page.getByRole('button', { name: 'Group by: Auto “/”' }),
	).toBeVisible();
	await expect(group(page, 'database')).toBeVisible();
	expect(
		await page.evaluate(() => JSON.stringify({ ...localStorage })),
	).not.toContain('fictional-tree');
});

test('a filter shows the branches of its matches and gives the expansion back', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await openTree(page);
	await group(page, 'only')
		.getByRole('button', { name: /^Expand/ })
		.click();
	await expect(row(page, 'only/child')).toBeVisible();
	const before = await names(page);
	// By the whole name, which no label shows
	await filter(page).fill('primary/ho');
	await expect
		.poll(() => names(page))
		.toEqual([
			'database, 1 variable',
			'database/primary, 1 variable',
			'database/primary/host',
		]);
	await view(page, 'Table').click();
	await expect(filter(page)).toHaveValue('primary/ho');
	await expect(row(page, 'database/primary/host')).toBeVisible();
	await expect(row(page, 'plain')).toHaveCount(0);
	await view(page, 'Tree').click();
	// By value, and by type
	await filter(page).fill('db-two');
	await expect(row(page, 'database/secondary/host')).toBeVisible();
	await filter(page).fill('number');
	await expect(row(page, 'application/port')).toBeVisible();
	await filter(page).fill('');
	await expect.poll(() => names(page)).toEqual(before);
});

test('edits, errors and unsaved changes are the same in both views', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await openTree(page);
	await expandAll(page);
	// Two variables with the same label
	await value(page, 'database/primary/host').fill('wrong');
	await expect(row(page, 'database/primary/host')).toContainText(
		'Must begin with db-',
	);
	await expect(value(page, 'database/secondary/host')).toHaveValue('db-two');
	await view(page, 'Table').click();
	await expect(value(page, 'database/primary/host')).toHaveValue('wrong');
	await expect(
		page.getByRole('region', { name: 'Validation errors' }),
	).toBeVisible();
	await value(page, 'application/name').fill('Edited in the table');
	await view(page, 'Tree').click();
	// The expansion was kept
	await expect(value(page, 'application/name')).toHaveValue(
		'Edited in the table',
	);
	// Collapsed with an edit that has not been taken yet
	await value(page, 'application/name').fill('Just typed');
	await group(page, 'application')
		.getByRole('button', { name: /^Collapse/ })
		.click();
	await expect(row(page, 'application/name')).toHaveCount(0);
	await group(page, 'application')
		.getByRole('button', { name: /^Expand/ })
		.click();
	await expect(value(page, 'application/name')).toHaveValue('Just typed');
	// Filtered out with one
	await value(page, 'application/name').fill('Typed again');
	await filter(page).fill('plain');
	await expect(row(page, 'application/name')).toHaveCount(0);
	await filter(page).fill('');
	await expect(value(page, 'application/name')).toHaveValue('Typed again');
	await expect(row(page, 'database/primary/host')).toContainText(
		'Must begin with db-',
	);
	await expect(page.getByText('2 unsaved changes')).toBeVisible();

	// From the error to its variable, in a collapsed group
	await page.getByRole('button', { name: 'Collapse all groups' }).click();
	await page.getByRole('button', { name: 'Go to error' }).click();
	await expect(value(page, 'database/primary/host')).toBeFocused();
});

test('a variable added above moves no draft, reveal or focus to another row', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await openTree(page);
	await expandAll(page);
	const password = 'database/primary/password';
	await value(page, 'database/primary/host').fill('db-draft');
	await row(page, password).getByRole('button', { name: 'Show value' }).click();
	await expect(row(page, password)).toContainText(secret);

	await page.getByRole('button', { name: 'Add variable' }).click();
	const panel = page.getByRole('group', { name: 'New variable' });
	const added = 'database/primary/aaa';
	await panel.getByLabel('New variable name', { exact: true }).fill(added);
	await panel.getByLabel('New variable value', { exact: true }).fill('new');
	await panel.getByRole('button', { name: /Add$/ }).click();

	await expect(value(page, added)).toHaveValue('new');
	await expect(value(page, 'database/primary/host')).toHaveValue('db-draft');
	await expect(value(page, 'database/secondary/host')).toHaveValue('db-two');
	// The row revealed is the only one that shows it
	await expect(row(page, password)).toContainText(secret);
	await expect(grid(page).getByText(secret)).toHaveCount(1);
});

test('removes, undoes and saves; a group stays while its last variable can come back', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await openTree(page, `/configuration/${other}`);
	await page.getByRole('button', { name: /^Group by/ }).click();
	await page.getByLabel('Custom separator').fill('.');
	await page.getByRole('button', { name: 'Apply' }).click();
	await expandAll(page);
	const remove = async (name) => {
		await page
			.getByRole('button', { name: `Remove ${name}`, exact: true })
			.click();
		await page
			.getByRole('dialog')
			.getByRole('button', { name: 'Remove' })
			.click();
	};
	await remove('a.b');
	await remove('a.c');
	await expect(row(page, 'a.c')).toContainText('will be deleted when you save');
	await expect(row(page, 'a.c')).toBeFocused();
	await expect(group(page, 'a')).toBeVisible();
	await row(page, 'a.c')
		.getByRole('button', { name: 'Recreate variable' })
		.click();
	await expect(value(page, 'a.c')).toHaveValue('2');
	await expect(row(page, 'a.c')).toBeFocused();

	// A new variable, whose group goes with it
	await page.getByRole('button', { name: 'Add variable', exact: true }).click();
	const form = page.getByRole('group', { name: 'New variable', exact: true });
	await form.getByLabel('New variable name').fill('new.one');
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(group(page, 'new')).toBeVisible();
	await group(page, 'new')
		.getByRole('button', { name: /^Expand/ })
		.click();
	await remove('new.one');
	await expect(group(page, 'new')).toHaveCount(0);

	await value(page, 'a.c').fill('3');
	const saved = page.waitForRequest(
		(request) =>
			request.method() === 'POST' && request.url().endsWith('/configurations'),
	);
	await saveBar(page).click();
	const sent = (await saved).postDataJSON().variables;
	expect(sent.map(({ name, value: sentValue }) => [name, sentValue])).toEqual([
		['a.c', '3'],
	]);
	// Still expanded after saving
	await expect(row(page, 'a.b')).toHaveCount(0);
	await expect(value(page, 'a.c')).toHaveValue('3');
});

test('passwords stay masked and out of the filter, and nothing reveals them', async ({
	page,
}) => {
	let reveals = 0;
	page.on('request', (request) => {
		if (new URL(request.url()).pathname.endsWith('/reveal')) reveals++;
	});
	await loginAsAdmin(page);
	await openTree(page);
	await expandAll(page);
	const name = 'database/primary/password';
	await expect(row(page, name)).toContainText('••••••••');
	await filter(page).fill(secret);
	await expect(page.getByText('No variables match')).toBeVisible();
	await filter(page).fill('PRIMARY/PASS');
	await expect(row(page, name)).toContainText('••••••••');
	expect(reveals).toBe(0);

	await row(page, name).getByRole('button', { name: 'Show value' }).click();
	await expect(row(page, name)).toContainText(secret);
	await filter(page).fill(secret);
	await expect(page.getByText('No variables match')).toBeVisible();
	await filter(page).fill('');
	await expect(row(page, name)).toContainText('••••••••');
	await expect(grid(page)).not.toContainText(secret);
	expect(reveals).toBe(1);

	// A replacement, shown and drawn again
	const draft = 'fictional-tree-draft-842';
	await row(page, name)
		.getByRole('button', { name: /^Replace/ })
		.click();
	await value(page, name).fill(draft);
	await row(page, name).getByRole('button', { name: 'Show value' }).click();
	await expect(value(page, name)).toHaveAttribute('type', 'text');
	await filter(page).fill(draft);
	await expect(page.getByText('No variables match')).toBeVisible();
	await filter(page).fill('');
	await expect(value(page, name)).toHaveValue(draft);
	await expect(value(page, name)).toHaveAttribute('type', 'password');
	// Nowhere in the markup but in its own field
	const markup = await grid(page).evaluate((el) => {
		const copy = el.cloneNode(true);
		copy
			.querySelectorAll('input[type=password]')
			.forEach((input) => input.removeAttribute('value'));
		return copy.outerHTML;
	});
	expect(markup).not.toContain(draft);
	expect(markup).not.toContain(secret);
});

test('a reveal that answers late is dropped with its row', async ({ page }) => {
	await loginAsAdmin(page);
	await openTree(page);
	await expandAll(page);
	const name = 'database/primary/password';
	for (const status of [200, 500]) {
		let answer;
		const held = new Promise((resolve) => (answer = resolve));
		await page.route('**/reveal', async (route) => {
			await held;
			await route.fulfill({ status, json: { value: secret } }).catch(() => {});
		});
		await row(page, name).getByRole('button', { name: 'Show value' }).click();
		await group(page, 'database')
			.getByRole('button', { name: 'Collapse database', exact: true })
			.click();
		await expect(row(page, name)).toHaveCount(0);
		answer();
		await page.waitForTimeout(300);
		await expect(page.getByText('cannot be shown')).toHaveCount(0);
		await group(page, 'database')
			.getByRole('button', { name: 'Expand database', exact: true })
			.click();
		await expect(row(page, name)).toContainText('••••••••');
		await page.unroute('**/reveal');
	}
});

test('someone who can only view edits nothing, and sees groups of what they see', async ({
	page,
}) => {
	await login(page, 'viewer', 'viewer-password');
	await expect(page).toHaveURL('/configuration');
	// One variable fewer than there are
	await page.route(/\/configurations\?filter=/, async (route) => {
		const response = await route.fetch();
		const json = await response.json();
		for (const version of json) {
			version.variables = version.variables.filter(
				(el) => !el.name.startsWith('only/'),
			);
		}
		await route.fulfill({ json });
	});
	await openTree(page);
	await expandAll(page);
	await expect(row(page, 'application/name')).toContainText('Shop front');
	await expect(row(page, 'application/name').getByRole('textbox')).toHaveCount(
		0,
	);
	await expect(
		page.getByRole('button', { name: 'Remove application/name' }),
	).toHaveCount(0);
	expect((await names(page)).join()).not.toContain('only');
});

test('the keyboard moves between rows, in and out of values', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await openTree(page);
	const focused = () =>
		page.evaluate(() => document.activeElement.getAttribute('aria-label'));
	await grid(page).focus();
	await page.keyboard.press('Home');
	await expect.poll(focused).toBe(' Spaced , 1 variable');
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('ArrowDown');
	await expect.poll(focused).toBe('application, 2 variables');
	await page.keyboard.press('ArrowRight');
	await expect(group(page, 'application')).toHaveAttribute(
		'aria-expanded',
		'true',
	);
	await page.keyboard.press('ArrowRight');
	await expect.poll(focused).toBe('application/name');
	await page.keyboard.press('Enter');
	await expect(value(page, 'application/name')).toBeFocused();
	// The keys of the field stay its own
	await page.keyboard.press('Home');
	await page.keyboard.type('The ');
	await page.keyboard.press('ArrowDown');
	await expect(value(page, 'application/name')).toHaveValue('The Shop front');
	await page.keyboard.press('Escape');
	await expect.poll(focused).toBe('application/name');
	await page.keyboard.press('ArrowLeft');
	await expect.poll(focused).toBe('application, 2 variables');
	await page.keyboard.press('ArrowLeft');
	await expect(row(page, 'application/name')).toHaveCount(0);
	await page.keyboard.press('End');
	await expect.poll(focused).toBe('plain');
	// Only one row is reached with Tab
	await expect(
		grid(page).locator('.tower-treegrid__row[tabindex="0"]'),
	).toHaveCount(1);
});

test('every row of the tree has a place, a level and cells of its columns', async ({
	page,
}) => {
	// Tall enough to draw them all
	await page.setViewportSize({ width: 1280, height: 1600 });
	await loginAsAdmin(page);
	await openTree(page);
	await expandAll(page);
	const problems = await grid(page).evaluate((el) => {
		const result = [];
		const owner = (node, roles) => {
			for (let up = node.parentElement; up; up = up.parentElement) {
				const role = up.getAttribute('role');
				if (role) return roles.includes(role);
			}
			return false;
		};
		el.querySelectorAll('[role=row]').forEach((node, index) => {
			if (!owner(node, ['treegrid', 'rowgroup'])) result.push('row owner');
			if (+node.ariaRowIndex !== index + 1) result.push('row index');
			let columns = 0;
			node
				.querySelectorAll('[role$=header], [role=gridcell]')
				.forEach((cell) => {
					if (!owner(cell, ['row'])) result.push('cell owner');
					columns += +(cell.ariaColSpan ?? 1);
				});
			if (columns !== +el.ariaColCount) result.push(`columns ${columns}`);
			if (index > 0 && !(+node.ariaLevel > 0 && +node.ariaPosInSet > 0))
				result.push('level');
		});
		if (+el.ariaRowCount !== el.querySelectorAll('[role=row]').length)
			result.push('row count');
		el.querySelectorAll('button, input, textarea').forEach((control) => {
			const named =
				control.ariaLabel ||
				control.textContent.trim() ||
				control.labels?.length;
			if (!named) result.push(`no name: ${control.outerHTML}`);
		});
		return result;
	});
	expect(problems).toEqual([]);
});

test.describe('with thousands of variables', () => {
	const last = 'area-00024/service-9/key-01999';
	const first = 'area-00000/service-0/key-00000';

	test.beforeEach(async ({ page }) => {
		await loginAsAdmin(page);
		await serveVariables(page, variablesOf(2000, 'small'), [
			{
				targetType: 'name',
				targetValue: first,
				conditionType: 'value',
				conditionValue: '^value',
				conditionRegEx: true,
				error: 'Must begin with value, as every one does here',
			},
		]);
		await openTree(page, '/configuration/PROD');
		await expandAll(page);
	});

	const scrollTo = (page, top) =>
		page.locator('.tower-treegrid__scroller').evaluate((el, to) => {
			el.scrollTop = to < 0 ? el.scrollHeight : to;
		}, top);

	test('an edit and its error come back with their row', async ({ page }) => {
		const before = await row(page, first).boundingBox();
		await value(page, first).fill('invalid');
		await expect(row(page, first)).toContainText('Must begin with value');
		expect((await row(page, first).boundingBox()).height).toBeGreaterThan(
			before.height,
		);
		// Typed and scrolled away before the field gives it out
		await value(page, first).fill('invalid still');
		await scrollTo(page, -1);
		await expect(row(page, last)).toBeVisible();
		await expect(row(page, first)).toHaveCount(0);
		await expect(grid(page)).toBeFocused();
		expect(await grid(page).locator('.tower-row').count()).toBeLessThan(40);
		// Back to it by its identity, from wherever the rows are
		await page.keyboard.press('Enter');
		await expect(value(page, first)).toBeFocused();
		await expect(value(page, first)).toHaveValue('invalid still');
		await expect(row(page, first)).toContainText('Must begin with value');
		await expect(page.getByText('1 unsaved change')).toBeVisible();
	});

	test('keys reach rows that are not drawn', async ({ page }) => {
		await grid(page).focus();
		await page.keyboard.press('End');
		await expect(row(page, last)).toBeFocused();
		await expect(row(page, last)).toBeInViewport();
		await page.keyboard.press('PageUp');
		await page.keyboard.press('ArrowUp');
		await expect(
			grid(page).locator('.tower-treegrid__row:focus'),
		).toBeInViewport();
		await page.keyboard.press('Home');
		await expect(
			grid(page).locator('.tower-treegrid__row:focus'),
		).toHaveAttribute('aria-rowindex', '2');
	});

	test('a row stays in place when those above change height', async ({
		page,
	}) => {
		await scrollTo(page, 30000);
		await page.waitForTimeout(300);
		const middle = await grid(page).evaluate((el) => {
			const { top } = el
				.querySelector('.tower-treegrid__scroller')
				.getBoundingClientRect();
			return [...el.querySelectorAll('[data-variable]')].find(
				(node) => node.getBoundingClientRect().top > top + 100,
			).dataset.variable;
		});
		const { y } = await row(page, middle).boundingBox();
		// A narrower window makes the rows wrap; the first one shown stays shown
		await page.setViewportSize({ width: 1000, height: 720 });
		await expect(row(page, middle)).toBeInViewport();
		await page.setViewportSize({ width: 1280, height: 720 });
		await expect(row(page, middle)).toBeInViewport();
		expect(
			Math.abs((await row(page, middle).boundingBox()).y - y),
		).toBeLessThan(80);
	});

	test('text being composed keeps its field through a scroll and a filter', async ({
		page,
	}) => {
		const cdp = await page.context().newCDPSession(page);
		const field = value(page, first);
		await field.fill('');
		await field.focus();
		const compose = (text) =>
			cdp.send('Input.imeSetComposition', {
				text,
				selectionStart: text.length,
				selectionEnd: text.length,
			});
		await compose('に');
		await scrollTo(page, -1);
		await expect(row(page, last)).toBeVisible();
		// Far from view, and still the one being typed in
		await expect(field).toBeFocused();
		await compose('にほ');
		await compose('にほん');
		await expect(field).toHaveValue('にほん');
		await expect(page.getByText('unsaved change')).toHaveCount(1);
		// The browser brings a field typed in back into view: away again
		await scrollTo(page, -1);
		await expect(row(page, last)).toBeVisible();
		await expect(field).toBeFocused();
		await cdp.send('Input.insertText', { text: '日本' });
		await scrollTo(page, -1);
		await expect(row(page, first)).toHaveCount(0);
		await expect(grid(page)).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(field).toHaveValue('日本');

		// Rows that would go wait for the composition
		await field.focus();
		await page.keyboard.press('End');
		await compose('ご');
		await page.evaluate(() => {
			const input = document.querySelector('.tower-search-toolbar input');
			const set = Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				'value',
			).set;
			set.call(input, 'area-00024');
			input.dispatchEvent(new Event('input', { bubbles: true }));
		});
		await page.waitForTimeout(600);
		await expect(field).toBeFocused();
		await expect(field).toHaveValue('日本ご');
		await cdp.send('Input.insertText', { text: '語' });
		await expect(row(page, first)).toHaveCount(0);
		await filter(page).fill('');
		await expect(field).toHaveValue('日本語');
	});

	test('the table waits for text being composed in the tree', async ({
		page,
	}) => {
		const cdp = await page.context().newCDPSession(page);
		const field = value(page, first);
		await field.fill('');
		await field.focus();
		await cdp.send('Input.imeSetComposition', {
			text: 'ひ',
			selectionStart: 1,
			selectionEnd: 1,
		});
		// Chosen without the pointer, which would end the composition
		await page
			.locator('.tower-segmented input[value=table]')
			.evaluate((input) => input.click());
		await page.waitForTimeout(300);
		await expect(field).toBeFocused();
		await cdp.send('Input.insertText', { text: '日' });
		await expect(grid(page)).toHaveCount(0);
		await expect(value(page, first)).toHaveValue('日');
	});
});

test('a variable named by a link is shown in its groups', async ({ page }) => {
	await loginAsAdmin(page);
	await openTree(page);
	await page.goto(
		`${path}?variable=${encodeURIComponent('database/primary/host')}`,
	);
	await expect(row(page, 'database/primary/host')).toBeInViewport();
	await expect(row(page, 'database/primary/host')).toHaveClass(
		/tower-row-highlight/,
	);
});

test('on a phone the tree has a viewport of its own and whole names', async ({
	page,
}) => {
	await page.setViewportSize({ width: 375, height: 812 });
	await loginAsAdmin(page);
	await serveVariables(page, variablesOf(2000, 'deep'));
	await openTree(page, '/configuration/PROD');
	await expandAll(page);
	const deep = row(page, 'root/l0-0/l1-0/l2-0/l3-0/l4-0/a/b/c/key-00000');
	await expect(deep.locator('.tower-treegrid__path')).toBeVisible();
	const box = await deep.getByRole('textbox').boundingBox();
	expect(box.width).toBeGreaterThan(200);
	expect(await grid(page).locator('.tower-row').count()).toBeLessThan(30);
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(375);
});
