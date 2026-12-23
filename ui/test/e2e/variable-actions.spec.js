import { expect, test } from '@playwright/test';
import {
	addDialog,
	addVariable,
	api,
	choose,
	getAdminToken,
	groupMenu,
	login,
	loginAsAdmin,
	removeVariable,
	variableMenu,
} from './helpers.js';
import {
	addLowerBase,
	baseName,
	serveConstants,
	serveVariables,
	variablesOf,
} from './treeData.js';
import { gestures, measureScroll } from './treeScroll.js';

/*
 * The menu of a variable or a group and the details of a variable, on both
 * pages and in both views. The variables are answered in place of the
 * server's. No secret is real.
 */

const text = (name, value = `of ${name}`) => ({ name, type: 'string', value });
const password = 'database/primary/password';
const odd = ' /odd//Name <b>x</b> ';
const lines = Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n');
const long = `long/${'segment-'.repeat(60)}end`;
const variables = [
	text('application/primary/host'),
	text('database/primary'),
	text('database/primary/host'),
	{
		name: password,
		type: 'password',
		source: { kind: 'configurations', id: '0'.repeat(24), name: 'p' },
	},
	text('database/secondary/host'),
	text('database/secondary/replica/host'),
	{ name: 'lines/list', type: 'list', value: ['alpha', '<i>beta</i>'] },
	{ name: 'lines/text', type: 'text', value: lines },
	text(long),
	text(odd),
	text('top'),
];
const secret = 'fictional-revealed-secret-907';

const pages = [
	{ title: 'Configuration', serve: serveVariables, saves: '/configurations' },
	{ title: 'Constants', serve: serveConstants, saves: '/constantVariables' },
];

let removeBase;
let isConstants = false;
const useBase = async (needed) => {
	if (needed && !isConstants) {
		removeBase = await addLowerBase(
			api,
			await getAdminToken(),
			baseName('Actions'),
		);
	} else if (!needed && isConstants) {
		await removeBase();
	}
	isConstants = needed;
};
test.afterAll(() => useBase(false));

// Tall enough for the tree to draw every row of the few variables
test.use({ viewport: { width: 1280, height: 2400 } });

const grid = (page) => page.getByRole('treegrid');
const row = (page, name) => page.locator(`[data-variable="${name}"]`);
const group = (page, name) =>
	grid(page).getByRole('row', {
		name: new RegExp(`^${name}, \\d+ variables?$`),
	});
const value = (page, name) =>
	page.getByLabel(`Value of ${name}`, { exact: true });
const view = (page, name) =>
	page
		.getByRole('radiogroup', { name: 'View' })
		.getByText(name, { exact: true });
const filter = (page) => page.getByLabel('Filter variables', { exact: true });
const saveBar = (page) => page.getByRole('button', { name: 'Save changes' });
const button = (page, about) =>
	page.getByRole('button', { name: `Actions for ${about}`, exact: true });
const anyMenu = (page) => page.getByRole('menu');
const items = (menu) => menu.getByRole('menuitem');
const details = (page) =>
	page.getByRole('dialog', { name: 'Variable details', exact: true });
/** What a term of the details says. */
const said = (page, term) =>
	details(page)
		.locator('dl > div')
		.filter({
			has: page.locator(`dt:text-matches("^\\\\s*${term}($| content_copy)")`),
		})
		.locator('dd');
const showDetails = async (page, name) => {
	await choose(await variableMenu(page, name), 'Details');
	await expect(details(page)).toBeVisible();
};
const stored = (page) =>
	page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
/** Keeps what is copied, exactly; no browser asks for a permission. */
const catchCopies = (page) =>
	page.addInitScript(() => {
		window.copied = [];
		Object.defineProperty(navigator, 'clipboard', {
			value: { writeText: async (el) => void window.copied.push(el) },
		});
	});
