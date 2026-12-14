import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

// Hooks of constant variables are called after they are saved, and a failing
// one is only logged; the hooks made here are removed after each test anyway
const MODEL = 'ConstantVariable';
const METHOD = 'afterCreate';

const parentOf = async (token) => {
	const all = await api('GET', '/hooks', null, token);
	return all.find((el) => el.model === MODEL && el.method === METHOD);
};

test.afterEach(async () => {
	const token = await getAdminToken();
	for (const parent of await api('GET', '/hooks', null, token)) {
		for (const hook of parent.hooks) {
			await api(
				'DELETE',
				`/hooks/${parent._id}/hookObject/${hook._id}`,
				null,
				token,
			);
		}
	}
});

const open = async (page) => {
	await loginAsAdmin(page);
	await page.goto('/settings/hooks');
	await page
		.locator(`#tower-hook-model-${MODEL}`)
		.getByRole('button', { name: /^After create/ })
		.click();
	await expect(
		page.getByRole('heading', { name: 'After create' }),
	).toBeVisible();
};

const saveBar = (page) => page.locator('.tower-save-bar');

test('adds a hook with headers to the selected event', async ({ page }) => {
	const token = await getAdminToken();
	await open(page);
	await expect(page.getByText('No hooks configured')).toBeVisible();

	await page.getByRole('button', { name: 'Add hook' }).click();
	await expect(page.getByLabel('Destination URL')).toBeFocused();
	await expect(page.getByText('New hook', { exact: true })).toBeVisible();
	await expect(saveBar(page)).toContainText('Fix 1 hook');

	await page.getByLabel('Destination URL').fill('ftp://example.com');
	await expect(page.getByText('Invalid URL').first()).toBeVisible();
	await page.getByLabel('Destination URL').fill('https://example.com/qa-hook');

	await page.getByRole('button', { name: /^Add header to the hook/ }).click();
	await expect(page.getByLabel('Name of header 1')).toBeFocused();
	await page.keyboard.type('X-Qa');
	await page.getByLabel('Value of header X-Qa').fill('one');
	await expect(saveBar(page)).toContainText('1 unsaved change');
	await expect(saveBar(page)).toContainText('Constant variable · After create');

	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Hooks saved successfully')).toBeVisible();
	await expect(saveBar(page)).toHaveCount(0);

	const saved = (await parentOf(token)).hooks;
	expect(saved).toHaveLength(1);
	expect(saved[0]).toMatchObject({
		url: 'https://example.com/qa-hook',
		method: 'GET',
		payload: 'nonSensitive',
		headers: [{ name: 'X-Qa', value: 'one', sensitive: false }],
	});
	await expect(
		page
			.locator(`#tower-hook-model-${MODEL}`)
			.getByRole('button', { name: /^After create/ }),
	).toContainText('1 hook');
});

test('edits, discards and deletes saved hooks in their order', async ({
	page,
}) => {
	const token = await getAdminToken();
	const parent = await parentOf(token);
	for (const id of ['qa-1', 'qa-2', 'qa-3']) {
		await api(
			'POST',
			`/hooks/${parent._id}/hookObject`,
			{
				_id: id,
				url: `https://example.com/${id}`,
				method: 'POST',
				template: '{}',
				headers: [{ name: 'X-Id', value: id }],
			},
			token,
		);
	}
	await open(page);

	// Several hooks start closed
	const toggle = (id) =>
		page.getByRole('button', {
			name: new RegExp(`^POST https://example\\.com/${id} `),
		});
	await expect(toggle('qa-1')).toHaveAttribute('aria-expanded', 'false');
	await toggle('qa-2').click();
	await expect(toggle('qa-2')).toHaveAttribute('aria-expanded', 'true');

	await page.getByLabel('Destination URL').fill('https://example.com/qa-2b');
	await page.getByRole('button', { name: 'Remove X-Id header' }).click();
	await expect(
		page.getByText('No additional headers configured.'),
	).toBeVisible();
	await expect(page.locator('.tower-hook').nth(1)).toContainText('Modified');
	await saveBar(page).getByRole('button', { name: 'Discard' }).click();
	await expect(page.getByLabel('Destination URL')).toHaveValue(
		'https://example.com/qa-2',
	);
	await expect(saveBar(page)).toHaveCount(0);

	// Deleting is confirmed, then waits for Save
	await page
		.getByRole('button', { name: 'Delete hook to https://example.com/qa-1' })
		.click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Delete hook' })
		.click();
	await expect(page.locator('.tower-hook').first()).toContainText(
		'Deleted when you save',
	);
	await page
		.getByRole('button', { name: 'Keep the hook to https://example.com/qa-1' })
		.click();
	await expect(saveBar(page)).toHaveCount(0);

	await page
		.getByRole('button', { name: 'Delete hook to https://example.com/qa-1' })
		.click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Delete hook' })
		.click();
	await page.getByLabel('Destination URL').fill('https://example.com/qa-2b');
	await expect(saveBar(page)).toContainText('2 unsaved changes');
	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Hooks saved successfully')).toBeVisible();

	const saved = (await parentOf(token)).hooks;
	expect(saved.map((el) => el.url)).toEqual([
		'https://example.com/qa-2b',
		'https://example.com/qa-3',
	]);
	expect(saved[0].headers).toEqual([
		{ name: 'X-Id', value: 'qa-2', sensitive: false },
	]);
});

