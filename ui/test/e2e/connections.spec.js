import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

// LDAP and Vault settings are single documents: each test puts back the ones
// it found, and LDAP is never enabled, so signing in keeps working
let saved = [];

const connectionsOf = async (token) =>
	(await api('GET', '/connections', null, token)).filter((el) =>
		['LDAP', 'Vault'].includes(el.system),
	);

test.beforeEach(async () => {
	saved = await connectionsOf(await getAdminToken());
});

test.afterEach(async () => {
	const token = await getAdminToken();
	for (const now of await connectionsOf(token)) {
		const before = saved.find((el) => el.system === now.system);
		if (before) {
			await api('PATCH', '/connections', before, token);
		} else {
			await api('DELETE', `/connections/${now._id}`, null, token);
		}
	}
	for (const group of await api('GET', '/groups', null, token)) {
		if (group.name === 'qa-ldap-group') {
			await api('DELETE', `/groups/${group._id}`, null, token);
		}
	}
});

const saveBar = (page) => page.locator('.tower-save-bar');

const openLdap = async (page) => {
	await loginAsAdmin(page);
	await page.goto('/settings/connections/ldap');
	await expect(page.getByRole('heading', { name: 'LDAP' })).toBeVisible();
};

test('shows a pending activation until it is saved', async ({ page }) => {
	await openLdap(page);
	const toggle = page.getByRole('switch', { name: 'LDAP connection' });
	await expect(page.getByText('Disabled', { exact: true })).toBeVisible();

	await toggle.click();
	await expect(page.getByText('Enabled when you save')).toBeVisible();
	await expect(saveBar(page)).toContainText('1 unsaved change');

	await toggle.click();
	await expect(page.getByText('Disabled', { exact: true })).toBeVisible();
	await expect(saveBar(page)).toBeHidden();
});

test('tests the connection inline and marks old results', async ({ page }) => {
	await openLdap(page);
	await page.getByLabel('URL', { exact: true }).fill('ldap://qa.example:389');

	let body;
	await page.route('**/connections/testConnection?type=LDAP', (route) => {
		body = route.request().postDataJSON();
		return route.fulfill({ status: 204 });
	});
	await page.getByRole('button', { name: 'Test connection' }).click();
	await expect(page.getByText('Connection successful')).toBeVisible();
	expect(body.url).toBe('ldap://qa.example:389');

	await page.getByLabel('URL', { exact: true }).fill('ldap://other:389');
	await expect(page.getByText('Result out of date')).toBeVisible();

	await page.unroute('**/connections/testConnection?type=LDAP');
	await page.route('**/connections/testConnection?type=LDAP', (route) =>
		route.fulfill({
			status: 503,
			contentType: 'application/json',
			body: JSON.stringify({ message: 'Invalid credentials' }),
		}),
	);
	await page.getByRole('button', { name: 'Test connection' }).click();
	await expect(page.getByText('Connection failed')).toBeVisible();
	await expect(page.getByText('Invalid credentials')).toBeVisible();
	await expect(page.getByText('Connection successful')).toBeHidden();
});

test('reveals a password without changing anything', async ({ page }) => {
	await openLdap(page);
	const password = page.getByLabel('User DN password', { exact: true });
	await expect(password).toHaveAttribute('type', 'password');

	await page.getByRole('button', { name: 'Show User DN password' }).click();
	await expect(password).toHaveAttribute('type', 'text');
	await expect(saveBar(page)).toBeHidden();

	await page.getByRole('button', { name: 'Hide User DN password' }).click();
	await expect(password).toHaveAttribute('type', 'password');
});

test('saves and discards LDAP changes', async ({ page }) => {
	const token = await getAdminToken();
	await api('POST', '/groups', { name: 'qa-ldap-group', roles: [] }, token);
	await openLdap(page);

	await page.getByLabel('Base DN').fill('dc=qa,dc=example');
	await page.getByLabel('Default LDAP user groups').click();
	await page.getByRole('option', { name: 'qa-ldap-group' }).click();
	await page.keyboard.press('Escape');
	await expect(saveBar(page)).toContainText('2 unsaved changes');

	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(
		page.getByText('LDAP settings saved successfully'),
	).toBeVisible();
	await expect(saveBar(page)).toBeHidden();
	const ldap = (await connectionsOf(token)).find((el) => el.system === 'LDAP');
	expect(ldap.searchBase).toBe('dc=qa,dc=example');
	expect(ldap.defaultGroups).toEqual(['qa-ldap-group']);
	expect(ldap.enabled).toBeFalsy();

	await page.getByLabel('Base DN').fill('dc=draft');
	await saveBar(page).getByRole('button', { name: 'Discard' }).click();
	await expect(page.getByLabel('Base DN')).toHaveValue('dc=qa,dc=example');
	await expect(saveBar(page)).toBeHidden();
});

test('adds and removes Vault tokens', async ({ page }) => {
	const token = await getAdminToken();
	await loginAsAdmin(page);
	await page.goto('/settings/connections/vault');
	await expect(page.getByRole('heading', { name: 'Vault' })).toBeVisible();

	const useGlobal = page.getByRole('switch', {
		name: 'Use one token for all requests',
	});
	if ((await useGlobal.getAttribute('aria-checked')) === 'true') {
		await useGlobal.click();
	}
	const bases = await api('GET', '/baseConfigurations', null, token);
	const base = bases[0].name;
	const model = (await api('GET', '/configurationModels', null, token)).find(
		(el) => el.base === base,
	).name;

	await page.getByRole('combobox', { name: 'Base', exact: true }).click();
	await page.getByRole('option', { name: base, exact: true }).click();
	await page.getByRole('combobox', { name: 'Value', exact: true }).click();
	await page.getByRole('option', { name: model, exact: true }).click();
	await page.getByRole('button', { name: 'Add token' }).click();
	const input = page.locator(`input[data-token="${base}/${model}"]`);
	await expect(input).toBeFocused();
	await input.fill('qa-token');

	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(saveBar(page)).toBeHidden();
	const vault = (await connectionsOf(token)).find(
		(el) => el.system === 'Vault',
	);
	expect(vault.tokens).toContainEqual(
		expect.objectContaining({ base, name: model, token: 'qa-token' }),
	);
});

test('tests a new Kubernetes connection inline', async ({ page }) => {
	await loginAsAdmin(page);
	await page.goto('/settings/connections/kubernetes');
	await page.getByRole('button', { name: 'Add connection' }).click();
	await page.getByLabel('Cluster URL').fill('https://k8s.qa.example');
	await page.getByLabel(/^Access Token/).fill('qa-token');
	await page.getByLabel('Namespace').fill('qa');

	await page.route(
		'**/connections/testConnection?type=KubernetesConnection',
		(route) => route.fulfill({ status: 204 }),
	);
	await page.getByRole('button', { name: 'Test connection' }).click();
	await expect(page.getByText('Connection successful')).toBeVisible();
	await page.getByLabel('Namespace').fill('qa-other');
	await expect(page.getByText('Result out of date')).toBeVisible();
});
