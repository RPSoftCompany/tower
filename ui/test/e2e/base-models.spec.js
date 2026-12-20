import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

// Base model names may contain only letters and spaces
const letters = () =>
	Date.now()
		.toString(26)
		.replace(/\d/g, (d) => 'qrstuvwxyz'[Number(d)]);

const savedNames = async () => {
	const token = await getAdminToken();
	const bases = await api('GET', '/baseConfigurations', null, token);
	return bases
		.sort((a, b) => a.sequenceNumber - b.sequenceNumber)
		.map((el) => el.name);
};

// Bases made by these tests are removed, so that other tests see only theirs
test.afterEach(async () => {
	const token = await getAdminToken();
	const bases = await api('GET', '/baseConfigurations', null, token);
	for (const base of bases.filter((el) => el.name.startsWith('Qa '))) {
		await api('DELETE', `/baseConfigurations/${base._id}`, null, token);
	}
});

const open = async (page) => {
	await loginAsAdmin(page);
	await page.goto('/settings/models');
	await expect(
		page.getByRole('heading', { name: 'Base models' }),
	).toBeVisible();
};

const row = (page, name) =>
	page.locator('.tower-hierarchy-row').filter({ hasText: name });

const addBase = async (page, name) => {
	await page.getByRole('button', { name: 'Add base model' }).click();
	await expect(page.getByLabel('Name')).toBeFocused();
	await page.getByLabel('Name').fill(name);
	await page.keyboard.press('Enter');
	await expect(row(page, name)).toBeVisible();
};

test('adds base models at the end, with the naming rules', async ({ page }) => {
	const name = `Qa ${letters()}`;
	await open(page);
	await expect(row(page, 'Environment')).toContainText('01');

	await page.getByRole('button', { name: 'Add base model' }).click();
	await page.getByLabel('Name').fill('Qa 1');
	await expect(
		page.getByText('Base model names may contain only letters and spaces'),
	).toBeVisible();
	await page.getByLabel('Name').fill('Environment');
	await expect(
		page.getByText('A base model with this name exists already'),
	).toBeVisible();
	await page.getByRole('button', { name: 'Cancel' }).click();

	await addBase(page, name);
	await expect(row(page, name)).toContainText('New base model');
	await expect(page.getByText('1 unsaved change')).toBeVisible();

	// Never saved: removed without a warning
	await page
		.getByRole('button', { name: `Remove unsaved ${name} base model` })
		.click();
	await expect(row(page, name)).toHaveCount(0);
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.getByText(/unsaved change/)).toHaveCount(0);
});

test('reorders with the arrows and by dragging, then saves', async ({
	page,
}) => {
	const first = `Qa ${letters()} a`;
	const second = `Qa ${letters()} b`;
	await open(page);
	await addBase(page, first);
	await addBase(page, second);
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(
		page.getByText('Base models updated successfully'),
	).toBeVisible();
	await expect(page.getByText(/unsaved change/)).toHaveCount(0);
	const saved = await savedNames();
	expect(saved.slice(-2)).toEqual([first, second]);

	// Arrows: the focus stays on the arrow, and only the moved one is marked
	await page.getByRole('button', { name: `Move ${second} up` }).click();
	await expect(
		page.getByRole('button', { name: `Move ${second} up` }),
	).toBeFocused();
	await expect(row(page, second)).toContainText(
		`Moved from level ${saved.length}`,
	);
	await expect(row(page, first)).not.toContainText('Moved');

	// Back where it was: nothing to save
	await page.getByRole('button', { name: `Move ${second} down` }).click();
	await expect(page.getByText(/unsaved change/)).toHaveCount(0);

	// Dragged before the first one
	await page
		.getByLabel(`Drag ${second}`)
		.dragTo(row(page, first), { targetPosition: { x: 200, y: 4 } });
	await expect(row(page, second)).toContainText('Moved from level');

	// Reordering saved levels is reviewed first
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Save the hierarchy?')).toBeVisible();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Save changes' })
		.click();
	await expect(
		page.getByText('Base models updated successfully'),
	).toBeVisible();
	await expect
		.poll(async () => (await savedNames()).slice(-2))
		.toEqual([second, first]);
});

