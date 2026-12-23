import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from '../e2e/helpers.js';
import { settled } from './pages.js';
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

// The latest of A has a long comment of many lines; B a short one; the
// others none
const LONG_COMMENT = Array.from(
	{ length: 14 },
	(_, line) =>
		`Line ${line + 1}: rotated the settlement credentials and raised the pool size for the reconciliation batch`,
).join('\n');
const commentOf = (index, version) =>
	index === 0 && version === 1
		? { comment: LONG_COMMENT }
		: index === 1
			? { comment: 'Raised the retries' }
			: {};

let region;
let model;

test.beforeAll(async ({}, info) => {
	// Unique also when a test is repeated in the same millisecond
	const random = Math.random().toString(36).slice(2, 6);
	region =
		`CMP-${info.project.name}-${Date.now().toString(36)}${random}`.toUpperCase();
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
					...commentOf(index, version),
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
	// The option of this path, not the first one still shown, nor the same
	// path of another worker's region. Whole values: "web" is also in the
	// region of WebKit, so in each of its options
	const option = finder
		.getByRole('option')
		.filter({ has: page.getByText(region, { exact: true }) })
		.filter({ has: page.getByText(PATHS[index][1], { exact: true }) })
		.filter({ has: page.getByText(PATHS[index][0], { exact: true }) });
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
	// Scrolled to again until drawn: a busy machine may miss the first time
	await expect(async () => {
		await stacked(page)
			.locator(`li[data-variable="${name}"]`)
			.evaluate((el) => el.scrollIntoView({ block: 'center' }));
		await expect(variable(page, name)).toBeVisible({ timeout: 1000 });
	}).toPass({ timeout: 10000 });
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
	await actionsAtRight(scroll, 1.5 * REM);
	await noPageOverflow(page);
	const name = page.locator('.tower-compare-name').nth(1);
	expect((await name.boundingBox()).width).toBeGreaterThanOrEqual(8 * REM - 1);
	// Scrolled sideways, the names stay in the card, in sight
	const card = await scroll.boundingBox();
	await scroll.evaluate((el) => (el.scrollLeft = 300));
	await actionsAtRight(scroll, 1.5 * REM);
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
		// Auto chooses the view from the workspace's width once it has been
		// resized, a frame or two later: the view is read when it is drawn
		await settled(page);
		const tableHead = page.locator('.tower-table-header > .q-card').first();
		await expect(stacked(page).or(tableHead)).toBeVisible(SOON);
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
			expect((await tableHead.boundingBox()).width).toBeGreaterThanOrEqual(
				11 * REM - 2 * 0.75 * REM - 1,
			);
		}
		// Every configuration can be reached: in the summary or the table
		for (const index of [0, 1, 2, 3]) {
			await expect(summaryOrTable(page, index)).toBeAttached();
		}
	});
}

/** The column headings of the wide table */
const heads = (page) => page.locator('.tower-table-header .tower-compare-head');
const details = (page, letter) =>
	page.getByRole('button', {
		name: new RegExp(`^Version details of ${letter}:`),
	});

