import { expect } from '@playwright/test';
import { CONFIGURATION, LONG_USER, PROVIDER } from './seed.js';

const item = (page, text) =>
	page.locator('.tower-entity-item').filter({ hasText: text }).first();

/*
 * Opens an entity of a settings page. Pages wide enough open one on their own.
 */
const entity = (text) => async (page) => {
	await item(page, text).click();
	await expect(page.locator('.tower-detail')).toBeVisible();
};

// The log holds what the tests did: fixed events instead
const USER = {
	kind: 'user',
	id: '6b2827f4ecfa69a652123d64',
	username: LONG_USER,
	usernameSource: 'current',
};
const EVENTS = Array.from({ length: 25 }, (_, index) => ({
	id: `6b282f91ecfa69a652123d${String(index).padStart(2, '0')}`,
	date: `2026-01-15T10:${String(59 - index)}:00.000Z`,
	method: ['GET', 'POST', 'PATCH'][index % 3],
	entity: ['configurationModels', 'configurations', 'members'][index % 3],
	url: ['/configurationModels', '/configurations', '/members'][index % 3],
	status: index % 4 ? 'SUCCESS' : 'ERROR',
	statusCode: index % 4 ? 200 : 403,
	user: USER,
}));

const audit = async (page) => {
	await page.route(/\/audits\/events(\?|$)/, (route) =>
		route.fulfill({ json: { items: EVENTS, total: EVENTS.length } }),
	);
	await page.route(/\/audits\/events\/[0-9a-f]{24}$/, (route) =>
		route.fulfill({
			json: {
				...EVENTS[1],
				query: { state: 'empty' },
				body: {
					state: 'recorded',
					format: 'json',
					text: '{\n  "username": "viewer"\n}',
					redactedBeforeSaving: false,
					redactedOnReading: false,
				},
				error: { state: 'notRecorded' },
				redactionRecorded: true,
				urlRedacted: false,
			},
		}),
	);
	await page.route(/\/audits\/facets$/, (route) =>
		route.fulfill({
			json: {
				entities: ['configurationModels', 'configurations', 'members'],
				methods: ['GET', 'PATCH', 'POST'],
				statusCodes: [200, 403],
				users: [USER],
			},
		}),
	);
};

// The hook of the seed records deliveries for what other tests save
const deliveries = async (page) => {
	await page.route(/\/executions\?/, async (route) => {
		const response = await route.fetch();
		const json = (await response.json()).filter(
			(el) => el.bases.Region === 'EU-WEST-1',
		);
		await route.fulfill({ response, json });
	});
	await page.route(/\/executions\/count/, (route) =>
		route.fulfill({ json: { count: 2 } }),
	);
};

export const choosePath = async (page, values) => {
	await page.getByRole('button', { name: /^Find path/ }).click();
	const finder = page.getByRole('dialog', { name: 'Find path' });
	await finder.getByRole('combobox').fill(values);
	// The results of these values, not the ones still shown from before
	const option = finder.getByRole('option').first();
	for (const value of values.split(' ')) {
		await expect(option).toContainText(value);
	}
	await option.click();
	await expect(finder).toBeHidden();
};

const compare = async (page) => {
	for (const [index, values] of ['PRODUCTION web', 'STAGING web'].entries()) {
		await choosePath(page, `EU-WEST-1 ${values}`);
		const add = page.getByRole('button', { name: 'Add to comparison' });
		await add.click();
		await expect(page.getByText(`${index + 1} of 4`).first()).toBeVisible();
	}
	await expect(page.getByText('database.url').first()).toBeVisible();
};

/*
 * Every workspace, with something in it. `ready` is text that shows that the
 * content was loaded. `list`: small windows show a list or what `open` opens.
 */
