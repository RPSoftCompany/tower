import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import {
	api,
	loginAsAdmin,
	providerAdmin,
	setProviders,
	withDatabase,
} from './helpers.js';

/*
 * External group membership in Authentication, Groups and Users, with
 * simulated Entra, Graph and OpenID Connect services.
 */
const TENANT = '11111111-2222-4333-8444-555555555555';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });
const dialog = (page, name) => page.getByRole('dialog', { name });
const section = (page, name) => page.getByRole('region', { name, exact: true });
const mappingList = (page) =>
	page.getByRole('list', { name: 'External group mappings' });
const picture = async (page, name) => {
	if (process.env.M5_SCREENSHOTS)
		await page.screenshot({
			animations: 'disabled',
			path: `${process.env.M5_SCREENSHOTS}/${name}.png`,
		});
};
const graphRequests = async () =>
	(await (await fetch('http://127.0.0.1:3141/graphRequests')).json()).count;

let id;
let admin;
test.beforeEach(async ({ page }) => {
	id = randomUUID().slice(0, 8);
	admin = await providerAdmin();
	await setProviders({ subject: id, username: `erin-${id}@example.com` });
	await page.addInitScript(() =>
		localStorage.setItem('theme', '__q_strn|system'),
	);
});
test.afterEach(() => setProviders({}));

const createEntra = (name, membership) =>
	admin.create(
		{ type: 'entra', clientId: `entra-${randomUUID()}`, tenantId: TENANT },
		{
			name,
			usernameClaim: 'preferred_username',
			membership,
			credentials: { clientSecret: 'provider-secret' },
		},
	);
const createOidc = (name, membership, credentials = {}) =>
	admin.create(
		{
			type: 'oidc',
			clientId: `oidc-${randomUUID()}`,
			issuer: 'https://id.example.com/tower',
		},
		{
			name,
			usernameClaim: 'preferred_username',
			algorithm: 'RS256',
			membership,
			credentials: { transactionSecret: 't'.repeat(32), ...credentials },
		},
	);
// Enabling needs a test in a browser, which has its own tests here
const enable = (providerId) =>
	withDatabase((db) =>
		db
			.collection('authenticationProvider')
			.updateOne({ _id: providerId }, { $set: { enabled: true } }),
	);
const signIn = async (browser, providerId) => {
	const context = await browser.newContext({
		baseURL: 'http://localhost:3140',
	});
	const page = await context.newPage();
	await page.goto(`/sso/${providerId}/login`);
	await page.waitForURL(/\/sso\/callback|\/configuration|noAccess|\/login/);
	return context;
};
const openProvider = async (page, name) => {
	await page.goto('/settings/authentication');
	await page
		.getByRole('list', { name: 'Providers' })
		.getByRole('button', { name })
		.click();
	await expect(section(page, 'External group membership')).toBeVisible();
};
const openGroup = async (page, group) => {
	await page.goto(`/settings/groups?group=${group}`);
	await expect(section(page, 'External group mappings')).toBeVisible();
};
const openUser = async (page, username) => {
	await page.goto('/settings/users');
	await page
		.getByRole('list', { name: 'Users' })
		.getByRole('button', { name: username })
		.click();
};
const toTop = (locator) =>
	locator.evaluate((el) => el.scrollIntoView({ block: 'start' }));
const fitsWidth = (page, width) =>
	expect
		.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
		.toBeLessThanOrEqual(width);

