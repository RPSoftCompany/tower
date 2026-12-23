import { expect, test } from '@playwright/test';
import {
	api,
	choose,
	getAdminToken,
	groupMenu,
	loginAsAdmin,
	variableMenu,
} from './helpers.js';
import {
	addEnvironments,
	addToComparison,
	savedPassword,
	serveComparison,
	showAs,
} from './compareData.js';

/*
 * The Tree of Archive and Time archive: one hierarchy of the names of every
 * configuration compared. The versions are answered in place of the server's.
 * No secret is real.
 */

const suffix = Math.random()
	.toString(36)
	.replace(/[^a-z]/g, '')
	.slice(0, 6)
	.toUpperCase();
const [A, B, C, D] = ['A', 'B', 'C', 'D'].map((el) => `TREE${suffix}${el}`);
const secret = 'fictional-leaked-secret-311';

const text = (name, value = `of ${name}`) => ({ name, type: 'string', value });
const data = {
	[A]: [
		[text('old/one'), text('old/two'), text('shared/x', 'first')],
		[
			text('app/db/host', 'one'),
			text('app/db/port', '1'),
			text('app/empty', ''),
			{ name: 'app/flag', type: 'boolean', value: false },
			{ name: 'app/zero', type: 'number', value: 0 },
			savedPassword('app/secret'),
			text('shared/x', 'second'),
			text('Top'),
		],
	],
	[B]: [
		[
			text('app/db/host', 'two'),
			text('app/only', 'needle'),
			savedPassword('app/secret'),
			text('shared/x', 'second'),
		],
	],
	[C]: [[text('app/db/host', 'one'), text(' app/db/host', 'spaced')]],
	[D]: [[text('app.db.host', 'dots'), text('app.db.port', 'dots')]],
};

let remove;
test.beforeAll(async () => {
	remove = await addEnvironments(api, await getAdminToken(), [A, B, C, D]);
});
test.afterAll(() => remove?.());

// Tall enough to draw every row
test.use({ viewport: { width: 1440, height: 1600 } });

const pages = [
	{ title: 'Archive', path: '/archive' },
	{ title: 'Time archive', path: '/timeArchive' },
];

const grid = (page) =>
	page.getByRole('treegrid', { name: 'Variables compared' });
const row = (page, name) =>
	page.getByRole('treegrid').locator(`[data-variable="${name}"]`);
const cells = (page, name) =>
	row(page, name)
		.getByRole('gridcell')
		.filter({
			hasNot: page.getByRole('button', { name: /^Actions for variable/ }),
		});
const names = (page) =>
	page
		.getByRole('treegrid')
		.locator('[data-variable]')
		.evaluateAll((all) => all.map((el) => el.dataset.variable));
const groups = (page) =>
	page
		.locator('.tower-treegrid__group')
		.evaluateAll((all) => all.map((el) => el.getAttribute('aria-label')));
const expandAll = (page) =>
	page.getByRole('button', { name: 'Expand all groups' }).click();
const filterWith = (page, value) =>
	page.getByRole('textbox', { name: 'Filter variables' }).fill(value);
const grouping = (page) => page.getByRole('button', { name: /^Group by/ });
const saveSeparator = async (page, separator) => {
	await grouping(page).click();
	const form = page.getByRole('form', { name: 'Grouping of variables' });
	await form.getByLabel('Custom separator').fill(separator);
	await form.getByRole('button', { name: 'Apply' }).click();
	await expect(form).toHaveCount(0);
};
// What the browser keeps: the view of this page, and separators
const separators = (page) =>
	page.evaluate(() =>
		Object.fromEntries(
			Object.entries(localStorage).filter(([key]) =>
				key.startsWith('tower.grouping.'),
			),
		),
	);

const open = async (page, path, ...configurations) => {
	await loginAsAdmin(page);
	const requests = await serveComparison(page, data);
	await page.goto(path);
	await addToComparison(page, ...configurations);
	return requests;
};

