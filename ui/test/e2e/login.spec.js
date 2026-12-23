import { expect, test } from '@playwright/test';
import {
	ADMIN_PASSWORD,
	api,
	getAdminToken,
	login,
	loginAsAdmin,
} from './helpers.js';

const signInButton = (page) =>
	page.getByRole('button', { name: 'Sign in', exact: true });

test('rejects a wrong password, keeping the username', async ({ page }) => {
	await login(page, 'viewer', 'wrong-password');
	const alert = page.getByRole('alert');
	await expect(alert).toContainText('Sign-in failed');
	await expect(alert).toContainText('Invalid username or password.');
	await expect(page).toHaveURL('/login');
	await expect(page.getByLabel('Username')).toHaveValue('viewer');
	await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
	await expect(page.getByLabel('Password', { exact: true })).toBeFocused();
	expect(page.url()).not.toContain('wrong');
	expect(
		await page.evaluate(() =>
			JSON.stringify({ ...localStorage, ...sessionStorage }),
		),
	).not.toContain('wrong-password');
});

test('shows the sign-in page with its labels and actions', async ({ page }) => {
	await page.route('**/sso/methods', (route) => route.fulfill({ json: [] }));
	await page.goto('/login');
	await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
	await expect(page.getByText('Sign in to your Tower account.')).toBeVisible();
	await expect(page.getByLabel('Username')).toHaveAttribute(
		'autocomplete',
		'username',
	);
	await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute(
		'autocomplete',
		'current-password',
	);
	// No provider configured: no other way to sign in
	await expect(page.getByRole('button', { name: /Sign in with/ })).toHaveCount(
		0,
	);
	await expect(page.getByText('or', { exact: true })).toHaveCount(0);

	// Empty fields are said at the field, nothing is sent
	await signInButton(page).click();
	await expect(page.getByText('Enter your username')).toBeVisible();
	await expect(page.getByLabel('Username')).toBeFocused();
});

test('says that the username of single sign-on is taken', async ({ page }) => {
	await page.goto('/login?ssoError=usernameTaken');
	await expect(
		page.getByText('This username already belongs to another Tower account.'),
	).toBeVisible();
	await expect(page).toHaveURL('/login');
});

test('shows and hides the password typed', async ({ page }) => {
	await page.goto('/login');
	const password = page.getByLabel('Password', { exact: true });
	await password.fill('fictional-pass');
	await expect(password).toHaveAttribute('type', 'password');
	await page.getByRole('button', { name: 'Show password' }).click();
	await expect(password).toHaveAttribute('type', 'text');
	await expect(password).toHaveValue('fictional-pass');
	await page.getByRole('button', { name: 'Hide password' }).click();
	await expect(password).toHaveAttribute('type', 'password');
	// Not a submit button
	await expect(page).toHaveURL('/login');
});

test('signs in with Enter, once, saying it is signing in', async ({ page }) => {
	let requests = 0;
	await page.route('**/members/login*', async (route) => {
		requests++;
		await new Promise((resolve) => setTimeout(resolve, 800));
		await route.continue();
	});
	await page.goto('/login');
	await page.getByLabel('Username').fill('admin');
	await page.getByLabel('Password', { exact: true }).fill(ADMIN_PASSWORD);
	await page.getByLabel('Password', { exact: true }).press('Enter');
	await expect(page.getByRole('button', { name: 'Signing in…' })).toBeVisible();
	// Again while waiting: not sent twice
	await page.getByLabel('Password', { exact: true }).press('Enter');
	await expect(page).toHaveURL('/configuration');
	expect(requests).toBe(1);
});

for (const [name, answer, title] of [
	['too many attempts', { status: 429 }, 'Too many sign-in attempts'],
	['an unavailable server', { status: 503 }, 'Tower is unavailable'],
	['no connection', null, 'Tower cannot be reached'],
]) {
	test(`explains ${name}`, async ({ page }) => {
		await page.route('**/members/login*', (route) =>
			answer
				? route.fulfill({
						...answer,
						json: { message: 'internal detail', statusCode: answer.status },
					})
				: route.abort(),
		);
		await login(page, 'viewer', 'viewer-password');
		await expect(page.getByRole('alert')).toContainText(title);
		await expect(page.getByText('internal detail')).toHaveCount(0);
		await expect(page.getByText('Invalid username or password.')).toHaveCount(
			0,
		);
	});
}

