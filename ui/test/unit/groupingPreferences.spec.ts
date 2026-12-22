import { expect, test } from '@playwright/test';
import {
	createGroupingPreferences,
	type GroupingTarget,
} from '../../src/components/configuration/groupingPreferences';
import {
	EMPTY,
	emptyModel,
	pathKey,
	pathValuesKey,
	segmentsOf,
	type PathContext,
} from '../../src/components/navigator/configurationPath';

const scope = { deployment: 'https://tower.example', username: 'operator' };
const target: GroupingTarget = {
	kind: 'configuration',
	path: [{ base: 'Application', value: 'billing' }],
};

function storageFixture() {
	const entries = new Map<string, string>();
	const operations: string[] = [];
	const storage = {
		getItem(key: string) {
			operations.push('get');
			return entries.get(key) ?? null;
		},
		setItem(key: string, value: string) {
			operations.push('set');
			entries.set(key, value);
		},
		removeItem(key: string) {
			operations.push('remove');
			entries.delete(key);
		},
	};
	return { entries, operations, storage, getStorage: () => storage };
}

test('reads defaults without creating or changing any stored entry', async () => {
	const fixture = storageFixture();
	const prefs = createGroupingPreferences(scope, fixture);
	expect(await prefs.readCustomSeparator(target)).toBeUndefined();
	expect(await prefs.readPreferredView()).toBe('table');
	expect(fixture.entries.size).toBe(0);
	expect(fixture.operations).toEqual(['get', 'get']);
});

test('saves and updates exact separators across adapters and removes on reset', async () => {
	const fixture = storageFixture();
	const prefs = createGroupingPreferences(scope, fixture);
	await prefs.saveCustomSeparator(target, '::');
	const reopened = createGroupingPreferences(scope, fixture);
	expect(await reopened.readCustomSeparator(target)).toBe('::');
	const literal = '\t/🧩// "é e\u0301" ';
	await reopened.saveCustomSeparator(target, literal);
	expect(await prefs.readCustomSeparator(target)).toBe(literal);
	expect(fixture.entries.size).toBe(1);
	await prefs.resetCustomSeparator(target);
	expect(await reopened.readCustomSeparator(target)).toBeUndefined();
	expect(fixture.entries.size).toBe(0);
	await expect(prefs.saveCustomSeparator(target, '')).rejects.toThrow(
		RangeError,
	);
	expect(fixture.entries.size).toBe(0);
});

test('isolates configurations, kinds, users and deployments for the relevant preferences', async () => {
	const fixture = storageFixture();
	const first = createGroupingPreferences(scope, fixture);
	const secondUser = createGroupingPreferences(
		{ ...scope, username: 'Operator' },
		fixture,
	);
	const secondDeployment = createGroupingPreferences(
		{ ...scope, deployment: 'https://other.example' },
		fixture,
	);
	const constant: GroupingTarget = { ...target, kind: 'constants' };
	const other: GroupingTarget = {
		...target,
		path: [{ base: 'Application', value: 'payments' }],
	};

	await first.saveCustomSeparator(target, '/');
	await first.saveCustomSeparator(other, '.');
	await first.saveCustomSeparator(constant, '__');
	await first.savePreferredView('tree');
	await secondUser.saveCustomSeparator(target, '::');
	await secondDeployment.saveCustomSeparator(target, '-');
	expect(await first.readCustomSeparator(target)).toBe('/');
	expect(await first.readCustomSeparator(other)).toBe('.');
	expect(await first.readCustomSeparator(constant)).toBe('__');
	expect(await secondUser.readCustomSeparator(target)).toBe('::');
	expect(await secondDeployment.readCustomSeparator(target)).toBe('-');
	expect(await secondUser.readPreferredView()).toBe('table');
	expect(await secondDeployment.readPreferredView()).toBe('table');
});

test('keeps the views of configurations and constants apart', async () => {
	const fixture = storageFixture();
	const prefs = createGroupingPreferences(scope, fixture);
	// What was saved before there were two is the view of configurations
	await prefs.savePreferredView('tree');
	expect(await prefs.readPreferredView('configuration')).toBe('tree');
	expect(await prefs.readPreferredView('constants')).toBe('table');
	await prefs.savePreferredView('tree', 'constants');
	await prefs.savePreferredView('table', 'configuration');
	expect(await prefs.readPreferredView('constants')).toBe('tree');
	expect(await prefs.readPreferredView()).toBe('table');
	expect(fixture.entries.size).toBe(2);
});

