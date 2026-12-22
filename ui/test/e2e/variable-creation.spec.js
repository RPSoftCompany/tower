import { expect, test } from '@playwright/test';
import {
	addDialog,
	addVariable,
	api,
	getAdminToken,
	login,
	loginAsAdmin,
} from './helpers.js';
import {
	addLowerBase,
	baseName,
	serveConstants,
	serveVariables,
	variablesOf,
} from './treeData.js';

/*
 * Adding variables with the dialog, on both pages: level by level or by the
 * full name. The variables are answered in place of the server's, and what is
 * saved is read from the request.
 */

const text = (name) => ({ name, type: 'string', value: `of ${name}` });
const variables = [
	text('application/primary/host'),
	text('database/primary'),
	text('database/primary/host'),
	{
		name: 'database/primary/password',
		type: 'password',
		source: { kind: 'configuration', id: '0'.repeat(24), name: 'p' },
	},
	text('database/secondary/host'),
	text('top'),
];
const secret = 'fictional-created-secret-861';

const pages = [
	{
		title: 'Configuration',
		serve: serveVariables,
		saves: '/configurations',
		dialog: 'Add variable',
	},
	{
		title: 'Constants',
		serve: serveConstants,
		saves: '/constantVariables',
		dialog: 'Add constant variable',
	},
];

let removeBase;
let isConstants = false;
// The path of an environment is one of constants while there is a lower base
const useBase = async (needed) => {
	if (needed && !isConstants) {
		removeBase = await addLowerBase(
			api,
			await getAdminToken(),
			baseName('Creation'),
		);
	} else if (!needed && isConstants) {
		await removeBase();
	}
	isConstants = needed;
};
test.afterAll(() => useBase(false));

test.use({ viewport: { width: 1280, height: 1100 } });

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
const opener = (page) =>
	page.getByRole('button', { name: 'Add variable', exact: true });

const mode = (page, name) =>
	addDialog(page).getByText(name, { exact: true }).click();
const field = (page, name) => addDialog(page).getByLabel(name, { exact: true });
const parent = (page) =>
	addDialog(page).getByRole('combobox', { name: 'Parent group' });
const fullName = (page) => addDialog(page).getByTestId('full-name');
const submit = (page) =>
	addDialog(page).getByRole('button', { name: 'Add variable', exact: true });
const levels = (page) => addDialog(page).getByRole('listitem');
const addNested = async (page, ...names) => {
	for (const name of names) {
		await addDialog(page)
			.getByRole('button', { name: 'Add nested group' })
			.click();
		await page.keyboard.type(name);
	}
};
const chooseParent = async (page, search, path) => {
	await parent(page).fill(search);
	await page.getByRole('option', { name: path, exact: true }).click();
};
const stored = (page) =>
	page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));

