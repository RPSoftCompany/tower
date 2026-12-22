import { expect, test } from '@playwright/test';
import {
	compare,
	createRequests,
	filterVariables,
	findVariable,
} from '../../src/components/comparison/comparison';
import { sharedSeparator } from '../../src/components/comparison/comparisonSeparator';
import { createGroupingPreferences } from '../../src/components/configuration/groupingPreferences';
import { describeVersions } from '../../src/components/variableActions/variableDetails';

const config = (reference: string, variables: unknown[]) =>
	({
		id: reference,
		reference,
		path: `path ${reference}`,
		loading: false,
		version: 0,
		configuration: [{ variables }],
	}) as never;
const text = (name: string, value: unknown) => ({
	name,
	type: 'string',
	value,
});

test('a separator is shared only when every configuration has the same one', () => {
	expect(sharedSeparator(['/', '/'])).toBe('/');
	expect(sharedSeparator(['/', undefined])).toBeUndefined();
	expect(sharedSeparator([undefined, '/'])).toBeUndefined();
	expect(sharedSeparator(['/', '//'])).toBeUndefined();
	expect(sharedSeparator([' .', '.'])).toBeUndefined();
	expect(sharedSeparator([])).toBeUndefined();
	expect(sharedSeparator(['.'])).toBe('.');
});

test('only the last answer asked for a column is taken', () => {
	const ask = createRequests();
	const first = ask('a');
	const other = ask('b');
	const second = ask('a');
	expect([first(), second(), other()]).toEqual([false, true, true]);
});

test('names are found exactly as they are', () => {
	const a = config('A', [text('a/B', 1), text(' a/B', 2), text('a/b', 3)]);
	expect(findVariable('a/B', a)?.value).toBe(1);
	expect(findVariable(' a/B', a)?.value).toBe(2);
	expect(findVariable('A/B', a)).toBeUndefined();
	expect(findVariable('constructor', a)).toBeUndefined();
});

test('missing, empty, false and zero stay apart', () => {
	const [row] = compare(
		['x'],
		[
			config('A', [text('x', '')]),
			config('B', []),
			config('C', [{ name: 'x', type: 'boolean', value: false }]),
			config('D', [{ name: 'x', type: 'number', value: 0 }]),
		],
	);
	expect(row?.cells.map((el) => [el.state, el.text])).toEqual([
		['baseline', ''],
		['missing', undefined],
		['different', 'false'],
		['different', '0'],
	]);
});

test('comparing, filtering and describing never read the value of a password', () => {
	const reads: string[] = [];
	const password = (name: string) => ({
		name,
		type: 'password',
		source: { kind: 'configurations', id: '1', name },
		get value() {
			reads.push(name);
			return undefined;
		},
	});
	const variable = password('p');
	const configs = [config('A', [variable]), config('B', [password('p')])];
	const [row] = compare(['p'], configs);
	expect(row?.status).toBe('Not compared');
	filterVariables(['p'], configs, 'secret');
	expect(reads).toEqual([]);

	const { versions } = describeVersions('p', '/', [
		{
			id: '1',
			reference: 'A',
			path: 'x',
			version: '1',
			variable: { ...variable, value: undefined } as never,
		},
	]);
	expect(versions[0]?.found?.value).toEqual({
		kind: 'password',
		state: 'Saved',
	});
});

test('each version compared is described apart', () => {
	const version = (reference: string, variable: unknown) => ({
		id: reference,
		reference,
		path: `path ${reference}`,
		version: 'Version #1',
		variable: variable as never,
	});
	const details = describeVersions('a/x', '/', [
		version('A', text('a/x', '')),
		version('B', undefined),
		version('C', text('a/x', null)),
		version('D', { name: 'a/x', type: 'list', value: ['1', '2'] }),
	]);
	expect(details.group).toBe('a');
	expect(
		details.versions.map((el) => [el.reference, el.baseline, el.found?.value]),
	).toEqual([
		['A', true, { kind: 'text', text: '' }],
		['B', false, undefined],
		['C', false, { kind: 'none' }],
		['D', false, { kind: 'list', items: ['1', '2'] }],
	]);
	// One version is nothing's baseline
	expect(
		describeVersions('x', undefined, [version('A', undefined)]).versions[0]
			?.baseline,
	).toBe(false);
});

test('each page keeps a view of its own', async () => {
	const entries = new Map<string, string>();
	const preferences = createGroupingPreferences(
		{ deployment: 'https://tower.example', username: 'operator' },
		{
			getStorage: () => ({
				getItem: (key) => entries.get(key) ?? null,
				setItem: (key, value) => void entries.set(key, value),
				removeItem: (key) => void entries.delete(key),
			}),
		},
	);
	await preferences.savePreferredView('tree', 'archive');
	expect(entries.size).toBe(1);
	expect(await preferences.readPreferredView('archive')).toBe('tree');
	for (const page of ['configuration', 'constants', 'timeArchive'] as const) {
		expect(await preferences.readPreferredView(page)).toBe('table');
	}
});
