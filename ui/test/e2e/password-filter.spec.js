import { expect, test } from '@playwright/test';
import { api, getAdminToken, loginAsAdmin } from './helpers.js';

const environment = `QAPWFILTER${process.pid}`;
const scope =
	'PasswordFilterScope' +
	String(process.pid).replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)]);
const configurationPath = `/configuration/${environment}/main`;
const constantPath = `/configuration/${environment}`;
const savedValue = 'fictional-filter-saved-731';
const inheritedValue = 'fictional-filter-inherited-732';

const model = (base, name) => ({
	base,
	name,
	rules: [],
	restrictions: [],
	options: { hasRestrictions: false, forceComment: false },
});

test.beforeAll(async () => {
	const token = await getAdminToken();
	await api(
		'POST',
		'/baseConfigurations',
		{ name: scope, sequenceNumber: 1 },
		token,
	);
	await api(
		'POST',
		'/configurationModels',
		model('Environment', environment),
		token,
	);
	await api('POST', '/configurationModels', model(scope, 'main'), token);
	await api(
		'POST',
		'/constantVariables',
		{
			Environment: environment,
			basedOnVersion: 0,
			variables: [
				{
					name: 'inherited-password',
					type: 'password',
					value: inheritedValue,
					forced: false,
					addIfAbsent: true,
				},
			],
		},
		token,
	);
	await api(
		'POST',
		'/configurations',
		{
			Environment: environment,
			[scope]: 'main',
			basedOnVersion: 0,
			variables: [
				{ name: 'saved-password', type: 'password', value: savedValue },
				{ name: 'message', type: 'string', value: 'oRDINARY-text' },
				{ name: 'port', type: 'number', value: 7153 },
			],
		},
		token,
	);
});

test.afterAll(async () => {
	const token = await getAdminToken();
	const filter = encodeURIComponent(JSON.stringify({ where: { name: scope } }));
	const bases = await api(
		'GET',
		`/baseConfigurations?filter=${filter}`,
		null,
		token,
	);
	const base = bases.find((item) => item.name === scope);
	if (base) await api('DELETE', `/baseConfigurations/${base._id}`, null, token);
});

const row = (page, name) => page.locator(`[data-variable="${name}"]`);
const filterInput = (page) =>
	page.getByLabel('Filter variables', { exact: true });

for (const item of [
	{
		label: 'Configuration',
		url: configurationPath,
		saved: 'saved-password',
		savedValue,
		formLabel: 'New variable',
	},
	{
		label: 'Constants',
		url: constantPath,
		saved: 'inherited-password',
		savedValue: inheritedValue,
		formLabel: 'New constant variable',
	},
]) {
	test(`${item.label} filters by password name, with no lookup or match by value`, async ({
		page,
	}) => {
		let reveals = 0;
		page.on('request', (request) => {
			if (new URL(request.url()).pathname.endsWith('/reveal')) reveals++;
		});
		await loginAsAdmin(page);
		await page.goto(item.url);
		const filter = filterInput(page);
		const saved = row(page, item.saved);
		await expect(saved).toContainText('••••••••');
		await filter.fill(item.savedValue);
		await expect(saved).toHaveCount(0);
		expect(reveals).toBe(0);
		await filter.fill(item.saved.toUpperCase());
		await expect(saved).toContainText('••••••••');
		await saved.getByRole('button', { name: 'Show value' }).click();
		await expect(saved).toContainText(item.savedValue);
		await filter.fill(item.savedValue);
		await expect(saved).toHaveCount(0);
		expect(reveals).toBe(1);
	});

	test(`${item.label} excludes new and replacement password drafts from filtering`, async ({
		page,
	}) => {
		await loginAsAdmin(page);
		await page.goto(item.url);
		const saved = row(page, item.saved);
		const filter = filterInput(page);
		const replacement = 'fictional-filter-replacement-733';
		await saved
			.getByRole('button', { name: `Replace the value of ${item.saved}` })
			.click();
		await saved
			.getByRole('textbox', { name: `Value of ${item.saved}` })
			.fill(replacement);
		await expect(
			page.getByRole('button', { name: 'Save changes' }),
		).toBeEnabled();
		await filter.fill(replacement);
		await expect(saved).toHaveCount(0);
		await filter.fill(item.saved);
		await expect(saved).toBeVisible();
		await filter.fill('');
		await page
			.getByRole('button', { name: 'Add variable', exact: true })
			.click();
		const form = page.getByRole('group', { name: item.formLabel, exact: true });
		const draftValue = 'fictional-filter-new-734';
		await form.getByLabel(`${item.formLabel} name`).fill('draft-password');
		await form.getByRole('combobox', { name: /^Type/ }).click();
		await page.getByRole('option', { name: 'Password', exact: true }).click();
		await form
			.getByLabel(`${item.formLabel} value`, { exact: true })
			.fill(draftValue);
		await form.getByRole('button', { name: 'Add', exact: true }).click();
		const draft = row(page, 'draft-password');
		await expect(draft).toBeVisible();
		await filter.fill(draftValue);
		await expect(draft).toHaveCount(0);
		await filter.fill('draft-password');
		await expect(draft).toBeVisible();
		await expect(
			draft.getByRole('textbox', { name: 'Value of draft-password' }),
		).toHaveValue(draftValue);
	});
}

test('Configuration filters ordinary values and inherited password names', async ({
	page,
}) => {
	await loginAsAdmin(page);
	await page.goto(configurationPath);
	const filter = filterInput(page);
	const inherited = row(page, 'inherited-password');
	await expect(inherited).toContainText('••••••••');
	await filter.fill(inheritedValue);
	await expect(inherited).toHaveCount(0);
	await filter.fill('inherited-password');
	await expect(inherited).toContainText('••••••••');
	await inherited.getByRole('button', { name: 'Show value' }).click();
	await expect(inherited).toContainText(inheritedValue);
	await filter.fill(inheritedValue);
	await expect(inherited).toHaveCount(0);
	await filter.fill('ORDINARY-TEXT');
	await expect(row(page, 'message')).toBeVisible();
	await filter.fill('153');
	await expect(row(page, 'port')).toBeVisible();
});
