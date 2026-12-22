import assert from 'node:assert/strict';
import { expect, test } from '@playwright/test';
import { parseVariableName } from '../../src/components/configuration/parseVariableName';

const examples: Array<[name: string, separator: string, labels: string[]]> = [
	[
		'///Application.name//database//host',
		'//',
		['///Application.name', '//database', '//host'],
	],
	['A////B//', '//', ['A', '//', '//B', '//']],
	['A///B', '//', ['A', '///B']],
	['////', '//', ['////']],
	['Application', '//', ['Application']],
	['/A/B/C', '/', ['/A', '/B', '/C']],
	['xababay', 'aba', ['x', 'ababay']],
	['///', '//', ['///']],
	['//A////', '//', ['//A', '//', '//']],
	['/A/', '/', ['/A', '/']],
	['a::b::', '::', ['a', '::b', '::']],
	['AxYBxYcXYD', 'xY', ['A', 'xYB', 'xYcXYD']],
	['\t A  B  ', '  ', ['\t A', '  B', '  ']],
	[
		'資料🧩🧩 café🧩e\u0301🧩',
		'🧩',
		['資料', '🧩', '🧩 café', '🧩e\u0301', '🧩'],
	],
	['A.e\u0301.é', '.é', ['A.e\u0301', '.é']],
	['A.*[B.*[C', '.*[', ['A', '.*[B', '.*[C']],
	['', '/', ['']],
];

for (const [name, separator, labels] of examples) {
	test(`parses ${JSON.stringify(name)} with ${JSON.stringify(separator)}`, () => {
		const actual = parseVariableName(name, separator);
		expect(actual).toEqual(labels);
		expect(actual.join('')).toBe(name);
	});
}

test('returns one label when there is no effective separator', () => {
	expect(parseVariableName(' /A/B ')).toEqual([' /A/B ']);
	expect(parseVariableName('')).toEqual(['']);
});

test('rejects an empty separator even when the name is empty', () => {
	expect(() => parseVariableName('A/B', '')).toThrow(RangeError);
	expect(() => parseVariableName('', '')).toThrow(RangeError);
});

test('handles a deeply nested name', () => {
	const depth = 20_000;
	const name = '/Root' + '/child'.repeat(depth);
	const labels = parseVariableName(name, '/');
	expect(labels.length).toBe(depth + 1);
	expect(labels[0]).toBe('/Root');
	expect(
		labels.every((label, index) => index === 0 || label === '/child'),
	).toBe(true);
	expect(labels.join('')).toBe(name);
});

test('round-trips generated names with literal separators', () => {
	const pieces = ['a', 'ab', '/', '//', '.*[', '\t', '🧩', 'e\u0301'];
	const separators = ['/', '//', 'a', 'aba', '.*[', '\t', '🧩', 'e\u0301'];

	let names = [''];
	for (let length = 0; length <= 4; length++) {
		for (const name of names) {
			for (const separator of separators) {
				assert.equal(parseVariableName(name, separator).join(''), name);
			}
		}
		if (length < 4) {
			names = names.flatMap((name) => pieces.map((piece) => name + piece));
		}
	}
});
