import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
	ADMIN_PASSWORD,
	api,
	getAdminToken,
	loginAsAdmin,
} from '../e2e/helpers.js';
import { must } from './known.js';
import { settled } from './pages.js';
import { CONFIGURATION, LONG_USER } from './seed.js';

/*
 * What has to work on a phone. Each `must` is a requirement of its own: the
 * ones Tower does not meet yet are in known-defects.json.
 */
const PHONE = { width: 375, height: 667 };
const LANDSCAPE = { width: 667, height: 375 };
// What is left of a phone in portrait above its keyboard
const KEYBOARD = { width: 375, height: 330 };
const DESKTOP = { width: 1440, height: 900 };

test.use({ viewport: PHONE, isMobile: true, hasTouch: true });
// What should not be there is waited for as well
const SOON = { timeout: 3000 };

const button = (scope, name) =>
	scope.getByRole('button', { name, exact: true });
const saveBar = (page) => page.locator('.tower-save-bar');
const detail = (page) => page.getByRole('region', { name: 'User details' });
const users = (page) => page.getByRole('list', { name: 'Users' });
// Every section of Settings
const SECTIONS = [
	'Users',
	'Groups',
	'Custom permissions',
	'Authentication',
	'Base models',
	'Promotions',
	'Hooks',
	'Endpoints and templates',
	'LDAP',
	'Vault',
	'SCP',
	'Secrets Manager',
	'Key Vault',
	'Kubernetes',
	'Logs',
];
const unsaved = (page) =>
	page.getByRole('dialog').filter({ hasText: 'Unsaved changes' });
const reachable = (locator) =>
	expect(locator).toBeInViewport({ ratio: 0.95, ...SOON });

/** How much of an element can be seen, in pixels. */
const seen = (locator) =>
	locator.evaluate((el) => {
		const rect = el.getBoundingClientRect();
		let [top, bottom] = [
			Math.max(rect.top, 0),
			Math.min(rect.bottom, innerHeight),
		];
		for (let up = el.parentElement; up; up = up.parentElement) {
			if (getComputedStyle(up).overflowY === 'visible') continue;
			const limit = up.getBoundingClientRect();
			top = Math.max(top, limit.top);
			bottom = Math.min(bottom, limit.bottom);
		}
		return Math.max(bottom - top, 0);
	});

// With links, so that going back stays in Tower
// A link of the navigation: on a phone, in the drawer
const linkTo = async (page, path) => {
	const menu = page.getByRole('button', { name: 'Open navigation' });
	if (await menu.isVisible()) await menu.click();
	await page.locator(`a[href="${path}"]`).first().click();
};

const openUsers = async (page) => {
	await loginAsAdmin(page);
	await linkTo(page, '/settings');
	await expect(users(page)).toBeVisible();
};

const openUser = async (page, name = LONG_USER) => {
	await users(page).getByRole('button', { name }).click();
	await expect(detail(page)).toContainText(name);
};

const editUser = async (page) => {
	await button(detail(page), 'Reset password').click();
	await expect(saveBar(page)).toBeVisible();
};

const created = [];
test.afterEach(async () => {
	if (!created.length) return;
	const token = await getAdminToken();
	for (const id of created.splice(0)) {
		await api('DELETE', `/configurationModels/${id}`, null, token);
	}
});

/** A configuration of its own, for tests that save. */
const configuration = async (name) => {
	const token = await getAdminToken();
	const model = await api(
		'POST',
		'/configurationModels',
		{
			base: 'Region',
			name,
			rules: [],
			restrictions: [],
			options: { hasRestrictions: false, forceComment: false },
		},
		token,
	);
	for (const [index, value] of ['one', 'two'].entries()) {
		await api(
			'POST',
			'/configurations',
			{
				Region: name,
				Environment: 'DEV',
				Application: 'web',
				basedOnVersion: index,
				variables: [
					{ name: 'greeting', type: 'string', value },
					{ name: 'secret', type: 'password', value: `fictional-${value}` },
				],
			},
			token,
		);
	}
	created.push(model._id);
	return `/configuration/${name}/DEV/web`;
};

const unique = (prefix, { project }) =>
	`${prefix}-${project.name}-${Date.now().toString(36)}`.toUpperCase();

test('the value of a variable can be read and edited', async ({
	page,
}, info) => {
	const path = await configuration(unique('EDIT', info));
	await loginAsAdmin(page);
	await page.goto(path);
	await expect(page.getByText('2 variables')).toBeVisible();
	const value = page.getByLabel('Value of greeting');

	const usable = await must('a value is wide enough to edit', async () => {
		await value.scrollIntoViewIfNeeded(SOON);
		await reachable(value);
		expect((await value.boundingBox()).width).toBeGreaterThan(120);
	});
	if (!usable) return;
	await value.fill('changed');
	await reachable(button(page, 'Save changes'));
	await button(page, 'Save changes').click();
	await expect(page.getByText('Version #3', { exact: true })).toBeVisible();
});