for (const { title, path } of pages) {
	test(`${title}: Table first, Tree beside it, nothing loaded again`, async ({
		page,
	}) => {
		await open(page, path, A, B);
		const view = page.getByRole('radiogroup', { name: 'Variables' });
		await expect(view.getByRole('radio', { name: 'Table' })).toBeChecked();
		await expect(grid(page)).toHaveCount(0);

		const requests = [];
		page.on('request', (el) => requests.push(el.url()));
		await filterWith(page, 'app');
		await expect(page.locator('[data-variable="Top"]')).toHaveCount(0);
		await showAs(page, 'Tree');
		// The filter stays, and what does not match is not there
		await expect(grid(page)).toBeVisible();
		await expect
			.poll(() => groups(page))
			.toEqual(['app, 7 variables', 'app/db, 2 variables']);
		await filterWith(page, '');
		await expandAll(page);
		await saveSeparator(page, 'app/');
		await grouping(page).click();
		await page.getByRole('button', { name: 'Reset' }).click();
		// Split at other places they were other groups, as in Configuration
		await expandAll(page);
		await choose(await variableMenu(page, 'app/secret'), 'Details');
		await page.getByRole('button', { name: 'Close', exact: true }).click();
		await showAs(page, 'Table');
		await expect(page.locator('[data-variable="Top"]')).toBeVisible();
		expect(requests, 'nothing is asked of the server').toEqual([]);

		// Remembered by this page only
		await showAs(page, 'Tree');
		await page.goto(pages.find((el) => el.path !== path).path);
		await addToComparison(page, A);
		await expect(view.getByRole('radio', { name: 'Table' })).toBeChecked();
		await page.goto(path);
		await addToComparison(page, A);
		await expect(grid(page)).toBeVisible();
	});

	test(`${title}: one tree of every name, in columns that line up`, async ({
		page,
	}) => {
		await open(page, path, A, B, C);
		await showAs(page, 'Tree');
		await expandAll(page);
		// Once each, exactly as they are, also when they differ by a space
		expect((await names(page)).sort()).toEqual(
			[
				' app/db/host',
				'Top',
				'app/db/host',
				'app/db/port',
				'app/empty',
				'app/flag',
				'app/only',
				'app/secret',
				'app/zero',
				'shared/x',
			].sort(),
		);
		expect(await groups(page)).toContain('app, 7 variables');
		expect(await groups(page)).toContain('app/db, 2 variables');

		const missing = "Variable doesn't exist in this version";
		await expect(cells(page, 'app/only')).toHaveText([
			missing,
			'needle',
			missing,
		]);
		await expect(cells(page, 'app/empty')).toHaveText([
			'Empty value',
			missing,
			missing,
		]);
		await expect(cells(page, 'app/flag').first()).toHaveText('false');
		await expect(cells(page, 'app/zero').first()).toHaveText('0');
		await expect(cells(page, 'app/secret')).toHaveText([
			'••••••••',
			/••••••••\s*Not compared/,
			missing,
		]);
		// As the table highlights it
		await expect(
			cells(page, 'app/db/host').nth(1).locator('.tower-diff-added'),
		).not.toHaveCount(0);
		await expect(
			cells(page, 'app/db/host').nth(2).locator('.tower-diff-added'),
		).toHaveCount(0);

		// Each cell under the heading of its configuration
		await expect(grid(page)).toHaveAttribute('aria-colcount', '5');
		const headings = grid(page).getByRole('columnheader');
		await expect(headings).toHaveCount(5);
		await expect(headings.last()).toHaveAccessibleName('Actions');
		for (const [index, name] of [A, B, C].entries()) {
			const heading = headings.nth(index + 1);
			await expect(heading).toHaveAccessibleName(
				new RegExp(`^${'ABC'[index]}(, baseline)?: ${name}`),
			);
			const { x, width } = await heading.boundingBox();
			for (const variable of await names(page)) {
				const cell = await cells(page, variable).nth(index).boundingBox();
				expect(Math.abs(cell.x - x)).toBeLessThan(1);
				expect(Math.abs(cell.width - width)).toBeLessThan(1);
			}
		}

		// Both kinds of row put their menu at the same right edge.
		const groupActions = grid(page)
			.getByRole('row', { name: 'app, 7 variables', exact: true })
			.getByRole('button', { name: 'Actions for group app', exact: true });
		const variableActions = row(page, 'app/db/host').getByRole('button', {
			name: 'Actions for variable app/db/host',
		});
		const groupBox = await groupActions.boundingBox();
		const variableBox = await variableActions.boundingBox();
		expect(variableBox.x + variableBox.width).toBeCloseTo(
			groupBox.x + groupBox.width,
			0,
		);

		// Groups hold no value and nothing here is edited
		await expect(
			grid(page).locator('.tower-treegrid__group [role=gridcell]'),
		).toHaveCount(0);
		await expect(
			grid(page).locator('input, textarea, select, [contenteditable]'),
		).toHaveCount(0);

		// Another order: the same tree, the first is the baseline
		await headings.nth(2).dragTo(headings.nth(1));
		await expect(headings.nth(1)).toHaveAccessibleName(
			new RegExp(`^B, baseline: ${B}`),
		);
		await expect(cells(page, 'app/only')).toHaveText([
			'needle',
			/exist/,
			/exist/,
		]);

		// Without a configuration, its names go
		await page
			.getByRole('button', { name: `Remove C: ${C} from comparison` })
			.click();
		await expect(row(page, ' app/db/host')).toHaveCount(0);
		await expect(cells(page, 'app/db/host')).toHaveCount(2);
	});

	test(`${title}: the filter opens what matches, and gives it back`, async ({
		page,
	}) => {
		await open(page, path, A, B);
		await showAs(page, 'Tree');
		await page.getByRole('button', { name: 'Expand shared' }).click();
		await expect.poll(() => names(page)).toEqual(['shared/x', 'Top']);

		// In a value of any of them
		await filterWith(page, 'NEEDLE');
		await expect.poll(() => names(page)).toEqual(['app/only']);
		await expect(cells(page, 'app/only')).toHaveCount(2);
		await filterWith(page, 'db/ho');
		await expect.poll(() => names(page)).toEqual(['app/db/host']);
		await filterWith(page, '');
		await expect.poll(() => names(page)).toEqual(['shared/x', 'Top']);
		await filterWith(page, 'nothing has this');
		await expect.poll(() => names(page)).toEqual([]);
		// The headings stay: a configuration can still be removed
		await expect(grid(page).getByRole('columnheader')).toHaveCount(4);
		// Kept while the names are split at another place
		await filterWith(page, 'db/ho');
		await expect.poll(() => names(page)).toEqual(['app/db/host']);
		await saveSeparator(page, 'b/');
		await expect.poll(() => groups(page)).toEqual(['app/d, 1 variable']);
		await expect.poll(() => names(page)).toEqual(['app/db/host']);
	});

	test(`${title}: the menu of saved versions only reads`, async ({
		page,
		context,
	}) => {
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		await open(page, path, A, B);
		const items = (menu) => menu.getByRole('menuitem').allInnerTexts();
		const trimmed = async (menu) =>
			(await items(menu)).map((el) => el.split('\n').at(-1).trim());

		// The same in the table
		expect(await trimmed(await variableMenu(page, 'app/only'))).toEqual([
			'Details',
			'Copy variable name',
		]);
		await page.keyboard.press('Escape');
		await showAs(page, 'Tree');
		await expandAll(page);
		expect(await trimmed(await groupMenu(page, 'app'))).toEqual([
			'Expand descendants',
			'Collapse descendants',
			'Copy group path',
		]);
		await choose(page.getByRole('menu'), 'Copy group path');
		await expect
			.poll(() => page.evaluate(() => navigator.clipboard.readText()))
			.toBe('app');
		await choose(await variableMenu(page, 'app/only'), 'Copy variable name');
		await expect
			.poll(() => page.evaluate(() => navigator.clipboard.readText()))
			.toBe('app/only');

		// Each version by itself: none stands for the others
		await choose(await variableMenu(page, 'app/only'), 'Details');
		const dialog = page.getByRole('dialog', { name: 'Variable details' });
		const versions = dialog.getByRole('region');
		await expect(versions).toHaveCount(2);
		await expect(versions.first()).toHaveAccessibleName(
			new RegExp(`^A, baseline: ${A}, .*Version #2`),
		);
		await expect(versions.first()).toContainText(
			"Variable doesn't exist in this version",
		);
		await expect(versions.last()).toHaveAccessibleName(
			new RegExp(`^B: ${B}, .*Version #1`),
		);
		await expect(versions.last()).toContainText('needle');
		await page.keyboard.press('Escape');
		// The focus is back where it was
		await expect(
			page.getByRole('button', { name: 'Actions for variable app/only' }),
		).toBeFocused();

		// The row of an open menu goes: so does the menu
		await variableMenu(page, 'app/only');
		await page.evaluate(() => {
			const input = document.querySelector('.tower-search-toolbar input');
			input.value = 'Top';
			input.dispatchEvent(new Event('input', { bubbles: true }));
		});
		await expect(page.getByRole('menu')).toHaveCount(0);
	});
}

