/*
 * Synthetic configurations and constants for the tree of variables, answered in
 * place of the server's: thousands of variables without saving them. No secret
 * is real.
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
	// As small, with every other row of another height: see variablesOf
	uneven: (i) => shapes.small(i),
};

/** Passwords without a value, which is an error, and long texts and lists. */
const uneven = (i) =>
	[
		{ type: 'password', valueState: 'required' },
		{ type: 'string', value: `value-${i}` },
		{
			type: 'text',
			value: Array.from({ length: 2 + (i % 5) }, (_, n) => `line ${n}`).join(
				'\n',
			),
		},
		{ type: 'string', value: `value-${i}` },
		{
			type: 'list',
			value: Array.from({ length: 1 + (i % 23) }, (_, n) => `element-${n}`),
		},
		{ type: 'number', value: i },
	][i % 6];

export const variablesOf = (count, shape = 'small') =>
	Array.from({ length: count }, (_, i) => {
		if (shape === 'uneven') {
			return { name: shapes.uneven(i), ...uneven(i) };
		}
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

// The passwords of a record with an id count as saved in it: one that needs a
// value, as after an import, has to be in a record without
const idOf = (variables, _id) =>
	variables.some((el) => el.valueState) ? {} : { _id };

/** Answers the requests of the Configuration page with these variables. */
export const serveVariables = async (page, variables, rules = []) => {
	const version = {
		...idOf(variables, '0'.repeat(23) + '1'),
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

/** Answers the requests of the Constants page with these variables. */
export const serveConstants = async (page, variables) => {
	const id = '0'.repeat(23) + '2';
	const version = {
		...idOf(variables, id),
		Environment: 'PROD',
		version: 1,
		effectiveDate: new Date(1_700_000_000_000).toISOString(),
		createdBy: { username: 'admin', type: 'local' },
		variables: variables.map((el, i) => ({
			...el,
			...(el.source && {
				source: { ...el.source, kind: 'constantVariables', id },
			}),
			forced: i % 2 === 0,
			addIfAbsent: i % 3 === 0,
		})),
	};
	await page.route(/\/constantVariables\?filter=/, (route) =>
		route.fulfill({ json: [version] }),
	);
	await page.route(/\/constantVariables\/count\?filter=/, (route) =>
		route.fulfill({ json: 1 }),
	);
};

/**
 * A base below Environment, which makes a value of Environment alone a path of
 * constants, and how to remove it again.
 */
export const addLowerBase = async (api, token, name) => {
	await api('POST', '/baseConfigurations', { name, sequenceNumber: 1 }, token);
	return async () => {
		const filter = encodeURIComponent(JSON.stringify({ where: { name } }));
		const found = await api(
			'GET',
			`/baseConfigurations?filter=${filter}`,
			null,
			token,
		);
		const base = found.find((el) => el.name === name);
		if (base) {
			await api('DELETE', `/baseConfigurations/${base._id}`, null, token);
		}
	};
};

/** A name of a base for this run: letters only. */
export const baseName = (prefix) =>
	prefix +
	String(process.pid).replace(/\d/g, (digit) => 'abcdefghij'[Number(digit)]);