test('Entra: save disabled, map, test, enable; a test without mappings is not a group check', async ({
	page,
}) => {
	const group = await admin.group(`platform-${id}`, ['configuration.view']);
	const name = `Entra ${id}`;
	const external = randomUUID();
	await loginAsAdmin(page);
	await page.goto('/settings/authentication');
	await button(page, 'Add provider').click();
	await page.getByRole('button', { name: /Microsoft Entra ID/ }).click();
	await field(page, 'Display name').fill(name);
	await field(page, 'Client ID').fill(`entra-${id}`);
	await field(page, 'Tenant ID').fill(TENANT);
	await field(page, 'Client secret').fill('provider-secret');
	const membership = section(page, 'External group membership');
	await expect(membership.getByText('Microsoft Graph')).toHaveCount(0);
	await membership.getByText('Grant Tower groups from external').click();
	await expect(
		membership.getByText('Microsoft Graph', { exact: true }),
	).toBeVisible();
	await expect(field(page, 'Membership claim')).toHaveCount(0);
	await expect(
		membership.getByText(/Save this provider disabled first/),
	).toBeVisible();
	await expect(page.getByText(/graph.microsoft.com\/User.Read/)).toBeVisible();
	await expect(
		membership.getByRole('radio', { name: 'Combined' }),
	).toBeChecked();
	await membership.getByRole('radio', { name: 'Combined' }).press('ArrowDown');
	await expect(
		membership.getByRole('radio', { name: 'External only' }),
	).toBeChecked();
	await button(page, 'Save changes').click();
	await expect(page.locator('.tower-entity-item--active')).toContainText(
		'Disabled',
	);
	const saved = (await admin.registry()).providers.find(
		(el) => el.name === name,
	);
	expect(saved).toMatchObject({ policy: 'externalOnly', enabled: false });

	const before = await graphRequests();
	await button(page, 'Test authentication').click();
	await expect(
		page.getByText('Authentication successful, groups not checked'),
	).toBeVisible();
	await expect(page.getByText(/Graph was not contacted/)).toBeVisible();
	expect(await graphRequests()).toBe(before);

	await admin.change(saved.id, 'mapping', {
		externalId: external,
		groupId: group,
	});
	await openProvider(page, name);
	await expect(
		membership.getByText('1 external group mapping to 1 Tower group.'),
	).toBeVisible();
	await page.getByText('Enable provider', { exact: true }).click();
	await expect(button(page, 'Save changes')).toBeDisabled();
	await setProviders({ subject: id, graphFails: true });
	await button(page, 'Test authentication').click();
	await expect(page.getByText('Authentication test failed')).toBeVisible();
	await expect(page.getByText(/the groups the provider returns/)).toBeVisible();
	await setProviders({ subject: id, groups: [external] });
	await button(page, 'Test authentication').click();
	await expect(
		page.getByText(/Sign-in and the group lookup were verified/),
	).toBeVisible();
	expect(await graphRequests()).toBeGreaterThan(before);
	await membership.getByRole('radio', { name: 'Combined' }).check();
	await expect(page.getByText('Test result invalidated')).toBeVisible();
	await membership.getByRole('radio', { name: 'External only' }).check();
	await button(page, 'Test authentication').click();
	await expect(button(page, 'Save changes')).toBeEnabled();
	// Never enabled before, so there are no sessions to end
	await button(page, 'Save changes').click();
	await expect(page.locator('.tower-entity-item--active')).toContainText(
		'Enabled',
	);
	await membership.getByRole('link', { name: `platform-${id}` }).click();
	await expect(mappingList(page)).toContainText(external);
});

