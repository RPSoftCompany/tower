import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

// mongodb is a dependency of the backend
const require = createRequire(new URL('../../../backend/', import.meta.url));

// Other tests read /v1/{Environment}: the endpoints are put back after each test
let originals = [];

test.beforeEach(async () => {
	const token = await getAdminToken();
	originals = await api('GET', '/restConfigurations', null, token);
});

test.afterEach(async () => {
	const token = await getAdminToken();
	for (const endpoint of await api('GET', '/restConfigurations', null, token)) {
		await api('DELETE', `/restConfigurations/${endpoint._id}`, null, token);
	}
	for (const { url, returnType, template, sequenceNumber } of originals) {
		await api(
			'POST',
			'/restConfigurations',
			{ url, returnType, template, sequenceNumber },
			token,
		);
	}
});

const seed = async (urls) => {
	const token = await getAdminToken();
	for (const [index, url] of urls.entries()) {
		await api(
			'POST',
			'/restConfigurations',
			{
				url,
				returnType: 'plain text',
				template: `template of ${url}`,
				sequenceNumber: originals.length + index,
			},
			token,
		);
	}
};

/**
 * A configuration saved at Environment TEST for the test, which /v1 renders:
 * the global setup saves one only for PROD. One saved already, as by
 * configuration.spec.js, is used and kept; one saved here is removed after the
 * test (the API removes no configuration), so that TEST is again without one
 * for the tests that expect so, whatever the order of the files
 */
const withTestConfiguration = async (use) => {
	const { MongoClient } = require('mongodb');
	const client = await new MongoClient(process.env.MONGO_URL).connect();
	const db = client.db(process.env.TOWER_TEST_DATABASE);
	const where = { Environment: 'TEST' };
	const created =
		(await db.collection('configuration').countDocuments(where)) === 0;
	try {
		if (created) {
			await api(
				'POST',
				'/configurations',
				{
					Environment: 'TEST',
					basedOnVersion: 0,
					variables: [
						{ name: 'greeting', type: 'string', value: 'hello-test' },
					],
				},
				await getAdminToken(),
			);
		}
		await use();
	} finally {
		if (created) {
			for (const name of ['configuration', 'maxConfiguration']) {
				await db.collection(name).deleteMany(where);
			}
		}
		await client.close();
	}
};

const saved = async () =>
	(await api('GET', '/restConfigurations', null, await getAdminToken())).sort(
		(a, b) => a.sequenceNumber - b.sequenceNumber,
	);

const open = async (page) => {
	await loginAsAdmin(page);
	await page.goto('/settings/endpointsAndTemplates');
	await expect(page.getByRole('heading', { name: 'Endpoints' })).toBeVisible();
};

const list = (page) => page.getByRole('list', { name: 'Endpoints' });
// The entry of exactly that URL pattern
const item = (page, url) =>
	list(page).getByRole('button', {
		name: new RegExp(`/v1/${url.replace(/[{}]/g, (c) => `\\${c}`)}(\\s|$)`),
	});
const saveBar = (page) => page.locator('.tower-save-bar');
const urlInput = (page) => page.getByLabel('Endpoint URL pattern');
const editorValue = (page) =>
	page.evaluate(() =>
		document.querySelector('.tower-template .ace_editor').env.editor.getValue(),
	);
const typeInEditor = async (page, text) => {
	await page.locator('.tower-template .ace_content').click();
	await page.keyboard.press('Control+End');
	await page.keyboard.type(text);
};

