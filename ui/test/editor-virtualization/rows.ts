import { ConfigurationVariableType as Type } from '../../src/components/constantVariables/constantVariable';
import type { PasswordSource } from '../../src/components/configuration/passwords';

interface EditorFields {
	type: Type;
	value: string | number | boolean | string[] | undefined;
	valueKey: string;
	forced: boolean;
	addIfAbsent: boolean;
}

export interface Draft extends EditorFields {
	id: number;
	name: string;
	source?: PasswordSource;
}

export function syntheticRows(size: number, constants: boolean): Draft[] {
	const types = [
		Type.STRING,
		Type.TEXT,
		Type.PASSWORD,
		Type.PASSWORD,
		Type.NUMBER,
		Type.BOOLEAN,
		Type.LIST,
	];
	return Array.from({ length: size }, (_, id): Draft => {
		const name = `variable-${String(id).padStart(5, '0')}`;
		const type = types[id % types.length] ?? Type.STRING;
		const fields = {
			id,
			name,
			type,
			valueKey: '',
			forced: false,
			addIfAbsent: true,
		};
		switch (type) {
			case Type.PASSWORD:
				return {
					...fields,
					value: undefined,
					source: {
						kind: constants ? 'constantVariables' : 'configurations',
						id: 'prototype-version',
						name,
					},
				};
			case Type.TEXT:
				return {
					...fields,
					value: 'A multiline note\nwith a second line\nand a third line',
				};
			case Type.NUMBER:
				return { ...fields, value: id };
			case Type.BOOLEAN:
				return { ...fields, value: false };
			case Type.LIST:
				return { ...fields, value: ['Alpha', 'Beta'] };
			default:
				return { ...fields, value: `Initial value ${id}` };
		}
	});
}

export function isDirty(row: Draft, original: Draft) {
	const current = row.value;
	const saved = original.value;
	const sameValue =
		Array.isArray(current) && Array.isArray(saved)
			? current.length === saved.length &&
				current.every((value, i) => value === saved[i])
			: current === saved;
	return (
		!sameValue ||
		row.type !== original.type ||
		row.valueKey !== original.valueKey ||
		row.forced !== original.forced ||
		row.addIfAbsent !== original.addIfAbsent
	);
}
