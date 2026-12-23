import { expect, test } from '@playwright/test';
import { loginAsAdmin, login } from '../e2e/helpers.js';
import { settled } from './pages.js';
import { LONG_USER } from './seed.js';

/*
 * The shell of Tower: the sidebar of wide windows, the header and drawer of
 * small ones, the section selector of Settings, the scrolling of the page,
 * and unsaved changes when the window or the page changes.
 */
const PHONE = { width: 375, height: 667 };
const LANDSCAPE = { width: 667, height: 375 };
const RAIL = { width: 1100, height: 900 };
const DESKTOP = { width: 1440, height: 900 };

const button = (scope, name) =>
	scope.getByRole('button', { name, exact: true });
const menu = (page) => button(page, 'Open navigation');
const drawer = (page) => page.getByRole('dialog', { name: 'Navigation' });
const main = (page) => page.getByRole('navigation', { name: 'Main' });
const selector = (page) =>
	page.getByRole('button', { name: /^Settings section/ });
const sections = (page) =>
	page.getByRole('dialog', { name: 'Settings sections' });
const detail = (page) => page.getByRole('region', { name: 'User details' });
const users = (page) => page.getByRole('list', { name: 'Users' });
const saveBar = (page) => page.locator('.tower-save-bar');
const unsaved = (page) =>
	page.getByRole('dialog').filter({ hasText: 'Unsaved changes' });
const RESET = 'A temporary password will be generated when you save.';

// With links, so that going back stays in Tower; on a phone in the drawer
const go = async (page, path) => {
	if (await menu(page).isVisible()) await menu(page).click();
	await page.locator(`a[href="${path}"]`).first().click();
};

const openUsers = async (page) => {
	await loginAsAdmin(page);
	await go(page, '/settings');
	await expect(users(page)).toBeVisible();
};

const editUser = async (page) => {
	await users(page).getByRole('button', { name: LONG_USER }).click();
	await button(detail(page), 'Reset password').click();
	await expect(detail(page)).toContainText(RESET);
};

