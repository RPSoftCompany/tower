import { test, expect } from '@playwright/test';
import { loginAsAdmin, setProviders, api, getAdminToken } from './helpers.js';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });
const save = (page) => button(page, 'Save changes');
const screenshot = async (page, name) => {
	if (process.env.M3_SCREENSHOTS)
		await page.screenshot({
			animations: 'disabled',
			path: process.env.M3_SCREENSHOTS + '/' + name + '.png',
		});
};
test.beforeEach(async ({ page }) => {
	await page.addInitScript(() =>
		localStorage.setItem('theme', '__q_strn|system'),
	);
	await setProviders({});
	await loginAsAdmin(page);
	await page.goto('/settings/authentication');
	await expect(button(page, 'Add provider')).toBeEnabled();
});
test('unsaved sign-in, replacement, mandatory retest, public names and persisted status', async ({
	page,
	browser,
}) => {
	const methods = () => api('GET', '/sso/methods');
	const name = '<b>Engineering</b>';
	const listed = async () => (await methods()).some((p) => p.name === name);
	await expect(
		page.getByText('Local administrator', { exact: true }),
	).toBeVisible();
	await button(page, 'Add provider').press('Enter');
	await page.getByRole('button', { name: /Google Allow/ }).press('Enter');
	await field(page, 'Display name').fill(name);
	await field(page, 'Client ID').fill('google-id');
	await field(page, 'Allowed domains').fill('example.com');
	await field(page, 'Client secret').fill('provider-secret');
	await expect(field(page, 'Redirect URI')).toHaveValue(
		/^http:\/\/localhost:3140\/sso\/[\da-f-]+\/callback$/,
	);
	await page.getByText('Enable provider', { exact: true }).click();
	await expect(save(page)).toBeDisabled();
	const testButton = button(page, 'Test authentication');
	await testButton.click();
	await expect(page.getByText('Authentication successful')).toBeVisible();
	await expect(testButton).toBeFocused();
	expect(await listed()).toBe(false);
	await field(page, 'Allowed domains').fill('example.org');
	await expect(page.getByText('Test result invalidated')).toBeVisible();
	await expect(save(page)).toBeDisabled();
	await field(page, 'Allowed domains').fill('example.com');
	await testButton.click();
	await expect(save(page)).toBeEnabled();
	await field(page, 'Display name').fill(name + ' team');
	await field(page, 'Display name').fill(name);
	await save(page).click();
	await expect(page.getByText('Client secret configured')).toBeVisible();
	expect(await listed()).toBe(true);
	const anonymous = await browser.newPage({ baseURL: 'http://localhost:3140' });
	try {
		await anonymous.goto('/login');
		await expect(button(anonymous, 'Sign in with ' + name)).toBeVisible();
		await expect(button(anonymous, 'Sign in with Google')).toBeVisible();
		await expect(
			button(anonymous, 'Sign in with ' + name).locator('b'),
		).toHaveCount(0);
	} finally {
		await anonymous.close();
	}
	await button(page, 'Replace secret').click();
	await field(page, 'Client secret').fill('wrong-secret');
	await testButton.click();
	await expect(page.getByText('Authentication test failed')).toBeVisible();
	await expect(save(page)).toBeDisabled();
	await button(page, 'Cancel replacement').click();
	await testButton.click();
	await expect(page.getByText('Authentication successful')).toBeVisible();
	await page.getByText('Enable provider', { exact: true }).click();
	await expect(page.locator('.tower-entity-item--active')).toContainText(
		'Enabled',
	);
	await save(page).click();
	// It was enabled, so its sessions end
	await button(page, 'Save and end sessions').click();
	await expect(page.locator('.tower-entity-item--active')).toContainText(
		'Disabled',
	);
	expect(await listed()).toBe(false);
	await button(page, 'Delete provider').click();
	await page
		.getByRole('dialog')
		.getByText('Delete provider', { exact: true })
		.click();
	await expect(page.locator('.tower-entity-item--active')).toContainText(
		'Local authentication',
	);
});
test('keyboard, narrow navigation, long identifiers and unsaved edits', async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 940 });
	const google = page
		.locator('.tower-entity-item')
		.filter({ hasText: 'Google' });
	await google.press('Enter');
	await expect(page.getByText('Client secret configured')).toBeVisible();
	await page.emulateMedia({ colorScheme: 'light' });
	await expect(page.locator('body')).toHaveClass(/body--light/);
	await screenshot(page, 'tower-auth-light');
	await page.setViewportSize({ width: 1100, height: 900 });
	await page.emulateMedia({ colorScheme: 'dark' });
	await expect(page.locator('body')).toHaveClass(/body--dark/);
	await screenshot(page, 'tower-auth-dark-1100');
	await field(page, 'Find provider').fill('git');
	await expect(google).toBeHidden();
	await field(page, 'Find provider').fill('');
	await field(page, 'Display name').fill('Corporate');
	await page
		.locator('.tower-entity-item')
		.filter({ hasText: 'GitHub' })
		.click();
	await button(page, 'Keep editing').click();
	await expect(field(page, 'Display name')).toHaveValue('Corporate');
	await page.getByRole('button', { name: 'Groups', exact: true }).click();
	await button(page, 'Keep editing').click();
	await expect(field(page, 'Display name')).toHaveValue('Corporate');
	await button(page, 'Discard').click();
	await button(page, 'Add provider').click();
	await page.getByRole('button', { name: /Generic OpenID Connect/ }).click();
	await field(page, 'Issuer URL').fill(
		'https://id.example.com/' + 'a'.repeat(250),
	);
	await field(page, 'Client ID').fill('x'.repeat(220));
	await page.getByText('Enable provider', { exact: true }).click();
	await expect(field(page, 'Transaction secret')).toBeVisible();
	for (const width of [1440, 1100, 820, 420]) {
		await page.setViewportSize({ width, height: 900 });
		await expect(page.locator('.tower-entity-list')).toBeVisible({
			visible: width >= 1100,
		});
		await expect
			.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
			.toBeLessThanOrEqual(width);
	}
	// Returning to the list asks first: Keep editing keeps the edits
	await button(page, 'All providers').click();
	const question = page.getByRole('dialog').filter({ hasText: 'Unsaved' });
	await button(question, 'Keep editing').click();
	await expect(page.locator('.tower-detail')).toBeVisible();
	await expect(field(page, 'Client ID')).toHaveValue('x'.repeat(220));
});
test('the provider list stays compact whenever details are alongside it', async ({
	page,
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.getByRole('button', { name: /^Google/ }).click();
	const list = page.locator('.auth-page .tower-entity-list');
	const detail = page.getByRole('region', { name: 'Provider details' });
	await expect(field(page, 'Client ID')).toBeVisible();

	for (const width of [1440, 1100, 1099, 1024, 992]) {
		await page.setViewportSize({ width, height: 900 });
		await expect(list).toBeVisible();
		await expect(detail).toBeVisible();
		const expectedListWidth = await page.evaluate(
			() =>
				16 * parseFloat(getComputedStyle(document.documentElement).fontSize),
		);
		await expect
			.poll(
				async () =>
					Math.abs((await list.boundingBox()).width - expectedListWidth),
				{
					message: `provider list at ${width}px`,
				},
			)
			.toBeLessThan(1);
		await expect
			.poll(async () => (await detail.boundingBox()).width)
			.toBeGreaterThan(expectedListWidth * 2);
	}

	// The stacked view still uses the available width for each panel.
	await page.setViewportSize({ width: 820, height: 900 });
	await expect(list).toBeHidden();
	await button(page, 'All providers').click();
	await expect(detail).toBeHidden();
	await expect(list).toBeVisible();
	await expect
		.poll(async () => (await list.boundingBox()).width)
		.toBeGreaterThan(600);
});

test('local and external provider details fill the panel on a wide screen', async ({
	page,
}) => {
	await page.setViewportSize({ width: 2248, height: 1000 });
	const detail = page.getByRole('region', { name: 'Provider details' });
	const fillsPanel = async (name) => {
		const section = detail.getByRole('region', { name, exact: true });
		await expect(section).toBeVisible();
		const available = await detail.evaluate((panel) => {
			const style = getComputedStyle(panel);
			return (
				panel.clientWidth -
				parseFloat(style.paddingLeft) -
				parseFloat(style.paddingRight)
			);
		});
		expect(available).toBeGreaterThan(1200);
		await expect
			.poll(async () =>
				Math.abs((await section.boundingBox()).width - available),
			)
			.toBeLessThan(2);
	};

	await fillsPanel('Local administrator');
	await page.getByRole('button', { name: /^Google/ }).click();
	await fillsPanel('Authentication settings');
});

test('save disabled without a test, retain local edits on conflict', async ({
	page,
}) => {
	await button(page, 'Add provider').click();
	await page.getByRole('button', { name: /GitHub Allow/ }).click();
	await field(page, 'Client ID').fill('another-registration');
	await field(page, 'Allowed organizations').fill('example');
	await field(page, 'Display name').fill('Partners');
	await save(page).click();
	await expect(field(page, 'Client ID')).toHaveAttribute('readonly', '');
	const token = await getAdminToken();
	const { providers } = await api(
		'GET',
		'/authenticationProviders',
		null,
		token,
	);
	const p = providers.find((p) => p.clientId === 'another-registration');
	expect(p.enabled).toBe(false);
	await api(
		'POST',
		'/authenticationProviders/' + p.id + '/save',
		{
			revision: p.revision,
			enabled: false,
			configuration: { name: 'Updated', allowed: ['example'] },
		},
		token,
	);
	await field(page, 'Display name').fill('My edit');
	await save(page).click();
	await expect(page.getByText(/saved provider changed/)).toBeVisible();
	await expect(field(page, 'Display name')).toHaveValue('My edit');
	await button(page, 'Discard edits and reload').click();
	await expect(field(page, 'Display name')).toHaveValue('Updated');
	await button(page, 'Delete provider').click();
	await page
		.getByRole('dialog')
		.getByText('Delete provider', { exact: true })
		.click();
	await expect(page.locator('.tower-entity-item--active')).toContainText(
		'Local authentication',
	);
});