test('OpenID Connect: methods, validation, and confirmation before sessions end', async ({
	page,
	browser,
}) => {
	const name = `Issuer ${id}`;
	const provider = await createOidc(name, {
		source: 'token',
		claim: 'groups',
		policy: 'combined',
	});
	await enable(provider);
	await setProviders({ subject: id, username: `erin-${id}`, groups: [] });
	const context = await signIn(browser, provider);
	const sessions = () =>
		withDatabase((db) =>
			db.collection('AccessToken').countDocuments({ providerId: provider }),
		);
	expect(await sessions()).toBe(1);

	await loginAsAdmin(page);
	await openProvider(page, name);
	const membership = section(page, 'External group membership');
	await field(page, 'Membership claim').fill(' ');
	await expect(
		page.getByText(/Enter the claim that contains/).first(),
	).toBeVisible();
	await field(page, 'Membership claim').fill('groups');
	await field(page, 'Additional scope (optional)').fill('two scopes');
	await expect(
		page.getByText(/Enter one additional scope/).first(),
	).toBeVisible();
	await field(page, 'Additional scope (optional)').fill('');
	await field(page, 'Group resolution method').click();
	await page.getByRole('option', { name: 'UserInfo claim' }).click();
	await expect(page.getByText('Enter a client secret.').first()).toBeVisible();
	await field(page, 'Client secret').fill('provider-secret');

	// A claim that is missing fails; it is not an empty list of groups
	await setProviders({ subject: id, username: `erin-${id}` });
	await button(page, 'Test authentication').click();
	await expect(page.getByText('Authentication test failed')).toBeVisible();
	await setProviders({ subject: id, username: `erin-${id}`, groups: [] });
	await button(page, 'Test authentication').click();
	await expect(
		page.getByText(/group lookup were verified, but no external groups/),
	).toBeVisible();

	// Cancelling the session-ending confirmation keeps the edits
	await button(page, 'Save changes').click();
	const ending = dialog(page, 'Save and end sessions?');
	await expect(ending).toContainText(name);
	await button(ending, 'Cancel').click();
	expect(await sessions()).toBe(1);
	await membership.getByRole('radio', { name: 'External only' }).check();
	await button(page, 'Test authentication').click();
	await expect(button(page, 'Save changes')).toBeEnabled();
	await button(page, 'Save changes').click();
	await expect(ending).toContainText('Groups assigned in Tower stay assigned');
	await button(ending, 'Save and end sessions').click();
	await expect(page.getByText('Provider saved')).toBeVisible();
	expect(await sessions()).toBe(0);
	expect((await admin.provider(provider)).configuration.membership).toEqual({
		source: 'userinfo',
		claim: 'groups',
		policy: 'externalOnly',
		scope: null,
	});

	// A new name ends nothing and keeps the membership settings
	await field(page, 'Display name').fill(`${name} renamed`);
	await button(page, 'Save changes').click();
	await expect(
		page.getByRole('heading', { name: `${name} renamed` }),
	).toBeVisible();
	expect((await admin.provider(provider)).configuration.membership.policy).toBe(
		'externalOnly',
	);

	// Turned off
	await membership.getByText('Grant Tower groups from external').click();
	await page.getByText('Enable provider', { exact: true }).click();
	await button(page, 'Save changes').click();
	await button(ending, 'Save and end sessions').click();
	await expect(page.locator('.tower-entity-item--active')).toContainText(
		'Disabled',
	);
	expect(
		(await admin.provider(provider)).configuration.membership,
	).toBeUndefined();
	await context.close();
});

test('Entra group administrators can test and save a provider from their Tower session', async ({
	browser,
}) => {
	const externalId = randomUUID();
	const group = await admin.group(`admins-${id}`, ['admin']);
	const provider = await createEntra(`Entra ${id}`, {
		source: 'graph',
		policy: 'externalOnly',
	});
	await admin.change(provider, 'mapping', { externalId, groupId: group });
	await enable(provider);
	await setProviders({
		subject: id,
		username: `erin-${id}@example.com`,
		groups: [externalId],
	});
	const context = await signIn(browser, provider);
	try {
		const [page] = context.pages();
		await page.waitForURL(/\/configuration/);
		await page.goto('/settings/authentication');
		await button(page, 'Add provider').click();
		await page.getByRole('button', { name: /Google Allow/ }).click();
		for (const [label, value] of [
			['Display name', `Partner ${id}`],
			['Client ID', 'google-id'],
			['Allowed domains', 'example.com'],
			['Client secret', 'provider-secret'],
		]) {
			await field(page, label).fill(value);
		}
		await page.getByText('Enable provider', { exact: true }).click();
		await button(page, 'Test authentication').click();
		await expect(page.getByText('Authentication successful')).toBeVisible();
		await button(page, 'Save changes').click();
		await expect(page.getByText('Provider saved')).toBeVisible();
		await expect(page.locator('.tower-entity-item--active')).toContainText(
			'Enabled',
		);
	} finally {
		await context.close();
	}
});

test('Google and GitHub do not offer external groups', async ({ page }) => {
	await loginAsAdmin(page);
	await openProvider(page, 'GitHub');
	await expect(
		section(page, 'External group membership').getByText(/Not available/),
	).toBeVisible();
	await expect(page.getByText('Grant Tower groups from external')).toHaveCount(
		0,
	);
});