test('says when the session expired, and returns there', async ({
	page,
	context,
}) => {
	await loginAsAdmin(page);
	await expect(page.getByText('Settings', { exact: true })).toBeVisible();
	await context.clearCookies();
	// Opened in the application: its requests are refused
	await page.getByText('Settings', { exact: true }).click();
	await expect(page).toHaveURL('/login');
	await expect(page.getByRole('status').first()).toContainText(
		'Your session has expired',
	);
	await page.getByLabel('Username').fill('admin');
	await page.getByLabel('Password', { exact: true }).fill(ADMIN_PASSWORD);
	await signInButton(page).click();
	await expect(page).toHaveURL(/\/settings/);
});

test('returns to the page asked for, with its query', async ({ page }) => {
	await page.goto('/findVariable?from=link');
	await expect(page).toHaveURL('/login');
	// Opened without a session: nothing has expired
	await expect(page.getByText('Your session has expired')).toHaveCount(0);
	await page.getByLabel('Username').fill('admin');
	await page.getByLabel('Password', { exact: true }).fill(ADMIN_PASSWORD);
	await signInButton(page).click();
	await expect(page).toHaveURL('/findVariable?from=link');
});

test('changes the appearance before signing in, and keeps it', async ({
	page,
}) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/login');
	await page.getByLabel('Username').fill('admin');
	const appearance = page.getByRole('radiogroup', { name: 'Appearance' });
	await appearance.getByText('Light', { exact: true }).click();
	await expect(page.locator('body')).toHaveClass(/body--light/);
	await appearance.getByText('System', { exact: true }).click();
	await expect(page.locator('body')).toHaveClass(/body--light/);
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(page.locator('body')).toHaveClass(/body--dark/);
	await appearance.getByText('Light', { exact: true }).click();
	// The form is as it was
	await expect(page.getByLabel('Username')).toHaveValue('admin');
	await expect(page).toHaveURL('/login');

	await page.getByLabel('Password', { exact: true }).fill(ADMIN_PASSWORD);
	await signInButton(page).click();
	await expect(page).toHaveURL('/configuration');
	await expect(page.locator('body')).toHaveClass(/body--light/);
	await page.reload();
	await expect(page.locator('body')).toHaveClass(/body--light/);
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
	await page.getByText('Sign out', { exact: true }).click();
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

test('a new user chooses a password, then signs in with it', async ({
	page,
}) => {
	const username = `qa-new-${Date.now()}`;
	await api(
		'POST',
		'/members',
		{
			username,
			password: 'first-pass-1',
			newUser: true,
			technicalUser: false,
			display: username,
			type: 'local',
			groups: ['viewers'],
		},
		await getAdminToken(),
	);
	await login(page, username, 'first-pass-1');
	await expect(page).toHaveURL('/changePassword');
	await expect(
		page.getByRole('heading', { name: 'Change password' }),
	).toBeVisible();

	const first = page.getByLabel('New password', { exact: true });
	const again = page.getByLabel('Confirm new password', { exact: true });
	await expect(first).toHaveAttribute('autocomplete', 'new-password');
	const submit = page.getByRole('button', {
		name: 'Change password',
		exact: true,
	});

	// Said at the fields, nothing sent
	await submit.click();
	await expect(page.getByText('Enter a new password')).toBeVisible();
	await first.fill('second-pass-2');
	await again.fill('second-pass-x');
	await submit.click();
	await expect(page.getByText('The passwords do not match')).toBeVisible();
	await expect(again).toBeFocused();

	await page.getByRole('button', { name: 'Show password' }).first().click();
	await expect(first).toHaveAttribute('type', 'text');
	await again.fill('second-pass-2');
	await again.press('Enter');

	await expect(page).toHaveURL('/login');
	await expect(page.getByRole('status').first()).toContainText(
		'Your password was changed',
	);
	await login(page, username, 'second-pass-2');
	await expect(page).toHaveURL('/configuration');
});

test('an unknown address says so, in the frame of the sign-in page', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto('/no-such-page');
	await expect(
		page.getByRole('heading', { name: 'Page not found' }),
	).toBeVisible();
	await expect(
		page.getByRole('radiogroup', { name: 'Appearance' }),
	).toBeVisible();
	await page.getByRole('link', { name: 'Go to Tower' }).click();
	await expect(page).toHaveURL('/configuration');
});