test('adds an endpoint, puts it first and saves it', async ({ page }) => {
	await withTestConfiguration(async () => {
		await open(page);
		await expect(item(page, '{Environment}')).toHaveAttribute(
			'aria-current',
			'true',
		);

		await page.getByRole('button', { name: 'Add endpoint' }).click();
		await expect(urlInput(page)).toBeFocused();
		// A new endpoint starts with the whole hierarchy, already used here
		await expect(urlInput(page)).toHaveValue('{Environment}');
		await expect(
			page.getByText('Endpoint with such URL exists already'),
		).toBeVisible();
		await expect(saveBar(page)).toContainText(
			'Fix the URL pattern of 1 endpoint',
		);
		// The saved endpoint keeps its URL: only the new one is wrong
		await expect(item(page, '{Environment}').first()).not.toContainText(
			'Has errors',
		);

		await urlInput(page).fill('qa/');
		await page.getByRole('button', { name: 'Insert {Environment}' }).click();
		await expect(urlInput(page)).toHaveValue('qa/{Environment}');
		await expect(urlInput(page)).toBeFocused();

		await page.getByLabel('Response type').click();
		await page.getByRole('option', { name: 'Plain text' }).click();
		await page.locator('.tower-template .ace_content').click();
		await page.keyboard.press('Control+A');
		await page.keyboard.type('qa-template');

		await page.getByRole('button', { name: 'Reorder endpoints' }).click();
		await page
			.getByRole('button', { name: 'Move /v1/qa/{Environment} up' })
			.click();
		await page.getByRole('button', { name: 'Finish reordering' }).click();
		await expect(item(page, 'qa/{Environment}')).toContainText('01');
		await expect(item(page, 'qa/{Environment}')).toContainText('New endpoint');
		// Moved down only by the new endpoint: not a change of its own
		await expect(item(page, '{Environment}')).toContainText('02');
		await expect(item(page, '{Environment}')).not.toContainText(
			'Position changed',
		);

		await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Endpoints saved successfully')).toBeVisible();
		await expect(saveBar(page)).toBeHidden();

		const endpoints = await saved();
		expect(endpoints.map((el) => [el.url, el.sequenceNumber])).toEqual([
			['qa/{Environment}', 0],
			['{Environment}', 1],
		]);
		expect(endpoints[0]).toMatchObject({
			returnType: 'plain text',
			template: 'qa-template',
		});
		expect(await api('GET', '/v1/qa/TEST', null, await getAdminToken())).toBe(
			'qa-template',
		);
	});
});

test('inserts a placeholder in place of the selection', async ({ page }) => {
	await open(page);
	await page.getByRole('button', { name: 'Add endpoint' }).click();
	await urlInput(page).fill('qa/XX/end');
	await urlInput(page).evaluate((input) => input.setSelectionRange(3, 5));
	await page.getByRole('button', { name: 'Insert {Environment}' }).click();

	await expect(urlInput(page)).toHaveValue('qa/{Environment}/end');
	await expect(urlInput(page)).toBeFocused();
	expect(await urlInput(page).evaluate((input) => input.selectionStart)).toBe(
		16,
	);
});

test('keeps the draft and undo history of each endpoint', async ({ page }) => {
	await seed(['qa-a/{Environment}', 'qa-b/{Environment}']);
	await open(page);

	await item(page, 'qa-a/{Environment}').click();
	await typeInEditor(page, ' edited');
	await expect(item(page, 'qa-a/{Environment}')).toContainText('Modified');

	await item(page, 'qa-b/{Environment}').click();
	expect(await editorValue(page)).toBe('template of qa-b/{Environment}');
	await page.getByRole('button', { name: /Wrap/ }).click();
	await expect(page.getByRole('button', { name: 'Wrap on' })).toHaveAttribute(
		'aria-pressed',
		'true',
	);
	await expect(item(page, 'qa-b/{Environment}')).not.toContainText('Modified');

	await item(page, 'qa-a/{Environment}').click();
	expect(await editorValue(page)).toBe('template of qa-a/{Environment} edited');
	await page.locator('.tower-template .ace_content').click();
	await page.keyboard.press('Control+Z');
	expect(await editorValue(page)).toBe('template of qa-a/{Environment}');
	await expect(saveBar(page)).toBeHidden();

	await typeInEditor(page, '!');
	await saveBar(page).getByRole('button', { name: 'Discard' }).click();
	await expect(saveBar(page)).toBeHidden();
	expect(await editorValue(page)).toBe('template of qa-a/{Environment}');
});

