import { ADMIN_PASSWORD, api } from '../e2e/helpers.js';

/*
 * Fictional, with the long names, addresses and paths of real installations:
 * a layout that only fits short words is not tested.
 */
export const APPLICATION = 'payments-settlement-reconciliation-service';
export const CONFIGURATION = `/configuration/EU-WEST-1/PRODUCTION/${APPLICATION}`;
export const LONG_USER =
	'alexandra.konstantinopoulou-papadimitriou@engineering.example.com';
export const LONG_GROUP =
	'Payments settlement reconciliation operators (production, all regions)';
export const PROVIDER =
	'Engineering corporate directory (Microsoft Entra ID, production tenant)';
export const OIDC_PROVIDER = 'Partner sign-in';

const BASES = {
	Region: ['EU-WEST-1', 'US-EAST-1'],
	Environment: ['PRODUCTION', 'STAGING', 'DEV'],
	Application: [APPLICATION, 'customer-notification-gateway', 'web'],
};

export const variablesOf = (version) => [
	{
		name: 'allowed.origins',
		type: 'list',
		value: ['https://app.example.com', 'https://partners.example.com'],
	},
	{ name: 'banner.text', type: 'text', value: `Line one\nLine ${version}` },
	{
		name: 'database.connection.pool.maximumSize',
		type: 'number',
		value: 40 + version,
	},
	{
		name: 'database.password',
		type: 'password',
		value: `fictional-secret-${version}`,
	},
	{
		name: 'database.url',
		type: 'string',
		value:
			'jdbc:postgresql://payments-settlement-primary.cluster-c8x2k1.eu-west-1.example.com:5432/settlement?sslmode=verify-full',
	},
	{ name: 'feature.enabled', type: 'boolean', value: version % 2 === 0 },
	...Array.from({ length: 30 }, (_, index) => ({
		name: `service.module${index % 6}.setting${String(index).padStart(2, '0')}`,
		type: 'string',
		value: `value-${index}-${index % 5 === 0 ? version : 0}`,
	})),
];

