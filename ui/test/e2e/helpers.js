import { expect } from '@playwright/test';

export const ADMIN_PASSWORD = 'admin-password';

/**
 * Calls the API, outside of the session of the browser.
 */
export const api = async (method, path, body, token) => {
	const response = await fetch(`http://localhost:3140${path}`, {
		method,
		headers: {
			'content-type': 'application/json',
			...(token && { Authorization: token }),
		},
		...(body && { body: JSON.stringify(body) }),
	});

	if (!response.ok) {
		throw new Error(
			`${method} ${path}: ${response.status} ${await response.text()}`,
		);
	}

	const text = await response.text();
	const json = response.headers.get('content-type')?.includes('json');
	return json ? JSON.parse(text) : text;
};

export const getAdminToken = async () =>
	(
		await api('POST', '/members/login', {
			username: 'admin',
			password: ADMIN_PASSWORD,
		})
	).id;

/**
 * Changes the behavior of the simulated providers.
 */
export const setProviders = (state) =>
	fetch('http://127.0.0.1:3141/state', {
		method: 'POST',
		body: JSON.stringify(state),
	});

export const login = async (page, username, password) => {
	await page.goto('/login');
	await page.getByLabel('Username').fill(username);
	await page.getByLabel('Password', { exact: true }).fill(password);
	await page.getByRole('button', { name: 'Sign in', exact: true }).click();
};

export const loginAsAdmin = async (page) => {
	await login(page, 'admin', ADMIN_PASSWORD);
	await expect(page).toHaveURL('/configuration');
};

/** The dialog adding a variable or a constant. */
export const addDialog = (page) =>
	page.getByRole('dialog', { name: /^Add (constant )?variable$/ });

/**
 * Adds a variable by its full name to the configuration or the constants
 * shown, without saving. The opener is Add first variable where there is none.
 */
export const addVariable = async (
	page,
	name,
	{ value, type, opener = 'Add variable' } = {},
) => {
	await page.getByRole('button', { name: opener, exact: true }).click();
	const dialog = addDialog(page);
	await dialog.getByText('Full name', { exact: true }).click();
	await dialog.getByLabel('Full variable name', { exact: true }).fill(name);
	if (type) {
		await dialog.getByRole('combobox', { name: /^Type/ }).click();
		await page.getByRole('option', { name: type, exact: true }).click();
	}
	if (value !== undefined) {
		await dialog.getByLabel('Value', { exact: true }).fill(value);
	}
	await dialog
		.getByRole('button', { name: 'Add variable', exact: true })
		.click();
	await expect(dialog).toHaveCount(0);
};

/** The menu of a variable or a group, opened with the button in its row. */
const openMenu = async (page, about) => {
	await page
		.getByRole('button', { name: `Actions for ${about}`, exact: true })
		.click();
	const menu = page.getByRole('menu', {
		name: `Actions for ${about}`,
		exact: true,
	});
	await expect(menu).toBeVisible();
	return menu;
};
export const variableMenu = (page, name) => openMenu(page, `variable ${name}`);
export const groupMenu = (page, path) => openMenu(page, `group ${path}`);
export const choose = (menu, action) =>
	menu.getByRole('menuitem', { name: action, exact: true }).click();

/** Removes a variable or a constant with its menu, without saving. */
export const removeVariable = async (page, name) => {
	await choose(await variableMenu(page, name), 'Remove variable');
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Remove', exact: true })
		.click();
};

/**
 * An administrator token with a recent password, and changes of providers made
 * as another administrator would.
 */
export const providerAdmin = async () => {
	const token = await getAdminToken();
	const path = '/authenticationProviders';
	await api(
		'POST',
		`${path}/reauthenticate`,
		{ password: ADMIN_PASSWORD },
		token,
	);
	const registry = () => api('GET', `${path}/mappings`, null, token);
	const provider = async (id) =>
		(await api('GET', path, null, token)).providers.find((el) => el.id === id);
	return {
		token,
		registry,
		provider,
		create: async (identity, configuration, enabled = false) => {
			const { id } = await api('GET', `${path}/new`, null, token);
			await api(
				'POST',
				`${path}/${id}/save`,
				{ revision: 0, enabled, identity, configuration },
				token,
			);
			return id;
		},
		// save, mapping, removeMapping or delete, on the current revision
		change: async (id, action, body = {}) =>
			api(
				'POST',
				`${path}/${id}/${action}`,
				{ revision: (await provider(id)).revision, ...body },
				token,
			),
		group: async (name, roles) =>
			(await api('POST', '/groups', { name, roles }, token))._id,
	};
};

/**
 * Changes the database directly, for what the API cannot do: turning on a
 * provider without a browser, and accounts from before Tower 4.1.
 */
export const withDatabase = async (work) => {
	const { createRequire } = await import('node:module');
	const require = createRequire(new URL('../../../backend/', import.meta.url));
	const { MongoClient, ObjectId } = require('mongodb');
	const client = await new MongoClient(process.env.MONGO_URL).connect();
	try {
		return await work(client.db(process.env.TOWER_TEST_DATABASE), ObjectId);
	} finally {
		await client.close();
	}
};