test('the mapping dialog can search Entra by name and save the selected Object ID', async ({
	page,
}) => {
	const group = await admin.group(`directory-${id}`, ['configuration.view']);
	const name = `Entra directory ${id}`;
	const provider = await createEntra(name, {
		source: 'graph',
		policy: 'combined',
	});
	const generic = `Generic directory ${id}`;
	await createOidc(generic, {
		source: 'token',
		claim: 'groups',
		policy: 'combined',
	});
	const match = { id: randomUUID(), displayName: "Engineering's group" };
	const other = { id: randomUUID(), displayName: match.displayName };
	await setProviders({
		subject: id,
		directoryGroups: [
			match,
			other,
			{ id: randomUUID(), displayName: 'Finance' },
		],
	});
	await loginAsAdmin(page);
	await openGroup(page, group);
	await expect(button(page, 'Search groups')).toHaveCount(0);
	const forbiddenPrefix = 'Fictional unauthorized directory search';
	const anonymous = await page.context().browser().newContext();
	try {
		const rejected = await anonymous.request.post(
			new URL(`/authenticationProviders/${provider}/group-search`, page.url())
				.href,
			{ data: { prefix: forbiddenPrefix } },
		);
		expect(rejected.status()).toBe(401);
	} finally {
		await anonymous.close();
	}
	const rejectedAudit = await withDatabase((db) =>
		db.collection('audit').findOne({
			entity: 'authenticationProviders',
			url: /\/group-search$/,
			statusCode: 401,
		}),
	);
	expect(rejectedAudit).toBeTruthy();
	expect(JSON.stringify(rejectedAudit)).not.toContain(forbiddenPrefix);
	await button(page, 'Add mapping').click();
	const add = dialog(page, 'Add mapping');
	const chooseProvider = async (label) => {
		await field(add, 'Authentication provider').click();
		await page.getByRole('option', { name: label }).click();
	};
	await chooseProvider(`${generic} (Generic OpenID Connect)`);
	await expect(button(add, 'Search groups')).toHaveCount(0);
	await chooseProvider(`${name} (Microsoft Entra ID)`);
	await expect(button(add, 'Search groups')).toBeDisabled();
	await field(add, 'Entra group name').fill("Engineering's");
	const popupReady = page.waitForEvent('popup');
	await button(add, 'Search groups').click();
	await popupReady;
	const results = add.getByRole('list', { name: 'Matching Entra groups' });
	await expect(results.getByRole('listitem')).toHaveCount(2);
	await results
		.getByRole('button', { name: new RegExp(match.id) })
		.press('Enter');
	await expect(field(add, 'External group identifier')).toHaveValue(match.id);
	await expect(field(add, 'Descriptive name (optional)')).toHaveValue(
		match.displayName,
	);
	await expect(field(add, 'External group identifier')).toBeFocused();
	const stored = async () =>
		(await admin.registry()).mappings.filter(
			({ groupId }) => groupId === group,
		);
	expect(await stored()).toEqual([]);
	await button(add, 'Save mapping').click();
	await expect(mappingList(page)).toContainText(match.displayName);
	expect(await stored()).toMatchObject([
		{
			providerId: provider,
			groupId: group,
			externalId: match.id,
			displayName: match.displayName,
		},
	]);

	await setProviders({ subject: id, directoryUnavailable: true });
	await button(page, 'Add mapping').click();
	await chooseProvider(`${name} (Microsoft Entra ID)`);
	await field(add, 'Entra group name').fill('Missing');
	await button(add, 'Search groups').click();
	await expect(add.getByRole('status')).toContainText(
		/Check the registration and tenant consent/,
	);
	await expect(field(add, 'External group identifier')).toBeEditable();
	await expect(add).not.toContainText('fictional-directory-diagnostics');
});

