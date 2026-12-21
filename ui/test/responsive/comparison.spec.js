import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from '../e2e/helpers.js';
import { APPLICATION } from './seed.js';

/*
 * Archive and Time archive in every window: the table where it fits at
 * readable widths, the stacked view otherwise, what is compared with its
 * letters, and the comparison itself. Geometry and behavior are asserted,
 * not images.
 */

const SOON = { timeout: 5000 };
const REM = 16;

// Four configurations of a Region of their own: long paths, long names,
// lists, structured text, missing and empty values, passwords and types
// that differ
const PATHS = [
	['PRODUCTION', 'web'],
	['STAGING', 'web'],
	['DEV', 'web'],
	['PRODUCTION', APPLICATION],
];
const LONG_NAME =
	'service.endpoints.primary.connection.url.with.a.rather.long.name';
const URL = (host) =>
	`https://${host}.payments.internal.example.com:8443/v2/settlement/reconciliation?mode=strict&retry=3`;
const variablesFor = (index) => [
	{
		name: LONG_NAME,
		type: 'string',
		value: URL(index === 2 ? 'secondary' : 'primary'),
	},
	{
		name: 'allowed.hosts',
		type: 'list',
		value: ['app.example.com', 'partners.example.com'],
	},
	{
		name: 'payload',
		type: 'text',
		value: `{\n  "region": "eu",\n  "retries": ${index === 1 ? 5 : 3}\n}`,
	},
	index === 1
		? { name: 'pool.size', type: 'string', value: '40' }
		: { name: 'pool.size', type: 'number', value: 40 },
	...(index === 2
		? []
		: [{ name: 'optional.flag', type: 'boolean', value: true }]),
	{ name: 'empty.value', type: 'string', value: '' },
	{ name: 'same.value', type: 'string', value: 'identical' },
	{ name: 'secret', type: 'password', value: `fictional-secret-${index}` },
	index === 2
		? { name: 'secret.mixed', type: 'string', value: 'plain' }
		: {
				name: 'secret.mixed',
				type: 'password',
				value: `fictional-mixed-${index}`,
			},
];

let region;
let model;

test.beforeAll(async ({}, info) => {
	region = `CMP-${info.project.name}-${Date.now().toString(36)}`.toUpperCase();
	const token = await getAdminToken();
	model = await api(
		'POST',
		'/configurationModels',
		{
			base: 'Region',
			name: region,
			rules: [],
			restrictions: [],
			options: { hasRestrictions: false, forceComment: false },
		},
		token,
	);
	for (const [index, [Environment, Application]] of PATHS.entries()) {
		// The first has two versions, to change between
		for (const version of index === 0 ? [0, 1] : [0]) {
			await api(
				'POST',
				'/configurations',
				{
					Region: region,
					Environment,
					Application,
					basedOnVersion: version,
					variables: variablesFor(index).map((el) =>
						index === 0 && version === 0 && el.name === 'same.value'
							? { ...el, value: 'first version' }
							: el,
					),
				},
				token,
			);
		}
	}
});

test.afterAll(async () => {
	const token = await getAdminToken();
	await api('DELETE', `/configurationModels/${model._id}`, null, token);
});

const pathOf = (index) => `${region} / ${PATHS[index].join(' / ')}`;

/** Chooses a path with Find path, in the page or in the dialog */
const choose = async (page, index) => {
	await page
		.getByRole('button', { name: /^Find path/ })
		.last()
		.click();
	const finder = page.getByRole('dialog', { name: 'Find path' });
	await finder
		.getByRole('combobox')
		.fill(`${region} ${PATHS[index].join(' ')}`);
	// The option of this path, not the first one still shown
	const option = finder
		.getByRole('option')
		.filter({ hasText: PATHS[index][1] })
		.filter({ hasText: PATHS[index][0] })
		.first();
	await option.click();
	await expect(finder).toBeHidden();
};

/** Adds configurations in a wide window, with the path of the page */
const addWide = async (page, indexes) => {
	for (const index of indexes) {
		await choose(page, index);
		await page.getByRole('button', { name: 'Add to comparison' }).click();
		await expect(summaryOrTable(page, index)).toBeVisible(SOON);
	}
};

const summaryOrTable = (page, index) =>
	page.locator('.tower-data-card').getByText(pathOf(index)).first();

/** Adds a configuration in a narrow window, from Add configuration */
const addNarrow = async (page, index) => {
	await page.getByRole('button', { name: 'Add configuration' }).click();
	const dialog = page.getByRole('dialog', { name: 'Add configuration' });
	await expect(dialog).toBeVisible();
	await choose(page, index);
	await dialog.getByRole('button', { name: 'Add to comparison' }).click();
	await expect(dialog).toBeHidden();
};