test('reuses the canonical live path for historical columns with empty bases and templates', async () => {
	const fixture = storageFixture();
	const prefs = createGroupingPreferences(scope, fixture);
	const context: PathContext = {
		bases: [
			{ name: 'Application', sequenceNumber: 0 },
			{ name: 'Region', sequenceNumber: 1 },
			{ name: 'Environment', sequenceNumber: 2 },
		],
		models: {
			Application: [
				{
					...emptyModel('Application'),
					name: 'Billing',
					options: { hasRestrictions: false, templateEnabled: true },
					template: [true, false, true],
				},
			],
		},
	};
	const selection = {
		values: { Application: 'Billing', Region: 'Europe', Environment: EMPTY },
		depth: 3,
	};
	const segments = segmentsOf(selection, context);
	const live = segments.map((segment) => ({
		base: segment.base.name,
		value: segment.name,
	}));
	const historical = [
		{ base: 'Application', value: 'Billing' },
		{ base: 'Environment', value: EMPTY },
	];
	expect(live).toEqual(historical);
	expect(pathKey(segments)).toBe(pathValuesKey(historical));
	await prefs.saveCustomSeparator({ kind: 'configuration', path: live }, '//');
	expect(
		await prefs.readCustomSeparator({
			kind: 'configuration',
			path: historical,
		}),
	).toBe('//');
	expect(
		await prefs.readCustomSeparator({
			kind: 'configuration',
			path: [...historical].reverse(),
		}),
	).toBeUndefined();
	expect(
		await prefs.readCustomSeparator({
			kind: 'configuration',
			path: historical.slice(0, 1),
		}),
	).toBeUndefined();
});

test('encodes path boundaries and Unicode without exposing path, user or deployment in storage', async () => {
	const fixture = storageFixture();
	const prefs = createGroupingPreferences(scope, fixture);
	const paths = [
		[{ base: 'a/b', value: 'c' }],
		[{ base: 'a', value: 'b/c' }],
		[{ base: 'a', value: '"é,[]/資料' }],
		[{ base: 'a', value: '"e\u0301,[]/資料' }],
	];
	for (const [index, path] of paths.entries()) {
		await prefs.saveCustomSeparator(
			{ kind: 'configuration', path },
			`|${index}|`,
		);
	}
	for (const [index, path] of paths.entries()) {
		expect(
			await prefs.readCustomSeparator({ kind: 'configuration', path }),
		).toBe(`|${index}|`);
	}
	expect(
		[...fixture.entries.keys()].every((key) =>
			/^tower\.grouping\.v1\.[a-f0-9]{64}$/.test(key),
		),
	).toBe(true);
	expect([...fixture.entries.values()]).toEqual([
		'"|0|"',
		'"|1|"',
		'"|2|"',
		'"|3|"',
	]);
});

test('persists Tree independently of comparison layout and accepts Table again', async () => {
	const fixture = storageFixture();
	fixture.entries.set('tower.comparison.view', 'stacked');
	await createGroupingPreferences(scope, fixture).savePreferredView('tree');
	const reopened = createGroupingPreferences(scope, fixture);
	expect(await reopened.readPreferredView()).toBe('tree');
	expect(await reopened.readCustomSeparator(target)).toBeUndefined();
	await reopened.savePreferredView('table');
	expect(await reopened.readPreferredView()).toBe('table');
	expect(fixture.entries.get('tower.comparison.view')).toBe('stacked');
});

test('treats malformed, empty and unsupported values as defaults without rewriting them', async () => {
	const fixture = storageFixture();
	const prefs = createGroupingPreferences(scope, fixture);
	await prefs.saveCustomSeparator(target, '/');
	await prefs.savePreferredView('tree');
	for (const raw of ['{broken', '""', 'null', '5', '{"separator":"/"}']) {
		for (const key of fixture.entries.keys()) fixture.entries.set(key, raw);
		expect(await prefs.readCustomSeparator(target)).toBeUndefined();
		expect(await prefs.readPreferredView()).toBe('table');
		expect([...fixture.entries.values()]).toEqual([raw, raw]);
	}
});