test('a password can be revealed and replaced', async ({ page }, info) => {
	const path = await configuration(unique('REVEAL', info));
	await loginAsAdmin(page);
	await page.goto(path);
	const secret = page.getByRole('group', { name: 'Value of secret' });
	await expect(page.getByText('2 variables')).toBeVisible();
	await must('a password can be revealed', async () => {
		// Rows are drawn once in view: its place is brought into view first,
		// as scrolling does
		await page.locator('[data-variable="secret"]').scrollIntoViewIfNeeded(SOON);
		const show = button(secret, 'Show value');
		await show.scrollIntoViewIfNeeded(SOON);
		await reachable(show);
		await show.click(SOON);
		const text = secret.getByText('fictional-two');
		await reachable(text);
		expect((await text.boundingBox()).height).toBeLessThan(60);
	});
});

test('a variable can be added', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto(CONFIGURATION);
	await button(page, 'Add variable').click();
	const panel = page.getByRole('group', { name: 'New variable' });
	await expect(panel).toBeVisible();
	await must('a new variable can be typed and added', async () => {
		for (const name of ['New variable name', 'New variable value']) {
			const field = panel.getByLabel(name, { exact: true });
			await reachable(field);
			expect((await field.boundingBox()).width).toBeGreaterThan(120);
		}
		await reachable(panel.getByRole('button', { name: /Add$/ }));
		await reachable(button(panel, 'Close'));
	});
});

