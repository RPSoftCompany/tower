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

const vaultOf = async (token) =>
	(await connectionsOf(token)).find((el) => el.system === 'Vault');

// Two values of the first base, with a clean Vault in per-value mode
const openVault = async (page, tokens = []) => {
	const token = await getAdminToken();
	const base = (await api('GET', '/baseConfigurations', null, token))[0].name;
	const values = (await api('GET', '/configurationModels', null, token))
		.filter((el) => el.base === base)
		.map((el) => el.name)
		.slice(0, 2);
	const vault = await vaultOf(token);
	await api(
		'PATCH',
		'/connections',
		{
			...vault,
			useGlobalToken: false,
			globalToken: '',
			tokens: tokens.map((value, index) => ({
				base,
				name: values[index],
				token: value,
			})),
		},
		token,
	);
	await loginAsAdmin(page);
	await page.goto('/settings/connections/vault');
	await expect(page.getByText('Token assignments')).toBeVisible();
	return { token, base, values };
};

test('adds a Vault token with the inline form', async ({ page }) => {
	const { token, base, values } = await openVault(page, ['qa-saved']);
	await expect(page.getByText('1 configured token')).toBeVisible();

	await page.getByRole('button', { name: 'Add token' }).click();
	await expect(
		page.getByRole('combobox', { name: 'Base', exact: true }),
	).toBeFocused();
	await expect(saveBar(page)).toBeHidden();
	const form = page.locator('.tower-token-create');
	const choose = async (value) => {
		await page.getByRole('combobox', { name: 'Base', exact: true }).click();
		await page.getByRole('option', { name: base, exact: true }).click();
		await page.getByRole('combobox', { name: 'Value', exact: true }).click();
		await page.getByRole('option', { name: value, exact: true }).click();
	};
	await choose(values[0]);
	await expect(
		form.getByText('This base value has a token already'),
	).toBeVisible();
	await form.getByLabel('Vault token', { exact: true }).fill('qa-new');
	await expect(form.getByRole('button', { name: 'Add token' })).toBeDisabled();

	await choose(values[1]);
	await form.getByRole('button', { name: 'Add token' }).click();
	await expect(form).toBeHidden();
	await expect(page.getByText('2 configured tokens')).toBeVisible();
	await expect(page.getByText('New token', { exact: true })).toBeVisible();
	await expect(page.getByText('qa-new')).toBeHidden();

	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(saveBar(page)).toBeHidden();
	expect((await vaultOf(token)).tokens).toEqual([
		expect.objectContaining({ base, name: values[0], token: 'qa-saved' }),
		expect.objectContaining({ base, name: values[1], token: 'qa-new' }),
	]);
});

test('replaces and removes Vault tokens until saved', async ({ page }) => {
	const { token, base, values } = await openVault(page, ['qa-one', 'qa-two']);

	await page
		.getByRole('button', {
			name: `Replace the Vault token for ${base}: ${values[0]}`,
		})
		.click();
	const replacement = page.getByLabel(
		`New Vault token for ${base}: ${values[0]}`,
		{ exact: true },
	);
	await expect(replacement).toBeFocused();
	await expect(replacement).toHaveValue('');
	await replacement.fill('qa-replaced');
	await page.getByRole('button', { name: 'Replace token' }).click();
	await expect(page.getByText('Replacement pending')).toBeVisible();

	await page
		.getByRole('button', {
			name: `Remove Vault token for ${base}: ${values[1]}`,
		})
		.click();
	await expect(page.getByText('Removed when you save')).toBeVisible();
	await expect(saveBar(page)).toContainText('2 unsaved changes');
	await page
		.getByRole('button', {
			name: `Keep the Vault token for ${base}: ${values[1]}`,
		})
		.click();
	await expect(page.getByText('Removed when you save')).toBeHidden();
	await page
		.getByRole('button', {
			name: `Remove Vault token for ${base}: ${values[1]}`,
		})
		.click();

	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(saveBar(page)).toBeHidden();
	expect((await vaultOf(token)).tokens).toEqual([
		expect.objectContaining({ base, name: values[0], token: 'qa-replaced' }),
	]);
});

