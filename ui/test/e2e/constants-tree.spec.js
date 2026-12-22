import { expect, test } from '@playwright/test';
import { api, getAdminToken, login, loginAsAdmin } from './helpers.js';
import {
	addLowerBase,
	baseName,
	serveConstants,
	variablesOf,
} from './treeData.js';

const environment = `QACONST${process.pid}`;
const other = `${environment}B`;
const scope = baseName('ConstantTreeScope');
const path = `/configuration/${environment}`;
const secret = 'fictional-constant-saved-851';

const constant = (name, type, value, forced = false, addIfAbsent = false) => ({
	name,
	type,
	value,
	forced,
	addIfAbsent,
});
const constants = [
	constant('application', 'string', 'shop'),
	constant('application/hosts', 'list', ['one', 'two']),
	constant('application/name', 'string', 'Shop front', true),
	constant('application/port', 'number', 8080, false, true),
	constant('database/primary/host', 'string', 'db-one'),
	constant('database/primary/password', 'password', secret, true),
	constant('database/secondary/host', 'string', 'db-two'),
	constant('database//odd', 'boolean', true),
	constant('only/child', 'string', 'alone'),
	constant(' Spaced / Name', 'text', 'kept\nas it is'),
	constant('plain', 'string', 'root'),
];

// Tall enough to draw every row of the few constants
test.use({ viewport: { width: 1280, height: 1600 } });
// As the server answers with them
const withoutSecrets = constants.map(({ value, ...el }) =>
	el.type === 'password' ? el : { ...el, value },
);

let token;
let removeBase;

const saveConstants = (Environment, variables, basedOnVersion = 0) =>
	api(
		'POST',
		'/constantVariables',
		{ Environment, basedOnVersion, variables },
		token,
	);

test.beforeAll(async () => {
	token = await getAdminToken();
	removeBase = await addLowerBase(api, token, scope);
	for (const [base, name] of [
		['Environment', environment],
		['Environment', other],
		[scope, 'main'],
	]) {
		await api(
			'POST',
			'/configurationModels',
			{
				base,
				name,
				rules: [],
				restrictions: [],
				options: { hasRestrictions: false, forceComment: false },
			},
			token,
		);
	}
	await saveConstants(environment, constants);
	await saveConstants(other, [
		constant('a.b', 'string', '1'),
		constant('a.c', 'string', '2'),
	]);
});
test.afterAll(() => removeBase());

const grid = (page) => page.getByRole('treegrid', { name: 'Constant variab' });
const row = (page, name) => page.locator(`[data-variable="${name}"]`);
const group = (page, name) =>
	grid(page).getByRole('row', {
		name: new RegExp(`^${name}, \\d+ variables?$`),
	});
const toggleGroup = (page, name, verb) =>
	group(page, name)
		.getByRole('button', { name: `${verb} ${name}`, exact: true })
		.click();
const value = (page, name) =>
	page.getByLabel(`Value of ${name}`, { exact: true });
const flag = (page, name, label) =>
	page.getByRole('switch', { name: `${label}: ${name}`, exact: true });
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
const separateBy = async (page, separator) => {
	await page.getByRole('button', { name: /^Group by/ }).click();
	await page.getByLabel('Custom separator').fill(separator);
	await page.getByRole('button', { name: 'Apply' }).click();
};
const remove = async (page, name) => {
	await page
		.getByRole('button', { name: `Remove ${name}`, exact: true })
		.click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Remove' })
		.click();
};
const saveAndRead = async (page) => {
	const sent = page.waitForRequest(
		(request) =>
			request.method() === 'POST' &&
			request.url().endsWith('/constantVariables'),
	);
	await saveBar(page).click();
	return (await sent).postDataJSON();
};