test('a version can be compared and restored', async ({ page }, info) => {
	const path = await configuration(unique('RESTORE', info));
	await loginAsAdmin(page);
	await page.goto(path);
	await button(page, 'History').click();
	const history = page.getByRole('complementary', { name: 'History' });
	await expect(history).toBeVisible();

	const usable = await must('the history is inside the window', async () => {
		await settled(page);
		const { x, width } = await history.boundingBox();
		expect(x).toBeGreaterThanOrEqual(0);
		expect(x + width).toBeLessThanOrEqual(PHONE.width + 1);
		await reachable(button(history, 'Close history'));
	});
	if (!usable) return;
	await history.getByRole('option', { name: /Version #1/ }).click();
	await button(history, 'Restore this version').click();
	await button(page.getByRole('dialog'), 'Restore version').click();
	await expect(page.getByLabel('Value of greeting')).toHaveValue('one');
});

test('variables can be exported and imported', async ({ page }, info) => {
	const path = await configuration(unique('IMPORT', info));
	await loginAsAdmin(page);
	await page.goto(path);
	await expect(page.getByText('2 variables')).toBeVisible();
	const choose = async (name) => {
		await button(page, 'More actions').click();
		await page.getByRole('menuitem', { name }).click();
	};
	const download = page.waitForEvent('download');
	await choose('Export to a file');
	const file = JSON.parse(
		await readFile(await (await download).path(), 'utf8'),
	);
	file.variables.push({ name: 'added', type: 'string', value: 'new' });

	await choose('Import from a file');
	const dialog = page.getByRole('dialog');
	await dialog.locator('input[type=file]').setInputFiles({
		name: 'variables.json',
		mimeType: 'application/json',
		buffer: Buffer.from(JSON.stringify(file)),
	});
	await must('a file can be imported', async () => {
		await reachable(button(dialog, 'Import'));
		await button(dialog, 'Import').click(SOON);
		const summary = dialog.filter({ hasText: 'Import variables?' });
		await reachable(summary.getByRole('button').last());
		await summary.getByRole('button').last().click(SOON);
		await expect(page.getByText('3 variables')).toBeVisible(SOON);
	});
});

test('opening an entity and going back', async ({ page }) => {
	await openUsers(page);
	const search = page.getByRole('textbox', { name: 'Find user' });
	await search.fill('operator-1');
	await expect(users(page).getByRole('button')).toHaveCount(4);
	await openUser(page, 'operator-12');

	await must('the list is out of reach while its detail is shown', async () => {
		await expect(users(page)).toBeHidden(SOON);
		await expect(search).toBeHidden(SOON);
	});
	await must('the focus moves into the opened entity', async () => {
		await expect(
			page.locator('.tower-detail :focus, .tower-detail:focus'),
		).toHaveCount(1, SOON);
	});
	await button(page, 'All users').click();
	await must('the filter and the selection are kept in the list', async () => {
		await expect(search).toHaveValue('operator-1', SOON);
		await expect(
			users(page).getByRole('button', { name: 'operator-12' }),
		).toHaveAttribute('aria-current', 'true', SOON);
	});
	await must('the focus returns to the entity in the list', async () => {
		await expect(
			users(page).getByRole('button', { name: 'operator-12' }),
		).toBeFocused(SOON);
	});
});

test('the browser goes back from an entity to its list', async ({ page }) => {
	await openUsers(page);
	await openUser(page);
	await must(
		'Back returns to the list, and Forward to the entity',
		async () => {
			await page.goBack();
			await expect(users(page)).toBeVisible(SOON);
			await page.goForward();
			await expect(detail(page)).toContainText(LONG_USER, SOON);
		},
	);
});

test('reloading keeps the entity', async ({ page }) => {
	await openUsers(page);
	await openUser(page);
	await page.reload();
	await must('reloading keeps the opened entity', () =>
		expect(detail(page)).toContainText(LONG_USER, SOON),
	);
});

test('turning the phone keeps the changes', async ({ page }) => {
	await page.setViewportSize(DESKTOP);
	await openUsers(page);
	await openUser(page);
	await editUser(page);
	for (const size of [PHONE, LANDSCAPE, PHONE, DESKTOP]) {
		await page.setViewportSize(size);
		await settled(page);
		await expect(detail(page)).toContainText(
			'A temporary password will be generated when you save.',
		);
		await expect(detail(page)).toContainText(LONG_USER);
		await expect(saveBar(page)).toBeVisible();
	}
});

test('changes can be saved at every height', async ({ page }) => {
	await openUsers(page);
	await openUser(page);
	await editUser(page);
	for (const [name, size] of Object.entries({
		'in portrait': PHONE,
		'in landscape': LANDSCAPE,
		'above the keyboard': KEYBOARD,
	})) {
		await page.setViewportSize(size);
		await settled(page);
		await must(`the save bar can be reached ${name}`, async () => {
			await button(saveBar(page), 'Save changes').scrollIntoViewIfNeeded(SOON);
			await reachable(button(saveBar(page), 'Save changes'));
			await reachable(button(saveBar(page), 'Discard'));
		});
		await must(`an entity has room ${name}`, async () => {
			expect(await seen(detail(page))).toBeGreaterThan(size.height * 0.4);
		});
	}
});

test('a list has room in a small window', async ({ page }) => {
	await openUsers(page);
	// 320 × 256 is a desktop of 1280 × 1024 at 400 % (WCAG 1.4.10)
	for (const [width, height] of [
		[375, 667],
		[667, 375],
		[320, 256],
	]) {
		await page.setViewportSize({ width, height });
		await settled(page);
		await must(`a list has room at ${width}x${height}`, async () => {
			const item = users(page).getByRole('button').nth(5);
			await item.scrollIntoViewIfNeeded(SOON);
			expect(await seen(users(page))).toBeGreaterThan(height * 0.3);
		});
	}
});

test('unsaved changes are never left without a question', async ({ page }) => {
	await openUsers(page);
	await openUser(page);
	await editUser(page);
	const kept = async () => {
		await reachable(button(unsaved(page), 'Keep editing'));
		await button(unsaved(page), 'Keep editing').click();
		await expect(unsaved(page)).toBeHidden();
		await expect(detail(page)).toContainText('A temporary password will be');
	};

	await linkTo(page, '/deliveries');
	await expect(unsaved(page)).toBeVisible();
	await must('leaving a user offers to save the changes', () =>
		expect(button(unsaved(page), 'Save changes')).toBeVisible(SOON),
	);
	await kept();

	await page.goBack();
	await kept();
	await expect(page).toHaveURL(/\/settings\/users/);

	await button(page, 'All users').click();
	const told = await must('returning to the list mentions the changes', () =>
		expect(
			unsaved(page).or(users(page).getByText('Unsaved', { exact: true })),
		).toBeVisible(SOON),
	);
	if (told && (await unsaved(page).isVisible())) return kept();
	await users(page).getByRole('button', { name: 'viewer' }).click();
	await button(unsaved(page), 'Keep editing').click();
	await must('keeping the changes shows them again', () =>
		expect(detail(page)).toContainText('A temporary password will be', SOON),
	);
});

test('the browser asks before it drops changes', async ({ page }) => {
	await openUsers(page);
	await openUser(page);
	await editUser(page);
	await must('reloading asks before it drops changes', async () => {
		const asked = page.waitForEvent('dialog', SOON);
		// Not awaited: it goes on when the question is answered
		page.reload().catch(() => undefined);
		const dialog = await asked;
		expect(dialog.type()).toBe('beforeunload');
		await dialog.accept();
	});
});

test('discarding and saving from the question', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/settings/authentication');
	await expect(button(page, 'Add provider')).toBeEnabled();
	await page
		.locator('.tower-entity-item')
		.filter({ hasText: 'Partner sign-in' })
		.click();
	const name = page.getByLabel('Display name', { exact: true });
	await name.fill('Partner sign-in changed');
	await linkTo(page, '/deliveries');
	for (const action of ['Keep editing', 'Discard changes', 'Save changes']) {
		await reachable(button(unsaved(page), action));
	}
	await button(unsaved(page), 'Discard changes').click();
	await expect(page).toHaveURL(/\/deliveries/);
});

test('the result of an authentication test can be read', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/settings/authentication');
	await expect(button(page, 'Add provider')).toBeEnabled();
	await button(page, 'Add provider').click();
	await page.getByRole('button', { name: /Google Allow/ }).click();
	for (const [label, value] of [
		['Display name', 'Phone'],
		['Client ID', 'google-id'],
		['Allowed domains', 'example.com'],
		['Client secret', 'provider-secret'],
	]) {
		await page.getByLabel(label, { exact: true }).fill(value);
	}
	await button(page, 'Test authentication').click();
	await page
		.getByLabel('Administrator password', { exact: true })
		.fill(ADMIN_PASSWORD);
	await reachable(button(page, 'Continue'));
	await button(page, 'Continue').click();
	const result = page.getByText('Authentication successful');
	await expect(result).toBeVisible();
	await must(
		'the result of an authentication test is in one line',
		async () => {
			await result.scrollIntoViewIfNeeded(SOON);
			await reachable(result);
			expect((await result.boundingBox()).height).toBeLessThan(50);
		},
	);
});