test('mappings are added, edited and removed at once, beside unsaved permissions', async ({
	page,
}) => {
	const group = await admin.group(`platform-${id}`, ['configuration.view']);
	const entra = `Entra ${id}`;
	await createEntra(entra, { source: 'graph', policy: 'combined' });
	await createEntra(`${entra} partners`, undefined);
	await createOidc(`Issuer ${id}`, {
		source: 'token',
		claim: 'groups',
		policy: 'combined',
	});
	const stored = async () =>
		(await admin.registry()).mappings.filter((el) => el.groupId === group);
	await loginAsAdmin(page);
	await openGroup(page, group);
	const mappings = section(page, 'External group mappings');
	await expect(
		mappings.getByText('No external groups are mapped to this group.'),
	).toBeVisible();
	const modify = page.locator('.tower-permission', {
		hasText: 'configuration.modify',
	});
	await modify.getByRole('checkbox').check();

	// By keyboard, with the identifier of the provider's type
	await button(page, 'Add mapping').press('Enter');
	const add = dialog(page, 'Add mapping');
	const choose = async (name) => {
		await field(add, 'Authentication provider').click();
		await page.getByRole('option', { name, exact: true }).click();
	};
	await choose(`${entra} partners (Microsoft Entra ID)`);
	await expect(add.getByText(/Grants nothing while/)).toBeVisible();
	await choose(`${entra} (Microsoft Entra ID)`);
	await button(add, 'Save mapping').click();
	await expect(add.getByText('Enter the identifier')).toBeVisible();
	await field(add, 'External group identifier').fill('engineering');
	await expect(add.getByText(/Enter the Object ID in GUID/)).toBeVisible();
	const external = randomUUID();
	await field(add, 'External group identifier').fill(external.toUpperCase());
	await field(add, 'Descriptive name (optional)').fill('<i>Engineers</i>');
	await button(add, 'Save mapping').click();
	await expect(mappingList(page)).toContainText(external);
	await expect(mappingList(page)).toContainText('<i>Engineers</i>');
	await expect(mappingList(page)).toContainText(
		`${entra} · Microsoft Entra ID`,
	);
	expect(await stored()).toHaveLength(1);
	await expect(page.getByText('1 unsaved change')).toBeVisible();

	// The same pair again; another provider takes any text
	await button(page, 'Add mapping').click();
	await choose(`${entra} (Microsoft Entra ID)`);
	await field(add, 'External group identifier').fill(external);
	await button(add, 'Save mapping').click();
	await expect(add.getByText(/already mapped/)).toBeVisible();
	await choose(`Issuer ${id} (Generic OpenID Connect)`);
	await field(add, 'External group identifier').fill('Ops/Team A');
	await button(add, 'Save mapping').click();
	await expect(mappingList(page).getByRole('listitem')).toHaveCount(2);

	// A description, then the identifier, which decides access
	await button(page, 'Edit mapping of <i>Engineers</i>').click();
	const edit = dialog(page, 'Edit mapping');
	await expect(button(edit, 'Save mapping')).toBeDisabled();
	await field(edit, 'Descriptive name (optional)').fill('Engineers');
	await expect(edit.getByText(/does not change access/)).toBeVisible();
	await button(edit, 'Save mapping').click();
	await expect(edit).toBeHidden();
	await button(page, 'Edit mapping of Engineers').click();
	const replacement = randomUUID();
	await field(edit, 'External group identifier').fill(replacement);
	await expect(edit.getByText(/Access changes:/)).toBeVisible();
	await button(edit, 'Save mapping').click();
	await expect(mappingList(page)).toContainText(replacement);

	// Discard concerns only the permissions
	await button(page, 'Discard').click();
	await expect(modify.getByRole('checkbox')).not.toBeChecked();
	expect(await stored()).toHaveLength(2);

	await button(page, 'Remove mapping of Engineers').click();
	await button(dialog(page, 'Remove this mapping?'), 'Remove mapping').click();
	await expect(mappingList(page).getByRole('listitem')).toHaveCount(1);
	await expect(button(page, 'Add mapping')).toBeFocused();
	const groups = await api('GET', '/groups', null, admin.token);
	expect(groups.find((el) => el._id === group).roles).toEqual([
		'configuration.view',
	]);

	await page.getByRole('button', { name: 'Add group' }).click();
	await expect(mappings.getByText(/Save the group first/)).toBeVisible();
});