test('the table is shown first; the tree is remembered for constants only', async ({
	page,
}) => {
	await loginAsAdmin(page);
	let loads = 0;
	await page.goto(path);
	await expect(row(page, 'application/name')).toBeVisible();
	await expect(grid(page)).toHaveCount(0);
	page.on('request', (request) => {
		if (/\/constantVariables(\/count)?\?/.test(request.url())) loads++;
	});
	await view(page, 'Tree').click();
	await expect
		.poll(() => names(page))
		.toEqual([
			' Spaced , 1 variable',
			'application',
			'application, 3 variables',
			'database, 4 variables',
			'only, 1 variable',
			'plain',
		]);
	// Drawing and expanding rows, lists too, changes nothing
	await expandAll(page);
	await expect(row(page, 'application/hosts')).toContainText('one');
	await expect(saveBar(page)).toHaveCount(0);
	expect(loads).toBe(0);
	await page.reload();
	await expect(grid(page)).toBeVisible();

	// A configuration has a view of its own, either way
	await page.goto(`${path}/main`);
	await expect(view(page, 'Tree')).toBeVisible();
	await expect(
		page.getByRole('radiogroup', { name: 'View' }).getByLabel('Table'),
	).toBeChecked();
	await view(page, 'Tree').click();
	await page.goto(path);
	await expect(grid(page)).toBeVisible();
	await view(page, 'Table').click();
	await expect(row(page, 'application/name')).toBeVisible();
	await page.goto(`${path}/main`);
	await expect(
		page.getByRole('radiogroup', { name: 'View' }).getByLabel('Tree'),
	).toBeChecked();
	await page.goto(path);
	await expect(row(page, 'application/name')).toBeVisible();
	await expect(grid(page)).toHaveCount(0);
});

test('groups by exact names, with a constant and a group of one path', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await openTree(page);
	await toggleGroup(page, 'application', 'Expand');
	await expect(row(page, 'application')).toHaveAttribute('aria-level', '1');
	await expect(row(page, 'application/port')).toHaveAttribute(
		'aria-level',
		'2',
	);
	await expect(row(page, 'application/port')).toHaveAttribute(
		'aria-setsize',
		'3',
	);
	await expandAll(page);
	await expect(group(page, 'database/')).toContainText('(empty)');
	await expect(row(page, ' Spaced / Name')).toBeVisible();
	await page.getByRole('button', { name: 'Collapse all groups' }).click();
	await expect(row(page, 'application/port')).toHaveCount(0);
});

test('a custom separator is literal, kept for its constants and user, and can be reset', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await openTree(page);
	await filter(page).fill('host');
	await expect(row(page, 'database/primary/host')).toBeVisible();
	await page.getByRole('button', { name: /^Group by/ }).click();
	const form = page.getByRole('form', { name: 'Grouping of variables' });
	await expect(form).toContainText('for these constants');
	await page.keyboard.press('Escape');
	await separateBy(page, 'ary/');
	await expect(group(page, 'database/prim')).toBeVisible();
	await expect(filter(page)).toHaveValue('host');
	await page.reload();
	await expect(group(page, 'database/prim')).toBeVisible();

	// Other constants, and the configuration below these, detect their own
	await page.goto(`/configuration/${other}`);
	await expect(
		page.getByRole('button', { name: 'Group by: Auto “.”' }),
	).toBeVisible();
	await page.goto(`${path}/main`);
	await view(page, 'Tree').click();
	await expect(
		page.getByRole('button', { name: /^Group by: (Auto|No groups)/ }),
	).toBeVisible();

	// Another user has neither the view nor the separator
	await page.context().clearCookies();
	await login(page, 'viewer', 'viewer-password');
	await expect(page).toHaveURL('/configuration');
	await serveConstants(page, withoutSecrets);
	await page.goto(path);
	await expect(row(page, 'application/name')).toBeVisible();
	await expect(grid(page)).toHaveCount(0);
	await view(page, 'Tree').click();
	await expect(
		page.getByRole('button', { name: 'Group by: Auto “/”' }),
	).toBeVisible();
	await page.unrouteAll();

	await page.context().clearCookies();
	await loginAsAdmin(page);
	await page.goto(path);
	await expect(group(page, 'database/prim')).toBeVisible();
	await page.getByRole('button', { name: /^Group by/ }).click();
	await form.getByRole('button', { name: 'Use automatic' }).click();
	await expect(group(page, 'database')).toBeVisible();
	const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
	expect(stored).not.toContain('fictional-constant');
	expect(stored).not.toContain(environment);
});