test('stages a deletion until saved, and can undo it', async ({ page }) => {
	const name = `Qa ${letters()}`;
	await open(page);
	await addBase(page, name);
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(
		page.getByText('Base models updated successfully'),
	).toBeVisible();

	await page.getByRole('button', { name: `Delete ${name} base model` }).click();
	await expect(page.getByText(`delete the ${name} base model`)).toBeVisible();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Delete base model' })
		.click();
	await expect(
		page.getByText('Deleted when you save', { exact: true }),
	).toBeVisible();
	await page.getByRole('button', { name: `Keep ${name}` }).click();
	await expect(row(page, name)).toBeVisible();
	await expect(page.getByText(/unsaved change/)).toHaveCount(0);

	await page.getByRole('button', { name: `Delete ${name} base model` }).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Delete base model' })
		.click();
	expect(await savedNames()).toContain(name);
	await page.getByRole('button', { name: 'Save changes' }).click();
	await page
		.getByRole('dialog')
		.getByRole('button', { name: 'Save changes' })
		.click();
	await expect(
		page.getByText('Base models updated successfully'),
	).toBeVisible();
	await expect.poll(savedNames).not.toContain(name);
});

test('keeps the changes when saving fails', async ({ page }) => {
	const name = `Qa ${letters()}`;
	await open(page);
	await page.route('**/baseConfigurations', (route) =>
		route.request().method() === 'POST'
			? route.fulfill({
					status: 400,
					contentType: 'application/json',
					body: '{"message":"Rejected by the test"}',
				})
			: route.continue(),
	);
	await addBase(page, name);
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Rejected by the test')).toBeVisible();
	await expect(row(page, name)).toContainText('New base model');
	await expect(page.getByText('1 unsaved change')).toBeVisible();
});

test('refreshes after a base model was saved but index reconciliation failed', async ({
	page,
}) => {
	const name = `Qa ${letters()}`;
	const token = await getAdminToken();
	let attemptedPosts = 0;
	await open(page);
	await page.route('**/baseConfigurations', async (route) => {
		if (route.request().method() !== 'POST') {
			await route.continue();
			return;
		}
		attemptedPosts += 1;
		await api('POST', '/baseConfigurations', route.request().postDataJSON(), token);
		await route.fulfill({
			status: 503,
			contentType: 'application/json',
			body: JSON.stringify({
				statusCode: 503,
				message: 'Base model was saved, but database index reconciliation failed',
				baseModelSaved: true,
				reconciliationComplete: false,
				retryable: true,
				reason: 'private database diagnostic must not be shown',
			}),
		});
	});

	await addBase(page, name);
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(
		page.getByText(/Base model saved, but index synchronization did not complete/),
	).toBeVisible();
	await expect(row(page, name)).not.toContainText('New base model');
	await expect(page.getByText(/unsaved change/)).toHaveCount(0);
	await expect
		.poll(async () => (await savedNames()).includes(name))
		.toBe(true);
	expect(attemptedPosts).toBe(1);
	await expect(page.getByText('private database diagnostic must not be shown')).toHaveCount(0);
});

test('adds base models without a review of connections', async ({ page }) => {
	const token = await getAdminToken();
	const connection = await api(
		'PATCH',
		'/connections',
		{
			system: 'KubernetesConnection',
			enabled: true,
			url: 'https://k8s.qa.invalid',
			namespace: 'qa-impact',
			token: 'qa-token',
			items: [{ Environment: null, __mode__: 'Full', __secretName__: 'qa' }],
		},
		token,
	);
	const name = `Qa ${letters()}`;

	try {
		// Definitions without a value for it keep matching what they matched
		await open(page);
		await addBase(page, name);
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(
			page.getByText('Base models updated successfully'),
		).toBeVisible();
		expect(await savedNames()).toContain(name);

		// Deleting it lists the definitions it limits
		await api(
			'PATCH',
			'/connections',
			{
				_id: connection._id,
				system: 'KubernetesConnection',
				items: [
					{ Environment: null, [name]: null, __mode__: 'Full' },
					{ Environment: null, __mode__: 'Full', __secretName__: 'qa' },
				],
			},
			token,
		);
		await page.reload();
		await page
			.getByRole('button', { name: `Delete ${name} base model` })
			.click();
		await page
			.getByRole('dialog')
			.getByRole('button', { name: 'Delete base model' })
			.click();
		await page.getByRole('button', { name: 'Save changes' }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog.getByText('Effect on connections')).toBeVisible();
		await expect(
			dialog.getByText(
				`1 connection definition is limited by ${name}, to a value or to Empty value only.`,
				{ exact: false },
			),
		).toBeVisible();
		await dialog.getByRole('button', { name: 'Cancel' }).click();
	} finally {
		await api('DELETE', `/connections/${connection._id}`, null, token);
	}
});
