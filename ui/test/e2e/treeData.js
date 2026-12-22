/*
 * Synthetic configurations for the tree of variables, answered in place of the
 * server's: thousands of variables without saving them. No secret is real.
 */

const types = [
	(i) => ({ type: 'string', value: `value-${i}` }),
	(i) => ({ type: 'number', value: i }),
	(i) => ({ type: 'boolean', value: i % 2 === 0 }),
	(i) => ({ type: 'list', value: [`alpha-${i}`, `beta-${i}`] }),
	() => ({ type: 'password' }),
	(i) => ({ type: 'Vault', value: `kv/item-${i}` }),
	(i) => ({ type: 'text', value: `first line ${i}\nsecond line` }),
	(i) => ({ type: 'string', value: `https://service-${i}.example.com/path` }),
];

const pad = (i) => String(i).padStart(5, '0');

/** Names by the shape of their hierarchy. */
export const shapes = {
	// One in fifty is in a group
	flat: (i) => (i % 50 === 0 ? `misc/setting-${pad(i)}` : `setting-${pad(i)}`),
	// Eight variables in each group
	small: (i) =>
		`area-${pad(Math.floor(i / 80))}/service-${Math.floor(i / 8) % 10}/key-${pad(i)}`,
	// Four groups of a quarter each
	large: (i) => `section-${i % 4}/key-${pad(i)}`,
	// Ten levels
	deep: (i) =>
		`root/${[...pad(Math.floor(i / 10))].map((digit, level) => `l${level}-${digit}`).join('/')}/a/b/c/key-${pad(i)}`,
};

export const variablesOf = (count, shape = 'small') =>
	Array.from({ length: count }, (_, i) => {
		const { type, value } = types[i % types.length](i);
		return {
			name: shapes[shape](i),
			type,
			value,
			...(type === 'password' && {
				source: { kind: 'configuration', id: '0'.repeat(24), name: `p${i}` },
			}),
		};
	});

/** Answers the requests of the Configuration page with these variables. */
export const serveVariables = async (page, variables, rules = []) => {
	const version = {
		_id: '0'.repeat(23) + '1',
		Environment: 'PROD',
		version: 1,
		effectiveDate: new Date(1_700_000_000_000).toISOString(),
		createdBy: { username: 'admin', type: 'local' },
		variables,
	};
	await page.route(/\/configurations\?filter=/, (route) =>
		route.fulfill({ json: [version] }),
	);
	await page.route(/\/configurations\/count\?filter=/, (route) =>
		route.fulfill({ json: 1 }),
	);
	await page.route(/\/configurations\/promotionCandidates/, (route) =>
		route.fulfill({ json: [] }),
	);
	await page.route(/\/constantVariables\/findLatest/, (route) =>
		route.fulfill({ json: [] }),
	);
	if (rules.length > 0) {
		await page.route(/\/configurationModels\?filter=.*rules/, (route) =>
			route.fulfill({ json: [{ base: 'Environment', name: 'PROD', rules }] }),
		);
	}
};