test('a filter shows the branches of its matches and gives the expansion back', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await openTree(page);
	await toggleGroup(page, 'only', 'Expand');
	await expect(row(page, 'only/child')).toBeVisible();
	const before = await names(page);
	await filter(page).fill('primary/ho');
	const matches = [
		'database, 1 variable',
		'database/primary, 1 variable',
		'database/primary/host',
	];
	await expect.poll(() => names(page)).toEqual(matches);
	await view(page, 'Table').click();
	await expect(filter(page)).toHaveValue('primary/ho');
	await expect(row(page, 'database/primary/host')).toBeVisible();
	await expect(row(page, 'plain')).toHaveCount(0);
	await view(page, 'Tree').click();
	await expect.poll(() => names(page)).toEqual(matches);
	// By value, and by type
	await filter(page).fill('db-two');
	await expect(row(page, 'database/secondary/host')).toBeVisible();
	await filter(page).fill('number');
	await expect(row(page, 'application/port')).toBeVisible();
	await filter(page).fill('no such constant');
	await expect(page.getByText('No variables match')).toBeVisible();
	await filter(page).fill('');
	await expect.poll(() => names(page)).toEqual(before);
	await expect(saveBar(page)).toHaveCount(0);
});

test('edits follow the constant through views, groups, filters and separators', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await openTree(page);
	await expandAll(page);
	const host = 'database/primary/host';
	await value(page, host).fill('edited');
	// The other one with this label is not touched
	await expect(value(page, 'database/secondary/host')).toHaveValue('db-two');
	await flag(page, host, 'Forced').click();
	await expect(row(page, host).getByText('Modified')).toHaveCount(1);
	await view(page, 'Table').click();
	await expect(value(page, host)).toHaveValue('edited');
	await expect(flag(page, host, 'Forced')).toBeChecked();
	await expect(flag(page, host, 'Add if missing')).not.toBeChecked();
	await value(page, 'application/name').fill('Edited in the table');
	await view(page, 'Tree').click();
	await expect(value(page, 'application/name')).toHaveValue(
		'Edited in the table',
	);
	// Collapsed, then filtered out, right after typing
	await value(page, 'application/name').fill('Just typed');
	await toggleGroup(page, 'application', 'Collapse');
	await expect(row(page, 'application/name')).toHaveCount(0);
	await toggleGroup(page, 'application', 'Expand');
	await expect(value(page, 'application/name')).toHaveValue('Just typed');
	await value(page, 'application/name').fill('Typed again');
	await filter(page).fill('plain');
	await expect(row(page, 'application/name')).toHaveCount(0);
	await filter(page).fill('');
	await expect(value(page, 'application/name')).toHaveValue('Typed again');
	await separateBy(page, 'ary/');
	await expandAll(page);
	await expect(value(page, host)).toHaveValue('edited');
	await expect(flag(page, host, 'Forced')).toBeChecked();
	await expect(value(page, 'application/name')).toHaveValue('Typed again');
	await page.getByRole('button', { name: /^Group by/ }).click();
	await page.getByRole('button', { name: 'Use automatic' }).click();
	await expect(group(page, 'database')).toBeVisible();
	await expandAll(page);

	// Undone in the tree: nothing is left to save
	for (const name of [host, 'application/name']) {
		await row(page, name).getByRole('button', { name: 'Undo changes' }).click();
	}
	await expect(value(page, host)).toHaveValue('db-one');
	await expect(flag(page, host, 'Forced')).not.toBeChecked();
	await expect(saveBar(page)).toHaveCount(0);
});

