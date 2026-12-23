import { expect, test } from '@playwright/test';
import { loginAsAdmin } from '../e2e/helpers.js';
import { settled } from './pages.js';
import { LONG_USER, PROVIDER } from './seed.js';

/*
 * The shared list and detail of settings (settingsMasterDetail) and what is
 * inside it: the address of an entity (?item=), Back and Forward, reload,
 * focus, unsaved changes, credentials, the save bar and dialogs.
 */
const PHONE = { width: 375, height: 667 };

// Every settings page with a list and the chosen entity
const PAGES = [
	['Users', '/settings/users', LONG_USER, 'User details', 'All users'],
	[
		'Groups',
		'/settings/groups',
		'Platform readers',
		'Group details',
		'All groups',
	],
	[
		'Custom permissions',
		'/settings/permissions',
		'Region',
		'Base details',
		'All bases',
	],
	[
		'Authentication',
		'/settings/authentication',
		PROVIDER,
		'Provider details',
		'All providers',
	],
	[
		'Promotions',
		'/settings/promotions',
		'Environment',
		'Base details',
		'All bases',
	],
	['Hooks', '/settings/hooks', 'After create', 'Event details', 'All models'],
	[
		'Endpoints',
		'/settings/endpointsAndTemplates',
		'application-settings',
		'Endpoint details',
		'All endpoints',
	],
	[
		'SCP',
		'/settings/connections/scp',
		'config-distribution',
		'Server connection',
		'All connections',
	],
	[
		'Secrets Manager',
		'/settings/connections/aws',
		'eu-west-1',
		'AWS Secrets Manager connection',
		'All connections',
	],
	[
		'Key Vault',
		'/settings/connections/azure',
		'settlement-production-kv',
		'Azure Key Vault connection',
		'All connections',
	],
	[
		'Kubernetes',
		'/settings/connections/kubernetes',
		'payments-settlement-production',
		'Kubernetes connection',
		'All connections',
	],
].map(([name, path, item, detail, back]) => ({
	name,
	path,
	item,
	detail,
	back,
}));

const item = (page, text) =>
	page.locator('.tower-entity-item').filter({ hasText: text }).first();
const region = (page, name) => page.getByRole('region', { name, exact: true });
const button = (scope, name) =>
	scope.getByRole('button', { name, exact: true });
const withItem = /[?&]item=[^&]+/;
const focusedIn = (locator) =>
	locator.evaluate((el) => el.contains(document.activeElement));

const open = async (page, target) => {
	await loginAsAdmin(page);
	await page.goto(target.path);
	await expect(item(page, target.item)).toBeVisible();
};