const summary = (page) => page.getByRole('region', { name: 'Compared' });
const items = (page) => summary(page).getByRole('listitem');
const stacked = (page) =>
	page.getByRole('list', { name: 'Variables compared' });
const variable = (page, name) =>
	stacked(page).getByRole('group', { name, exact: true });
/** A variable of the stacked view, drawn once it is near the window */
const reach = async (page, name) => {
	await stacked(page)
		.locator(`li[data-variable="${name}"]`)
		.evaluate((el) => el.scrollIntoView({ block: 'center' }));
	await expect(variable(page, name)).toBeVisible(SOON);
	return variable(page, name);
};

const open = async (
	page,
	path = '/archive',
	size = { width: 1440, height: 900 },
) => {
	await page.setViewportSize(size);
	await loginAsAdmin(page);
	await page.evaluate(() => localStorage.removeItem('tower.comparison.view'));
	await page.goto(path);
	await expect(page.getByText('No configurations selected')).toBeVisible();
};

/** Nothing wider than the window */
const noPageOverflow = async (page) =>
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth - innerWidth,
		),
	).toBeLessThanOrEqual(0);

/** The letters of the summary, in their order */
const letters = (page) =>
	items(page).locator('.tower-compare-reference').allInnerTexts();

test('Archive: a table on desktop, stacked on a phone, nothing lost between', async ({
	page,
}) => {
	await open(page);
	await addWide(page, [0, 1, 2]);
	// Desktop: the path and the table, as before; no view to choose
	await expect(page.getByRole('radiogroup', { name: 'View' })).toHaveCount(0);
	await expect(stacked(page)).toHaveCount(0);
	await page.getByLabel('Filter variables').fill('o');
	await page.getByRole('button', { name: 'Show differences' }).click();

	const requests = [];
	page.on('request', (request) => {
		if (request.url().includes('/configurations')) requests.push(request);
	});
	for (const size of [
		{ width: 375, height: 667 },
		{ width: 667, height: 375 },
		{ width: 1440, height: 900 },
		{ width: 390, height: 844 },
	]) {
		await page.setViewportSize(size);
		const narrow = size.width < 700;
		await expect(summary(page)).toHaveCount(narrow ? 1 : 0, SOON);
		await expect(stacked(page)).toHaveCount(narrow ? 1 : 0, SOON);
		await expect(page.getByLabel('Filter variables')).toHaveValue('o');
		await noPageOverflow(page);
	}
	expect(requests, 'resizing reloads nothing').toEqual([]);
	await expect.poll(() => letters(page)).toEqual(['A', 'B', 'C']);
	// Show differences stayed off: no highlighted parts
	await expect(page.locator('.tower-diff-added')).toHaveCount(0);
});

test('Archive: statuses come from the comparison, passwords are never the same', async ({
	page,
}) => {
	await open(page);
	await addWide(page, [0, 1, 2, 3]);
	await page.setViewportSize({ width: 375, height: 667 });
	await expect(stacked(page)).toBeVisible();
	const status = (name) =>
		variable(page, name).locator('.tower-compare-status');
	const check = async (name, expected) => {
		await reach(page, name);
		await expect(status(name)).toHaveText(expected);
	};
	await check(LONG_NAME, 'Different');
	await check('allowed.hosts', 'Same');
	await check('optional.flag', 'Missing in C');
	await check('secret', 'Not compared');
	await check(
		'secret.mixed',
		'Different · Different types · Not compared: B, D',
	);
	await check('same.value', 'Same');
	await check('empty.value', 'Same');
	await expect(variable(page, 'empty.value')).toContainText('Empty value');
	// 40 and "40" read the same: the types are what differs
	await check('pool.size', 'Different types');
	await expect(variable(page, 'pool.size')).toContainText(
		'Number in A, String in B, Number in C, Number in D',
	);
	// Each value is named by its configuration, not by its letter alone
	const line = variable(page, LONG_NAME).getByRole('definition').nth(2);
	await expect(line).toContainText('secondary.payments.internal.example.com');
	await expect(
		variable(page, LONG_NAME).getByRole('term').nth(2),
	).toContainText(`C: ${pathOf(2)}`);
	// Masked, whatever the view
	await expect(page.locator('body')).not.toContainText('fictional-');
	// Structured text keeps its lines, and long values their full width
	await reach(page, 'payload');
	const payload = variable(page, 'payload')
		.locator('.tower-stacked__text')
		.first();
	expect((await payload.innerText()).split('\n').length).toBe(4);
	const value = variable(page, LONG_NAME)
		.locator('.tower-stacked__value')
		.first();
	expect((await value.boundingBox()).width).toBeGreaterThan(12 * REM);
});