test('adds, removes, recreates and saves in the tree', async ({ page }) => {
	await loginAsAdmin(page);
	await openTree(page, `/configuration/${other}`);
	await separateBy(page, '.');
	await expandAll(page);
	await remove(page, 'a.b');
	await remove(page, 'a.c');
	await expect(row(page, 'a.c')).toContainText('will be deleted when you save');
	await expect(row(page, 'a.c')).toBeFocused();
	await expect(group(page, 'a')).toBeVisible();
	await row(page, 'a.c')
		.getByRole('button', { name: 'Recreate variable' })
		.click();
	await expect(value(page, 'a.c')).toHaveValue('2');
	await expect(row(page, 'a.c')).toBeFocused();

	// New ones; the group of one goes with it
	await page.getByRole('button', { name: 'Add variable', exact: true }).click();
	const form = page.getByRole('group', { name: 'New constant variable' });
	for (const name of ['new.one', 'a.d']) {
		await form.getByLabel('New constant variable name').fill(name);
		await form.getByRole('button', { name: 'Add', exact: true }).click();
	}
	await toggleGroup(page, 'new', 'Expand');
	await remove(page, 'new.one');
	await expect(group(page, 'new')).toHaveCount(0);

	await value(page, 'a.c').fill('3');
	await flag(page, 'a.c', 'Add if missing').click();

	// Refused first: the drafts stay
	await page.route(/\/constantVariables$/, (route) =>
		route.fulfill({ status: 500, body: '{}' }),
	);
	await saveBar(page).click();
	await expect(page.getByText('Error saving constant variables')).toBeVisible();
	await expect(value(page, 'a.c')).toHaveValue('3');
	await page.unroute(/\/constantVariables$/);

	const { variables, basedOnVersion } = await saveAndRead(page);
	expect(basedOnVersion).toBe(1);
	expect(
		variables
			.map((el) => [el.name, el.value, el.forced, el.addIfAbsent])
			.sort((a, b) => a[0].localeCompare(b[0])),
	).toEqual([
		['a.c', '3', false, true],
		['a.d', '', true, true],
	]);
	// Still expanded, and nothing left to save
	await expect(page.getByText('Version #2')).toBeVisible();
	await expect(row(page, 'a.b')).toHaveCount(0);
	await expect(value(page, 'a.c')).toHaveValue('3');
	await expect(saveBar(page)).toHaveCount(0);

	// Someone else saved meanwhile: the draft stays, and can be saved over it
	await saveConstants(other, [constant('a.c', 'string', 'theirs')], 2);
	await value(page, 'a.c').fill('mine');
	await saveBar(page).click();
	const keep = page.getByRole('button', { name: /^Save my changes/ });
	await expect(keep).toBeVisible();
	await expect(value(page, 'a.c')).toHaveValue('mine');
	await keep.click();
	await expect(page.getByText('Version #4')).toBeVisible();
	await expect(value(page, 'a.c')).toHaveValue('mine');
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
	await filter(page).fill('');
	await page.getByRole('button', { name: 'Collapse all groups' }).click();
	await expandAll(page);
	await view(page, 'Table').click();
	await view(page, 'Tree').click();
	await expect(row(page, name)).toContainText('••••••••');
	expect(reveals).toBe(0);

	await row(page, name).getByRole('button', { name: 'Show value' }).click();
	await expect(row(page, name)).toContainText(secret);
	await expect(grid(page).getByText(secret)).toHaveCount(1);
	await filter(page).fill(secret);
	await expect(page.getByText('No variables match')).toBeVisible();
	await filter(page).fill('');
	await expect(row(page, name)).toContainText('••••••••');
	await expect(grid(page)).not.toContainText(secret);
	expect(reveals).toBe(1);

	// A replacement, shown and drawn again
	const draft = 'fictional-constant-draft-852';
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

	// A new one
	const added = 'fictional-constant-new-853';
	await page.getByRole('button', { name: 'Add variable', exact: true }).click();
	const form = page.getByRole('group', { name: 'New constant variable' });
	await form.getByLabel('New constant variable name').fill('database/added');
	await form.getByRole('combobox', { name: /^Type/ }).click();
	await page.getByRole('option', { name: 'Password', exact: true }).click();
	await form
		.getByLabel('New constant variable value', { exact: true })
		.fill(added);
	await form.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(value(page, 'database/added')).toHaveValue(added);
	await filter(page).fill(added);
	await expect(page.getByText('No variables match')).toBeVisible();
	await filter(page).fill('');
	await expect(value(page, 'database/added')).toHaveValue(added);

	// Nowhere in the markup but in their own fields
	const markup = await page.evaluate(() => {
		const copy = document.body.cloneNode(true);
		copy
			.querySelectorAll('input[type=password]')
			.forEach((input) => input.removeAttribute('value'));
		return copy.outerHTML;
	});
	expect(markup).not.toContain('fictional-constant');
	expect(reveals).toBe(1);
});

