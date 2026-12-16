import { expect, test } from '@playwright/test';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { api } from '../e2e/helpers.js';

/*
 * The tutorials of docs/getting-started, step by step: first-configuration.md,
 * then first-integration.md, which continues from it. When a step of a
 * tutorial changes, change it here too.
 */
test.describe.configure({ mode: 'serial' });

const BASE_URL = 'http://localhost:3140';
const FIRST_PASSWORD = 'admin-password';
const NEW_PASSWORD = 'Acme-Admin-Password-1';
const example = (name) =>
	fileURLToPath(new URL(`../../../docs/examples/${name}`, import.meta.url));

// The answer of step 8, as the tutorial shows it
const EXPECTED = `db.url=postgres://billing-db.eu-west.internal:5432/billing
db.password=Fictional-Secret-1
http.port=8080
log.level=warn
metrics.enabled=true
`;

// The template of step 6
const TEMPLATE = `{% for variable in variables %}{{ variable.name }}={{ variable.value }}
{% endfor %}`;

// The template of the integration tutorial
const JSON_TEMPLATE = `{
{% for variable in variables %}  "{{ variable.name }}": {% if variable.type == "number" or variable.type == "boolean" %}{{ variable.value }}{% else %}"{{ variable.value }}"{% endif %}{% unless forloop.last %},{% endunless %}
{% endfor %}}`;

let page;
let token;

test.beforeAll(async ({ browser }) => {
	page = await browser.newPage();
});

test.afterAll(async () => {
	await page.close();
});

const saveBar = () => page.locator('.tower-save-bar');