test('reorders with the arrows, and back', async ({ page }) => {
	await seed(['qa-a/{Environment}', 'qa-b/{Environment}']);
	await open(page);

	await page.getByLabel('Find endpoint').fill('qa-b');
	await expect(page.getByText('1 of 3 endpoints')).toBeVisible();
	await expect(
		page.getByText('Reordering shows the whole list and clears your search.'),
	).toBeVisible();
	await page.getByRole('button', { name: 'Reorder endpoints' }).click();
	await expect(page.getByText('3 endpoints', { exact: true })).toBeVisible();

	const down = page.getByRole('button', {
		name: 'Move /v1/qa-a/{Environment} down',
	});
	await down.click();
	// Now last: the focus stays on the arrow still available
	await expect(
		page.getByRole('button', { name: 'Move /v1/qa-a/{Environment} up' }),
	).toBeFocused();
	await expect(list(page).getByText('Position changed')).toHaveCount(1);
	await expect(saveBar(page)).toBeVisible();

	await page
		.getByRole('button', { name: 'Move /v1/qa-a/{Environment} up' })
		.click();
	await expect(list(page).getByText('Position changed')).toHaveCount(0);
	await expect(saveBar(page)).toBeHidden();

	await down.click();
	await page.getByRole('button', { name: 'Finish reordering' }).click();
	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(saveBar(page)).toBeHidden();
	expect((await saved()).map((el) => el.url)).toEqual([
		'{Environment}',
		'qa-b/{Environment}',
		'qa-a/{Environment}',
	]);
});

test('finds endpoints', async ({ page }) => {
	await seed(['qa-a/{Environment}']);
	await open(page);
	await page.getByLabel('Find endpoint').fill('zzz');
	await expect(page.getByText('No endpoints match your search.')).toBeVisible();
	await page.getByRole('button', { name: 'Clear search' }).click();
	await expect(page.getByText('2 endpoints', { exact: true })).toBeVisible();
});

test('deletes a saved endpoint on save, a new one at once', async ({
	page,
}) => {
	await seed(['qa-a/{Environment}']);
	await open(page);

	await page.getByRole('button', { name: 'Add endpoint' }).click();
	await expect(page.getByText('3 endpoints', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: /^Remove new endpoint/ }).click();
	await expect(page.getByText('2 endpoints', { exact: true })).toBeVisible();
	await expect(saveBar(page)).toBeHidden();

	await item(page, 'qa-a/{Environment}').click();
	await page
		.getByRole('button', { name: 'Delete endpoint /v1/qa-a/{Environment}' })
		.click();
	await expect(page.getByText('Requests to')).toContainText(
		'/v1/qa-a/{Environment}',
	);
	await page
		.getByRole('button', { name: 'Delete endpoint', exact: true })
		.click();
	await expect(item(page, 'qa-a/{Environment}')).toContainText(
		'Deleted when you save',
	);

	await page.getByRole('button', { name: 'Keep endpoint' }).click();
	await expect(saveBar(page)).toBeHidden();

	await page
		.getByRole('button', { name: 'Delete endpoint /v1/qa-a/{Environment}' })
		.click();
	await page
		.getByRole('button', { name: 'Delete endpoint', exact: true })
		.click();
	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(saveBar(page)).toBeHidden();
	expect((await saved()).map((el) => el.url)).toEqual(['{Environment}']);
});

test('keeps the changes when saving fails', async ({ page }) => {
	await seed(['qa-a/{Environment}']);
	await open(page);
	await page.route('**/restConfigurations/*', (route) =>
		route.request().method() === 'PUT'
			? route.fulfill({ status: 500, body: '{}' })
			: route.fallback(),
	);

	await item(page, 'qa-a/{Environment}').click();
	await typeInEditor(page, ' edited');
	await saveBar(page).getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Error saving endpoints')).toBeVisible();
	await expect(item(page, 'qa-a/{Environment}')).toContainText('Modified');
	expect(await editorValue(page)).toBe('template of qa-a/{Environment} edited');
});

test('documents what templates can use', async ({ page }) => {
	await open(page);
	await page.getByRole('button', { name: 'Reference' }).click();
	const reference = page.getByRole('complementary', {
		name: 'Template reference',
	});
	await expect(reference.getByText('{{ Environment }}')).toBeVisible();
	await expect(reference.getByText('var.type', { exact: true })).toBeVisible();
	await expect(
		reference.getByText('{{ variables | tower_getVariableByName: "name" }}'),
	).toBeVisible();
	// The endpoint made by the setup answers in plain text
	await expect(reference).toContainText('nothing is escaped');

	await reference
		.getByRole('button', { name: 'Close template reference' })
		.click();
	await expect(reference).toBeHidden();
	await expect(saveBar(page)).toBeHidden();
});