test('Archive: another version, its own names, the same place in the tree', async ({
	page,
}) => {
	await open(page, '/archive', A);
	await showAs(page, 'Tree');
	await page.getByRole('button', { name: 'Expand shared' }).click();
	await expect(cells(page, 'shared/x')).toHaveText(['second']);
	const back = page.getByRole('button', { name: /[Pp]revious version/ });
	await variableMenu(page, 'shared/x');
	await back.evaluate((el) => el.click());
	await expect(page.getByRole('menu')).toHaveCount(0);
	await expect(cells(page, 'shared/x')).toHaveText(['first']);
	await expect
		.poll(() => groups(page))
		.toEqual(['old, 2 variables', 'shared, 1 variable']);
	await expect(page.getByText('Version #1', { exact: true })).toBeVisible();
});

test('Time archive: an earlier answer never replaces a later one', async ({
	page,
}) => {
	await open(page, '/timeArchive', A, B);
	await showAs(page, 'Tree');
	await expandAll(page);

	let release;
	const held = new Promise((resolve) => (release = resolve));
	let asked = 0;
	await page.route(/\/configurations\/findByDate/, async (route) => {
		if (++asked === 1) await held;
		await route.fallback();
	});
	const at = async (day) => {
		await page
			.getByRole('button', { name: new RegExp(`^Change the time of ${A}`) })
			.click();
		const dialog = page.getByRole('dialog');
		await dialog
			.locator('.q-date__calendar-item')
			.getByText(day, { exact: true })
			.first()
			.click();
		await dialog.getByRole('button', { name: 'Ok' }).click();
	};
	await at('1');
	// While it waits, another column goes and one is added
	await page
		.getByRole('columnheader', { name: new RegExp(`^B: ${B}`) })
		.getByRole('button', { name: /^Remove/ })
		.click();
	await addToComparison(page, C);
	await expect(cells(page, 'shared/x').first()).toHaveText('');
	release();
	await expect(cells(page, 'shared/x').first()).toHaveText('first');
	await expect(cells(page, 'app/db/host').nth(1)).toHaveText('one');
});