test('a reveal that answers late is dropped with its row', async ({ page }) => {
	await loginAsAdmin(page);
	await openTree(page);
	await expandAll(page);
	const name = 'database/primary/password';
	for (const status of [200, 409, 500]) {
		let answer;
		const held = new Promise((resolve) => (answer = resolve));
		await page.route('**/reveal', async (route) => {
			await held;
			await route.fulfill({ status, json: { value: secret } }).catch(() => {});
		});
		await row(page, name).getByRole('button', { name: 'Show value' }).click();
		await toggleGroup(page, 'database', 'Collapse');
		await expect(row(page, name)).toHaveCount(0);
		answer();
		await page.waitForTimeout(300);
		await expect(page.getByText(/cannot be (shown|decrypted)/)).toHaveCount(0);
		await toggleGroup(page, 'database', 'Expand');
		await expect(row(page, name)).toContainText('••••••••');
		await page.unroute('**/reveal');
	}
});

test('someone who can only view edits nothing, and sees groups of what they see', async ({
	page,
}) => {
	await login(page, 'viewer', 'viewer-password');
	await expect(page).toHaveURL('/configuration');
	// One constant fewer than there are
	await serveConstants(
		page,
		withoutSecrets.filter((el) => !el.name.startsWith('only/')),
	);
	await openTree(page);
	await expandAll(page);
	const name = 'application/name';
	await expect(value(page, name)).toBeDisabled();
	await expect(flag(page, name, 'Forced')).toBeDisabled();
	await expect(page.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
	await expect(row(page, 'database/primary/password')).toContainText('••••');
	await expect(page.getByRole('button', { name: /^Replace/ })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Add variable' })).toHaveCount(
		0,
	);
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
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('ArrowDown');
	await expect.poll(focused).toBe('application, 3 variables');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowRight');
	await page.keyboard.press('ArrowDown');
	await expect.poll(focused).toBe('application/name');
	await page.keyboard.press('Enter');
	await expect(value(page, 'application/name')).toBeFocused();
	await page.keyboard.press('Home');
	await page.keyboard.type('The ');
	await page.keyboard.press('ArrowDown');
	await expect(value(page, 'application/name')).toHaveValue('The Shop front');
	// From the value to the switches of the same constant
	await page.keyboard.press('Tab');
	await expect(flag(page, 'application/name', 'Forced')).toBeFocused();
	await page.keyboard.press('Space');
	await expect(flag(page, 'application/name', 'Forced')).not.toBeChecked();
	await page.keyboard.press('Escape');
	await expect.poll(focused).toBe('application/name');
	await page.keyboard.press('ArrowLeft');
	await page.keyboard.press('ArrowLeft');
	await expect(row(page, 'application/name')).toHaveCount(0);
	await expect.poll(focused).toBe('application, 3 variables');
});

test('every row of the tree has a place, a level and cells of its columns', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await openTree(page);
	await expandAll(page);
	await remove(page, 'plain');
	await expect(row(page, 'plain')).toContainText('will be deleted');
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
			if (columns !== +el.ariaColCount)
				result.push(`${node.ariaLabel}: ${columns} columns`);
			if (index > 0 && !(+node.ariaLevel > 0 && +node.ariaPosInSet > 0))
				result.push('level');
		});
		if (+el.ariaRowCount !== el.querySelectorAll('[role=row]').length)
			result.push('row count');
		el.querySelectorAll('button, input, textarea, [role=switch]').forEach(
			(control) => {
				const named =
					control.ariaLabel ||
					control.textContent.trim() ||
					control.labels?.length ||
					control.closest('[aria-label]:not([role=row], [role=treegrid])');
				if (!named) result.push(`no name: ${control.outerHTML}`);
			},
		);
		return result;
	});
	expect(problems).toEqual([]);
});