test.describe('on a phone', () => {
	test.use({ viewport: PHONE, isMobile: true, hasTouch: true });

	test('the drawer opens, closes and leads to every area', async ({ page }) => {
		await loginAsAdmin(page);
		// No sidebar: one main navigation, in the drawer
		await expect(main(page)).toHaveCount(0);
		await go(page, '/deliveries');
		await expect(page).toHaveURL(/\/deliveries$/);
		await expect(menu(page)).toHaveAttribute('aria-expanded', 'false');
		const box = await menu(page).boundingBox();
		expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);

		await menu(page).click();
		await expect(drawer(page)).toBeVisible();
		await expect(menu(page)).toHaveAttribute('aria-expanded', 'true');
		await expect(main(page)).toHaveCount(1);
		// The focus is on the page shown
		const current = main(page).locator('[aria-current="page"]');
		await expect(current).toHaveAccessibleName('Deliveries');
		await expect(current).toBeFocused();
		for (const name of ['Configuration', 'Deliveries', 'Archive', 'Bases']) {
			await expect(
				main(page).getByText(name, { exact: true }),
			).toBeInViewport();
		}
		await expect(
			drawer(page).getByRole('link', { name: 'Settings' }),
		).toBeVisible();

		// Escape closes it, and the focus returns
		await page.keyboard.press('Escape');
		await expect(drawer(page)).toBeHidden();
		await expect(menu(page)).toBeFocused();

		// Back closes it, and stays on the page
		await menu(page).click();
		await expect(drawer(page)).toBeVisible();
		await page.goBack();
		await expect(drawer(page)).toBeHidden();
		await expect(page).toHaveURL(/\/deliveries$/);

		// A group, then a page of it: the drawer closes on the page
		await menu(page).click();
		await main(page).getByRole('button', { name: 'Archive' }).click();
		await main(page).getByRole('link', { name: 'Time Archive' }).click();
		await expect(page).toHaveURL(/\/timeArchive$/);
		await expect(drawer(page)).toBeHidden();
		await page.goBack();
		await expect(page).toHaveURL(/\/deliveries$/);
		await page.goForward();
		await expect(page).toHaveURL(/\/timeArchive$/);
	});

	test('the drawer is closed by its button and by the backdrop', async ({
		page,
	}) => {
		await loginAsAdmin(page);
		await menu(page).click();
		await button(drawer(page), 'Close navigation').click();
		await expect(drawer(page)).toBeHidden();
		await expect(menu(page)).toBeFocused();
		await menu(page).click();
		await page.mouse.click(PHONE.width - 10, PHONE.height / 2);
		await expect(drawer(page)).toBeHidden();
	});

	test('a user without administration sees no Settings', async ({ page }) => {
		await login(page, 'viewer', 'viewer-password');
		await expect(page).toHaveURL(/\/configuration/);
		await menu(page).click();
		await expect(
			main(page).getByRole('link', { name: 'Deliveries' }),
		).toBeVisible();
		await expect(
			drawer(page).getByRole('link', { name: 'Settings' }),
		).toHaveCount(0);
		await expect(
			drawer(page).getByRole('button', { name: /^Account viewer/ }),
		).toBeVisible();
	});

	test('the sections of Settings are chosen in one list', async ({ page }) => {
		await openUsers(page);
		await expect(page.getByRole('tab')).toHaveCount(0);
		await expect(selector(page)).toHaveAccessibleName(
			'Settings section: Users, in Users and permissions. Choose another',
		);
		await selector(page).click();
		await expect(sections(page)).toBeVisible();
		await expect(sections(page).getByRole('heading')).toHaveText([
			'Settings sections',
			'Users and permissions',
			'Configuration',
			'API',
			'Connections',
			'Audit',
		]);
		await expect(button(sections(page), 'Users')).toHaveAttribute(
			'aria-current',
			'page',
		);
		await button(sections(page), 'Hooks').click();
		await expect(page).toHaveURL(/\/settings\/hooks$/);
		await expect(sections(page)).toBeHidden();
		await expect(selector(page)).toHaveAccessibleName(
			/^Settings section: Hooks, in API/,
		);

		await page.goBack();
		await expect(page).toHaveURL(/\/settings\/users$/);
		await expect(selector(page)).toHaveAccessibleName(
			/^Settings section: Users/,
		);
		await page.goForward();
		await expect(selector(page)).toHaveAccessibleName(
			/^Settings section: Hooks/,
		);
	});

	test('unsaved changes stay through the drawer, the selector and turning', async ({
		page,
	}) => {
		await openUsers(page);
		await editUser(page);

		// The drawer opened and closed changes nothing
		await menu(page).click();
		await page.keyboard.press('Escape');
		await expect(detail(page)).toContainText(RESET);

		// Another area asks
		await menu(page).click();
		await main(page).getByRole('link', { name: 'Deliveries' }).click();
		await expect(unsaved(page)).toBeVisible();
		await button(unsaved(page), 'Keep editing').click();
		await expect(page).toHaveURL(/\/settings\/users/);
		await expect(detail(page)).toContainText(RESET);

		// Another section asks
		await selector(page).click();
		await button(sections(page), 'Groups').click();
		await expect(unsaved(page)).toBeVisible();
		await button(unsaved(page), 'Keep editing').click();
		await expect(selector(page)).toHaveAccessibleName(
			/^Settings section: Users/,
		);
		await expect(detail(page)).toContainText(RESET);

		// The window turned and widened: the same editor, with the changes
		for (const size of [LANDSCAPE, RAIL, DESKTOP, PHONE]) {
			await page.setViewportSize(size);
			await settled(page);
			await expect(detail(page)).toContainText(RESET);
			await expect(saveBar(page)).toBeVisible();
		}
	});

	test('reloading with unsaved changes asks', async ({ page }) => {
		await openUsers(page);
		await editUser(page);
		const asked = page.waitForEvent('dialog');
		page.reload().catch(() => undefined);
		const dialog = await asked;
		expect(dialog.type()).toBe('beforeunload');
		await dialog.dismiss();
		await expect(detail(page)).toContainText(RESET);
	});

	test('the page scrolls as a whole when it is short', async ({ page }) => {
		await openUsers(page);
		for (const size of [PHONE, LANDSCAPE, { width: 320, height: 256 }]) {
			await page.setViewportSize(size);
			await settled(page);
			// The last user is reached by scrolling the page
			const last = users(page).getByRole('button', { name: 'viewer' });
			await last.scrollIntoViewIfNeeded();
			await expect(last).toBeInViewport();
			expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			).toBe(true);
			await page.evaluate(() => scrollTo(0, 0));
		}
		// The header keeps the menu at the top
		await page.evaluate(() => scrollTo(0, 400));
		await expect(menu(page)).toBeInViewport();
	});
});