test('Archive: of two versions asked for, the last one is shown', async ({
	page,
}) => {
	const versions = Array.from({ length: 24 }, (_, i) => [
		text('group/x', `value ${i + 1}`),
		text('group/y'),
	]);
	await loginAsAdmin(page);
	await serveComparison(page, { [A]: versions });
	await page.goto('/archive');
	await addToComparison(page, A);
	await showAs(page, 'Tree');
	await expandAll(page);
	const back = page.getByRole('button', { name: /[Pp]revious version/ });
	for (let version = 23; version >= 5; version--) {
		await back.click();
		await expect(cells(page, 'group/x')).toHaveText([`value ${version}`]);
	}
	// Version 4 is asked for, and fails: version 5 stays, and can be used
	await page.route(/\/configurations\?filter=/, (route) =>
		route.fulfill({ status: 500, json: {} }),
	);
	await back.click();
	await expect(
		page.getByText('Error collecting configuration data'),
	).toBeVisible();
	await expect(cells(page, 'group/x')).toHaveText(['value 5']);
	await page.unroute(/\/configurations\?filter=/);
});

test('a separator chosen for a comparison is saved for none of its configurations', async ({
	page,
}) => {
	await open(page, '/archive', A);
	await showAs(page, 'Tree');
	await expect(grouping(page)).toHaveAccessibleName('Group by: Auto “/”');

	// One configuration is not a comparison: saved for it
	await saveSeparator(page, 'app/');
	await expect(grouping(page)).toHaveAccessibleName('Group by: Custom “app/”');
	const saved = await separators(page);
	expect(Object.keys(saved)).toHaveLength(2);

	// With one that has none: found in the names of both
	await addToComparison(page, B);
	await expect(grouping(page)).toHaveAccessibleName('Group by: Auto “/”');
	await saveSeparator(page, 'b/');
	await expect(grouping(page)).toHaveAccessibleName('Group by: Custom “b/”');
	await expect.poll(() => groups(page)).toContain('app/d, 2 variables');
	expect(await separators(page)).toEqual(saved);

	// Kept for another version or order, not for other configurations
	await page
		.getByRole('button', { name: /[Pp]revious version/ })
		.first()
		.click();
	await expect(row(page, 'old/one')).toBeVisible();
	await expect(grouping(page)).toHaveAccessibleName('Group by: Custom “b/”');
	await grouping(page).click();
	await expect(page.getByText('for this comparison only')).toBeVisible();
	await page.getByRole('button', { name: 'Reset' }).click();
	await expect(grouping(page)).toHaveAccessibleName('Group by: Auto “/”');
	await saveSeparator(page, 'b/');
	await addToComparison(page, C);
	await expect(grouping(page)).toHaveAccessibleName('Group by: Auto “/”');
	for (const [letter, name] of [
		['C', C],
		['B', B],
	]) {
		await page
			.getByRole('button', {
				name: `Remove ${letter}: ${name} from comparison`,
			})
			.click();
	}
	// Alone again, it has its own
	await expect(grouping(page)).toHaveAccessibleName('Group by: Custom “app/”');
	expect(await separators(page)).toEqual(saved);
});