test('Archive: letters stay with their configurations when they move', async ({
	page,
}) => {
	await open(page, '/archive', { width: 375, height: 800 });
	for (const index of [0, 1, 2]) await addNarrow(page, index);
	await expect.poll(() => letters(page)).toEqual(['A', 'B', 'C']);

	const actions = (letter) =>
		summary(page).getByRole('button', {
			name: new RegExp(`^Actions for ${letter}:`),
		});
	const act = async (letter, action) => {
		await actions(letter).click();
		await page.getByRole('menuitem', { name: action }).click();
		await expect(page.getByRole('menu')).toHaveCount(0);
	};

	// With the keyboard: a menu opens with its first action focused
	const byKeyboard = async (letter, action) => {
		await actions(letter).focus();
		await page.keyboard.press('Enter');
		const item = page.getByRole('menuitem', { name: action });
		await expect(item).toBeVisible();
		// The open menu has the focus, as every menu of Tower; Tab
		// reaches its actions
		await expect
			.poll(() =>
				page.evaluate(() => !!document.activeElement?.closest('.q-menu')),
			)
			.toBe(true);
		while (!(await item.evaluate((el) => el === document.activeElement))) {
			await page.keyboard.press('Tab');
		}
		await page.keyboard.press('Enter');
		await expect(page.getByRole('menu')).toHaveCount(0);
		// The focus stays with the configuration, wherever it went
		await expect(actions(letter)).toBeFocused();
	};
	await byKeyboard('B', 'Set as baseline');
	await expect.poll(() => letters(page)).toEqual(['B', 'A', 'C']);
	await byKeyboard('A', 'Set as baseline');
	await expect.poll(() => letters(page)).toEqual(['A', 'B', 'C']);

	await act('B', 'Remove configuration');
	await expect.poll(() => letters(page)).toEqual(['A', 'C']);
	await addNarrow(page, 3);
	// The first free letter, at the end
	await expect.poll(() => letters(page)).toEqual(['A', 'C', 'B']);
	await act('B', 'Move up');
	await expect.poll(() => letters(page)).toEqual(['A', 'B', 'C']);
	await act('C', 'Set as baseline');
	await expect.poll(() => letters(page)).toEqual(['C', 'A', 'B']);
	await expect(items(page).first()).toContainText('Baseline');
	await expect(items(page).first()).toHaveAccessibleName(
		new RegExp(`^C, baseline: ${pathOf(2)}`),
	);
	await act('A', 'Move down');
	await expect.poll(() => letters(page)).toEqual(['C', 'B', 'A']);
	// The comparison follows the baseline: C has no optional.flag
	await reach(page, 'optional.flag');
	await expect(
		variable(page, 'optional.flag').locator('.tower-compare-status'),
	).toHaveText('Missing in C');
});

test('Archive: Add configuration, Cancel and the limit of four', async ({
	page,
}) => {
	await open(page, '/archive', { width: 375, height: 667 });
	const add = page.getByRole('button', { name: 'Add configuration' });
	const dialog = page.getByRole('dialog', { name: 'Add configuration' });

	// Cancel changes nothing, and gives the focus back
	await add.click();
	await expect(dialog).toBeVisible();
	await expect
		.poll(() =>
			page.evaluate(() => !!document.activeElement?.closest('[role=dialog]')),
		)
		.toBe(true);
	await choose(page, 0);
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(dialog).toBeHidden();
	await expect(add).toBeFocused();
	await expect(page.getByText('No configurations selected')).toBeVisible();

	// Complete paths only
	await add.click();
	await expect(
		dialog.getByRole('button', { name: 'Add to comparison' }),
	).toBeDisabled();
	await dialog.getByRole('button', { name: 'Cancel' }).click();

	for (const index of [0, 1, 2, 3]) await addNarrow(page, index);
	await expect(summary(page)).toContainText('4 of 4');
	await expect(add).toBeDisabled();
	await expect(summary(page)).toContainText(
		'At most 4 configurations are compared: remove one to add another.',
	);
	// Versions change in the summary: A has two
	const first = items(page).first();
	await expect(first).toContainText('Version #2');
	await first
		.getByRole('button', { name: `Previous version of ${pathOf(0)}` })
		.click();
	await expect(first).toContainText('Version #1');
	await reach(page, 'same.value');
	await expect(
		variable(page, 'same.value').locator('.tower-compare-status'),
	).toHaveText('Different');
});