test('conflicts and failures keep what was typed and show what is saved', async ({
	page,
}) => {
	const group = await admin.group(`platform-${id}`, ['admin']);
	const provider = await createOidc(`Issuer ${id}`, {
		source: 'token',
		claim: 'groups',
		policy: 'combined',
	});
	const map = (externalId) =>
		admin.change(provider, 'mapping', { externalId, groupId: group });
	await loginAsAdmin(page);
	await openGroup(page, group);
	await button(page, 'Add mapping').click();
	const add = dialog(page, 'Add mapping');
	await expect(add.getByText(/gets every permission/)).toBeVisible();
	await field(add, 'Authentication provider').click();
	await page.getByRole('option', { name: new RegExp(`Issuer ${id}`) }).click();
	await field(add, 'External group identifier').fill('engineering');

	// Another administrator is faster: something else, then the same pair
	await map('other');
	await button(add, 'Save mapping').click();
	await expect(add.getByText(/changed in the meantime/)).toBeVisible();
	await expect(field(add, 'External group identifier')).toHaveValue(
		'engineering',
	);
	await map('engineering');
	await button(add, 'Save mapping').click();
	await expect(add.getByText(/already mapped/).first()).toBeVisible();
	await field(add, 'External group identifier').fill('third');
	await page.route('**/mapping', (route) => route.abort());
	await button(add, 'Save mapping').click();
	await expect(add.getByText(/was not saved. Try again/)).toBeVisible();
	await page.unroute('**/mapping');
	await button(add, 'Save mapping').click();
	await expect(mappingList(page).getByRole('listitem')).toHaveCount(3);

	// Removed elsewhere while being edited
	await button(page, 'Edit mapping of other').click();
	const edit = dialog(page, 'Edit mapping');
	await field(edit, 'Descriptive name (optional)').fill('Other');
	const gone = (await admin.registry()).mappings.find(
		(el) => el.providerId === provider && el.externalId === 'other',
	);
	await admin.change(provider, 'removeMapping', { mappingId: gone.id });
	await button(edit, 'Save mapping').click();
	await expect(edit.getByText(/was removed in the meantime/)).toBeVisible();
	await expect(button(edit, 'Save mapping')).toBeDisabled();
	await button(edit, 'Cancel').click();

	// The provider is deleted: its mappings go with it
	await admin.change(provider, 'delete');
	await page.route('**/authenticationProviders/mappings', (route) =>
		route.fulfill({ status: 503, body: '{}' }),
	);
	await openGroup(page, group);
	await expect(page.getByText(/mappings could not be loaded/)).toBeVisible();
	await page.unroute('**/authenticationProviders/mappings');
	await button(page, 'Retry').click();
	await expect(page.getByText(/No external groups are mapped/)).toBeVisible();
});

test('mappings of a deleted group are explained and removed in Authentication', async ({
	page,
}) => {
	const name = `platform-${id}`;
	const group = await admin.group(name, ['configuration.view']);
	const provider = await createOidc(`Issuer ${id}`, {
		source: 'token',
		claim: 'groups',
		policy: 'combined',
	});
	await admin.change(provider, 'mapping', {
		externalId: 'engineering',
		groupId: group,
	});
	await loginAsAdmin(page);
	await openGroup(page, group);
	await button(page, `More actions for ${name}`).click();
	await page.getByRole('menuitem', { name: 'Delete group' }).click();
	const deleting = page.getByRole('dialog').filter({ hasText: 'Delete' });
	await expect(deleting).toContainText(
		'1 external group mapping will grant nothing anymore',
	);
	await button(deleting, 'Delete group').click();
	await expect(page.getByText('Group removed successfully')).toBeVisible();
	const again = await admin.group(name, ['admin']);
	await openGroup(page, again);
	await expect(
		page.getByText('No external groups are mapped to this group.'),
	).toBeVisible();

	await openProvider(page, `Issuer ${id}`);
	await expect(page.getByText(/their Tower group was deleted/)).toBeVisible();
	await field(page, 'Username claim').fill('name');
	await button(page, 'Remove mapping of engineering').click();
	await button(dialog(page, 'Remove this mapping?'), 'Remove mapping').click();
	await expect(page.getByText(/their Tower group was deleted/)).toBeHidden();
	// The edit stays, and can be saved on the new revision
	await expect(field(page, 'Username claim')).toHaveValue('name');
	await button(page, 'Save changes').click();
	await expect(page.getByText('Provider saved')).toBeVisible();
	const { configuration } = await admin.provider(provider);
	expect(configuration.usernameClaim).toBe('name');
	expect(configuration.membership.policy).toBe('combined');
});

