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
		// Password values are masked and intentionally not compared.
		await expect(history.getByText('1 modified')).toBeVisible();
		await expect(history.getByText('1 password values not compared')).toBeVisible();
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

test('does not compare masked password values in Archive', async ({
	page,
}) => {
	const configurations = [
		['QAPWARCHA', 'qa-pw-shared'],
		['QAPWARCHB', 'qa-pw-shared'],
		['QAPWARCHC', 'qa-pw-other'],
	];
	const removes = [];
	try {
		for (const [name, value] of configurations) {
			removes.push((await setUp(name, [value])).remove);
		}
		await loginAsAdmin(page);
		await page.goto('/archive');
		const comparison = page.getByRole('region', { name: 'Comparison' });
		const add = page.getByRole('button', { name: 'Add to comparison' });
		await page.getByRole('button', { name: 'Select Environment' }).click();
		for (const [index, [name]] of configurations.entries()) {
			if (index > 0) {
				await page
					.getByRole('button', { name: 'Change Environment value' })
					.click();
			}
			await page
				.getByRole('listbox', { name: 'Values of Environment' })
				.getByRole('option', { name, exact: true })
				.click();
			await add.click();
			await expect(page.getByText(`${index + 1} of 4`)).toBeVisible();
		}

		await expect(comparison.getByText('Not compared')).toHaveCount(2);
		await expect(comparison.getByText('Same value')).toHaveCount(0);
		await expect(comparison.getByText('Different value')).toHaveCount(0);
		await expect(comparison).not.toContainText('qa-pw');
	} finally {
		for (const remove of removes) {
			await remove();
		}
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
		await expect(secretRow(page)).toContainText('••••••••');
		// Metadata reads no longer decrypt to discover this; reveal is explicit.
		await secretRow(page)
			.getByRole('button', { name: 'Show value' })
			.click();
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

const download = async (page, item) => {
	const started = page.waitForEvent('download');
	await page.getByRole('button', { name: 'More actions' }).click();
	await page.getByRole('menuitem', { name: item }).click();
	return started;
};

const fileText = async (downloaded) => {
	const { readFile } = await import('node:fs/promises');
	return readFile(await downloaded.path(), 'utf8');
};

const importSummary = (page) =>
	page.getByRole('dialog').filter({ hasText: 'Import variables?' });

const importFile = async (page, text) => {
	await page.getByRole('button', { name: 'More actions' }).click();
	await page.getByRole('menuitem', { name: 'Import from a file' }).click();
	await page
		.getByRole('dialog')
		.locator('input[type=file]')
		.setInputFiles({
			name: 'variables.json',
			mimeType: 'application/json',
			buffer: Buffer.from(text),
		});
	await page.getByRole('button', { name: 'Import', exact: true }).click();
};

test('exports without passwords, and keeps them when imported back', async ({
	page,
}) => {
	const { served, remove } = await setUp('QAPWEXPORT', ['qa-pw-export']);
	const other = await setUp('QAPWEXPORTTWO', ['qa-pw-other']);
	try {
		await loginAsAdmin(page);
		await page.goto('/configuration/QAPWEXPORT');
		await expect(secretRow(page)).toContainText('••••••••');

		const text = await fileText(await download(page, 'Export to a file'));
		expect(text).not.toContain('qa-pw');
		expect(JSON.parse(text)).toMatchObject({
			format: 'tower/variables/2',
			kind: 'configuration',
			source: { models: { Environment: 'QAPWEXPORT' }, version: 1 },
			passwords: 'omitted',
			variables: [
				{ name: 'greeting', type: 'string', value: 'hello0' },
				{ name: 'secret', type: 'password', valueOmitted: true },
			],
		});

		// Back into the same configuration: the saved password is kept
		const changed = JSON.parse(text);
		changed.variables[0].value = 'imported';
		await importFile(page, JSON.stringify(changed));
		const summary = importSummary(page);
		await expect(summary).toContainText('Changed (1): greeting');
		await expect(summary).toContainText('Saved passwords kept (1): secret');
		await summary.getByRole('button', { name: 'Replace variables' }).click();
		await expect(secretRow(page)).toContainText('••••••••');
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Version #2')).toBeVisible();
		expect(await served()).toBe('greeting=imported;secret=qa-pw-export;');

		// Into another configuration: each password needs a value
		await page.goto('/configuration/QAPWEXPORTTWO');
		await expect(secretRow(page)).toContainText('••••••••');
		await page
			.getByRole('button', { name: 'Replace the value of secret' })
			.click();
		await page.getByRole('textbox', { name: 'Value of secret' }).fill('x');
		await importFile(page, text.replace('"secret"', '"token"'));
		await expect(importSummary(page)).toContainText(
			'Passwords that need a value (1): token',
		);
		await importSummary(page)
			.getByRole('button', { name: 'Replace variables' })
			.click();
		await expect(
			page.getByText('Enter a value: the file had none'),
		).toBeVisible();
		await expect(
			page.getByText('1 password needs a value: enter or remove'),
		).toBeVisible();
		await page
			.getByRole('textbox', { name: 'Value of token' })
			.fill('qa-pw-token');
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Version #2')).toBeVisible();
		expect(await other.served()).toBe('greeting=hello0;token=qa-pw-token;');
	} finally {
		await remove();
		await other.remove();
	}
});

test('exports the saved version with passwords after a confirmation', async ({
	page,
}) => {
	const { remove } = await setUp('QAPWEXPORTALL', ['qa-pw-all']);
	try {
		await loginAsAdmin(page);
		await page.goto('/configuration/QAPWEXPORTALL');
		await page.getByLabel('Value of greeting').fill('unsaved');

		await page.getByRole('button', { name: 'More actions' }).click();
		await page
			.getByRole('menuitem', { name: 'Export with passwords…' })
			.click();
		const confirm = page.getByRole('dialog');
		await expect(confirm).toContainText('passwords in plain text');
		await expect(confirm).toContainText('unsaved changes are not included');
		const started = page.waitForEvent('download');
		await confirm
			.getByRole('button', { name: 'Export with passwords' })
			.click();
		const downloaded = await started;
		expect(downloaded.suggestedFilename()).toBe(
			'configuration-QAPWEXPORTALL-with-passwords.json',
		);
		expect(JSON.parse(await fileText(downloaded))).toMatchObject({
			passwords: 'included',
			variables: [
				{ name: 'greeting', value: 'hello0' },
				{ name: 'secret', type: 'password', value: 'qa-pw-all' },
			],
		});
	} finally {
		await remove();
	}
});

test('imports nothing from a file with a problem, and reads files of 3.x', async ({
	page,
}) => {
	const { served, remove } = await setUp('QAPWIMPORT', ['qa-pw-import']);
	try {
		await loginAsAdmin(page);
		await page.goto('/configuration/QAPWIMPORT');

		await importFile(
			page,
			JSON.stringify({
				configurationVariables: [{ name: 'n', type: 'number', value: 'many' }],
			}),
		);
		await expect(
			page.getByText('Not imported: The value of n is not a valid number'),
		).toBeVisible();
		await importFile(
			page,
			JSON.stringify({
				constantVariables: [{ name: 'c', type: 'string', value: '1' }],
			}),
		);
		await expect(
			page.getByText(
				'Not imported: The file holds constant variables, not configuration',
			),
		).toBeVisible();
		await expect(page.getByLabel('Value of greeting')).toHaveValue('hello0');

		await importFile(
			page,
			JSON.stringify({
				configurationVariables: [
					{ name: 'greeting', type: 'string', value: 'old' },
					{ name: 'secret', type: 'password', value: 'qa-pw-3x' },
				],
			}),
		);
		await expect(importSummary(page)).toContainText(
			'Passwords replaced (1): secret',
		);
		await importSummary(page)
			.getByRole('button', { name: 'Replace variables' })
			.click();
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Version #2')).toBeVisible();
		expect(await served()).toBe('greeting=old;secret=qa-pw-3x;');
	} finally {
		await remove();
	}
});

test('finds a password by its exact value, never showing it', async ({
	page,
}) => {
	// Characters that have a meaning in a URL, and spaces that are kept
	const value = 'qa+pw&find#1 ?';
	const { remove } = await setUp('QAPWFIND', [value]);
	const sent = [];
	page.on('request', (request) => {
		if (request.url().includes('/configurations/find')) {
			sent.push({ url: request.url(), method: request.method() });
		}
	});
	try {
		await loginAsAdmin(page);
		await page.goto('/findVariable');
		await page.getByLabel('Search in').click();
		await page.getByRole('option', { name: 'Password values' }).click();
		await expect(page.getByLabel('Matching mode')).toBeDisabled();
		await expect(
			page.getByText(
				'Exact matching only. Searches current password variables that you are authorized to view.',
			),
		).toBeVisible();
		const field = page.getByLabel('Password to find');
		await expect(field).toHaveAttribute('type', 'password');
		await expect(field).toHaveAttribute('autocomplete', 'new-password');
		await field.fill(value);
		await field.press('Enter');

		await expect(page.locator('.tower-find__summary')).toHaveText(
			'1 matching variable in 1 configuration',
		);
		// Cleared once sent, and never in the address or a request's URL
		await expect(field).toHaveValue('');
		expect(page.url()).not.toContain('qa');
		expect(sent).toEqual([expect.objectContaining({ method: 'POST' })]);
		expect(sent[0].url).not.toContain('qa');

		const panel = page.getByRole('region', { name: 'Matching variables' });
		await expect(panel).toContainText('QAPWFIND');
		await expect(panel.getByRole('row', { name: /secret/ })).toContainText(
			'Password, value hidden',
		);
		await expect(page.getByText(value)).toHaveCount(0);
		expect(await page.content()).not.toContain('qa+pw');

		// Only the whole value: a part finds nothing
		await field.fill('qa+pw');
		await page.getByRole('button', { name: 'Search', exact: true }).click();
		await expect(page.getByText('No matching variables').first()).toBeVisible();

		// Nothing typed is kept when the target changes
		await field.fill(value);
		await page.getByLabel('Search in').click();
		await page.getByRole('option', { name: 'Password values' }).click();
		await page.getByLabel('Search in').click();
		await page.getByRole('option', { name: 'Variable names' }).click();
		await page.getByLabel('Search in').click();
		await page.getByRole('option', { name: 'Password values' }).click();
		await expect(page.getByLabel('Password to find')).toHaveValue('');

		// A value search does not find passwords
		await page.getByLabel('Search in').click();
		await page.getByRole('option', { name: 'Variable values' }).click();
		await page.getByLabel('Matching mode').click();
		await page.getByRole('option', { name: 'Exact match' }).click();
		await page.getByLabel('Variable value').fill(value);
		await page.getByLabel('Variable value').press('Enter');
		await expect(page.getByText('No matching variables').first()).toBeVisible();
	} finally {
		await remove();
	}
});