test('Archive: Auto, Table and Stacked', async ({ page }) => {
	await open(page);
	await addWide(page, [0, 1, 2, 3]);
	await page.setViewportSize({ width: 375, height: 667 });
	const views = page.getByRole('radiogroup', { name: 'View' });
	await expect(views.getByRole('radio', { name: 'Auto' })).toBeChecked();
	await expect(stacked(page)).toBeVisible();

	const requests = [];
	page.on('request', (request) => {
		if (request.url().includes('/configurations')) requests.push(request);
	});

	// With the keyboard: the arrows move between the views
	await views.getByRole('radio', { name: 'Auto' }).focus();
	await page.keyboard.press('ArrowRight');
	await expect(views.getByRole('radio', { name: 'Table' })).toBeChecked();
	await expect(stacked(page)).toHaveCount(0);

	// The table keeps readable widths and scrolls in its own card
	const scroll = page.locator('.tower-data-card__scroll');
	const widths = await scroll.evaluate((el) => ({
		scroll: el.scrollWidth,
		client: el.clientWidth,
	}));
	expect(widths.scroll).toBeGreaterThan(widths.client);
	await noPageOverflow(page);
	const name = page.locator('.tower-compare-name').nth(1);
	expect((await name.boundingBox()).width).toBeGreaterThanOrEqual(8 * REM - 1);
	// Scrolled sideways, the names stay in the card, in sight
	const card = await scroll.boundingBox();
	await scroll.evaluate((el) => (el.scrollLeft = 300));
	await expect
		.poll(async () => (await name.boundingBox()).x)
		.toBeGreaterThanOrEqual(card.x);
	await expect(name).toBeInViewport({ ratio: 0.95 });
	expect(
		await page.evaluate(() => localStorage.getItem('tower.comparison.view')),
	).toBe('table');

	await views.getByText('Stacked', { exact: true }).click();
	await expect(stacked(page)).toBeVisible();
	// Stacked stays chosen in a wide window, Auto can be chosen again there
	await page.setViewportSize({ width: 1440, height: 900 });
	await expect(stacked(page)).toBeVisible();
	await views.getByText('Auto', { exact: true }).click();
	await expect(stacked(page)).toHaveCount(0);
	await expect(views).toHaveCount(0);
	expect(
		await page.evaluate(() => localStorage.getItem('tower.comparison.view')),
	).toBeNull();
	expect(requests, 'changing the view reloads nothing').toEqual([]);
	await expect(summaryOrTable(page, 3)).toBeVisible();
});

test('Time archive: the same workspace, with times', async ({ page }) => {
	await open(page, '/timeArchive');
	await addWide(page, [0, 2]);
	await page.setViewportSize({ width: 375, height: 667 });
	await expect(stacked(page)).toBeVisible();
	await expect.poll(() => letters(page)).toEqual(['A', 'B']);
	await expect(items(page).first()).toContainText('As at');
	await items(page)
		.first()
		.getByRole('button', {
			name: new RegExp(`^Change the time of ${pathOf(0)}`),
		})
		.click();
	await expect(
		page.getByRole('dialog').getByText('Choose configuration date'),
	).toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await reach(page, 'optional.flag');
	await expect(
		variable(page, 'optional.flag').locator('.tower-compare-status'),
	).toHaveText('Missing in B');
	await noPageOverflow(page);
});

// Readable at every size, in portrait, landscape and short windows
for (const [width, height] of [
	[320, 568],
	[375, 667],
	[390, 844],
	[430, 932],
	[667, 375],
	[375, 330],
	[768, 1024],
	[900, 900],
	[1100, 900],
	[1440, 900],
]) {
	test(`Archive with four configurations at ${width}x${height}`, async ({
		page,
	}) => {
		await open(page);
		await addWide(page, [0, 1, 2, 3]);
		await page.setViewportSize({ width, height });
		await noPageOverflow(page);
		if (await stacked(page).count()) {
			await reach(page, LONG_NAME);
			const value = variable(page, LONG_NAME)
				.locator('.tower-stacked__value')
				.first();
			expect((await value.boundingBox()).width).toBeGreaterThanOrEqual(
				10 * REM,
			);
			// Names whole, in lines of more than a few letters
			const nameBox = await variable(page, LONG_NAME)
				.locator('.tower-stacked__name')
				.boundingBox();
			expect(nameBox.width).toBeGreaterThanOrEqual(12 * REM);
		} else {
			// The table: each configuration at least its readable width
			const header = page.locator('.tower-table-header > .q-card').first();
			expect((await header.boundingBox()).width).toBeGreaterThanOrEqual(
				11 * REM - 2 * 0.75 * REM - 1,
			);
		}
		// Every configuration can be reached: in the summary or the table
		for (const index of [0, 1, 2, 3]) {
			await expect(summaryOrTable(page, index)).toBeAttached();
		}
	});
}
