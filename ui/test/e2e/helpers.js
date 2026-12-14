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
 * Changes the behavior of the simulated Google and GitHub.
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