test('keeps the tokens of the other mode', async ({ page }) => {
	const { token } = await openVault(page, ['qa-one']);

	await page.getByRole('radio', { name: /^Shared token/ }).click();
	await expect(page.getByText('Changes when you save')).toBeVisible();
	await expect(page.getByText('No token configured.')).toBeVisible();
	await page.getByLabel('Vault token', { exact: true }).fill('qa-shared');
	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(saveBar(page)).toBeHidden();

	const vault = await vaultOf(token);
	expect(vault.useGlobalToken).toBe(true);
	expect(vault.globalToken).toBe('qa-shared');
	expect(vault.tokens).toHaveLength(1);

	await page.getByRole('radio', { name: /^Per-base-value tokens/ }).click();
	await expect(page.getByText('1 configured token')).toBeVisible();
	await saveBar(page).getByRole('button', { name: 'Discard' }).click();
	await expect(page.getByLabel('Vault token', { exact: true })).toHaveValue(
		'qa-shared',
	);
});

test('says what a Vault test does not check', async ({ page }) => {
	await openVault(page);
	await page.route('**/connections/testConnection?type=Vault', (route) =>
		route.fulfill({ status: 204 }),
	);
	await page.getByRole('button', { name: 'Test connection' }).click();
	await expect(page.getByText('Vault server responded')).toBeVisible();
	await expect(
		page.getByText(
			'Token validity and access to Vault secrets have not been verified.',
		),
	).toBeVisible();
	await expect(saveBar(page)).toBeHidden();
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

//====================================================
// SCP
//====================================================
const scpOf = async (token) =>
	(await api('GET', '/connections', null, token)).filter(
		(el) => el.system === 'SCP' && el.host.startsWith('qa-'),
	);

test.describe('SCP', () => {
	let bases;
	let models;
	let template;

	test.beforeEach(async () => {
		const token = await getAdminToken();
		bases = (await api('GET', '/baseConfigurations', null, token)).sort(
			(a, b) => a.sequenceNumber - b.sequenceNumber,
		);
		models = await api('GET', '/configurationModels', null, token);
		template = (await api('GET', '/restConfigurations', null, token))[0];
	});

	test.afterEach(async () => {
		const token = await getAdminToken();
		for (const connection of await scpOf(token)) {
			await api('DELETE', `/connections/${connection._id}`, null, token);
		}
	});

	const item = (path) => {
		const result = { path, template: { id: template._id, url: template.url } };
		for (const base of bases) {
			result[base.name] = models.find((el) => el.base === base.name).name;
		}
		return result;
	};

	const seed = async (host, extra = {}) =>
		api(
			'PATCH',
			'/connections',
			{
				system: 'SCP',
				enabled: true,
				authType: 'key',
				key: 'qa-key',
				password: '',
				host,
				username: 'qa',
				port: 22,
				items: [item('/tmp/qa-one.json')],
				...extra,
			},
			await getAdminToken(),
		);

	const open = async (page) => {
		await loginAsAdmin(page);
		await page.goto('/settings/connections/scp');
		await expect(
			page.getByRole('heading', { name: 'Connections' }),
		).toBeVisible();
	};

	test('adds a server with an upload', async ({ page }) => {
		const token = await getAdminToken();
		await open(page);
		await page.getByRole('button', { name: 'Add connection' }).click();
		await expect(page.getByLabel('Host')).toBeFocused();
		await expect(page.locator('.tower-validation-summary')).toBeHidden();
		await expect(saveBar(page)).toContainText(
			'Complete the required connection details.',
		);

		await page.getByLabel('Host').fill('qa-sftp.example.com');
		await page.getByLabel('Username').fill('qa');
		await page
			.getByRole('textbox', { name: 'SSH key', exact: true })
			.fill('-----BEGIN KEY-----\nqa\n-----END KEY-----');

		await page.getByRole('button', { name: 'Add upload' }).click();
		const upload = page.locator('.tower-upload').first();
		await expect(upload.getByText('New upload')).toBeVisible();
		await expect(upload.getByText('Incomplete')).toBeHidden();
		for (const base of bases) {
			await upload
				.getByRole('combobox', { name: base.name, exact: true })
				.click();
			await page
				.getByRole('option', {
					name: models.find((el) => el.base === base.name).name,
					exact: true,
				})
				.click();
		}
		await upload.getByLabel('Destination path').fill('/tmp/qa.json');
		await upload.getByRole('combobox', { name: 'Template' }).click();
		await page.getByRole('option', { name: template.url, exact: true }).click();

		await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Connection saved successfully')).toBeVisible();
		await expect(saveBar(page)).toBeHidden();
		const [saved] = await scpOf(token);
		expect(saved.username).toBe('qa');
		expect(saved.items).toEqual([
			expect.objectContaining({
				path: '/tmp/qa.json',
				template: expect.objectContaining({ id: template._id }),
			}),
		]);
		await expect(
			page.locator('.tower-entity-item', { hasText: 'qa-sftp' }),
		).toHaveAttribute('aria-current', 'true');
	});

	test('replaces a key and resets the fingerprint when saved', async ({
		page,
	}) => {
		const token = await getAdminToken();
		await seed('qa-identity.example.com', { hostKey: 'SHA256:qa' });
		await open(page);
		await page
			.locator('.tower-entity-item', { hasText: 'qa-identity' })
			.click();
		await expect(page.getByText('SSH key configured')).toBeVisible();
		await expect(page.getByText('qa-key')).toBeHidden();

		await page.getByRole('button', { name: 'Replace key' }).click();
		const key = page.getByRole('textbox', { name: 'SSH key', exact: true });
		await expect(key).toBeFocused();
		await expect(key).toHaveValue('');
		await key.fill('qa-new-key');
		await expect(page.getByText('Replacement pending')).toBeVisible();
		await page.getByRole('button', { name: 'Cancel replacement' }).click();
		await expect(page.getByText('SSH key configured')).toBeVisible();
		await expect(saveBar(page)).toBeHidden();

		await page.getByRole('button', { name: 'Reset fingerprint' }).click();
		await page
			.getByRole('dialog')
			.getByRole('button', { name: 'Reset fingerprint' })
			.click();
		await expect(
			page.getByText('Fingerprint reset when you save'),
		).toBeVisible();
		await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
		await expect(saveBar(page)).toBeHidden();
		const [saved] = await scpOf(token);
		expect(saved.hostKey).toBeFalsy();
		expect(saved.key).toBe('qa-key');
	});

	test('stages upload removal and asks before switching', async ({ page }) => {
		await seed('qa-first.example.com');
		await seed('qa-second.example.com');
		await open(page);
		await page.locator('.tower-entity-item', { hasText: 'qa-first' }).click();

		await page
			.getByRole('button', { name: 'Remove upload to /tmp/qa-one.json' })
			.click();
		await expect(page.getByText('Removed when you save')).toBeVisible();
		await expect(
			page.getByText('The last upload cannot be removed').first(),
		).toBeVisible();
		await page
			.getByRole('button', { name: 'Keep the upload to /tmp/qa-one.json' })
			.click();
		await expect(saveBar(page)).toBeHidden();

		await page.getByLabel('Username').fill('qa-other');
		await page.locator('.tower-entity-item', { hasText: 'qa-second' }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toContainText('qa-first.example.com');
		await dialog.getByRole('button', { name: 'Keep editing' }).click();
		await expect(page.getByLabel('Username')).toHaveValue('qa-other');

		await page.locator('.tower-entity-item', { hasText: 'qa-second' }).click();
		await dialog.getByRole('button', { name: 'Discard changes' }).click();
		await expect(
			page.getByRole('heading', { name: 'qa-second.example.com' }),
		).toBeVisible();
	});

	test('tests a server inline and marks old results', async ({ page }) => {
		await seed('qa-test.example.com', { hostKey: 'SHA256:qa' });
		await open(page);
		await page.locator('.tower-entity-item', { hasText: 'qa-test' }).click();
		let body;
		await page.route('**/connections/testConnection?type=SCP', (route) => {
			body = route.request().postDataJSON();
			return route.fulfill({ status: 204 });
		});
		await page.getByRole('button', { name: 'Test connection' }).click();
		await expect(
			page.getByText('the server key matched the saved fingerprint'),
		).toBeVisible();
		expect(body.host).toBe('qa-test.example.com');
		await expect(saveBar(page)).toBeHidden();

		await page.getByLabel('Port').fill('2222');
		await expect(page.getByText('Result out of date')).toBeVisible();
	});
});

//====================================================
// Secrets Manager
//====================================================
const awsOf = async (token) =>
	(await api('GET', '/connections', null, token)).filter(
		(el) => el.system === 'AWSConnection' && el.accessKeyId.startsWith('QA'),
	);

test.describe('Secrets Manager', () => {
	let bases;
	let models;

	test.beforeEach(async () => {
		const token = await getAdminToken();
		bases = (await api('GET', '/baseConfigurations', null, token)).sort(
			(a, b) => a.sequenceNumber - b.sequenceNumber,
		);
		models = await api('GET', '/configurationModels', null, token);
	});

	test.afterEach(async () => {
		const token = await getAdminToken();
		for (const connection of await awsOf(token)) {
			await api('DELETE', `/connections/${connection._id}`, null, token);
		}
	});

	const valueOf = (base) => models.find((el) => el.base === base.name).name;

	const seed = async (accessKeyId, extra = {}) =>
		api(
			'PATCH',
			'/connections',
			{
				system: 'AWSConnection',
				enabled: true,
				region: 'eu-west-1',
				accessKeyId,
				secretAccessKey: 'qa-secret',
				items: [{ [bases[0].name]: valueOf(bases[0]) }],
				...extra,
			},
			await getAdminToken(),
		);

	const open = async (page) => {
		await loginAsAdmin(page);
		await page.goto('/settings/connections/aws');
		await expect(
			page.getByRole('heading', { name: 'Connections' }),
		).toBeVisible();
	};

	const item = (page, text) =>
		page.locator('.tower-entity-item', { hasText: text });

	test('adds a connection with a rule', async ({ page }) => {
		const token = await getAdminToken();
		await open(page);
		await page.getByRole('button', { name: 'Add connection' }).click();
		const region = page.getByRole('combobox', { name: 'AWS region' });
		await expect(region).toBeFocused();
		await expect(page.locator('.tower-validation-summary')).toBeHidden();
		await expect(saveBar(page)).toContainText(
			'Complete the required credential fields.',
		);
		await expect(
			page.getByText('Complete the required credential fields to test'),
		).toBeVisible();

		await region.fill('eu-central-1');
		await page
			.getByRole('option', { name: 'eu-central-1', exact: true })
			.click();
		await page.getByLabel('Access key ID').fill('QANEWKEY0001');
		await page
			.getByRole('textbox', { name: 'Secret access key', exact: true })
			.fill('qa-new-secret');

		await page.getByRole('button', { name: 'Add rule' }).click();
		const rule = page.locator('.tower-upload').first();
		await expect(rule.getByText('New rule')).toBeVisible();
		await expect(rule.getByText('All configurations')).toBeVisible();
		await expect(rule.getByText('Any value').first()).toBeVisible();
		await rule
			.getByRole('combobox', { name: bases[0].name, exact: true })
			.click();
		await page
			.getByRole('option', { name: valueOf(bases[0]), exact: true })
			.click();
		await expect(rule.locator('.tower-rule__summary')).toHaveText(
			`${bases[0].name}: ${valueOf(bases[0])}`,
		);
		await expect(rule.getByText('All other bases: Any value')).toBeVisible({
			visible: bases.length > 1,
		});

		await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Connection saved successfully')).toBeVisible();
		await expect(saveBar(page)).toBeHidden();
		const [saved] = await awsOf(token);
		expect(saved.region).toBe('eu-central-1');
		expect(saved.secretAccessKey).toBe('qa-new-secret');
		expect(saved.items).toEqual([{ [bases[0].name]: valueOf(bases[0]) }]);
		await expect(item(page, '…0001')).toHaveAttribute('aria-current', 'true');
	});

	test('tells same-region connections apart and finds them', async ({
		page,
	}) => {
		await seed('QAFIRSTKEYAAAA');
		await seed('QASECONDKEYBBBB', { items: [] });
		await open(page);
		await expect(
			item(page, 'Access key …AAAA · 1 configuration rule'),
		).toBeVisible();
		await expect(
			item(page, 'Access key …BBBB · 0 configuration rules'),
		).toBeVisible();

		await page.getByLabel('Find connection').fill('qasecond');
		await expect(item(page, '…AAAA')).toBeHidden();
		await item(page, '…BBBB').click();
		await expect(
			page.getByText('No configuration rules configured.'),
		).toBeVisible();
		await expect(page.getByText('the connection is not used')).toBeVisible();
		await page.getByLabel('Find connection').fill('nothing-like-this');
		await expect(
			page.getByText('No connections match your search.'),
		).toBeVisible();
	});

	test('replaces the secret only when asked', async ({ page }) => {
		const token = await getAdminToken();
		await seed('QAREPLACEKEY');
		await open(page);
		await item(page, '…EKEY').click();
		await expect(page.getByText('Secret access key configured')).toBeVisible();
		await expect(page.getByText('qa-secret')).toBeHidden();

		await page.getByRole('button', { name: 'Replace key' }).click();
		const secret = page.getByRole('textbox', {
			name: 'Secret access key',
			exact: true,
		});
		await expect(secret).toHaveValue('');
		await secret.fill('qa-other-secret');
		await page.getByRole('button', { name: 'Cancel replacement' }).click();
		await expect(saveBar(page)).toBeHidden();

		await page.getByLabel('Access key ID').fill('QAREPLACEKEY2');
		await expect(
			page.getByText('the saved secret access key is kept'),
		).toBeVisible();
		await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
		await expect(saveBar(page)).toBeHidden();
		const [saved] = await awsOf(token);
		expect(saved.accessKeyId).toBe('QAREPLACEKEY2');
		expect(saved.secretAccessKey).toBe('qa-secret');
	});

	test('stages rule removal and asks before switching', async ({ page }) => {
		await seed('QAFIRSTKEY1111');
		await seed('QASECONDKEY2222');
		await open(page);
		await item(page, '…1111').click();
		const name = `${bases[0].name}: ${valueOf(bases[0])}`;

		await page.getByRole('button', { name: `Remove rule for ${name}` }).click();
		await expect(page.getByText('Removed when you save')).toBeVisible();
		await expect(
			page.getByText('The last rule cannot be removed').first(),
		).toBeVisible();
		await page
			.getByRole('button', { name: `Keep the rule for ${name}` })
			.click();
		await expect(saveBar(page)).toBeHidden();

		await page.getByLabel('Access key ID').fill('QAFIRSTKEY1112');
		await item(page, '…2222').click();
		const dialog = page.getByRole('dialog');
		await dialog.getByRole('button', { name: 'Keep editing' }).click();
		await expect(page.getByLabel('Access key ID')).toHaveValue(
			'QAFIRSTKEY1112',
		);
		await item(page, '…2222').click();
		await dialog.getByRole('button', { name: 'Discard changes' }).click();
		await expect(page.getByLabel('Access key ID')).toHaveValue(
			'QASECONDKEY2222',
		);
	});

	test('signs in with an OIDC web identity or the environment', async ({
		page,
	}) => {
		const token = await getAdminToken();
		await seed('QAOIDCKEY7777');
		await open(page);
		await item(page, '…7777').click();
		await page.getByRole('radio', { name: 'OIDC web identity' }).click();
		await expect(page.getByLabel('Access key ID')).toBeHidden();
		await expect(
			page.getByText('The saved access key is kept, but not used.'),
		).toBeVisible();

		const role = page.getByLabel('Role ARN');
		await role.fill('tower');
		await role.blur();
		await expect(
			page.getByText('Enter a role ARN, such as').first(),
		).toBeVisible();
		await role.fill('arn:aws:iam::123456789012:role/qa-tower');
		await page
			.getByLabel('Web identity token file')
			.fill('/var/run/secrets/qa/token');

		let body;
		await page.route(
			'**/connections/testConnection?type=AWSConnection',
			(route) => {
				body = route.request().postDataJSON();
				return route.fulfill({ status: 204 });
			},
		);
		await page.getByRole('button', { name: 'Test connection' }).click();
		await expect(
			page.getByText('AWS STS issued temporary credentials for the role'),
		).toBeVisible();
		expect(body).toEqual(
			expect.objectContaining({
				authType: 'webIdentity',
				roleArn: 'arn:aws:iam::123456789012:role/qa-tower',
				webIdentityTokenFile: '/var/run/secrets/qa/token',
			}),
		);

		await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
		await expect(saveBar(page)).toBeHidden();
		await expect(item(page, 'Role qa-tower')).toBeVisible();
		let [saved] = await awsOf(token);
		expect(saved).toEqual(
			expect.objectContaining({
				authType: 'webIdentity',
				roleArn: 'arn:aws:iam::123456789012:role/qa-tower',
				webIdentityTokenFile: '/var/run/secrets/qa/token',
			}),
		);

		await page.getByRole('radio', { name: 'Environment credentials' }).click();
		await expect(page.getByLabel('Role ARN')).toBeHidden();
		await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
		await expect(saveBar(page)).toBeHidden();
		await expect(item(page, 'Environment credentials')).toBeVisible();
		[saved] = await awsOf(token);
		expect(saved.authType).toBe('environment');
	});

	test('tests the credentials and says what is not checked', async ({
		page,
	}) => {
		await seed('QATESTKEY9999');
		await open(page);
		await item(page, '…9999').click();
		await expect(
			page.getByText('The test requests a non-existent secret.'),
		).toBeVisible();
		let body;
		await page.route(
			'**/connections/testConnection?type=AWSConnection',
			(route) => {
				body = route.request().postDataJSON();
				return route.fulfill({ status: 204 });
			},
		);
		await page.getByRole('button', { name: 'Test connection' }).click();
		await expect(page.getByText('Connection test successful')).toBeVisible();
		expect(body).toEqual(
			expect.objectContaining({
				region: 'eu-west-1',
				secretAccessKey: 'qa-secret',
			}),
		);
		await expect(saveBar(page)).toBeHidden();

		await page.getByLabel('Access key ID').fill('QATESTKEY9998');
		await expect(page.getByText('Result out of date')).toBeVisible();
	});
});

//====================================================
// Key Vault
//====================================================
const azureOf = async (token) =>
	(await api('GET', '/connections', null, token)).filter(
		(el) => el.system === 'AzureConnection' && el.vaultName.startsWith('qa-'),
	);

test.describe('Key Vault', () => {
	let bases;
	let models;

	test.beforeEach(async () => {
		const token = await getAdminToken();
		bases = (await api('GET', '/baseConfigurations', null, token)).sort(
			(a, b) => a.sequenceNumber - b.sequenceNumber,
		);
		models = await api('GET', '/configurationModels', null, token);
	});

	test.afterEach(async () => {
		const token = await getAdminToken();
		for (const connection of await azureOf(token)) {
			await api('DELETE', `/connections/${connection._id}`, null, token);
		}
	});

	const valueOf = (base) => models.find((el) => el.base === base.name).name;

	const seed = async (vaultName, extra = {}) =>
		api(
			'PATCH',
			'/connections',
			{
				system: 'AzureConnection',
				enabled: true,
				vaultName,
				url: `https://${vaultName}.vault.azure.net`,
				tenantId: '12345678-0000-4000-8000-000000008f21',
				clientId: '87654321-0000-4000-8000-000000003a12',
				clientSecret: 'qa-client-secret',
				items: [{ [bases[0].name]: valueOf(bases[0]) }],
				...extra,
			},
			await getAdminToken(),
		);

	const open = async (page) => {
		await loginAsAdmin(page);
		await page.goto('/settings/connections/azure');
		await expect(
			page.getByRole('heading', { name: 'Connections' }),
		).toBeVisible();
	};

	const item = (page, text) =>
		page.locator('.tower-entity-item', { hasText: text });

	test('adds a connection, generating the URL on request', async ({ page }) => {
		const token = await getAdminToken();
		await open(page);
		await page.getByRole('button', { name: 'Add connection' }).click();
		const name = page.getByLabel('Key Vault name');
		await expect(name).toBeFocused();
		await expect(page.locator('.tower-validation-summary')).toBeHidden();
		await expect(saveBar(page)).toContainText(
			'Complete the required connection details.',
		);

		await name.fill('qa-kv-new');
		const url = page.getByRole('textbox', { name: 'Key Vault URL' });
		await expect(url).toHaveValue('');
		await page
			.getByRole('button', {
				name: 'Set the Key Vault URL to https://qa-kv-new.vault.azure.net',
			})
			.click();
		await expect(url).toHaveValue('https://qa-kv-new.vault.azure.net');
		await page.getByLabel('Directory (tenant) ID').fill('tenant-0001');
		await page.getByLabel('Application (client) ID').fill('client-0002');
		await page
			.getByRole('textbox', { name: 'Client secret', exact: true })
			.fill('qa-new-secret');

		await page.getByRole('button', { name: 'Add rule' }).click();
		await expect(page.getByText('New rule')).toBeVisible();
		await expect(page.getByText('All configurations')).toBeVisible();

		await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Connection saved successfully')).toBeVisible();
		await expect(saveBar(page)).toBeHidden();
		const [saved] = await azureOf(token);
		expect(saved).toEqual(
			expect.objectContaining({
				url: 'https://qa-kv-new.vault.azure.net',
				tenantId: 'tenant-0001',
				clientId: 'client-0002',
				clientSecret: 'qa-new-secret',
				items: [{}],
			}),
		);
		await expect(
			item(page, 'Tenant …0001 · Client …0002 · 1 configuration rule'),
		).toHaveAttribute('aria-current', 'true');
	});

	test('keeps a custom URL and the saved secret', async ({ page }) => {
		const token = await getAdminToken();
		await seed('qa-kv-custom', {
			url: 'https://qa-kv-custom.vault.azure.cn',
		});
		await seed('qa-kv-other');
		await open(page);
		await page.getByLabel('Find connection').fill('azure.cn');
		await expect(item(page, 'qa-kv-other')).toBeHidden();
		await item(page, 'qa-kv-custom').click();

		await expect(
			page.getByRole('textbox', { name: 'Key Vault URL' }),
		).toHaveValue('https://qa-kv-custom.vault.azure.cn');
		await expect(page.getByText('Client secret configured')).toBeVisible();
		await expect(page.getByText('qa-client-secret')).toBeHidden();

		await page.getByLabel('Application (client) ID').fill('client-9999');
		await expect(
			page.getByText('the saved client secret is kept'),
		).toBeVisible();
		await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
		await expect(saveBar(page)).toBeHidden();
		const saved = (await azureOf(token)).find(
			(el) => el.vaultName === 'qa-kv-custom',
		);
		expect(saved.url).toBe('https://qa-kv-custom.vault.azure.cn');
		expect(saved.clientId).toBe('client-9999');
		expect(saved.clientSecret).toBe('qa-client-secret');
	});

	test('shares the rules and the test with Secrets Manager', async ({
		page,
	}) => {
		await seed('qa-kv-rules');
		await open(page);
		await item(page, 'qa-kv-rules').click();
		const name = `${bases[0].name}: ${valueOf(bases[0])}`;
		await page.getByRole('button', { name: `Remove rule for ${name}` }).click();
		await expect(
			page.getByText('The last rule cannot be removed').first(),
		).toBeVisible();
		await page
			.getByRole('button', { name: `Keep the rule for ${name}` })
			.click();
		await expect(saveBar(page)).toBeHidden();

		let body;
		await page.route(
			'**/connections/testConnection?type=AzureConnection',
			(route) => {
				body = route.request().postDataJSON();
				return route.fulfill({ status: 204 });
			},
		);
		await page.getByRole('button', { name: 'Test connection' }).click();
		await expect(
			page.getByText('Azure Key Vault returned the expected response'),
		).toBeVisible();
		expect(body).toEqual(
			expect.objectContaining({
				url: 'https://qa-kv-rules.vault.azure.net',
				clientSecret: 'qa-client-secret',
			}),
		);
		await page
			.getByLabel('Key Vault URL')
			.fill('https://other.vault.azure.net');
		await expect(page.getByText('Result out of date')).toBeVisible();
	});
});