for (const policy of ['combined', 'externalOnly']) {
	test(`Users explains ${policy} access by session`, async ({
		page,
		browser,
	}) => {
		const username = `erin-${id}`;
		const readers = `readers-${id}`;
		const manual = `manual-${id}`;
		const group = await admin.group(readers, ['configuration.view']);
		await admin.group(manual, ['configuration.modify']);
		const provider = await createOidc(`Issuer ${id}`, {
			source: 'token',
			claim: 'groups',
			policy,
		});
		await admin.change(provider, 'mapping', {
			externalId: 'engineering',
			groupId: group,
			displayName: 'Engineers',
		});
		await enable(provider);
		await setProviders({
			subject: id,
			username,
			groups: ['engineering', 'unrelated-secret-group'],
		});
		const first = await signIn(browser, provider);
		const member = (await api('GET', '/members', null, admin.token)).find(
			(el) => el.username === username,
		);
		await api(
			'PATCH',
			`/members/${member._id}`,
			{ groups: [manual] },
			admin.token,
		);

		await loginAsAdmin(page);
		await openUser(page, username);
		const external = section(page, 'External group membership');
		const sessions = page.getByRole('list', { name: 'Open sessions' });
		await expect(page.getByText(`Issuer ${id}`).first()).toBeVisible();
		await expect(
			page.getByText(policy === 'combined' ? 'Combined' : 'External only', {
				exact: true,
			}),
		).toBeVisible();
		await expect(external).toContainText(readers);
		await expect(external).toContainText('Engineers, engineering');
		await expect(
			external.getByText('Effective', { exact: true }),
		).toBeVisible();
		await expect(external.getByRole('button')).toHaveCount(0);
		await expect(page.getByText('unrelated-secret-group')).toHaveCount(0);
		await expect(sessions).toContainText(`${readers} (external)`);
		await sessions.getByText(/permissions?$/).click();
		await expect(sessions).toContainText('View configurations');
		const assigned = section(page, 'Groups assigned in Tower');
		await expect(assigned).toContainText(manual);
		if (policy === 'combined') {
			await expect(sessions).toContainText(`${manual} (assigned)`);
			await expect(assigned.getByText(/Inactive:/)).toHaveCount(0);
		} else {
			await expect(sessions).not.toContainText(manual);
			await expect(assigned.getByText(/Inactive:/)).toBeVisible();
		}
		await expect(
			page.getByRole('button', { name: 'Set as technical user' }),
		).toHaveCount(0);

		// A later sign-in without matches, beside the first session
		await setProviders({ subject: id, username, groups: [] });
		const second = await signIn(browser, provider);
		await openUser(page, username);
		await expect(external).toContainText('matched no mapped group');
		await expect(sessions.locator('> li')).toHaveCount(2);
		if (policy === 'externalOnly')
			await expect(sessions).toContainText('can only sign out');

		// A failed lookup is not an empty one: nothing changes
		await setProviders({ subject: id, username });
		const failed = await browser.newPage({ baseURL: 'http://localhost:3140' });
		await failed.goto(`/sso/${provider}/login`);
		await expect(failed.getByText(/Check group claims/)).toBeVisible();
		await failed.close();
		await openUser(page, username);
		await expect(sessions.locator('> li')).toHaveCount(2);
		await expect(external.getByRole('link', { name: 'Audit' })).toBeVisible();

		// Groups assigned in Tower can still be changed
		await assigned.getByLabel(`Remove ${manual}`).click();
		await button(page, 'Save changes').click();
		await expect(page.getByText('User data saved successfully')).toBeVisible();
		await first.close();
		await second.close();
	});
}

test('Users: never resolved, failed requests, fast switching and old technical accounts', async ({
	page,
}) => {
	const provider = await createOidc(`Issuer ${id}`, {
		source: 'token',
		claim: 'groups',
		policy: 'combined',
	});
	const [waiting, technical] = [`waiting-${id}`, `technical-${id}`];
	await withDatabase(async (db) => {
		for (const username of [waiting, technical]) {
			const { insertedId } = await db.collection('member').insertOne({
				username,
				type: 'openId',
				groups: [],
				newUser: false,
				technicalUser: username === technical,
				ssoSubject: `s|${username}`,
			});
			await db.collection('externalIdentity').insertOne(
				username === technical
					? { _id: insertedId, review: true }
					: {
							_id: insertedId,
							providerId: provider,
							subject: `s|${username}`,
						},
			);
			if (username === technical)
				await db
					.collection('AccessToken')
					.insertOne({ _id: `token-${id}`, userId: insertedId, ttl: -1 });
		}
	});
	await loginAsAdmin(page);
	let fail = true;
	await page.route('**/members/*/access', async (route) => {
		if (fail) return route.fulfill({ status: 503, body: '{}' });
		return route.continue();
	});
	await openUser(page, waiting);
	await expect(page.getByText(/could not be loaded/)).toBeVisible();
	await expect(page.getByText(/matched no mapped group/)).toHaveCount(0);
	fail = false;
	await button(page, 'Retry').click();
	await expect(page.getByText(/Never resolved/)).toBeVisible();
	await expect(page.getByText(/No open sessions/)).toBeVisible();

	// The slow answer about the first user arrives after the second was chosen
	let release;
	const held = new Promise((resolve) => (release = resolve));
	await page.route(
		'**/members/*/access',
		async (route) => {
			await held;
			await route.continue();
		},
		{ times: 1 },
	);
	const list = page.getByRole('list', { name: 'Users' });
	await list.getByRole('button', { name: technical }).click();
	await list.getByRole('button', { name: waiting }).click();
	await expect(page.getByText(/Never resolved/)).toBeVisible();
	release();
	await page.waitForTimeout(300);
	await expect(page.getByText(/Never resolved/)).toBeVisible();

	await list.getByRole('button', { name: technical }).click();
	await expect(page.getByText(/awaits review/)).toBeVisible();
	await button(page, 'Revoke technical user').click();
	await button(
		page.getByRole('dialog').filter({ hasText: 'Revoke' }),
		'Revoke technical user',
	).click();
	await button(page, 'Save changes').click();
	await expect(page.getByText('User data saved successfully')).toBeVisible();
	await expect(button(page, 'Set as technical user')).toHaveCount(0);
	expect(
		await withDatabase((db) =>
			db.collection('AccessToken').countDocuments({ _id: `token-${id}` }),
		),
	).toBe(0);
	await list.getByRole('button', { name: 'viewer' }).first().click();
	await expect(section(page, 'Group membership')).toBeVisible();
	await expect(page.getByText('Effective permissions by session')).toHaveCount(
		0,
	);
});