test('works entirely in memory with blocked storage or unavailable or rejected key derivation', async () => {
	const fixture = storageFixture();
	for (const services of [
		{
			getStorage: () => {
				throw new DOMException('Denied', 'SecurityError');
			},
		},
		{ getStorage: () => undefined },
		{ getStorage: fixture.getStorage, getSubtleCrypto: () => undefined },
		{
			getStorage: fixture.getStorage,
			getSubtleCrypto: () => ({
				digest: () => Promise.reject(new Error('Unavailable')),
			}),
		},
	]) {
		const prefs = createGroupingPreferences(scope, services);
		const different = createGroupingPreferences(
			{ ...scope, username: 'other' },
			services,
		);
		await prefs.saveCustomSeparator(target, '::');
		await prefs.savePreferredView('tree');
		expect(await prefs.readCustomSeparator(target)).toBe('::');
		expect(await prefs.readPreferredView()).toBe('tree');
		expect(await different.readCustomSeparator(target)).toBeUndefined();
		expect(await different.readPreferredView()).toBe('table');
		await prefs.resetCustomSeparator(target);
		expect(await prefs.readCustomSeparator(target)).toBeUndefined();
	}
	expect(fixture.operations).toEqual([]);
});

test('preserves the latest explicit choice when writes or removal fail', async () => {
	const fixture = storageFixture();
	const persisted = createGroupingPreferences(scope, fixture);
	await persisted.saveCustomSeparator(target, '/');
	await persisted.savePreferredView('table');
	let denied = true;
	const prefs = createGroupingPreferences(scope, {
		getStorage: () => ({
			...fixture.storage,
			setItem(key, value) {
				if (denied) throw new DOMException('Full', 'QuotaExceededError');
				fixture.storage.setItem(key, value);
			},
			removeItem(key) {
				if (denied) throw new DOMException('Denied', 'SecurityError');
				fixture.storage.removeItem(key);
			},
		}),
	});
	await prefs.saveCustomSeparator(target, '::');
	await prefs.savePreferredView('tree');
	expect(await prefs.readCustomSeparator(target)).toBe('::');
	expect(await prefs.readPreferredView()).toBe('tree');
	await prefs.resetCustomSeparator(target);
	expect(await prefs.readCustomSeparator(target)).toBeUndefined();
	expect(await persisted.readCustomSeparator(target)).toBe('/');
	denied = false;
	await prefs.resetCustomSeparator(target);
	expect(await persisted.readCustomSeparator(target)).toBeUndefined();
	await prefs.saveCustomSeparator(target, '🧩');
	expect(await persisted.readCustomSeparator(target)).toBe('🧩');
});

test('handles read errors and applies overlapping operations in call order', async () => {
	const fixture = storageFixture();
	const unreadable = createGroupingPreferences(scope, {
		getStorage: () => ({
			...fixture.storage,
			getItem() {
				throw new DOMException('Denied', 'SecurityError');
			},
		}),
	});
	expect(await unreadable.readCustomSeparator(target)).toBeUndefined();
	expect(await unreadable.readPreferredView()).toBe('table');

	const prefs = createGroupingPreferences(scope, fixture);
	const save = prefs.saveCustomSeparator(target, '/');
	const reset = prefs.resetCustomSeparator(target);
	const read = prefs.readCustomSeparator(target);
	await Promise.all([save, reset]);
	expect(await read).toBeUndefined();
	expect(fixture.entries.size).toBe(0);
});

test('addresses one entry directly among thousands of saved preferences', async () => {
	const fixture = storageFixture();
	const prefs = createGroupingPreferences(scope, fixture);
	const targets = Array.from({ length: 3000 }, (_, i): GroupingTarget => ({
		kind: 'configuration',
		path: [{ base: 'Application', value: `app-${i}` }],
	}));
	for (const item of targets) await prefs.saveCustomSeparator(item, '/');
	const chosen = targets[1500]!;
	expect(fixture.entries.size).toBe(3000);
	fixture.operations.length = 0;
	const reopened = createGroupingPreferences(scope, fixture);
	expect(await reopened.readCustomSeparator(chosen)).toBe('/');
	await reopened.saveCustomSeparator(chosen, '::');
	expect(fixture.operations).toEqual(['get', 'set']);
	expect(fixture.entries.size).toBe(3000);
});

test('requires a deployment and an authenticated username', () => {
	expect(() => createGroupingPreferences({ ...scope, username: '' })).toThrow(
		TypeError,
	);
	expect(() => createGroupingPreferences({ ...scope, deployment: '' })).toThrow(
		TypeError,
	);
});