test('Archive: compact column headings, aligned, without the comment', async ({
	page,
}) => {
	await open(page);
	await addWide(page, [0, 1]);
	for (const width of [1440, 1100]) {
		await page.setViewportSize({ width, height: 900 });
		await expect(heads(page)).toHaveCount(2);
		const boxes = await heads(page).evaluateAll((list) =>
			list.map((el) => {
				const rows = [...el.children].filter(
					(child) => getComputedStyle(child).position !== 'absolute',
				);
				return {
					height: el.getBoundingClientRect().height,
					rows: rows.map((child) =>
						Math.round(child.getBoundingClientRect().top),
					),
					bottom: el.getBoundingClientRect().bottom,
				};
			}),
		);
		// A long comment of many lines makes no column taller: both are an
		// ordinary heading
		for (const box of boxes) {
			expect(box.height, `heading at ${width}`).toBeLessThanOrEqual(120);
		}
		// Each row level with the same row of the other column
		expect(boxes[0].rows).toEqual(boxes[1].rows);
		const name = await page
			.locator('.tower-table-header > .tower-compare-name')
			.boundingBox();
		expect(
			Math.abs(name.y + name.height - boxes[0].bottom),
		).toBeLessThanOrEqual(8);
	}
	// Scrolled down: the headings cover the top of the card, no row shows
	// above them
	const scroll = page.locator('.tower-data-card__scroll');
	await scroll.evaluate((el) => (el.scrollTop = 300));
	const covered = await scroll.evaluate((el) => {
		const box = el.getBoundingClientRect();
		const heading = el.querySelector('.tower-compare-header');
		return [0.25, 0.5, 0.75].every((at) =>
			[1, 4, 8].every((down) =>
				heading.contains(
					document.elementFromPoint(box.left + box.width * at, box.top + down),
				),
			),
		);
	});
	expect(covered).toBe(true);
	await scroll.evaluate((el) => (el.scrollTop = 0));

	const header = page.locator('.tower-table-header');
	await expect(header).not.toContainText('rotated the settlement');
	await expect(header).not.toContainText('Raised the retries');
	await expect(header).not.toContainText('admin');
	await expect(heads(page).first()).toContainText('Baseline');
	await expect(heads(page).first()).toContainText('Version #2');
	await expect(heads(page).nth(1)).toContainText('Version #1');

	// Previous and Next, as before, beside the number
	const previous = page.getByRole('button', {
		name: `Previous version of ${pathOf(0)}`,
	});
	await expect(
		page.getByRole('button', { name: `Next version of ${pathOf(0)}` }),
	).toBeDisabled();
	await previous.click();
	await expect(heads(page).first()).toContainText('Version #1');
	await expect(previous).toBeDisabled();
	await page
		.getByRole('button', { name: `Next version of ${pathOf(0)}` })
		.click();
	await expect(heads(page).first()).toContainText('Version #2');

	// Remove, at the top right of its column
	await addWide(page, [2]);
	await expect(heads(page)).toHaveCount(3);
	await page
		.getByRole('button', { name: `Remove B: ${pathOf(1)} from comparison` })
		.click();
	await expect(heads(page)).toHaveCount(2);
	await expect(heads(page).nth(1)).toContainText(pathOf(2));
	await expect(
		heads(page).nth(1).locator('.tower-compare-reference'),
	).toHaveText('C');
});

test('Archive: Version details by mouse and keyboard', async ({ page }) => {
	await open(page);
	await addWide(page, [0, 1, 2]);
	const popover = page.getByRole('dialog', { name: 'Version #2' });

	// By keyboard: opens, has everything, Escape gives the focus back
	await details(page, 'A').focus();
	await page.keyboard.press('Enter');
	await expect(popover).toBeVisible();
	await expect(details(page, 'A')).toHaveAttribute('aria-expanded', 'true');
	await expect(popover).toContainText(pathOf(0));
	await expect(popover).toContainText('Saved');
	await expect(popover).toContainText('Created by');
	await expect(popover).toContainText('admin');
	// The whole comment, its lines kept, scrolling inside
	const comment = popover.locator('.tower-version-details__comment');
	expect(await comment.innerText()).toBe(LONG_COMMENT);
	expect(
		await comment.evaluate((el) => el.scrollHeight > el.clientHeight),
	).toBe(true);
	const box = await popover.boundingBox();
	expect(box.height).toBeLessThanOrEqual(28 * 16);
	await page.keyboard.press('Escape');
	await expect(popover).toBeHidden();
	await expect(details(page, 'A')).toBeFocused();

	// By mouse: the short comment of B, closed by its button
	await details(page, 'B').click();
	const second = page.getByRole('dialog', { name: 'Version #1' });
	await expect(second).toContainText('Raised the retries');
	await second.getByRole('button', { name: 'Close version details' }).click();
	await expect(second).toBeHidden();

	// No comment: none shown, nothing empty
	await details(page, 'C').click();
	const third = page.getByRole('dialog', { name: 'Version #1' });
	await expect(third).toContainText(pathOf(2));
	await expect(third.getByText('Comment', { exact: true })).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(third).toBeHidden();
});