const signIn = async (password) => {
	await page.goto('/login');
	await page.getByLabel('Username').fill('admin');
	await page.getByLabel('Password', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
};

test('1. sign in and change the password', async () => {
	await signIn(FIRST_PASSWORD);
	await expect(page).toHaveURL('/changePassword');
	await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
	await page.getByLabel('Confirm new password').fill(NEW_PASSWORD);
	await page.getByRole('button', { name: 'Change password' }).click();
	// Signed out: in again with the new password
	await expect(page).toHaveURL('/login');
	await signIn(NEW_PASSWORD);
	// No bases yet: Tower opens the base models
	await expect(page).toHaveURL('/settings/models');
});

test('2. create the hierarchy', async () => {
	for (const name of ['Environment', 'Region', 'Application']) {
		await page.getByRole('button', { name: 'Add base model' }).click();
		await page.getByLabel('Name', { exact: true }).fill(name);
		await page.keyboard.press('Enter');
	}
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(
		page.getByText('Base models updated successfully'),
	).toBeVisible();
});

test('3. add the values', async () => {
	const values = {
		Environment: ['DEV', 'TEST', 'PROD'],
		Region: ['eu-west', 'us-east'],
		Application: ['billing-api', 'checkout-web', 'inventory-sync'],
	};
	for (const [base, names] of Object.entries(values)) {
		await page.goto(`/bases/${base}`);
		for (const name of names) {
			// The list's button: an empty base also has one in its empty state
			await page
				.getByRole('complementary', { name: `Values of ${base}` })
				.getByRole('button', { name: 'New value' })
				.click();
			await page.getByLabel('Name', { exact: true }).fill(name);
			await page.getByLabel('Name', { exact: true }).press('Enter');
			await expect(
				page
					.getByRole('complementary', { name: `Values of ${base}` })
					.getByText(name, { exact: true }),
			).toBeVisible();
		}
	}
});

test('4. create the configuration', async () => {
	await page.goto('/configuration');
	await page.getByRole('button', { name: 'Browse hierarchy' }).click();
	const browser = page.getByRole('dialog', { name: 'Browse hierarchy' });
	for (const [base, value] of [
		['Environment', 'PROD'],
		['Region', 'eu-west'],
		['Application', 'billing-api'],
	]) {
		await browser
			.getByRole('listbox', { name: base, exact: true })
			.getByRole('option', { name: value, exact: true })
			.click();
	}
	await browser.getByRole('button', { name: 'Open configuration' }).click();
	await expect(page).toHaveURL('/configuration/PROD/eu-west/billing-api');

	await page.getByRole('button', { name: 'Add first variable' }).click();
	const add = async (name, type, value) => {
		await page.getByLabel('New variable name').fill(name);
		if (type) {
			await page
				.getByRole('group', { name: 'New variable', exact: true })
				.getByRole('combobox', { name: /^Type/ })
				.click();
			await page.getByRole('option', { name: type, exact: true }).click();
		}
		await page.getByLabel('New variable value').fill(value);
		await page.getByRole('button', { name: 'Add', exact: true }).click();
	};
	await add(
		'db.url',
		null,
		'postgres://billing-db.eu-west.internal:5432/billing',
	);
	await add('db.password', 'Password', 'Fictional-Secret-1');
	await add('http.port', 'Number', '8080');
	await add('log.level', null, 'debug');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Version #1')).toBeVisible();
});

test('5. add constant variables', async () => {
	await page
		.getByRole('button', { name: 'Open constants at Environment: PROD' })
		.click();
	await expect(page).toHaveURL('/configuration/PROD');
	await page.getByRole('button', { name: 'Add first variable' }).click();
	await page.getByLabel('New constant variable name').fill('log.level');
	await page.getByLabel('New constant variable value').fill('warn');
	await page.getByRole('button', { name: 'Add', exact: true }).click();

	await page.getByLabel('New constant variable name').fill('metrics.enabled');
	await page.getByLabel('New constant variable value').fill('true');
	await page.getByRole('switch', { name: 'Forced', exact: true }).uncheck();
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Version #1')).toBeVisible();

	// The configuration shows them, with their level
	await page.goto('/configuration/PROD/eu-west/billing-api');
	await expect(
		page.getByText('metrics.enabled', { exact: true }),
	).toBeVisible();
	await expect(page.locator('.tower-constant-label')).toHaveText([
		/Forced constant\s+· Environment: PROD$/,
		/ Constant\s+· Environment: PROD$/,
	]);
	await expect(page.getByLabel('Value of log.level')).toContainText('warn');
});

test('6. add an endpoint', async () => {
	await page.goto('/settings/endpointsAndTemplates');
	await page.getByRole('button', { name: 'Add endpoint' }).click();
	await expect(page.getByLabel('Endpoint URL pattern')).toHaveValue(
		'{Environment}/{Region}/{Application}',
	);
	await page.getByLabel('Response type').click();
	await page.getByRole('option', { name: 'Plain text' }).click();
	await page.locator('.tower-template .ace_content').click();
	await page.keyboard.press('Control+A');
	// Pasted, as the reader of the tutorial does: typing pairs the braces
	await page.keyboard.insertText(TEMPLATE);
	await saveBar().getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Endpoints saved successfully')).toBeVisible();
	await expect(page.getByRole('list', { name: 'Endpoints' })).toContainText(
		'/v1/{Environment}/{Region}/{Application}',
	);
});

test('7. give an application access to its configuration only', async () => {
	// The permissions of the applications
	await page.goto('/settings/permissions');
	await page
		.getByRole('list', { name: 'Bases' })
		.getByRole('button', { name: /Application/ })
		.click();
	// Every application, so that each one is restricted
	for (const name of ['billing-api', 'checkout-web', 'inventory-sync']) {
		await page.getByRole('checkbox', { name, exact: true }).check();
	}
	await page.getByRole('button', { name: 'Save changes' }).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Save changes' })
		.click();
	await expect(
		page.getByText('Custom permissions saved successfully'),
	).toBeVisible();

	// A group with it
	await page.goto('/settings/groups');
	await page.getByRole('button', { name: 'Add group' }).click();
	await page.getByLabel('Group name').fill('billing-api-readers');
	await page.getByRole('checkbox', { name: /View configurations/ }).check();
	await page.getByRole('checkbox', { name: /^View billing-api / }).check();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Group data saved successfully')).toBeVisible();

	// A technical user in the group
	await page.goto('/settings/users');
	await page.getByRole('button', { name: 'Add user' }).click();
	await page.getByLabel('Username').fill('billing-api');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(
		page.getByText('Temporary password of billing-api'),
	).toBeVisible();
	await page.getByLabel('Groups').fill('billing');
	await page
		.getByRole('option', { name: 'billing-api-readers', exact: true })
		.click();
	await page.getByRole('button', { name: 'Set as technical user' }).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Set as technical user' })
		.click();
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Access token', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Show token' }).click();
	token = (await page.locator('.tower-token__value').innerText()).trim();
	expect(token.length).toBeGreaterThan(20);
});

const run = async (command, file) => {
	const { stdout } = await promisify(execFile)(command, [example(file)], {
		env: { ...process.env, TOWER_URL: BASE_URL, TOWER_TOKEN: token },
	});
	return stdout;
};

const adminToken = async () =>
	(
		await api('POST', '/members/login', {
			username: 'admin',
			password: NEW_PASSWORD,
		})
	).id;

test('8. read the configuration as the application', async () => {
	expect(await run('bash', 'read-configuration.sh')).toBe(EXPECTED);
});