export const PAGES = [
	{
		name: 'configuration',
		path: CONFIGURATION,
		ready: /\d+ variables/,
	},
	{
		name: 'configuration, new variable',
		path: CONFIGURATION,
		ready: /\d+ variables/,
		open: async (page) => {
			await page.getByRole('button', { name: 'Add variable' }).click();
			await expect(
				page.getByRole('dialog', { name: 'Add variable' }),
			).toBeVisible();
		},
	},
	{
		name: 'configuration, history',
		path: CONFIGURATION,
		ready: /\d+ variables/,
		open: async (page) => {
			await page.getByRole('button', { name: 'History', exact: true }).click();
			const history = page.getByRole('complementary', { name: 'History' });
			await history.getByText('Version #2').first().click();
			await expect(history.getByText('Only differences')).toBeVisible();
		},
	},
	{
		name: 'constant variables',
		path: '/configuration/EU-WEST-1',
		ready: 'telemetry.endpoint',
	},
	{
		name: 'deliveries',
		path: '/deliveries',
		ready: /2 deliveries/,
		prepare: deliveries,
	},
	{
		name: 'archive',
		path: '/archive',
		ready: 'No configurations selected',
		open: compare,
	},
	{
		name: 'time archive',
		path: '/timeArchive',
		// Shows the time at which a configuration is added
		prepare: (page) => page.clock.setFixedTime('2026-01-20T12:00:00Z'),
		ready: 'No configurations selected',
		open: compare,
	},
	{
		name: 'find variable',
		path: '/findVariable',
		ready: 'Find variables across your configuration hierarchy.',
		open: async (page) => {
			await page.getByLabel('Variable name').fill('setting');
			await page.getByRole('button', { name: 'Search', exact: true }).click();
			await expect(page.getByText(/matching variables in/)).toBeVisible();
		},
	},
	{
		name: 'base values',
		path: '/bases/Application',
		ready: 'customer-notification-gateway',
		open: async (page) => {
			await page.getByText('web', { exact: true }).first().click();
			await expect(page.getByText(/^Rules \(1\)/)).toBeVisible();
		},
	},
	{
		name: 'users',
		path: '/settings/users',
		ready: 'operator-00',
		open: entity(LONG_USER),
		list: true,
	},
	{
		name: 'groups',
		path: '/settings/groups',
		ready: 'Platform readers',
		open: entity('Platform readers'),
		list: true,
	},
	{
		name: 'custom permissions',
		path: '/settings/permissions',
		ready: 'Region',
		open: entity('Region'),
		list: true,
	},
	{
		name: 'authentication',
		path: '/settings/authentication',
		ready: 'Local authentication',
		open: entity(PROVIDER),
		list: true,
		// Contains the generated id of the provider
		mask: (page) => [page.getByLabel(/redirect uri/i)],
	},
	{ name: 'base models', path: '/settings/models', ready: 'Region' },
	{
		name: 'base models, new',
		path: '/settings/models',
		ready: 'Region',
		open: (page) =>
			page.getByRole('button', { name: 'Add base model' }).click(),
	},
	{
		name: 'promotions',
		path: '/settings/promotions',
		ready: 'Environment',
		open: entity('Environment'),
		list: true,
	},
	{
		name: 'hooks',
		path: '/settings/hooks',
		ready: 'After create',
		list: true,
		open: async (page) => {
			await page
				.locator('#tower-hook-model-Configuration')
				.getByRole('button', { name: /^After create/ })
				.click();
			await expect(page.getByLabel('Destination URL')).toBeVisible();
		},
	},
	{
		name: 'endpoints and templates',
		path: '/settings/endpointsAndTemplates',
		ready: 'application-settings',
		open: entity('application-settings'),
		list: true,
	},
	{
		name: 'LDAP',
		path: '/settings/connections/ldap',
		ready: 'User DN password configured',
	},
	{
		name: 'Vault',
		path: '/settings/connections/vault',
		ready: 'Connection details',
	},
	{
		name: 'SCP',
		path: '/settings/connections/scp',
		ready: 'config-distribution',
		open: entity('config-distribution'),
		list: true,
	},
	{
		name: 'Secrets Manager',
		path: '/settings/connections/aws',
		ready: 'eu-west-1',
		open: entity('eu-west-1'),
		list: true,
	},
	{
		name: 'Key Vault',
		path: '/settings/connections/azure',
		ready: 'settlement-production-kv',
		open: entity('settlement-production-kv'),
		list: true,
	},
	{
		name: 'Kubernetes',
		path: '/settings/connections/kubernetes',
		ready: 'payments-settlement-production',
		open: entity('payments-settlement-production'),
		list: true,
	},
	{
		name: 'audit',
		path: '/settings/logs',
		ready: '25 events',
		prepare: audit,
	},
];

export const openPage = async (page, { path, ready, open, prepare }) => {
	await prepare?.(page);
	await page.goto(path);
	await expect(page.getByText(ready).first()).toBeVisible();
	await open?.(page);
	await settled(page);
};

/** Waits until nothing moves: transitions, observers and fonts. */
export const settled = (page) =>
	page.evaluate(async () => {
		await document.fonts.ready;
		let last = '';
		for (let round = 0, same = 0; round < 40 && same < 3; round++) {
			await new Promise((resolve) => setTimeout(resolve, 50));
			const now = [...document.querySelectorAll('button, input, h1, h2, p')]
				.map((el) => {
					const { x, y, width } = el.getBoundingClientRect();
					return `${x},${y},${width}`;
				})
				.join();
			same = now === last ? same + 1 : 0;
			last = now;
		}
	});