test('the separator saved for every configuration is used, on each page', async ({
	page,
}) => {
	await open(page, '/archive', A);
	await showAs(page, 'Tree');
	await saveSeparator(page, 'db/');
	await page
		.getByRole('button', { name: `Remove A: ${A} from comparison` })
		.click();
	await addToComparison(page, B);
	await saveSeparator(page, 'db/');
	await addToComparison(page, A);
	await expect(grouping(page)).toHaveAccessibleName('Group by: Saved “db/”');

	await page.goto('/timeArchive');
	await addToComparison(page, B);
	await showAs(page, 'Tree');
	await expect(grouping(page)).toHaveAccessibleName('Group by: Custom “db/”');

	await page.goto(`/configuration/${B}`);
	const view = page.getByRole('radiogroup', { name: 'View' });
	await expect(view.getByRole('radio', { name: 'Table' })).toBeChecked();
	await view.getByText('Tree', { exact: true }).click();
	await expect(grouping(page)).toHaveAccessibleName('Group by: Custom “db/”');
});

test('names that agree on no separator are a flat tree', async ({ page }) => {
	await open(page, '/archive', D);
	await showAs(page, 'Tree');
	await expect(grouping(page)).toHaveAccessibleName('Group by: Auto “.”');
	await saveSeparator(page, '#');
	await expect.poll(() => names(page)).toEqual(['app.db.host', 'app.db.port']);
	expect(await groups(page)).toEqual([]);
});