export const seed = async (token) => {
	const post = (path, body) => api('POST', path, body, token);
	const patch = (path, body) => api('PATCH', path, body, token);

	let sequenceNumber = 0;
	for (const [base, names] of Object.entries(BASES)) {
		await post('/baseConfigurations', {
			name: base,
			sequenceNumber: sequenceNumber++,
			icon:
				{ Region: 'sym_o_public', Environment: 'sym_o_home' }[base] ??
				'sym_o_apps',
		});
		for (const name of names) {
			await post('/configurationModels', {
				base,
				name,
				rules:
					name === 'web'
						? [
								{
									_id: 'rule-1',
									targetValue: '^[a-z]+(-[a-z]+)*$',
									targetType: 'name',
									targetRegEx: true,
									conditionValue: '.*',
									conditionType: 'name',
									conditionRegEx: true,
									error: 'Use lower case words separated with hyphens',
								},
							]
						: [],
				restrictions: [],
				options: { hasRestrictions: false, forceComment: false },
			});
		}
	}

	await post('/restConfigurations', {
		url: '{Region}/{Environment}/{Application}/application-settings',
		template: '{% for v in variables %}{{v.name}}={{v.value}}\n{% endfor %}',
		returnType: 'plain text',
		sequenceNumber: 0,
	});
	await post('/restConfigurations', {
		url: '{Environment}/{Application}',
		template: '{{ variables | json }}',
		returnType: 'json',
		sequenceNumber: 1,
	});

	const roles = [
		'configuration.view',
		'configuration.modify',
		'configurationModel.view',
		'baseConfigurations.view',
	];
	for (const name of ['Platform readers', LONG_GROUP, 'Support']) {
		await post('/groups', { name, roles });
	}
	for (const [username, groups] of [
		[LONG_USER, ['Platform readers', LONG_GROUP]],
		['viewer', ['Support']],
		...Array.from({ length: 14 }, (_, index) => [
			`operator-${String(index).padStart(2, '0')}`,
			['Support'],
		]),
	]) {
		await post('/members', {
			username,
			password: 'viewer-password',
			newUser: false,
			technicalUser: false,
			display: username,
			type: 'local',
			groups,
		});
	}

	await post('/constantVariables', {
		Region: 'EU-WEST-1',
		basedOnVersion: 0,
		variables: [
			{
				name: 'company.name',
				type: 'string',
				value: 'Example',
				forced: true,
				addIfAbsent: true,
			},
			{
				name: 'telemetry.endpoint',
				type: 'string',
				value: 'https://telemetry.internal.example.com/v1/ingest/settlement',
				forced: false,
				addIfAbsent: true,
			},
		],
	});
	for (const Application of BASES.Application) {
		for (const Environment of BASES.Environment) {
			const versions = Environment === 'PRODUCTION' ? 3 : 1;
			for (let version = 0; version < versions; version++) {
				await post('/configurations', {
					Region: 'EU-WEST-1',
					Environment,
					Application,
					basedOnVersion: version,
					...(version && {
						comment: `Raise the pool for the quarterly settlement run, change ${version}`,
					}),
					variables: variablesOf(version),
				});
			}
		}
	}
	await post('/promotions', {
		base: 'Environment',
		fromModel: 'DEV',
		toModels: ['STAGING'],
	});

	const path = {
		Region: 'EU-WEST-1',
		Environment: 'PRODUCTION',
		Application: 'web',
	};
	const [rest] = await api('GET', '/restConfigurations', null, token);
	const saved = await api('GET', '/connections', null, token);
	const single = (system) => {
		const found = saved.find((el) => el.system === system);
		return found ? { _id: found._id, system } : { system };
	};
	await patch('/connections', {
		...single('LDAP'),
		enabled: false,
		url: 'ldaps://directory.corp.engineering.example.com:636',
		bindDN:
			'CN=svc-tower-readonly,OU=Service Accounts,OU=Infrastructure,DC=corp,DC=example,DC=com',
		bindCredentials: 'fictional',
		searchBase: 'OU=People,DC=corp,DC=engineering,DC=example,DC=com',
		usernameAttribute: 'sAMAccountName',
		displayAttribute: 'displayName',
		defaultGroups: ['Support'],
	});
	await patch('/connections', {
		...single('Vault'),
		enabled: false,
		url: 'https://vault.platform.engineering.example.com:8200',
		useGlobalToken: false,
		globalToken: null,
		tokens: [
			{ base: 'Application', name: 'web', token: 'fictional' },
			{ base: 'Application', name: APPLICATION, token: 'fictional' },
		],
	});
	await patch('/connections', {
		system: 'SCP',
		enabled: true,
		authType: 'key',
		key: 'fictional',
		password: '',
		host: 'config-distribution-eu-west-1.engineering.example.invalid',
		username: 'deploy',
		port: 22,
		items: [
			{
				path: '/srv/configuration/payments/settlement/application.properties',
				template: { id: rest._id, url: rest.url },
				...path,
			},
		],
	});
	await patch('/connections', {
		system: 'AWSConnection',
		enabled: false,
		region: 'eu-west-1',
		accessKeyId: 'AKIAFICTIONALEXAMPLE',
		secretAccessKey: 'fictional',
		items: [path],
	});
	await patch('/connections', {
		system: 'AzureConnection',
		enabled: false,
		tenantId: '11111111-2222-4333-8444-555555555555',
		clientId: '22222222-2222-4333-8444-555555555555',
		clientSecret: 'fictional',
		vaultName: 'settlement-production-kv',
		url: 'https://settlement-production-kv.vault.azure.net',
		items: [path],
	});
	await patch('/connections', {
		system: 'KubernetesConnection',
		enabled: false,
		url: 'https://kubernetes.platform.engineering.example.com:6443',
		namespace: 'payments-settlement-production',
		token: 'fictional',
		items: [
			{
				__secretName__: 'payments-settlement-configuration',
				__mode__: 'Full',
				...path,
			},
		],
	});
	// Starts two deliveries: one fails, as the key is not one, and one is skipped
	await post('/configurations', {
		...path,
		basedOnVersion: 3,
		comment: 'Starts a delivery',
		variables: variablesOf(3),
	});
	await waitForDelivery(token);

	const event = (await api('GET', '/hooks', null, token)).find(
		(el) => el.model === 'Configuration' && el.method === 'afterCreate',
	);
	await post(`/hooks/${event._id}/hookObject`, {
		_id: '6b2827fbecfa69a652123d99',
		url: 'https://hooks.platform.engineering.example.invalid/tower/configuration-changed?source=tower',
		method: 'POST',
		template: '',
		payload: 'nonSensitive',
		headers: [
			{ name: 'X-Tower-Signature', value: 'fictional', sensitive: true },
		],
	});

	await providers(token);
};

const waitForDelivery = async (token) => {
	let items;
	for (let attempt = 0; attempt < 40; attempt++) {
		items = await api('GET', '/executions', null, token);
		if (items.length && !items.some((el) => /pending|running/.test(el.outcome)))
			return;
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	throw new Error(
		`The delivery of the seed has not finished: ${JSON.stringify(items)}`,
	);
};

const providers = async (token) => {
	const path = '/authenticationProviders';
	const post = (end, body) => api('POST', path + end, body, token);
	await post('/reauthenticate', { password: ADMIN_PASSWORD });
	const create = async (identity, configuration) => {
		const { id } = await api('GET', `${path}/new`, null, token);
		await post(`/${id}/save`, {
			revision: 0,
			enabled: false,
			identity,
			configuration,
		});
		return id;
	};

	const entra = await create(
		{
			type: 'entra',
			clientId: '99999999-aaaa-4bbb-8ccc-dddddddddddd',
			tenantId: '11111111-2222-4333-8444-555555555555',
		},
		{
			name: PROVIDER,
			usernameClaim: 'preferred_username',
			membership: { source: 'graph', policy: 'combined' },
			credentials: { clientSecret: 'provider-secret' },
		},
	);
	const groups = await api('GET', '/groups', null, token);
	await post(`/${entra}/mapping`, {
		revision: 1,
		externalId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
		groupId: groups.find((el) => el.name === 'Platform readers')._id,
		displayName: 'Engineering platform readers',
	});
	await create(
		{
			type: 'oidc',
			clientId: 'tower',
			issuer: 'https://id.example.com/partners',
		},
		{
			name: OIDC_PROVIDER,
			usernameClaim: 'preferred_username',
			algorithm: 'RS256',
			credentials: {
				transactionSecret: 't'.repeat(32),
				clientSecret: 'provider-secret',
			},
		},
	);
};