test('every area can be opened in both directions', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/deliveries');
	// Loaded, so that the menu button is there to be found
	await expect(page.getByRole('heading', { name: 'Deliveries' })).toBeVisible();
	for (const [name, size] of Object.entries({
		portrait: PHONE,
		landscape: LANDSCAPE,
	})) {
		await page.setViewportSize(size);
		await must(`navigation is named and reachable in ${name}`, async () => {
			const menu = page.getByRole('button', { name: /navigation|menu/i });
			if (await menu.count()) await menu.first().click(SOON);
			const links = page.getByRole('navigation', { name: 'Main' });
			for (const text of ['Configuration', 'Deliveries', 'Archive', 'Bases']) {
				const label = links.getByText(text, { exact: true }).first();
				await label.scrollIntoViewIfNeeded(SOON);
				await reachable(label);
			}
			// Closed again, so that it does not cover the menu button
			if (await menu.count()) await page.keyboard.press('Escape');
		});
	}
});

test('settings areas can be chosen without hidden tabs', async ({ page }) => {
	await openUsers(page);
	await must('every settings area can be seen or opened by name', async () => {
		const tabs = page.getByRole('tab');
		for (let index = 0; index < (await tabs.count()); index++) {
			await reachable(tabs.nth(index));
		}
		// Without tabs: a selector with every section
		const selector = page.getByRole('button', { name: /^Settings section/ });
		if (!(await tabs.count())) {
			await selector.click(SOON);
			const sections = page.getByRole('dialog', { name: 'Settings sections' });
			for (const name of SECTIONS) {
				const item = sections.getByRole('button', { name, exact: true });
				await item.scrollIntoViewIfNeeded(SOON);
				await reachable(item);
			}
			await page.keyboard.press('Escape');
		}
	});
});

test('fields do not make Safari zoom in', async ({ page }) => {
	await loginAsAdmin(page);
	for (const path of ['/settings/users', CONFIGURATION, '/findVariable']) {
		await page.goto(path);
		await expect(page.locator('input').first()).toBeVisible();
		await settled(page);
		// iOS zooms in when a field with smaller text gets the focus
		await must(
			`fields have text of 16 px in ${path.split('/')[1]}`,
			async () => {
				const small = await page.locator('input:visible').evaluateAll((all) =>
					all
						.filter((el) => !/checkbox|radio|file/.test(el.type))
						.map((el) => parseFloat(getComputedStyle(el).fontSize))
						.filter((size) => size < 16),
				);
				expect(small).toEqual([]);
			},
		);
	}
	// That must not be solved by forbidding people to zoom
	expect(
		await page.locator('meta[name=viewport]').getAttribute('content'),
	).not.toMatch(/user-scalable|maximum-scale/);
});

test('signing in', async ({ page }) => {
	await page.goto('/login');
	for (const size of [PHONE, KEYBOARD, LANDSCAPE]) {
		await page.setViewportSize(size);
		const submit = page.getByRole('button', { name: /sign in/i }).first();
		await submit.scrollIntoViewIfNeeded();
		await reachable(submit);
	}
	await loginAsAdmin(page);
});
