import { api } from '../e2e/helpers.js';

/*
 * The fictional organization of the documentation, Acme Logistics, used by
 * the tutorials, the examples and the screenshots. Change it together with
 * the pages that show it.
 */

export const BASES = [
	{ name: 'Environment', icon: 'sym_o_home', values: ['DEV', 'TEST', 'PROD'] },
	{ name: 'Region', icon: 'sym_o_public', values: ['eu-west', 'us-east'] },
	{
		name: 'Application',
		icon: 'sym_o_apps',
		values: ['billing-api', 'checkout-web', 'inventory-sync'],
	},
];

// The configuration most pages show
export const BILLING_PROD = {
	Environment: 'PROD',
	Region: 'eu-west',
	Application: 'billing-api',
};
export const BILLING_PROD_PATH = '/configuration/PROD/eu-west/billing-api';

const billingVariables = [
	{
		name: 'db.url',
		type: 'string',
		value: 'postgres://billing-db.eu-west.example.com:5432/billing',
	},
	{ name: 'db.user', type: 'string', value: 'billing_app' },
	{ name: 'db.password', type: 'password', value: 'Fictional-Secret-1' },
	{ name: 'db.pool.size', type: 'number', value: 20 },
	{ name: 'http.port', type: 'number', value: 8080 },
	{
		name: 'allowed.origins',
		type: 'list',
		value: ['https://shop.example.com', 'https://admin.example.com'],
	},
	{ name: 'feature.invoice-pdf', type: 'boolean', value: false },
	{ name: 'log.level', type: 'string', value: 'debug' },
];

const change = (variables, name, value) =>
	variables.map((el) => (el.name === name ? { ...el, value } : el));

export const seed = async (token) => {
	for (const [sequenceNumber, base] of BASES.entries()) {
		await api(
			'POST',
			'/baseConfigurations',
			{ name: base.name, sequenceNumber, icon: base.icon },
			token,
		);
		for (const name of base.values) {
			await api(
				'POST',
				'/configurationModels',
				{
					base: base.name,
					name,
					rules: [],
					restrictions: [],
					options: { hasRestrictions: false, forceComment: false },
				},
				token,
			);
		}
	}

	// Constants of every production configuration, and of its region
	await api(
		'POST',
		'/constantVariables',
		{
			Environment: 'PROD',
			basedOnVersion: 0,
			variables: [
				{
					name: 'log.level',
					type: 'string',
					value: 'warn',
					forced: true,
					addIfAbsent: true,
				},
				{
					name: 'metrics.enabled',
					type: 'boolean',
					value: true,
					forced: false,
					addIfAbsent: true,
				},
			],
		},
		token,
	);
	await api(
		'POST',
		'/constantVariables',
		{
			Environment: 'PROD',
			Region: 'eu-west',
			basedOnVersion: 0,
			variables: [
				{
					name: 'smtp.host',
					type: 'string',
					value: 'smtp.eu-west.example.com',
					forced: false,
					addIfAbsent: true,
				},
			],
		},
		token,
	);

	// Three versions: the pool grew, then invoices in PDF were turned on
	const versions = [
		billingVariables,
		change(billingVariables, 'db.pool.size', 30),
		change(
			change(billingVariables, 'db.pool.size', 30),
			'feature.invoice-pdf',
			true,
		),
	];
	for (const [basedOnVersion, variables] of versions.entries()) {
		await api(
			'POST',
			'/configurations',
			{ ...BILLING_PROD, basedOnVersion, variables },
			token,
		);
	}

	// The same application elsewhere, to compare and to search
	for (const [path, variables] of OTHER_BILLING) {
		await api(
			'POST',
			'/configurations',
			{ ...path, basedOnVersion: 0, variables },
			token,
		);
	}
};

const OTHER_BILLING = [
	[
		{ Environment: 'TEST', Region: 'eu-west', Application: 'billing-api' },
		change(
			change(
				change(
					billingVariables,
					'db.url',
					'postgres://billing-db.test.example.com:5432/billing',
				),
				'db.password',
				'Fictional-Test-Secret',
			),
			'db.pool.size',
			5,
		),
	],
	[
		{ Environment: 'PROD', Region: 'us-east', Application: 'billing-api' },
		change(
			change(
				billingVariables,
				'db.url',
				'postgres://billing-db.us-east.example.com:5432/billing',
			),
			'db.pool.size',
			30,
		),
	],
];
