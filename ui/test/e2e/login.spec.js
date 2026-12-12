import { expect, test } from '@playwright/test';
import { login, loginAsAdmin } from './helpers.js';

test('rejects a wrong password', async ({ page }) => {
	await login(page, 'viewer', 'wrong');
	await expect(page.getByText('Invalid username or password')).toBeVisible();
	await expect(page).toHaveURL('/login');
});

test('keeps the session hidden from scripts and after a reload', async ({
	page,
	context,
}) => {
	await loginAsAdmin(page);

	const session = (await context.cookies()).find(
		(cookie) => cookie.name === 'tower_session',
	);
	expect(session).toMatchObject({ httpOnly: true, sameSite: 'Strict' });
	expect(
		await page.evaluate(
			() => document.cookie + JSON.stringify({ ...localStorage }),
		),
	).not.toContain(session.value);

	await page.reload();
	await expect(page).toHaveURL('/configuration');

	const secondTab = await context.newPage();
	await secondTab.goto('/settings/users');
	await expect(secondTab).toHaveURL('/settings/users');
});

test('logs out', async ({ page, context }) => {
	await loginAsAdmin(page);
	await page.locator('.q-item', { hasText: 'admin' }).last().click();
	await page.getByText('Logout', { exact: true }).click();
	await expect(page).toHaveURL('/login');
	expect(await context.cookies()).toEqual([]);

	await page.goto('/configuration');
	await expect(page).toHaveURL('/login');
});

test('requires a login', async ({ page }) => {
	await page.goto('/settings/users');
	await expect(page).toHaveURL('/login');
});

test('does not show settings to other users', async ({ page }) => {
	await login(page, 'viewer', 'viewer-password');
	await expect(page).toHaveURL('/configuration');
	await page.goto('/settings/users');
	await expect(page).not.toHaveURL('/settings/users');
});

test('waits for an unavailable backend', async ({ page }) => {
	const address = '**/configurations/initialized';
	await page.route(address, (route) => route.abort());
	await page.goto('/login');
	await expect(page.getByText('Cannot connect to Tower')).toBeVisible();

	await page.unroute(address);
	await expect(page.getByLabel('Username')).toBeVisible({ timeout: 10000 });
});

test('explains a missing encryption key', async ({ page }) => {
	await page.route('**/configurations/initialized', (route) =>
		route.fulfill({ json: false }),
	);
	await page.goto('/login');
	await expect(page.getByText('Tower is not configured')).toBeVisible();
	await expect(page.getByLabel('Encryption key')).toHaveCount(0);
});