test('keeps sensitive header values hidden, and sends all variables when chosen', async ({
	page,
}) => {
	const token = await getAdminToken();
	await open(page);

	await page.getByRole('button', { name: 'Add hook' }).click();
	await page
		.getByLabel('Destination URL')
		.fill('https://example.com/qa-secret');
	await page.getByRole('button', { name: /^Add header to the hook/ }).click();
	await page.keyboard.type('Authorization');
	// Authentication headers are always sensitive
	const sensitive = page.getByRole('checkbox', {
		name: 'Header Authorization is sensitive',
	});
	await expect(sensitive).toHaveAttribute('aria-checked', 'true');
	await expect(sensitive).toHaveAttribute('aria-disabled', 'true');
	await expect(
		page.getByLabel('Value of header Authorization'),
	).toHaveAttribute('type', 'password');
	await page
		.getByLabel('Value of header Authorization')
		.fill('Bearer qa-token');
	await page.getByRole('radio', { name: /^All variables/ }).click();

	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Hooks saved successfully')).toBeVisible();

	const all = await api('GET', '/hooks', null, token);
	expect(JSON.stringify(all)).not.toContain('qa-token');
	const [saved] = (await parentOf(token)).hooks;
	expect(saved.payload).toBe('all');
	expect(saved.headers).toEqual([
		{ name: 'Authorization', sensitive: true, valueConfigured: true },
	]);

	// The saved value is only shown as hidden; the hook is not changed
	await expect(
		page.getByLabel('Value of header Authorization saved and hidden'),
	).toBeVisible();
	await expect(saveBar(page)).toHaveCount(0);

	// Another server needs the value again
	await page
		.getByLabel('Destination URL')
		.fill('https://elsewhere.example.com/qa');
	await expect(saveBar(page)).toContainText('Fix 1 hook');
	await expect(
		page.getByText(
			'The URL is on another server: enter the sensitive header values again',
		),
	).toBeVisible();
	await page
		.getByRole('button', { name: 'Replace the value of header Authorization' })
		.click();
	await expect(page.getByLabel('Value of header Authorization')).toBeFocused();
	await page.keyboard.type('Bearer qa-token-2');
	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(saveBar(page)).toHaveCount(0);

	const [moved] = (await parentOf(token)).hooks;
	expect(moved.url).toBe('https://elsewhere.example.com/qa');
	expect(moved.headers[0].valueConfigured).toBe(true);
});

test('asks before opening another event with unsaved hooks', async ({
	page,
}) => {
	await open(page);
	await page.getByRole('button', { name: 'Add hook' }).click();
	await page.getByLabel('Destination URL').fill('https://example.com/qa');

	await page
		.locator(`#tower-hook-model-${MODEL}`)
		.getByRole('button', { name: /^Before create/ })
		.click();
	await expect(
		page.getByText('Unsaved changes', { exact: true }),
	).toBeVisible();
	await page.getByRole('button', { name: 'Keep editing' }).click();
	await expect(
		page.getByRole('heading', { name: 'After create' }),
	).toBeVisible();

	await page
		.locator(`#tower-hook-model-${MODEL}`)
		.getByRole('button', { name: /^Before create/ })
		.click();
	await page.getByRole('button', { name: 'Discard changes' }).click();
	await expect(
		page.getByRole('heading', { name: 'Before create' }),
	).toBeVisible();
	await expect(page.getByText('No hooks configured')).toBeVisible();
	await expect(saveBar(page)).toHaveCount(0);
});

test('keeps the changes when saving fails', async ({ page }) => {
	await open(page);
	await page.route('**/hookObject', (route) =>
		route.request().method() === 'POST'
			? route.fulfill({ status: 500, body: '{}' })
			: route.continue(),
	);

	await page.getByRole('button', { name: 'Add hook' }).click();
	await page.getByLabel('Destination URL').fill('https://example.com/qa');
	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Error saving hook configuration')).toBeVisible();
	await expect(page.getByText('New hook', { exact: true })).toBeVisible();
	await expect(page.getByLabel('Destination URL')).toHaveValue(
		'https://example.com/qa',
	);
});

test('lists the variables the request body of the event can use', async ({
	page,
}) => {
	await open(page);
	await page.getByRole('button', { name: 'Add hook' }).click();
	await expect(
		page.getByText('The URL and headers are sent exactly as entered'),
	).toBeVisible();

	const help = page.locator('.tower-hook__variables');
	await help.getByText('Variables you can use').click();
	// Constant variables after they are saved: bases, variables and the record
	for (const name of ['Environment', 'variables', 'version', 'createdBy']) {
		await expect(
			help.getByText(`{{ ${name} }}`, { exact: true }),
		).toBeVisible();
	}
	await expect(
		help.getByRole('link', { name: /introduction to Liquid/ }),
	).toHaveAttribute(
		'href',
		'https://liquidjs.com/tutorials/intro-to-liquid.html',
	);
	await expect(
		help.getByText('{{ description }}', { exact: true }),
	).toHaveCount(0);
});
