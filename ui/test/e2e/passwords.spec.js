import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

const require = createRequire(new URL('../../../backend/', import.meta.url));

// Passwords are not loaded with the page: they are revealed one at a time,
// and a save keeps, replaces or copies them (docs/cryptography-4.0.md)

const setUp = async (name, values) => {
	const token = await getAdminToken();
	const model = await api(
		'POST',
		'/configurationModels',
		{
			base: 'Environment',
			name,
			rules: [],
			restrictions: [],
			options: { hasRestrictions: false, forceComment: false },
		},
		token,
	);
	for (const [index, value] of values.entries()) {
		await api(
			'POST',
			'/configurations',
			{
				Environment: name,
				basedOnVersion: index,
				variables: [
					{ name: 'greeting', type: 'string', value: `hello${index}` },
					{ name: 'secret', type: 'password', value },
				],
			},
			token,
		);
	}
	const served = () => api('GET', `/v1/${name}`, null, token);
	const remove = () =>
		api('DELETE', `/configurationModels/${model._id}`, null, token).catch(
			() => undefined,
		);
	return { token, served, remove };
};

const secretRow = (page) =>
	page.getByRole('group', { name: 'Value of secret' });

test('reveals a password only when asked', async ({ page }) => {
	const { served, remove } = await setUp('QAPWREVEAL', ['qa-pw-one']);
	try {
		const bodies = [];
		page.on('response', async (response) => {
			if (response.url().includes('/configurations')) {
				bodies.push(await response.text().catch(() => ''));
			}
		});

		await loginAsAdmin(page);
		await page.goto('/configuration/QAPWREVEAL');
		await expect(secretRow(page)).toContainText('••••••••');
		await expect(page.getByText('qa-pw-one')).toHaveCount(0);
		expect(bodies.join('\n')).not.toContain('qa-pw-one');

		await secretRow(page).getByRole('button', { name: 'Show value' }).click();
		await expect(secretRow(page)).toContainText('qa-pw-one');
		await secretRow(page).getByRole('button', { name: 'Hide value' }).click();
		await expect(page.getByText('qa-pw-one')).toHaveCount(0);

		// Changing another variable keeps the password
		await page.getByLabel('Value of greeting').fill('changed');
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Version #2')).toBeVisible();
		expect(await served()).toBe('greeting=changed;secret=qa-pw-one;');
	} finally {
		await remove();
	}
});

test('replaces a password, or keeps it after all', async ({ page }) => {
	const { served, remove } = await setUp('QAPWREPLACE', ['qa-pw-old']);
	try {
		await loginAsAdmin(page);
		await page.goto('/configuration/QAPWREPLACE');

		await page
			.getByRole('button', { name: 'Replace the value of secret' })
			.click();
		const input = page.getByRole('textbox', { name: 'Value of secret' });
		await expect(input).toHaveValue('');
		await input.fill('qa-pw-typed');
		await page
			.getByRole('button', { name: 'Keep the saved value of secret' })
			.click();
		await expect(secretRow(page)).toContainText('••••••••');
		// Nothing left to save
		await expect(
			page.getByRole('button', { name: 'Save changes' }),
		).toBeHidden();

		await page
			.getByRole('button', { name: 'Replace the value of secret' })
			.click();
		await page
			.getByRole('textbox', { name: 'Value of secret' })
			.fill('qa-pw-new');
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Version #2')).toBeVisible();
		expect(await served()).toBe('greeting=hello0;secret=qa-pw-new;');
	} finally {
		await remove();
	}
});

test('restores the password of an earlier version', async ({ page }) => {
	const { served, remove } = await setUp('QAPWRESTORE', [
		'qa-pw-first',
		'qa-pw-second',
	]);
	try {
		await loginAsAdmin(page);
		await page.goto('/configuration/QAPWRESTORE');
		await expect(page.getByText('Version #2')).toBeVisible();

		await page.getByRole('button', { name: 'History' }).click();
		const history = page.getByRole('complementary', { name: 'History' });
		await history.getByRole('option', { name: /Version #1/ }).click();
		// Values of passwords are not compared
		await expect(history).not.toContainText('qa-pw');
		await history.getByRole('button', { name: 'Restore this version' }).click();
		await page
			.getByRole('dialog')
			.getByRole('button', { name: 'Restore version' })
			.click();
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Version #3')).toBeVisible();
		expect(await served()).toBe('greeting=hello0;secret=qa-pw-first;');
	} finally {
		await remove();
	}
});

test('asks for a new value when the saved one cannot be decrypted', async ({
	page,
}) => {
	const { served, remove } = await setUp('QAPWBROKEN', ['qa-pw-lost']);
	const { MongoClient } = require('mongodb');
	const client = await new MongoClient(process.env.MONGO_URL).connect();
	try {
		const db = client.db(process.env.TOWER_TEST_DATABASE);
		for (const name of ['configuration', 'maxConfiguration']) {
			const doc = await db
				.collection(name)
				.findOne({ Environment: 'QAPWBROKEN' });
			const index = doc.variables.findIndex((el) => el.name === 'secret');
			const value = doc.variables[index].value;
			await db.collection(name).updateOne(
				{ _id: doc._id },
				{
					$set: {
						[`variables.${index}.value`]: `${value.slice(0, -4)}${
							value.endsWith('AAAA') ? 'BBBB' : 'AAAA'
						}`,
					},
				},
			);
		}

		await loginAsAdmin(page);
		await page.goto('/configuration/QAPWBROKEN');
		await expect(secretRow(page)).toContainText('Cannot be decrypted');

		await page.getByLabel('Value of greeting').fill('changed');
		await expect(
			page.getByText('1 password cannot be decrypted: replace or remove'),
		).toBeVisible();
		await expect(
			page.getByRole('button', { name: 'Save changes' }),
		).toBeDisabled();

		await page
			.getByRole('button', { name: 'Replace the value of secret' })
			.click();
		await page
			.getByRole('textbox', { name: 'Value of secret' })
			.fill('qa-pw-again');
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Version #2')).toBeVisible();
		expect(await served()).toBe('greeting=changed;secret=qa-pw-again;');
	} finally {
		await client.close();
		await remove();
	}
});

test('reveals a password inherited from constant variables', async ({
	page,
}) => {
	const { token, served, remove } = await setUp('QAPWCONST', ['qa-pw-own']);
	try {
		await api(
			'POST',
			'/constantVariables',
			{
				Environment: 'QAPWCONST',
				basedOnVersion: 0,
				variables: [
					{
						name: 'shared',
						type: 'password',
						value: 'qa-pw-shared',
						forced: false,
						addIfAbsent: true,
					},
				],
			},
			token,
		);

		await loginAsAdmin(page);
		await page.goto('/configuration/QAPWCONST');
		const shared = page.getByRole('group', { name: 'Value of shared' });
		await expect(shared).toContainText('••••••••');
		await shared.getByRole('button', { name: 'Show value' }).click();
		await expect(shared).toContainText('qa-pw-shared');
		expect(await served()).toBe(
			'greeting=hello0;secret=qa-pw-own;shared=qa-pw-shared;',
		);
	} finally {
		await remove();
	}
});