test.describe('with thousands of constants', () => {
	test.use({ viewport: { width: 1280, height: 720 } });

	const last = 'area-00024/service-9/key-01999';
	const first = 'area-00000/service-0/key-00000';
	const second = 'area-00000/service-0/key-00001';

	const open = async (page, shape = 'small') => {
		await loginAsAdmin(page);
		await serveConstants(page, variablesOf(2000, shape));
		await openTree(page, '/configuration/PROD');
		await expandAll(page);
	};
	const scrollTo = (page, top) =>
		page.locator('.tower-treegrid__scroller').evaluate((el, to) => {
			el.scrollTop = to < 0 ? el.scrollHeight : to;
		}, top);
	const compose = async (page) => {
		const cdp = await page.context().newCDPSession(page);
		return {
			text: (text) =>
				cdp.send('Input.imeSetComposition', {
					text,
					selectionStart: text.length,
					selectionEnd: text.length,
				}),
			finish: (text) => cdp.send('Input.insertText', { text }),
		};
	};

	test('an edit comes back with its row; scrolling edits and reveals nothing', async ({
		page,
	}) => {
		let reveals = 0;
		page.on('request', (request) => {
			if (request.url().includes('/reveal')) reveals++;
		});
		await open(page);
		for (const top of [3000, 20000, 45000, -1, 0]) {
			await scrollTo(page, top);
			await page.waitForTimeout(150);
			expect(await grid(page).locator('.tower-row').count()).toBeLessThan(40);
		}
		await expect(saveBar(page)).toHaveCount(0);
		expect(reveals).toBe(0);

		await flag(page, first, 'Add if missing').click();
		await value(page, first).fill('typed and scrolled away');
		await scrollTo(page, -1);
		await expect(row(page, last)).toBeVisible();
		await expect(row(page, first)).toHaveCount(0);
		await expect(grid(page)).toBeFocused();
		await expect(saveBar(page)).toBeVisible();
		await page.keyboard.press('Enter');
		await expect(value(page, first)).toBeFocused();
		await expect(value(page, first)).toHaveValue('typed and scrolled away');
		await expect(flag(page, first, 'Add if missing')).not.toBeChecked();
		await expect(value(page, second)).toHaveValue('1');
	});

	test('an error and its height come back with their row, in both views', async ({
		page,
	}) => {
		await open(page, 'uneven');
		const error = 'Enter a value: the file had none';
		await expect(row(page, first)).toContainText(error);
		const { height } = await row(page, first).boundingBox();
		expect(height).toBeGreaterThan(45);
		await scrollTo(page, -1);
		await expect(row(page, first)).toHaveCount(0);
		await scrollTo(page, 0);
		await expect(row(page, first)).toContainText(error);
		await view(page, 'Table').click();
		await expect(row(page, first)).toContainText(error);
		await view(page, 'Tree').click();
		await value(page, first).fill('fictional-constant-854');
		await expect(row(page, first)).not.toContainText(error);
		await expect
			.poll(async () => (await row(page, first).boundingBox()).height)
			.toBeLessThan(height);
		// The next row follows it without a gap
		const above = await row(page, first).boundingBox();
		expect(
			Math.abs(
				(await row(page, second).boundingBox()).y - above.y - above.height,
			),
		).toBeLessThan(2);
		await scrollTo(page, -1);
		await expect(row(page, first)).toHaveCount(0);
		await scrollTo(page, 0);
		await expect(row(page, first)).not.toContainText(error);
	});

	test('a password shown is masked once its row was removed, and no other shows it', async ({
		page,
	}) => {
		await open(page);
		await page.route('**/reveal', (route) =>
			route.fulfill({ json: { value: secret } }),
		);
		const password = 'area-00000/service-0/key-00004';
		await row(page, password)
			.getByRole('button', { name: 'Show value' })
			.click();
		await expect(row(page, password)).toContainText(secret);
		for (const top of [2000, 10000, -1]) {
			await scrollTo(page, top);
			await page.waitForTimeout(200);
			await expect(grid(page)).not.toContainText(secret);
		}
		await scrollTo(page, 0);
		await expect(row(page, password)).toContainText('••••••••');
	});

	test('keys reach rows that are not drawn', async ({ page }) => {
		await open(page);
		await grid(page).focus();
		await page.keyboard.press('End');
		await expect(row(page, last)).toBeFocused();
		await expect(row(page, last)).toBeInViewport();
		await page.keyboard.press('PageUp');
		await expect(
			grid(page).locator('.tower-treegrid__row:focus'),
		).toBeInViewport();
	});

	test('text being composed is kept through a scroll and a change of view', async ({
		page,
	}) => {
		await open(page);
		const ime = await compose(page);
		const field = value(page, first);
		await field.fill('');
		await field.focus();
		await ime.text('に');
		await scrollTo(page, -1);
		await expect(row(page, last)).toBeVisible();
		await expect(field).toBeFocused();
		await ime.text('にほん');
		await expect(field).toHaveValue('にほん');
		await scrollTo(page, -1);
		await expect(row(page, last)).toBeVisible();
		await ime.finish('日本');
		await scrollTo(page, -1);
		await expect(row(page, first)).toHaveCount(0);
		await page.keyboard.press('Enter');
		await expect(field).toHaveValue('日本');

		await page.keyboard.press('End');
		await ime.text('ご');
		// Chosen without the pointer, which would end the composition
		await page
			.locator('.tower-segmented input[value=table]')
			.evaluate((input) => input.click());
		await page.waitForTimeout(300);
		await expect(field).toBeFocused();
		await ime.finish('語');
		await expect(grid(page)).toHaveCount(0);
		await expect(value(page, first)).toHaveValue('日本語');
	});
});