test.describe('on a phone', () => {
	test.use({ viewport: PHONE, isMobile: true, hasTouch: true });

	for (const target of PAGES) {
		test(`${target.name}: an entity has its own address`, async ({ page }) => {
			await open(page, target);
			const detail = region(page, target.detail);
			await expect(detail).toBeHidden();

			// Opened: the list is out of reach, the focus in the entity
			await item(page, target.item).click();
			await expect(detail).toBeVisible();
			await expect(page).toHaveURL(withItem);
			await expect(item(page, target.item)).toBeHidden();
			expect(await focusedIn(detail)).toBe(true);
			const address = page.url();

			// Reloaded, then a link to it: the same entity
			await page.reload();
			await expect(detail).toBeVisible();
			await expect(page).toHaveURL(address);

			// Back: the list, with the focus on the entity left
			await page.goBack();
			await expect(item(page, target.item)).toBeVisible();
			await expect(detail).toBeHidden();
			await expect(page).not.toHaveURL(withItem);
			await expect(item(page, target.item)).toBeFocused();

			// Forward, and the Back button of the page
			await page.goForward();
			await expect(detail).toBeVisible();
			await expect(page).toHaveURL(address);
			await button(page, target.back).click();
			await expect(item(page, target.item)).toBeVisible();
			await expect(page).not.toHaveURL(withItem);
		});

		test(`${target.name}: an address without an entity shows the list`, async ({
			page,
		}) => {
			await loginAsAdmin(page);
			// Invalid, deleted or not allowed: told, and the list is shown
			await page.goto(`${target.path}?item=6b0000000000000000000000`);
			await expect(
				page.getByText(/does not exist, or cannot be shown/),
			).toBeVisible();
			await expect(item(page, target.item)).toBeVisible();
			await expect(page).not.toHaveURL(withItem);
		});
	}

	test('leaving an entity with unsaved changes asks first', async ({
		page,
	}) => {
		const users = PAGES[0];
		await open(page, users);
		await item(page, LONG_USER).click();
		const detail = region(page, users.detail);
		const question = page
			.getByRole('dialog')
			.filter({ hasText: 'Unsaved changes' });
		await button(detail, 'Reset password').click();
		await expect(detail).toContainText('A temporary password will be');

		// Back of the browser: Keep editing stays, with the changes
		await page.goBack();
		await expect(question).toBeVisible();
		await expect(button(question, 'Save changes')).toBeVisible();
		await button(question, 'Keep editing').click();
		await expect(detail).toContainText('A temporary password will be');
		await expect(page).toHaveURL(withItem);

		// The button of the page: Discard leaves, without the changes
		await button(page, users.back).click();
		await expect(question).toBeVisible();
		await button(question, 'Discard changes').click();
		await expect(item(page, LONG_USER)).toBeVisible();
		await expect(page.getByText('Unsaved', { exact: true })).toHaveCount(0);
		await item(page, LONG_USER).click();
		await expect(button(detail, 'Reset password')).toBeVisible();
		await expect(detail).not.toContainText('A temporary password will be');
	});

	test('a saved credential can be replaced, and its text read', async ({
		page,
	}) => {
		await open(page, PAGES[7]);
		await item(page, 'config-distribution').click();
		const detail = region(page, 'Server connection');
		const saved = detail.locator('.tower-credential__configured').first();
		await saved.scrollIntoViewIfNeeded();
		// The text has its room; the buttons move below it
		const text = saved.locator('.tower-flow-text');
		expect((await text.boundingBox()).width).toBeGreaterThan(160);
		const replace = saved.getByRole('button', { name: /^Replace / });
		await expect(replace).toBeInViewport({ ratio: 1 });

		await replace.click();
		const field = detail
			.locator('.tower-credential input, .tower-credential textarea')
			.first();
		await expect(field).toBeFocused();
		// Never the saved value: the browser does not have it
		await expect(field).toHaveValue('');
		const cancel = button(detail, 'Cancel replacement');
		await expect(cancel).toBeInViewport({ ratio: 1 });
		await cancel.click();
		await expect(replace).toBeVisible();
	});

	test('the save bar stays in view with large buttons', async ({ page }) => {
		await open(page, PAGES[0]);
		await item(page, LONG_USER).click();
		const detail = region(page, 'User details');
		await button(detail, 'Reset password').click();
		await page.evaluate(() => scrollTo(0, 0));
		await settled(page);
		const bar = page.locator('.tower-save-bar');
		// At the bottom of the window, wherever the page is
		await expect(bar).toBeInViewport({ ratio: 1 });
		await expect(bar).toContainText('1 unsaved change');
		for (const name of ['Discard', 'Save changes']) {
			const box = await button(bar, name).boundingBox();
			expect(box.height).toBeGreaterThanOrEqual(44);
			expect(box.width).toBeGreaterThanOrEqual(100);
		}
		// The last control is not under it at the end of the page
		await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
		await settled(page);
		const last = button(detail, 'Set as technical user');
		const barBox = await bar.boundingBox();
		const lastBox = await last.boundingBox();
		expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(barBox.y);
	});

	test('a long name is read whole', async ({ page }) => {
		await open(page, PAGES[0]);
		await item(page, LONG_USER).click();
		const name = region(page, 'User details').getByRole('heading', {
			level: 2,
		});
		await expect(name).toHaveText(LONG_USER);
		const cut = await name.evaluate((el) => el.scrollWidth > el.clientWidth);
		expect(cut).toBe(false);
	});

	test('a question fits a window of 320 × 256', async ({ page }) => {
		await open(page, PAGES[0]);
		await item(page, LONG_USER).click();
		await button(region(page, 'User details'), 'Reset password').click();
		await page.setViewportSize({ width: 320, height: 256 });
		await settled(page);
		await button(page, 'All users').click();
		const question = page
			.getByRole('dialog')
			.filter({ hasText: 'Unsaved changes' });
		await expect(question).toBeVisible();
		for (const name of ['Keep editing', 'Discard changes', 'Save changes']) {
			const action = button(question, name);
			await action.scrollIntoViewIfNeeded();
			await expect(action).toBeInViewport({ ratio: 1 });
		}
		// The focus stays in the question: after its last button it goes to
		// the browser (body), then back into the question, never to the page
		let inside = 0;
		for (let step = 0; step < 8; step++) {
			await page.keyboard.press('Tab');
			const where = await question.evaluate((el) =>
				el.contains(document.activeElement)
					? 'question'
					: document.activeElement === document.body
						? 'browser'
						: document.activeElement?.outerHTML.slice(0, 80),
			);
			expect(['question', 'browser']).toContain(where);
			if (where === 'question') inside++;
		}
		expect(inside).toBeGreaterThanOrEqual(6);
		await page.keyboard.press('Escape');
		await expect(region(page, 'User details')).toContainText(
			'A temporary password will be',
		);
	});
});

test.describe('on a desktop', () => {
	test.use({ viewport: { width: 1440, height: 900 } });

	test('the list and the entity are side by side, in one history entry', async ({
		page,
	}) => {
		await loginAsAdmin(page);
		await page.locator('a[href="/settings"]').click();
		await expect(item(page, 'operator-01')).toBeVisible();
		const before = await page.evaluate(() => history.length);
		await item(page, 'operator-01').click();
		await item(page, 'operator-02').click();
		const detail = region(page, 'User details');
		await expect(detail).toContainText('operator-02');
		await expect(item(page, 'operator-01')).toBeVisible();
		await expect(page).toHaveURL(withItem);
		// Choosing in place adds no step to Back
		expect(await page.evaluate(() => history.length)).toBe(before);
		await expect(button(page, 'All users')).toHaveCount(0);

		// A link to the entity, then a narrower window: the entity stays
		await page.reload();
		await expect(detail).toContainText('operator-02');
		await page.setViewportSize({ width: 800, height: 900 });
		await settled(page);
		await expect(detail).toContainText('operator-02');
		await expect(item(page, 'operator-01')).toBeHidden();
	});
});