test.describe('on a desktop', () => {
	test('the sidebar has icons and named links from 768 px', async ({
		page,
	}) => {
		await page.setViewportSize(RAIL);
		await loginAsAdmin(page);
		await page.goto('/deliveries');
		await expect(menu(page)).toHaveCount(0);
		const nav = main(page);
		for (const name of ['Configuration', 'Deliveries', 'Archive', 'Bases']) {
			const item = nav.getByRole(
				name === 'Archive' || name === 'Bases' ? 'button' : 'link',
				{
					name,
				},
			);
			await expect(item).toBeVisible();
			const box = await item.boundingBox();
			expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
		}
		// The page shown: named, and marked on the edge
		const current = nav.getByRole('link', { name: 'Deliveries' });
		await expect(current).toHaveAttribute('aria-current', 'page');
		expect(
			await current.evaluate((el) => getComputedStyle(el, '::before').content),
		).not.toBe('none');
		// Tooltips name what has only an icon
		await nav.getByRole('link', { name: 'Configuration' }).hover();
		await expect(
			page.getByRole('tooltip').filter({ hasText: 'Configuration' }),
		).toBeVisible();
		await nav.getByRole('button', { name: 'Archive' }).hover();
		await expect(
			page.getByRole('tooltip').filter({ hasText: 'Archive' }),
		).toBeVisible();

		// From 1280 px: labels, no tooltips
		await page.setViewportSize(DESKTOP);
		await page.mouse.move(700, 450);
		await expect(nav.getByText('Deliveries', { exact: true })).toBeVisible();
		await nav.getByRole('link', { name: 'Configuration' }).hover();
		await page.waitForTimeout(600);
		await expect(page.locator('.q-tooltip')).toHaveCount(0);
	});

	test('the browser asks only while there are unsaved changes', async ({
		page,
	}) => {
		const asked = [];
		page.on('dialog', async (dialog) => {
			asked.push(dialog.type());
			await dialog.dismiss();
		});
		const reload = async () => {
			// Not awaited: a question stops it
			page.reload().catch(() => undefined);
			await page.waitForTimeout(1500);
		};
		await page.setViewportSize(RAIL);
		await openUsers(page);

		// Nothing changed
		await reload();
		expect(asked).toEqual([]);
		await expect(users(page)).toBeVisible();

		await editUser(page);
		await reload();
		expect(asked).toEqual(['beforeunload']);
		// Stayed, with the changes
		await expect(detail(page)).toContainText(RESET);

		// Discarded: no question
		await button(saveBar(page), 'Discard').click();
		await expect(saveBar(page)).toBeHidden();
		await reload();
		expect(asked).toEqual(['beforeunload']);
		await expect(users(page)).toBeVisible();

		// Saved: no question
		await users(page).getByRole('button', { name: 'operator-13' }).click();
		// Saved by an earlier run on the same database: then it is cancelled
		await detail(page)
			.getByRole('button', { name: /^(Reset password|Cancel reset)$/ })
			.click();
		await button(saveBar(page), 'Save changes').click();
		await expect(page.getByText('User data saved successfully')).toBeVisible();
		await expect(saveBar(page)).toBeHidden();
		await reload();
		expect(asked).toEqual(['beforeunload']);
	});

	test('a user without administration has no Settings link', async ({
		page,
	}) => {
		await page.setViewportSize(RAIL);
		await login(page, 'viewer', 'viewer-password');
		await expect(page).toHaveURL(/\/configuration/);
		await expect(
			main(page).getByRole('link', { name: 'Deliveries' }),
		).toBeVisible();
		await expect(page.getByRole('link', { name: 'Settings' })).toHaveCount(0);
	});

	test('the page scrolls in a window under 500 px high', async ({ page }) => {
		await page.setViewportSize({ width: 1100, height: 420 });
		await openUsers(page);
		const last = users(page).getByRole('button', { name: 'viewer' });
		await last.scrollIntoViewIfNeeded();
		await expect(last).toBeInViewport();
		expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
		// The sidebar stays
		await expect(
			main(page).getByRole('link', { name: 'Deliveries' }),
		).toBeInViewport();
	});

	test('the settings tabs stay on wide windows', async ({ page }) => {
		await page.setViewportSize({ width: 768, height: 1024 });
		await openUsers(page);
		await expect(selector(page)).toHaveCount(0);
		await expect(page.getByRole('tab')).toHaveCount(5);
		await page.getByRole('tab', { name: 'API' }).click();
		await expect(page).toHaveURL(/\/settings\/hooks$/);
	});
});