test('Archive: Version details on a phone is a dialog', async ({ page }) => {
	await open(page, '/archive', { width: 375, height: 667 });
	await addNarrow(page, 0);
	await items(page).first().scrollIntoViewIfNeeded();
	await expect(items(page).first()).not.toContainText('rotated the settlement');
	await details(page, 'A').click();
	const dialog = page.getByRole('dialog', { name: 'Version #2' });
	await expect(dialog).toBeVisible();
	const box = await dialog.boundingBox();
	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(375);
	expect(box.y + box.height).toBeLessThanOrEqual(667);
	await dialog.getByRole('button', { name: 'Close version details' }).click();
	await expect(dialog).toBeHidden();
	await expect(details(page, 'A')).toBeFocused();
});

test.describe('by touch', () => {
	test.use({ hasTouch: true });

	test('Archive: Version details by touch', async ({ page }) => {
		await open(page, '/archive', { width: 1100, height: 900 });
		await addWide(page, [0]);
		await details(page, 'A').tap();
		const popover = page.getByRole('dialog', { name: 'Version #2' });
		await expect(popover).toBeVisible();
		await popover.getByRole('button', { name: 'Close version details' }).tap();
		await expect(popover).toBeHidden();
	});
});

test('Time archive: the time asked for and the version found', async ({
	page,
}) => {
	await open(page, '/timeArchive');
	await addWide(page, [0, 1]);
	const first = heads(page).first();
	await expect(first).toContainText('As at');
	await expect(first).toContainText(/Version #\d+ · saved /);
	await expect(page.locator('.tower-table-header')).not.toContainText(
		'rotated the settlement',
	);
	const boxes = await heads(page).evaluateAll((list) =>
		list.map((el) => el.getBoundingClientRect().height),
	);
	for (const height of boxes) expect(height).toBeLessThanOrEqual(120);
	await first
		.getByRole('button', {
			name: new RegExp(`^Change the time of ${pathOf(0)}`),
		})
		.click();
	await expect(
		page.getByRole('dialog').getByText('Choose configuration date'),
	).toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();
	await details(page, 'A').click();
	const popover = page.getByRole('dialog', { name: /^Version #\d+$/ });
	await expect(popover).toContainText('Requested time');
	await expect(popover).toContainText('Saved');
	await page.keyboard.press('Escape');
	await expect(popover).toBeHidden();
});

/** Chooses the Tree of the variables compared, with every group expanded */
const showTree = async (page) => {
	await page
		.getByRole('radiogroup', { name: 'Variables' })
		.getByText('Tree', { exact: true })
		.click();
	// Their names agree on nothing: grouped as asked
	await page.getByRole('button', { name: /^Group by/ }).click();
	await page.getByLabel('Custom separator').fill('.');
	await page.getByRole('button', { name: 'Apply' }).click();
	await page.getByRole('button', { name: 'Expand all groups' }).click();
	return page.getByRole('treegrid', { name: 'Variables compared' });
};

const actionsAtRight = async (scroll, inset = 0.5 * REM) => {
	await expect
		.poll(() =>
			scroll.evaluate((el, padding) => {
				const edge =
					el.getBoundingClientRect().left + el.clientLeft + el.clientWidth;
				const buttons = [...el.querySelectorAll('.tower-actions-button')];
				return buttons.length
					? Math.max(
							...buttons.map((button) =>
								Math.abs(edge - padding - button.getBoundingClientRect().right),
							),
						)
					: Infinity;
			}, inset),
		)
		.toBeLessThan(2);
};

/** Each cell drawn is under the heading of its configuration */
const linedUp = async (tree) => {
	const off = await tree.evaluate((grid) => {
		const place = (el) => el.getBoundingClientRect();
		const headings = [...grid.querySelectorAll('[role=columnheader]')].map(
			place,
		);
		const rows = [...grid.querySelectorAll('[data-variable]')];
		return {
			rows: rows.length,
			most: Math.max(
				...rows.flatMap((row) =>
					[...row.querySelectorAll('[role=gridcell]')].map((cell, index) =>
						Math.max(
							Math.abs(place(cell).x - headings[index + 1].x),
							Math.abs(place(cell).width - headings[index + 1].width),
						),
					),
				),
			),
		};
	});
	expect(off.rows).toBeGreaterThan(0);
	expect(off.most).toBeLessThan(1);
};

for (const [width, height] of [
	[320, 568],
	[375, 667],
	[667, 375],
	[768, 1024],
	[1100, 900],
	[1440, 900],
]) {
	test(`Archive: the tree of four configurations at ${width}x${height}`, async ({
		page,
	}) => {
		await open(page);
		await addWide(page, [0, 1, 2, 3]);
		await page.setViewportSize({ width, height });
		await settled(page);
		const tree = await showTree(page);
		await noPageOverflow(page);
		await actionsAtRight(tree.locator('.tower-treegrid__scroller'));
		const isStacked = await page
			.locator('.tower-compare-tree--stacked')
			.count();
		if (isStacked) {
			const variable = tree.locator('.tower-stacked__variable').first();
			await variable.scrollIntoViewIfNeeded();
			await expect(variable.getByRole('gridcell')).toHaveCount(4);
			const value = variable.locator('.tower-stacked__value').first();
			expect((await value.boundingBox()).width).toBeGreaterThanOrEqual(
				10 * REM,
			);
			// Its menu stays in the card
			const card = await page.locator('.tower-data-card').boundingBox();
			const menu = await variable.getByRole('button').last().boundingBox();
			expect(menu.x + menu.width).toBeLessThanOrEqual(card.x + card.width);
		} else {
			await linedUp(tree);
		}
		// What is chosen for the comparison fits in the window
		await page.getByRole('button', { name: /^Group by/ }).click();
		const form = page.getByRole('form', { name: 'Grouping of variables' });
		await expect(form).toBeVisible();
		await settled(page);
		expect(
			await form.evaluate((el) => el.scrollWidth - el.clientWidth),
		).toBeLessThanOrEqual(0);
		// In a short window the menu scrolls
		const apply = form.getByRole('button', { name: 'Apply' });
		await apply.scrollIntoViewIfNeeded();
		await expect(apply).toBeInViewport();
	});
}

test('Archive: a tree wider than its card scrolls with its headings', async ({
	page,
}) => {
	await open(page);
	await addWide(page, [0, 1, 2, 3]);
	await page.setViewportSize({ width: 900, height: 900 });
	await settled(page);
	await page
		.getByRole('radiogroup', { name: 'View' })
		.getByText('Table', { exact: true })
		.click();
	const tree = await showTree(page);
	await noPageOverflow(page);
	const scroller = tree.locator('.tower-treegrid__scroller');
	const names = tree.locator('[data-variable] .tower-compare-name');
	const left = (await names.first().boundingBox()).x;
	for (const at of [250, 100000, 0]) {
		await scroller.evaluate((el, to) => (el.scrollLeft = to), at);
		await settled(page);
		await linedUp(tree);
		await actionsAtRight(scroller);
		// The names stay where they were
		expect(Math.abs((await names.first().boundingBox()).x - left)).toBeLessThan(
			2,
		);
	}
	// A heading that gets the focus brings its column with it
	await page.getByRole('button', { name: /^Remove D:/ }).focus();
	await settled(page);
	await linedUp(tree);
	expect(await scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
});