test('long identifiers fit at every width, in both themes', async ({
	page,
	browser,
}) => {
	const username = `erin-${id}`;
	const long = `cn=${'engineering-'.repeat(18)}${id}`;
	const readers = `Platform readers ${id}`;
	const group = await admin.group(readers, [
		'configuration.view',
		'configurationModel.view',
	]);
	const deleted = await admin.group(`Deleted ${id}`, []);
	const name = `Corporate directory ${id}`;
	const provider = await createOidc(name, {
		source: 'token',
		claim: 'groups',
		policy: 'externalOnly',
	});
	for (const [externalId, groupId, displayName] of [
		[long, group, 'Engineering'],
		['operations', group, 'Operations'],
		['contractors', deleted, 'Contractors'],
	])
		await admin.change(provider, 'mapping', {
			externalId,
			groupId,
			displayName,
		});
	await api('DELETE', `/groups/${deleted}`, null, admin.token);
	await enable(provider);
	await setProviders({ subject: id, username, groups: [long, 'contractors'] });
	const context = await signIn(browser, provider);
	const member = (await api('GET', '/members', null, admin.token)).find(
		(el) => el.username === username,
	);
	await api(
		'PATCH',
		`/members/${member._id}`,
		{ groups: ['viewers'] },
		admin.token,
	);

	await loginAsAdmin(page);
	const pages = {
		authentication: async () => {
			await openProvider(page, name);
			await toTop(section(page, 'External group membership'));
		},
		groups: async () => {
			await openGroup(page, group);
			await toTop(section(page, 'External group mappings'));
		},
		users: async () => {
			await openUser(page, username);
			await toTop(section(page, 'External group membership'));
		},
	};
	for (const [what, open] of Object.entries(pages)) {
		await page.setViewportSize({ width: 1440, height: 1000 });
		await open();
		for (const width of [1440, 1100, 900, 390]) {
			await page.setViewportSize({ width, height: 1000 });
			if (width === 900) {
				await open();
			}
			await fitsWidth(page, width);
			// The page is not wider inside either
			expect(
				await page
					.locator('.tower-detail')
					.evaluate((el) => el.scrollWidth - el.clientWidth),
			).toBeLessThanOrEqual(1);
			for (const theme of ['light', 'dark']) {
				await page.emulateMedia({ colorScheme: theme });
				await expect(page.locator('body')).toHaveClass(
					new RegExp(`body--${theme}`),
				);
				await picture(page, `${what}-${width}-${theme}`);
			}
		}
	}
	await page.setViewportSize({ width: 390, height: 800 });
	await openGroup(page, group);
	await button(page, 'Edit mapping of Engineering').click();
	const edit = dialog(page, 'Edit mapping');
	await expect(edit).toBeVisible();
	// Opened, not still fading in
	await expect(edit.locator('.q-card').locator('..')).toHaveCSS('opacity', '1');
	await page.waitForTimeout(400);
	await fitsWidth(page, 390);
	await picture(page, 'groups-dialog-390-dark');
	await context.close();
});
