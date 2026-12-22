import { expect, test } from '@playwright/test';
import { filterVariableRows } from '../../src/components/configuration/filterVariableRows';
import { ConfigurationVariableType as Type } from '../../src/components/constantVariables/constantVariable';

test('ordinary filtering never reads a password value', () => {
	const password = {
		name: 'Connection credential',
		type: Type.PASSWORD,
		get value(): never {
			throw new Error('Password values must not be read while filtering');
		},
	};
	expect(filterVariableRows([password], 'CONNECTION')).toEqual([password]);
	expect(filterVariableRows([password], 'password')).toEqual([password]);
	expect(filterVariableRows([password], 'synthetic-value')).toEqual([]);
});

test('preserves ordinary name, type and non-password value filtering', () => {
	const rows = [
		{ name: 'greeting', type: Type.STRING, value: 'oRDINARY-text' },
		{ name: 'port', type: Type.NUMBER, value: 7153 },
		{ name: 'flag', type: Type.BOOLEAN, value: false },
		{ name: 'servers', type: Type.LIST, value: ['Alpha', 'BETA'] },
		{ name: 'external', type: Type.VAULT, value: 'disabled-service' },
		{ name: 'absent', type: Type.TEXT, value: undefined },
	];
	expect(filterVariableRows(rows, null)).toBe(rows);
	expect(filterVariableRows(rows, '')).toBe(rows);
	for (const [query, index] of [
		['ORDINARY', 0],
		['number', 1],
		['153', 1],
		['false', 2],
		['alpha,beta', 3],
		['disabled', 4],
		['ABSENT', 5],
	] as const) {
		expect(filterVariableRows(rows, query)).toEqual([rows[index]]);
	}
	expect(filterVariableRows(rows, ' ordinary')).toEqual([]);
	expect(filterVariableRows(rows, 'undefined')).toEqual([]);
});