const copied = (page) => page.evaluate(() => window.copied);
/** As by a script: no press outside of the menu, which would close it. */
const clickQuietly = (locator) => locator.evaluate((el) => el.click());
/** Without waiting, and with no focus of its own. */
const typeQuietly = (locator, content) =>
	locator.evaluate((el, next) => {
		el.value = next;
		el.dispatchEvent(new InputEvent('input', { bubbles: true }));
	}, content);

for (const { title, serve, saves } of pages) {
	const constants = title === 'Constants';
	test.describe(title, () => {
		test.beforeEach(async ({ page }) => {
			await useBase(constants);
			await catchCopies(page);
			await loginAsAdmin(page);
		});

		const open = async (page, shown = 'Tree', content = variables) => {
			await serve(page, content);
			await page.goto('/configuration/PROD');
			await expect(row(page, content[0].name)).toBeVisible();
			if (shown === 'Tree') {
				await view(page, 'Tree').click();
				await expect(grid(page)).toBeVisible();
				await page.getByRole('button', { name: 'Expand all groups' }).click();
			}
		};

		for (const shown of ['Table', 'Tree']) {
			test(`copies exact names and removes, undoes and recreates: ${shown}`, async ({
				page,
			}) => {
				await open(page, shown);
				const name = 'database/primary/host';
				const menu = await variableMenu(page, name);
				await expect(items(menu)).toHaveText([
					/Details$/,
					/Copy variable name$/,
					/Remove variable$/,
				]);
				await choose(menu, 'Copy variable name');
				await expect(
					page.getByRole('alert').getByText('Variable name copied'),
				).toBeVisible();
				// The same last part elsewhere, a group of the same path, odd names
				const others = ['database/secondary/host', 'database/primary', odd];
				for (const other of others) {
					await expect(anyMenu(page)).toHaveCount(0);
					await row(page, other).locator('.tower-actions-button').click();
					await choose(anyMenu(page), 'Copy variable name');
				}
				expect(await copied(page)).toEqual([name, ...others]);
				await expect(saveBar(page)).toHaveCount(0);

				// Undoing is in the row and in the menu
				await value(page, name).fill('changed');
				await expect(
					row(page, name).getByRole('button', { name: 'Undo changes' }),
				).toBeVisible();
				await choose(await variableMenu(page, name), 'Undo changes');
				await expect(value(page, name)).toHaveValue(`of ${name}`);
				await expect(saveBar(page)).toHaveCount(0);
				await expect(
					items(await variableMenu(page, name)).filter({ hasText: 'Undo' }),
				).toHaveCount(0);
				await page.keyboard.press('Escape');

				await removeVariable(page, name);
				await expect(row(page, name)).toContainText('will be deleted');
				await expect(value(page, 'database/secondary/host')).toBeVisible();
				const removed = await variableMenu(page, name);
				await expect(items(removed)).toHaveText([
					/Details$/,
					/Copy variable name$/,
					/Recreate variable$/,
				]);
				await choose(removed, 'Recreate variable');
				await expect(value(page, name)).toHaveValue(`of ${name}`);
				await removeVariable(page, name);
				await row(page, name)
					.getByRole('button', { name: 'Recreate variable' })
					.click();
				await expect(value(page, name)).toHaveValue(`of ${name}`);
				await expect(saveBar(page)).toHaveCount(0);

				// One that is new goes at once, and the focus is not lost
				await addVariable(page, 'aaa/new', { value: 'x' });
				await removeVariable(page, 'aaa/new');
				await expect(row(page, 'aaa/new')).toHaveCount(0);
				await expect
					.poll(() => page.evaluate(() => document.activeElement.tagName))
					.not.toBe('BODY');
			});

			test(`details show a variable and change nothing: ${shown}`, async ({
				page,
			}) => {
				await open(page, shown);
				const name = 'database/primary/host';
				await value(page, name).fill('draft');
				await expect(saveBar(page)).toBeVisible();
				await filter(page).fill('primary');
				await expect(row(page, 'top')).toHaveCount(0);
				await expect(row(page, 'application/primary/host')).toBeVisible();
				const before = await stored(page);
				const sent = [];
				page.on('request', (request) => sent.push(request.url()));

				await showDetails(page, name);
				await expect(said(page, 'Full name')).toHaveText(name);
				await expect(said(page, 'Group')).toHaveText('database/primary');
				await expect(said(page, 'Type')).toHaveText('String');
				await expect(said(page, 'State')).toHaveText('Changed, not saved yet');
				await expect(said(page, 'Value')).toHaveText('draft');
				await expect(said(page, 'Forced')).toHaveText(constants ? ['On'] : []);
				await expect(said(page, 'Add if missing')).toHaveText(
					constants ? ['Off'] : [],
				);
				await expect(details(page).locator('input, textarea')).toHaveCount(0);
				await details(page)
					.getByRole('button', { name: 'Copy full variable name' })
					.click();
				expect(await copied(page)).toEqual([name]);
				await page.keyboard.press('Escape');
				await expect(details(page)).toHaveCount(0);
				await expect(button(page, `variable ${name}`)).toBeFocused();

				await expect(value(page, name)).toHaveValue('draft');
				await expect(filter(page)).toHaveValue('primary');
				await expect(row(page, 'top')).toHaveCount(0);
				expect(await stored(page)).toBe(before);
				expect(sent).toEqual([]);

				// Long and odd ones, as text
				await filter(page).fill('');
				await showDetails(page, 'lines/text');
				await expect(said(page, 'Value')).toHaveText(lines, {
					useInnerText: true,
				});
				await details(page).getByRole('button', { name: 'Close' }).click();
				await expect(details(page)).toHaveCount(0);
				await showDetails(page, 'lines/list');
				await expect(details(page).getByRole('listitem')).toHaveText([
					'alpha',
					'<i>beta</i>',
				]);
				await page.keyboard.press('Escape');
				await expect(details(page)).toHaveCount(0);
				for (const other of [long, odd]) {
					await row(page, other).locator('.tower-actions-button').click();
					await choose(anyMenu(page), 'Details');
					expect(await said(page, 'Full name').textContent()).toBe(other);
					expect(
						await details(page)
							.locator('.tower-variable-details__body')
							.evaluate((el) => el.scrollWidth - el.clientWidth),
					).toBe(0);
					await page.keyboard.press('Escape');
					await expect(details(page)).toHaveCount(0);
				}

				// Pending and new ones
				await removeVariable(page, 'top');
				await expect(page.getByRole('dialog')).toHaveCount(0);
				await showDetails(page, 'top');
				await expect(said(page, 'State')).toHaveText(/^Removed/);
				await expect(said(page, 'Group')).toHaveText(/^None/);
				await page.keyboard.press('Escape');
				await expect(details(page)).toHaveCount(0);
				await addVariable(page, 'aaa');
				await showDetails(page, 'aaa');
				await expect(said(page, 'State')).toHaveText('New, not saved yet');
			});

			test(`details never have a password: ${shown}`, async ({ page }) => {
				let reveals = 0;
				await page.route('**/reveal', (route) => {
					reveals++;
					return route.fulfill({ json: { value: secret } });
				});
				await open(page, shown);
				const markup = () =>
					page.evaluate(() =>
						[...document.querySelectorAll('.q-dialog, .q-menu')]
							.map((el) => el.outerHTML)
							.join(),
					);
				const check = async (state, changed = false) => {
					const menu = await variableMenu(page, password);
					await expect(items(menu)).toHaveText([
						/Details$/,
						/Copy variable name$/,
						...(changed ? [/Undo changes$/] : []),
						/Remove variable$/,
					]);
					expect(await markup()).not.toContain(secret);
					await choose(menu, 'Details');
					await expect(said(page, 'Value')).toContainText(state);
					await expect(details(page).getByRole('button')).toHaveCount(2);
					expect(await markup()).not.toContain(secret);
					await page.keyboard.press('Escape');
					await expect(details(page)).toHaveCount(0);
				};
				await check('Saved');
				expect(reveals).toBe(0);

				await row(page, password)
					.getByRole('button', { name: 'Show value' })
					.click();
				await expect(row(page, password)).toContainText(secret);
				await check('Saved');
				await expect(row(page, password)).toContainText(secret);
				expect(reveals).toBe(1);

				await row(page, password)
					.getByRole('button', { name: /^Replace/ })
					.click();
				await expect(value(page, password)).toBeFocused();
				await page.keyboard.type(secret);
				await expect(saveBar(page)).toBeVisible();
				await check('A new value, not saved yet', true);
				await expect(value(page, password)).toHaveValue(secret);
				expect(await copied(page)).toEqual([]);
				expect(await stored(page)).not.toContain(secret);
				await filter(page).fill(secret);
				await expect(page.getByText('No variables match')).toBeVisible();
				expect(reveals).toBe(1);
			});

			test(`a menu closes with its row, and acts on no other: ${shown}`, async ({
				page,
			}) => {
				const many = variablesOf(400, 'small');
				await open(page, shown, many);
				const name = many[1].name;
				await variableMenu(page, name);
				await row(page, name).hover();
				await page.mouse.wheel(0, 9000);
				await expect(anyMenu(page)).toHaveCount(0);
				// The rows stay where they were scrolled to
				const scrolled = () =>
					page.evaluate(() =>
						Math.max(
							...[...document.querySelectorAll('.tower-variables *')].map(
								(el) => el.scrollTop,
							),
						),
					);
				await page.waitForTimeout(300);
				expect(await scrolled()).toBeGreaterThan(3000);
				const seen = page.locator('.tower-actions-button');
				const inView = await seen.evaluateAll((all) =>
					all
						.map((el) => el.getAttribute('aria-label'))
						.filter(
							(label, i) =>
								label.startsWith('Actions for variable') &&
								all[i].getBoundingClientRect().top > 500,
						),
				);
				const other = inView[0].slice('Actions for variable '.length);
				expect(other).not.toBe(name);
				await choose(await variableMenu(page, other), 'Copy variable name');
				expect(await copied(page)).toEqual([other]);
				await expect(anyMenu(page)).toHaveCount(0);

				// Filtered out
				await variableMenu(page, other);
				await typeQuietly(filter(page), many[1].name);
				await expect(row(page, other)).toHaveCount(0);
				await expect(anyMenu(page)).toHaveCount(0);
				await expect
					.poll(() => page.evaluate(() => document.activeElement.tagName))
					.not.toBe('BODY');

				// Another view
				await variableMenu(page, name);
				await clickQuietly(
					page.getByRole('radio', {
						name: shown === 'Tree' ? 'Table' : 'Tree',
						exact: true,
					}),
				);
				await expect(anyMenu(page)).toHaveCount(0);
				await expect(row(page, name)).toBeVisible();

				// Another configuration, with the same names
				await showDetails(page, name);
				await page.evaluate(() => history.back());
				await expect(details(page)).toHaveCount(0);
			});

			test(`a menu follows the permission to change: ${shown}`, async ({
				page,
			}) => {
				await open(page, shown);
				const menu = await variableMenu(page, 'top');
				await expect(items(menu)).toHaveCount(3);
				await page.evaluate(() => {
					const { $pinia } =
						document.querySelector('#q-app').__vue_app__.config
							.globalProperties;
					for (const store of $pinia._s.values()) {
						if ('roles' in store.$state) store.roles = [];
					}
				});
				await expect(items(menu)).toHaveText([
					/Details$/,
					/Copy variable name$/,
				]);
			});
		}

		test('group menu: adds, expands, collapses and copies', async ({
			page,
		}) => {
			await open(page);
			await page.getByRole('button', { name: 'Collapse all groups' }).click();
			await expect(group(page, 'database/primary')).toHaveCount(0);

			const menu = await groupMenu(page, 'database');
			await expect(items(menu)).toHaveText([
				/Add variable$/,
				/Expand descendants$/,
				/Collapse descendants$/,
				/Copy group path$/,
			]);
			await choose(menu, 'Expand descendants');
			await expect(row(page, 'database/primary/host')).toBeVisible();
			await expect(row(page, 'database/secondary/replica/host')).toBeVisible();
			await expect(group(page, 'application')).toHaveAttribute(
				'aria-expanded',
				'false',
			);
			await expect(button(page, 'group database')).toBeFocused();

			await group(page, 'application')
				.getByRole('button', { name: 'Expand application', exact: true })
				.click();
			await choose(await groupMenu(page, 'database'), 'Collapse descendants');
			for (const [name, expanded] of [
				['application', 'true'],
				['database', 'true'],
				['database/primary', 'false'],
				['database/secondary', 'false'],
			]) {
				await expect(group(page, name)).toHaveAttribute(
					'aria-expanded',
					expanded,
				);
			}
			await group(page, 'database/secondary')
				.getByRole('button', { name: 'Expand database/secondary', exact: true })
				.click();
			await expect(group(page, 'database/secondary/replica')).toHaveAttribute(
				'aria-expanded',
				'false',
			);

			// No groups in it, and a variable of the same path
			const inner = await groupMenu(page, 'database/primary');
			await expect(items(inner)).toHaveText([
				/Add variable$/,
				/Copy group path$/,
			]);
			await choose(inner, 'Copy group path');
			await expect(anyMenu(page)).toHaveCount(0);
			await choose(
				await variableMenu(page, 'database/primary'),
				'Copy variable name',
			);
			expect(await copied(page)).toEqual([
				'database/primary',
				'database/primary',
			]);
			await expect(saveBar(page)).toHaveCount(0);

			await choose(await groupMenu(page, 'database/primary'), 'Add variable');
			await expect(
				addDialog(page).getByRole('combobox', { name: 'Parent group' }),
			).toHaveValue('database/primary');
			await page.keyboard.press('Escape');
			await expect(button(page, 'group database/primary')).toBeFocused();

			// While filtered it acts on what is shown, and the filter gives back
			// what was expanded before
			await filter(page).fill('host');
			await choose(await groupMenu(page, 'database'), 'Collapse descendants');
			await expect(group(page, 'database/secondary')).toHaveAttribute(
				'aria-expanded',
				'false',
			);
			await expect(filter(page)).toHaveValue('host');
			await filter(page).fill('');
			await expect(group(page, 'database/secondary')).toHaveAttribute(
				'aria-expanded',
				'true',
			);
		});

		test('a menu closes when its group collapses or the separator changes', async ({
			page,
		}) => {
			await open(page);
			await variableMenu(page, 'database/primary/host');
			await clickQuietly(
				page.getByRole('button', {
					name: 'Collapse database/primary',
					exact: true,
					includeHidden: true,
				}),
			);
			await expect(anyMenu(page)).toHaveCount(0);
			await expect(row(page, 'database/primary/host')).toHaveCount(0);
			// The nearest row left
			await expect(group(page, 'database/primary')).toBeFocused();

			await groupMenu(page, 'database/secondary');
			await page.evaluate(() => {
				[...document.querySelectorAll('button')]
					.find((el) => el.ariaLabel?.startsWith('Group by'))
					.click();
			});
			await page.getByLabel('Custom separator').fill(' ');
			await page.getByRole('button', { name: 'Apply' }).click();
			await expect(group(page, 'database/secondary')).toHaveCount(0);
			await expect(anyMenu(page)).toHaveCount(0);
			await expect(row(page, 'database/secondary/host')).toBeVisible();
			await choose(
				await variableMenu(page, 'database/secondary/host'),
				'Details',
			);
			await expect(said(page, 'Group')).toHaveText(/^None/);
		});

		test('can be used with the keyboard alone', async ({ page }) => {
			await open(page);
			const name = 'database/primary/host';
			await button(page, `variable ${name}`).focus();
			await page.keyboard.press('Enter');
			const item = (label) => page.getByRole('menuitem', { name: label });
			await expect(item('Details')).toBeFocused();
			await expect(button(page, `variable ${name}`)).toHaveAttribute(
				'aria-expanded',
				'true',
			);
			for (const [key, label] of [
				['ArrowDown', 'Copy variable name'],
				['End', 'Remove variable'],
				['ArrowDown', 'Details'],
				['ArrowUp', 'Remove variable'],
				['Home', 'Details'],
			]) {
				await page.keyboard.press(key);
				await expect(item(label)).toBeFocused();
			}
			await page.keyboard.press('Escape');
			await expect(anyMenu(page)).toHaveCount(0);
			await expect(button(page, `variable ${name}`)).toBeFocused();
			await expect(button(page, `variable ${name}`)).toHaveAttribute(
				'aria-expanded',
				'false',
			);
			await page.keyboard.press('Enter');
			await expect(item('Details')).toBeFocused();
			await page.keyboard.press('Enter');
			await expect(details(page)).toBeVisible();
			await expect(details(page).getByRole('heading')).toBeFocused();
			await page.keyboard.press('Escape');
			await expect(details(page)).toHaveCount(0);
			await expect(button(page, `variable ${name}`)).toBeFocused();
			// And out to the row, whose keys go on
			await page.keyboard.press('Escape');
			await expect(row(page, name)).toBeFocused();
			await page.keyboard.press('ArrowDown');
			await expect(row(page, password)).toBeFocused();
		});

		test('a menu closes when the variables are being saved', async ({
			page,
		}) => {
			await open(page);
			await value(page, 'top').fill('changed');
			let answer;
			await page.route(`**${saves}`, async (route) => {
				if (route.request().method() !== 'POST') return route.fallback();
				await new Promise((resolve) => (answer = resolve));
				return route.fulfill({ status: 500, body: '{}' });
			});
			await variableMenu(page, 'top');
			await clickQuietly(
				page.getByRole('button', { name: 'Save changes', includeHidden: true }),
			);
			await expect(anyMenu(page)).toHaveCount(0);
			await expect.poll(() => typeof answer).toBe('function');
			answer();
			await expect(value(page, 'top')).toHaveValue('changed');
		});

		test('measures the menus and details with 10,000 variables', async ({
			page,
		}) => {
			test.skip(!process.env.TOWER_ACTIONS_PROFILE);
			test.setTimeout(120_000);
			await page.setViewportSize({ width: 1440, height: 900 });
			for (const shown of ['Table', 'Tree']) {
				await open(page, shown, variablesOf(10_000, 'small'));
				await expect(page.locator('.q-inner-loading')).toHaveCount(0);
				await page.waitForTimeout(1000);
				const times = await page.evaluate(async () => {
					const frame = () => new Promise(requestAnimationFrame);
					const find = (selector) => document.querySelector(selector);
					const count = (selector) =>
						document.querySelectorAll(selector).length;
					const pause = () =>
						new Promise((resolve) => setTimeout(resolve, 500));
					const result = {
						menus: count('.q-menu'),
						buttons: count('.tower-actions-button'),
						editors: count('.tower-row'),
					};
					// From a click until what it opens is drawn
					const timed = async (what, target, isDone) => {
						const start = performance.now();
						target.click();
						while (!isDone()) {
							await frame();
						}
						await frame();
						(result[what] ??= []).push(Math.round(performance.now() - start));
						await pause();
					};
					const menu = () => find('.tower-actions-menu [role=menuitem]');
					for (let round = 0; round < 5; round++) {
						for (const about of ['variable', 'group']) {
							const button = find(
								`.tower-actions-button[aria-label^="Actions for ${about}"]`,
							);
							if (!button) continue;
							await timed(`${about}Menu`, button, menu);
							if (about === 'group') {
								button.click();
							} else {
								await timed('details', menu(), () =>
									find('.tower-variable-details dl'),
								);
								find('.tower-variable-details .q-card__actions button').click();
							}
							await pause();
						}
					}
					return result;
				});
				if (shown === 'Tree') {
					// The menu closes as its row leaves, and the rows keep up
					await page.locator('.tower-actions-button').nth(4).click();
					await expect(anyMenu(page)).toBeVisible();
					times.scrolledWithMenu = await measureScroll(page, gestures.wheel);
					await expect(anyMenu(page)).toHaveCount(0);
				}
				console.log(
					`TOWER_ACTIONS_PROFILE ${JSON.stringify({ title, shown, ...times })}`,
				);
			}
		});

		test('someone who can only view gets nothing more', async ({ page }) => {
			await login(page, 'viewer', 'viewer-password');
			await expect(page).toHaveURL('/configuration');
			await open(page, 'Tree', variables.slice(1, 5));
			for (const name of ['database/primary/host', password]) {
				await expect(items(await variableMenu(page, name))).toHaveText([
					/Details$/,
					/Copy variable name$/,
				]);
				await page.keyboard.press('Escape');
			}
			await expect(items(await groupMenu(page, 'database'))).toHaveText([
				/Expand descendants$/,
				/Collapse descendants$/,
				/Copy group path$/,
			]);
			await page.keyboard.press('Escape');
			await expect(anyMenu(page)).toHaveCount(0);
			await showDetails(page, password);
			await expect(said(page, 'Value')).toContainText('Saved');
			await expect(page.locator('body')).not.toContainText('application');
		});
	});
}