test('a constant named by a link is shown in its groups', async ({ page }) => {
	await loginAsAdmin(page);
	await openTree(page);
	const name = 'database/primary/host';
	await page.goto(`${path}?variable=${encodeURIComponent(name)}`);
	await expect(row(page, name)).toBeInViewport();
	await expect(row(page, name)).toHaveClass(/tower-row-highlight/);
});

for (const [width, height] of [
	[375, 812],
	[768, 1024],
	[1024, 768],
	[1440, 900],
]) {
	test(`the tree and its toolbar fit ${width} px`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await loginAsAdmin(page);
		await serveConstants(page, variablesOf(2000, 'deep'));
		await openTree(page, '/configuration/PROD');
		await expandAll(page);
		const deep = 'root/l0-0/l1-0/l2-0/l3-0/l4-0/a/b/c/key-00000';
		const field = await value(page, deep).boundingBox();
		expect(field.width).toBeGreaterThan(100);
		const shown = await row(page, deep).boundingBox();
		for (const label of ['Forced', 'Add if missing']) {
			const box = await flag(page, deep, label).boundingBox();
			expect(box.x + box.width).toBeLessThanOrEqual(shown.x + shown.width);
			expect(box.y + box.height).toBeLessThanOrEqual(shown.y + shown.height);
		}
		expect(await grid(page).locator('.tower-row').count()).toBeLessThan(40);
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(width);
	});
}