for (const { title, path } of pages) {
	test(`${title}: Tab enters the Tree and the keyboard opens branches`, async ({
		page,
	}) => {
		await open(page, path, A, B);
		await showAs(page, 'Tree');
		const tree = grid(page);
		const app = tree.getByRole('row', { name: 'app, 7 variables' });
		const database = tree.getByRole('row', { name: /^app\/db,/ });
		await expect(app).toHaveAttribute('aria-expanded', 'false');
		await page.getByRole('radio', { name: 'Tree', exact: true }).focus();
		for (let tab = 0; tab < 30; tab++) {
			await page.keyboard.press('Tab');
			const reachedRows = await tree.evaluate((element) => {
				const focused = document.activeElement;
				return (
					focused === element ||
					element.contains(focused?.closest('[role="rowgroup"]') ?? null)
				);
			});
			if (reachedRows) break;
		}
		await expect(app).toBeFocused();
		await page.keyboard.press('ArrowRight');
		await expect(app).toHaveAttribute('aria-expanded', 'true');
		await expect(app).toBeFocused();
		await page.keyboard.press('ArrowRight');
		await expect(database).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(database).toHaveAttribute('aria-expanded', 'true');
		await page.keyboard.press('ArrowDown');
		await expect(row(page, 'app/db/host')).toBeFocused();
		await page.keyboard.press('ArrowLeft');
		await expect(database).toBeFocused();
		await page.keyboard.press('Space');
		await expect(database).toHaveAttribute('aria-expanded', 'false');
		await page.keyboard.press('ArrowLeft');
		await expect(app).toBeFocused();
		await page.keyboard.press('ArrowLeft');
		await expect(app).toHaveAttribute('aria-expanded', 'false');
		await expect(database).toHaveCount(0);
		await expect(app).toBeFocused();
	});
}

test('a password is nowhere in a comparison, even if a server sent it', async ({
	page,
}) => {
	const leaked = { ...savedPassword('app/secret'), value: secret };
	await loginAsAdmin(page);
	await serveComparison(page, {
		[A]: [[leaked, text('app/x')]],
		[B]: [[{ ...leaked, value: `${secret}-other` }, text('app/x')]],
	});
	const requests = [];
	page.on('request', (el) => requests.push(`${el.method()} ${el.url()}`));
	const messages = [];
	page.on('console', (el) => messages.push(el.text()));
	await page.goto('/archive');
	await addToComparison(page, A, B);

	const nowhere = async () => {
		const html = await page.evaluate(
			() =>
				document.documentElement.outerHTML +
				JSON.stringify({ ...localStorage, ...sessionStorage }),
		);
		expect(html).not.toContain('fictional-leaked');
	};
	for (const view of ['Table', 'Tree']) {
		await showAs(page, view);
		if (view === 'Tree') {
			await expandAll(page);
		}
		await expect(page.locator('[data-variable="app/secret"]')).toBeVisible();
		await nowhere();
		await choose(await variableMenu(page, 'app/secret'), 'Details');
		const dialog = page.getByRole('dialog', { name: 'Variable details' });
		await expect(dialog.getByText('Passwords are not shown here.')).toHaveCount(
			2,
		);
		await expect(dialog.getByRole('button', { name: /Show|Copy/ })).toHaveCount(
			1,
		);
		await nowhere();
		await page.keyboard.press('Escape');
		await filterWith(page, 'fictional-leaked');
		await expect(page.locator('[data-variable]')).toHaveCount(0);
		await filterWith(page, '');
		await expect(page.locator('[data-variable="app/x"]')).toBeVisible();
	}
	expect(requests.filter((el) => /reveal|password/i.test(el))).toEqual([]);
	expect(messages.join()).not.toContain('fictional-leaked');
});