test('details of a configuration: validation, and variables of constants', async ({
	page,
}) => {
	await useBase(false);
	await loginAsAdmin(page);
	const rule = {
		targetType: 'name',
		targetValue: 'port$',
		targetRegEx: true,
		conditionType: 'value',
		conditionValue: '^\\d+$',
		conditionRegEx: true,
		error: 'Ports must be numbers',
	};
	await serveVariables(
		page,
		[text('admin/port', 'many'), text('admin/shared', 'own'), text('other/x')],
		[rule],
	);
	await page.route(/\/constantVariables\/findLatest/, (route) =>
		route.fulfill({
			json: [
				{
					...text('admin/shared', 'theirs'),
					forced: true,
					addIfAbsent: false,
					sourceBase: 'Environment',
					sourceModel: 'PROD',
				},
				{ ...text('admin/extra'), forced: false, addIfAbsent: true },
			],
		}),
	);
	await page.goto('/configuration/PROD');
	await showDetails(page, 'admin/port');
	await expect(said(page, 'Validation error')).toHaveText(
		'Ports must be numbers',
	);
	await expect(said(page, 'Validation rules')).toHaveText(
		'Value matches ^\\d+$',
	);
	await page.keyboard.press('Escape');
	await expect(details(page)).toHaveCount(0);

	await showDetails(page, 'admin/shared');
	await expect(said(page, 'State')).toHaveText(/^Forced by a constant/);
	await expect(said(page, 'Value')).toHaveText('theirs');
	await expect(said(page, 'Set in the constants of')).toHaveText(
		'Environment PROD',
	);
	await page.keyboard.press('Escape');
	await expect(details(page)).toHaveCount(0);

	// One that is not of this configuration cannot be removed from it
	await expect(items(await variableMenu(page, 'admin/extra'))).toHaveText([
		/Details$/,
		/Copy variable name$/,
	]);
});