test('what the tutorial says it made', async () => {
	const admin = await adminToken();
	const [configuration] = await api(
		'GET',
		'/configurations?filter=' +
			encodeURIComponent(
				JSON.stringify({ where: { Application: 'billing-api' } }),
			),
		null,
		admin,
	);
	expect(configuration.variables.map(({ name, type }) => [name, type])).toEqual(
		[
			['db.url', 'string'],
			['db.password', 'password'],
			['http.port', 'number'],
			['log.level', 'string'],
		],
	);

	const groups = await api('GET', '/groups', null, admin);
	expect(
		groups.find((el) => el.name === 'billing-api-readers').roles.sort(),
	).toEqual([
		'configuration.view',
		'configurationModel.Application.billing-api.view',
	]);

	// Another application's configuration is not found with the token
	await api(
		'POST',
		'/configurations',
		{
			Environment: 'PROD',
			Region: 'eu-west',
			Application: 'checkout-web',
			basedOnVersion: 0,
			variables: [{ name: 'http.port', type: 'number', value: 8081 }],
		},
		admin,
	);
	const other = await fetch(`${BASE_URL}/v1/PROD/eu-west/checkout-web`, {
		headers: { Authorization: `Bearer ${token}` },
	});
	expect(other.status).toBe(404);
	// The administrator finds it
	expect(
		await api('GET', '/v1/PROD/eu-west/checkout-web', null, admin),
	).toContain('http.port=8081');
	// Without a token
	expect((await fetch(`${BASE_URL}/v1/PROD/eu-west/billing-api`)).status).toBe(
		401,
	);
});

test('integration 1. add a JSON endpoint', async () => {
	await page.goto('/settings/endpointsAndTemplates');
	await page.getByRole('button', { name: 'Add endpoint' }).click();
	await page
		.getByLabel('Endpoint URL pattern')
		.fill('json/{Environment}/{Region}/{Application}');
	await page.getByLabel('Response type').click();
	await page.getByRole('option', { name: 'JSON', exact: true }).click();
	await page.locator('.tower-template .ace_content').click();
	await page.keyboard.press('Control+A');
	await page.keyboard.insertText(JSON_TEMPLATE);
	await saveBar().getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Endpoints saved successfully')).toBeVisible();
});

test('integration 2. read it from the application', async () => {
	const answer = await fetch(`${BASE_URL}/v1/json/PROD/eu-west/billing-api`, {
		headers: { Authorization: `Bearer ${token}` },
	});
	expect(answer.headers.get('content-type')).toContain('application/json');
	expect(await answer.json()).toEqual({
		'db.url': 'postgres://billing-db.eu-west.internal:5432/billing',
		'db.password': 'Fictional-Secret-1',
		'http.port': 8080,
		'log.level': 'warn',
		'metrics.enabled': 'true',
	});
	expect(await run('node', 'read-configuration.mjs')).toBe(
		'Port 8080, log level warn, metrics on\n',
	);
});

test('integration 3. a new version, and an earlier one', async () => {
	await page.goto('/configuration/PROD/eu-west/billing-api');
	await page.getByLabel('Value of http.port').fill('8090');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Version #2')).toBeVisible();

	expect(await run('node', 'read-configuration.mjs')).toBe(
		'Port 8090, log level warn, metrics on\n',
	);
	expect(
		JSON.parse(await run('bash', 'read-configuration-version.sh'))['http.port'],
	).toBe(8080);
});

test('integration 4. failures', async () => {
	// A token that is not valid
	const { status } = await fetch(
		`${BASE_URL}/v1/json/PROD/eu-west/billing-api`,
		{ headers: { Authorization: 'Bearer not-a-token' } },
	);
	expect(status).toBe(401);
	// A version that does not exist
	const missing = await fetch(
		`${BASE_URL}/v1/json/PROD/eu-west/billing-api?version=9`,
		{ headers: { Authorization: `Bearer ${token}` } },
	);
	expect(missing.status).toBe(404);
	// A value that does not exist
	const unknown = await fetch(`${BASE_URL}/v1/json/PROD/eu-west/billing`, {
		headers: { Authorization: `Bearer ${token}` },
	});
	expect(unknown.status).toBe(404);
	// A user without the permission to view configurations
	await api(
		'POST',
		'/members',
		{
			username: 'no-groups',
			display: 'no-groups',
			type: 'local',
			password: 'No-Groups-Password-1',
			newUser: false,
			technicalUser: false,
			blocked: false,
			groups: [],
		},
		await adminToken(),
	);
	const forbidden = await fetch(
		`${BASE_URL}/v1/json/PROD/eu-west/billing-api`,
		{
			headers: {
				Authorization: `Basic ${btoa('no-groups:No-Groups-Password-1')}`,
			},
		},
	);
	expect(forbidden.status).toBe(403);
	// The program stops, with the reason
	await expect(
		promisify(execFile)('node', [example('read-configuration.mjs')], {
			env: { ...process.env, TOWER_URL: BASE_URL, TOWER_TOKEN: 'x' },
		}),
	).rejects.toThrow('Tower answered 401');
});