for (const { title, serve, saves, dialog } of pages) {
	test.describe(title, () => {
		test.beforeEach(async ({ page }) => {
			await useBase(title === 'Constants');
			await loginAsAdmin(page);
		});

		const open = async (page, shown = 'Tree', content = variables) => {
			await serve(page, content);
			await page.goto('/configuration/PROD');
			await expect(row(page, content[0].name)).toBeVisible();
			if (shown === 'Tree') {
				await view(page, 'Tree').click();
				await expect(grid(page)).toBeVisible();
			}
		};
		const expandAll = (page) =>
			page.getByRole('button', { name: 'Expand all groups' }).click();
		const newIn = async (page, path) => {
			await group(page, path).hover();
			await page
				.getByRole('button', { name: `New variable in ${path}`, exact: true })
				.click();
			await expect(addDialog(page)).toBeVisible();
		};
		const save = async (page) => {
			await page.route(`**${saves}`, (route) =>
				route.request().method() === 'POST'
					? route.fulfill({ status: 500, body: '{}' })
					: route.fallback(),
			);
			const sent = page.waitForRequest(
				(request) =>
					request.method() === 'POST' && request.url().endsWith(saves),
			);
			await saveBar(page).click();
			return (await sent).postDataJSON().variables;
		};

		test('adds a variable below a group, in new groups of its own', async ({
			page,
		}) => {
			await open(page);
			await group(page, 'database')
				.getByRole('button', { name: 'Expand database', exact: true })
				.click();
			await newIn(page, 'database/primary');
			await expect(
				page.getByRole('dialog', { name: dialog, exact: true }),
			).toBeVisible();
			await expect(field(page, 'Guided')).toBeChecked();
			await expect(parent(page)).toHaveValue('database/primary');
			await expect(field(page, 'Variable name')).toBeFocused();
			await expect(submit(page)).toBeDisabled();

			// Levels are added, changed and removed
			await addNested(page, 'pool', 'extra', 'connection');
			await field(page, 'Nested group 1').fill('replica');
			await addDialog(page)
				.getByRole('button', { name: 'Remove nested group 2' })
				.click();
			await expect(field(page, 'Nested group 2')).toBeFocused();
			await expect(field(page, 'Nested group 2')).toHaveValue('connection');
			await field(page, 'Variable name').fill('timeout');
			const name = 'database/primary/replica/connection/timeout';
			await expect(fullName(page)).toHaveText(name);
			await field(page, 'Value').fill('30');
			await submit(page).click();
			await expect(addDialog(page)).toHaveCount(0);

			// Its groups are there, expanded, and its row has the focus
			await expect(row(page, name)).toBeFocused();
			await expect(row(page, name)).toBeInViewport();
			await expect(group(page, 'database/primary/replica')).toHaveAttribute(
				'aria-expanded',
				'true',
			);
			await expect(value(page, name)).toHaveValue('30');
			await view(page, 'Table').click();
			await expect(value(page, name)).toHaveValue('30');

			const sent = await save(page);
			expect(sent.map((el) => el.name).sort()).toEqual(
				[...variables.map((el) => el.name), name].sort(),
			);
			expect(sent.find((el) => el.name === name)).toMatchObject({
				type: 'string',
				value: '30',
			});
		});

		test('finds a parent whatever the filter; the root is one too', async ({
			page,
		}) => {
			await open(page);
			await filter(page).fill('top');
			await expect(group(page, 'database')).toHaveCount(0);
			await opener(page).click();
			await expect(parent(page)).toHaveValue('Root (no group)');
			await parent(page).click();
			const options = page.getByRole('option');
			// Groups by their whole path; variables are none, also of the same name
			await expect(options).toHaveText([
				'Root (no group)',
				'application',
				'application/primary',
				'database',
				'database/primary',
				'database/secondary',
			]);
			await page.keyboard.press('Escape');
			await expect(addDialog(page)).toBeVisible();
			await chooseParent(page, 'PRIMARY', 'application/primary');
			await field(page, 'Variable name').fill('top');
			await expect(fullName(page)).toHaveText('application/primary/top');
			await chooseParent(page, 'root', 'Root (no group)');
			await field(page, 'Variable name').fill('topmost');
			await expect(fullName(page)).toHaveText('topmost');
			await submit(page).click();
			await expect(row(page, 'topmost')).toBeFocused();
			await expect(row(page, 'topmost')).toHaveAttribute('aria-level', '1');
			await expect(filter(page)).toHaveValue('top');
		});

		test('changes between Guided and Full name without changing anything', async ({
			page,
		}) => {
			await open(page);
			await newIn(page, 'database');
			await addNested(page, 'primary', ' new one ');
			await field(page, 'Variable name').fill('a.*b ');
			await addDialog(page).getByRole('combobox', { name: /^Type/ }).click();
			await page.getByRole('option', { name: 'Number', exact: true }).click();
			await field(page, 'Value').fill('42');
			if (title === 'Constants') {
				await field(page, 'Forced').uncheck();
			}

			await mode(page, 'Full name');
			const name = 'database/primary/ new one /a.*b ';
			await expect(field(page, 'Full variable name')).toHaveValue(name);
			await expect(levels(page)).toHaveText([
				'database',
				'/primary',
				'/ new one new group',
				'/a.*b',
			]);
			await expect(addDialog(page)).toContainText(
				'starts or ends with a space',
			);

			// Back in the deepest group there is
			await mode(page, 'Guided');
			await expect(parent(page)).toHaveValue('database/primary');
			await expect(field(page, 'Nested group 1')).toHaveValue(' new one ');
			await expect(field(page, 'Variable name')).toHaveValue('a.*b ');
			expect(await fullName(page).textContent()).toBe(name);

			// A group without a name is no level of Guided: it stays as entered
			await mode(page, 'Full name');
			await field(page, 'Full variable name').fill('database//x///y');
			await expect(field(page, 'Guided')).toBeDisabled();
			await expect(addDialog(page)).toContainText('Guided cannot show this');
			await expect(levels(page)).toHaveText([
				'database',
				'/(empty)new group',
				'/xnew group',
				'/(empty)new group',
				'/(empty)new group',
				'/y',
			]);
			await expect(field(page, 'Value')).toHaveValue('42');
			await submit(page).click();
			await expect(row(page, 'database//x///y')).toBeFocused();
			const added = (await save(page)).find(
				(el) => el.name === 'database//x///y',
			);
			expect(Number(added.value)).toBe(42);
			expect(added.type).toBe('number');
			if (title === 'Constants') {
				expect(added).toMatchObject({ forced: false, addIfAbsent: true });
			}
		});

		test('says which part a separator would split, and adds it as a full name', async ({
			page,
		}) => {
			await open(page);
			await newIn(page, 'database');
			await addNested(page, 'x/y');
			await field(page, 'Variable name').fill('port');
			const error = addDialog(page).getByText(
				'“/” would split this name into database › x › y › port',
			);
			await expect(error).toBeVisible();
			await expect(field(page, 'Nested group 1')).toHaveAttribute(
				'aria-invalid',
				'true',
			);
			await expect(submit(page)).toBeDisabled();
			await expect(fullName(page)).toHaveText('database/x/y/port');
			await field(page, 'Nested group 1').fill('');
			await expect(addDialog(page)).toContainText(
				'Enter a name for this group, or remove it',
			);
			await expect(submit(page)).toBeDisabled();
			await field(page, 'Nested group 1').fill('x/y');

			// The same name is fine as a full name, and Guided then shows its levels
			await mode(page, 'Full name');
			await expect(submit(page)).toBeEnabled();
			await mode(page, 'Guided');
			await expect(field(page, 'Nested group 1')).toHaveValue('x');
			await expect(field(page, 'Nested group 2')).toHaveValue('y');
			await submit(page).click();
			await expect(row(page, 'database/x/y/port')).toBeFocused();
		});

		test('uses a custom separator of several characters literally', async ({
			page,
		}) => {
			await open(page, 'Tree', [
				text('a.*b.*c'),
				text('a.b'),
				text('axb'),
				text('/x/y'),
			]);
			await page.getByRole('button', { name: /^Group by/ }).click();
			await page.getByLabel('Custom separator').fill('.*');
			await page.getByRole('button', { name: 'Apply' }).click();
			await newIn(page, 'a');
			await expect(addDialog(page)).toContainText(
				'Groups are separated by “.*”, your custom separator.',
			);
			await addNested(page, 'n/m');
			await field(page, 'Variable name').fill('.');
			await expect(fullName(page)).toHaveText('a.*n/m.*.');
			await submit(page).click();
			await expect(row(page, 'a.*n/m.*.')).toBeFocused();
			await expect(row(page, 'a.*n/m.*.')).toHaveAttribute('aria-level', '3');
			await page.evaluate(() => localStorage.clear());
		});

		test('refuses the name of a variable, not of a group, and recreates a removed one', async ({
			page,
		}) => {
			await open(page);
			await newIn(page, 'database');
			await field(page, 'Variable name').fill('primary');
			const taken = addDialog(page).getByText(
				'A variable with this name already exists',
			);
			await expect(taken).toBeVisible();
			await expect(submit(page)).toBeDisabled();
			await field(page, 'Variable name').press('Enter');
			await expect(addDialog(page)).toBeVisible();
			// Only a group has this name; and the same last part is fine elsewhere
			await field(page, 'Variable name').fill('secondary');
			await expect(taken).toHaveCount(0);
			await field(page, 'Variable name').press('Enter');
			await expect(row(page, 'database/secondary')).toBeFocused();
			await expect(group(page, 'database/secondary')).toBeVisible();

			// Also when the filter hides it
			await filter(page).fill('application');
			await opener(page).click();
			await mode(page, 'Full name');
			await field(page, 'Full variable name').fill('top');
			await expect(taken).toBeVisible();
			await page.keyboard.press('Escape');
			await filter(page).fill('');

			// Removed, not saved yet: entered again, it replaces what was removed
			await page
				.getByRole('button', { name: 'Remove top', exact: true })
				.click();
			await page
				.getByRole('dialog')
				.getByRole('button', { name: 'Remove' })
				.click();
			await expect(row(page, 'top')).toContainText('will be deleted');
			await addVariable(page, 'top', { value: 'again' });
			await expect(row(page, 'top')).toHaveCount(1);
			await expect(value(page, 'top')).toHaveValue('again');
			const sent = await save(page);
			expect(sent.filter((el) => el.name === 'top')).toHaveLength(1);
		});

		test('keeps the filter, and says when it hides the new variable', async ({
			page,
		}) => {
			for (const shown of ['Tree', 'Table']) {
				const name = `database/hidden-by-${shown}`;
				await open(page, shown);
				await expandIfTree(page, shown);
				await value(page, 'top').fill('draft');
				await filter(page).fill('application');
				await expect(row(page, 'top')).toHaveCount(0);
				await addVariable(page, name, { value: 'x' });
				const notice = page.getByRole('alert').filter({ hasText: name });
				await expect(notice).toContainText('was added. The filter hides it.');
				await expect(filter(page)).toHaveValue('application');
				await expect(row(page, name)).toHaveCount(0);
				await expect(opener(page)).toBeFocused();
				await notice.getByRole('button', { name: 'Clear filter' }).click();
				await expect(filter(page)).toHaveValue('');
				await expect(row(page, name)).toBeInViewport();
				await expect(value(page, 'top')).toHaveValue('draft');
				await page.evaluate(() => localStorage.clear());
			}
		});
		const expandIfTree = async (page, shown) => {
			if (shown === 'Tree') {
				await expandAll(page);
			}
		};

		test('leaves nothing behind when cancelled', async ({ page }) => {
			await open(page);
			await filter(page).fill('database');
			await expect(group(page, 'application')).toHaveCount(0);
			const before = await stored(page);
			for (const cancel of [
				() => page.keyboard.press('Escape'),
				() => addDialog(page).getByRole('button', { name: 'Cancel' }).click(),
			]) {
				await newIn(page, 'database');
				await addNested(page, 'temporary');
				await field(page, 'Variable name').fill('timeout');
				await field(page, 'Value').fill('1');
				await cancel();
				await expect(addDialog(page)).toHaveCount(0);
				await expect(
					page.getByRole('button', {
						name: 'New variable in database',
						exact: true,
					}),
				).toBeFocused();
				await expect(group(page, 'database/temporary')).toHaveCount(0);
			}
			await expect(saveBar(page)).toHaveCount(0);
			await expect(filter(page)).toHaveValue('database');
			expect(await stored(page)).toBe(before);
			// Opened again it is empty
			await newIn(page, 'database');
			await expect(field(page, 'Nested group 1')).toHaveCount(0);
			await expect(field(page, 'Variable name')).toHaveValue('');
			await expect(field(page, 'Value')).toHaveValue('');
		});

		test('asks for a separator when the names have none', async ({ page }) => {
			await open(page, 'Tree', [text('alpha'), text('beta')]);
			const before = await stored(page);
			await opener(page).click();
			await expect(parent(page)).toHaveCount(0);
			await expect(
				addDialog(page).getByRole('button', { name: 'Add nested group' }),
			).toHaveCount(0);
			await field(page, 'Variable name').fill('gamma');
			await expect(submit(page)).toBeEnabled();

			await field(page, 'Separator').fill('::');
			await addNested(page, 'group');
			await expect(fullName(page)).toHaveText('group::gamma');
			await page.keyboard.press('Escape');
			await expect(addDialog(page)).toHaveCount(0);
			expect(await stored(page)).toBe(before);

			// At the root none is needed, and none is chosen
			await opener(page).click();
			await field(page, 'Separator').fill('::');
			await field(page, 'Variable name').fill('gamma');
			await submit(page).click();
			await expect(row(page, 'gamma')).toBeFocused();
			expect(await stored(page)).toBe(before);

			await opener(page).click();
			await field(page, 'Separator').fill('::');
			await addNested(page, 'group');
			await field(page, 'Variable name').fill('delta');
			await submit(page).click();
			await expect(row(page, 'group::delta')).toBeFocused();
			await expect(
				page.getByRole('button', { name: 'Group by: Custom “::”' }),
			).toBeVisible();
			await page.evaluate(() => localStorage.clear());
		});

		test('says when a name gives the others a common separator', async ({
			page,
		}) => {
			await open(page, 'Table', [text('app-one'), text('other')]);
			await opener(page).click();
			// Entered whole where the names are shown whole
			await expect(field(page, 'Full name')).toBeChecked();
			await field(page, 'Full variable name').fill('app-two');
			await expect(addDialog(page)).toContainText(
				'With this name “-” becomes the common separator',
			);
			await expect(levels(page)).toHaveText(['appnew group', '-two']);
			await submit(page).click();
			await expect(addDialog(page)).toHaveCount(0);
			await expect(row(page, 'app-two')).toBeInViewport();
			await expect(opener(page)).toBeFocused();
			await view(page, 'Tree').click();
			await expect(group(page, 'app')).toBeVisible();
		});

		test('keeps a new password out of names, filter, storage and requests', async ({
			page,
		}) => {
			let reveals = 0;
			page.on('request', (request) => {
				if (new URL(request.url()).pathname.endsWith('/reveal')) reveals++;
			});
			await open(page);
			await newIn(page, 'database');
			await addDialog(page).getByRole('combobox', { name: /^Type/ }).click();
			await page.getByRole('option', { name: 'Password', exact: true }).click();
			await field(page, 'Value').fill(secret);
			await expect(field(page, 'Value')).toHaveAttribute('type', 'password');
			await field(page, 'Variable name').fill('token');
			await parent(page).click();
			await expect(page.getByRole('option')).not.toHaveCount(0);
			await page.keyboard.press('Escape');
			await mode(page, 'Full name');
			await mode(page, 'Guided');
			// Everything but the masked field itself
			const markup = () =>
				page.evaluate(() => {
					const copy = document.body.cloneNode(true);
					copy
						.querySelectorAll('input[type=password]')
						.forEach((el) => el.removeAttribute('value'));
					return copy.outerHTML;
				});
			expect(await markup()).not.toContain(secret);
			await submit(page).click();

			const name = 'database/token';
			await expect(value(page, name)).toHaveValue(secret);
			await expect(value(page, name)).toHaveAttribute('type', 'password');
			expect(await markup()).not.toContain(secret);
			expect(await stored(page)).not.toContain(secret);
			await filter(page).fill(secret);
			await expect(page.getByText('No variables match')).toBeVisible();
			await filter(page).fill('token');
			await expect(value(page, name)).toHaveValue(secret);
			expect(reveals).toBe(0);

			// Not left in the dialog either
			await opener(page).click();
			await expect(field(page, 'Value')).toHaveValue('');
		});

		test('someone who can only view cannot add variables', async ({ page }) => {
			await page.context().clearCookies();
			await login(page, 'viewer', 'viewer-password');
			await expect(page).toHaveURL('/configuration');
			await open(page);
			await expandAll(page);
			await expect(group(page, 'database/primary')).toBeVisible();
			await expect(
				page.getByRole('button', { name: /^Add (first )?variable/ }),
			).toHaveCount(0);
			await expect(
				page.getByRole('button', { name: /^New variable/ }),
			).toHaveCount(0);
		});

		test('can be used with the keyboard alone', async ({ page }) => {
			await open(page);
			await grid(page).focus();
			await page.keyboard.press('Home');
			await page.keyboard.press('ArrowDown');
			await expect(group(page, 'database')).toBeFocused();
			await page.keyboard.press('Tab');
			await page.keyboard.press('Tab');
			await page.keyboard.press('Enter');
			await expect(field(page, 'Variable name')).toBeFocused();
			await page.keyboard.type('zone');

			// Back over adding a group to the parent, and to the way of entering
			await page.keyboard.press('Shift+Tab');
			await page.keyboard.press('Enter');
			await expect(field(page, 'Nested group 1')).toBeFocused();
			await page.keyboard.type('eu');
			await page.keyboard.press('Tab');
			await page.keyboard.press('Enter');
			await expect(
				addDialog(page).getByRole('button', { name: 'Add nested group' }),
			).toBeFocused();
			await page.keyboard.press('Shift+Tab');
			await expect(parent(page)).toBeFocused();
			await page.keyboard.type('secondary');
			await expect(page.getByRole('option')).toHaveCount(1);
			await page.keyboard.press('ArrowDown');
			await page.keyboard.press('Enter');
			await expect(fullName(page)).toHaveText('database/secondary/zone');
			await page.keyboard.press('Shift+Tab');
			await expect(field(page, 'Guided')).toBeFocused();
			await page.keyboard.press('ArrowRight');
			await expect(field(page, 'Full variable name')).toHaveValue(
				'database/secondary/zone',
			);
			await page.keyboard.press('Tab');
			await page.keyboard.press('Enter');
			await expect(row(page, 'database/secondary/zone')).toBeFocused();
		});

		test('measures the dialog with 10,000 variables', async ({ page }) => {
			test.skip(!process.env.TOWER_CREATION_PROFILE);
			const measure = () =>
				page.evaluate(async () => {
					const frame = () => new Promise(requestAnimationFrame);
					const find = (selector) => document.querySelector(selector);
					const all = (selector) => document.querySelectorAll(selector);
					const result = {};
					// From an input until what it changes is drawn
					const timed = async (what, act, isDone) => {
						const start = performance.now();
						act();
						while (!isDone()) {
							await frame();
						}
						await frame();
						(result[what] ??= []).push(Math.round(performance.now() - start));
						await new Promise((resolve) => setTimeout(resolve, 400));
					};
					const type = (field, content) => {
						field.focus();
						field.value = content;
						field.dispatchEvent(new InputEvent('input', { bubbles: true }));
					};
					const named = (label) =>
						find(`[role=dialog] input[aria-label="${label}"]`);
					const shownName = () =>
						find('[data-testid=full-name]')?.textContent ?? '';
					const submit = () => find('[role=dialog] [type=submit]').click();

					await timed(
						'open',
						() =>
							[...all('button')]
								.find((el) => el.textContent.includes('Add variable'))
								.click(),
						() => find('[data-testid=full-name]'),
					);
					if (!named('Parent group')) {
						// No separator: each name is compared with all the others
						for (const part of ['p', 'pl', 'pla', 'plai', 'plain']) {
							await timed(
								'previewWithoutSeparator',
								() => type(named('Variable name'), part),
								() => shownName() === part,
							);
						}
						await timed(
							'addWithoutSeparator',
							submit,
							() => document.activeElement?.dataset.variable === 'plain',
						);
						return result;
					}
					await timed(
						'listParents',
						() => named('Parent group').click(),
						() => all('[role=option]').length > 1,
					);
					result.optionsDrawn = all('[role=option]').length;
					const path = 'area-00077/service-3';
					await timed(
						'searchParents',
						() => type(named('Parent group'), path),
						() => all('[role=option]').length === 1,
					);
					await timed(
						'chooseParent',
						() => find('[role=option]').click(),
						() => shownName().startsWith(path),
					);
					for (const part of ['t', 'ti', 'tim', 'time', 'timeo']) {
						await timed(
							'preview',
							() => type(named('Variable name'), part),
							() => shownName().endsWith(`/${part}`),
						);
					}
					await timed(
						'toFullName',
						() => find('[role=dialog] input[value=full]').click(),
						() => named('Full variable name'),
					);
					for (const part of ['x/y', 'x/y/z', 'x/y/zz']) {
						await timed(
							'fullPreview',
							() => type(named('Full variable name'), `${path}/${part}`),
							() =>
								[...all('[role=dialog] li')].at(-1)?.textContent ===
								`/${part.split('/').at(-1)}`,
						);
					}
					await timed(
						'add',
						submit,
						() => document.activeElement?.dataset.variable === `${path}/x/y/zz`,
					);
					result.rowsDrawn = all('[role=treegrid] [data-variable]').length;
					return result;
				});

			const content = {
				grouped: variablesOf(10_000, 'small').map((el) => ({
					...el,
					name: el.name.replaceAll('key-', 'key'),
				})),
				flat: Array.from({ length: 10_000 }, (_, i) => text(`setting${i}`)),
			};
			for (const [shape, many] of Object.entries(content)) {
				await serve(page, many);
				await page.goto('/configuration/PROD');
				await view(page, 'Tree').click();
				await expect(grid(page)).toBeVisible();
				if (shape === 'grouped') {
					await page.getByRole('button', { name: /^Group by/ }).click();
					await page.getByLabel('Custom separator').fill('/');
					await page.getByRole('button', { name: 'Apply' }).click();
				}
				await page.waitForTimeout(500);
				console.log('CREATION', title, shape, JSON.stringify(await measure()));
				await page.evaluate(() => localStorage.clear());
				await page.unrouteAll();
			}
		});
	});
}

test('the first variable of an empty configuration gets the focus', async ({
	page,
}) => {
	await useBase(false);
	await loginAsAdmin(page);
	await serveVariables(page, []);
	await page.route(/\/configurations\?filter=/, (route) =>
		route.fulfill({ json: [] }),
	);
	await page.route(/\/configurations\/count\?filter=/, (route) =>
		route.fulfill({ json: 0 }),
	);
	await page.goto('/configuration/PROD');
	await addVariable(page, 'first', {
		value: 'one',
		opener: 'Add first variable',
	});
	await expect(value(page, 'first')).toHaveValue('one');
	await expect(value(page, 'first')).toBeFocused();
});
