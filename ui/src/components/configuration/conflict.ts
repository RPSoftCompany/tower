/*
 * Copyright RPSoft 2019,2023. All Rights Reserved.
 * This file is part of RPSoft Tower.
 *
 * Tower is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 3 of the License, or
 * (at your option) any later version.
 *
 * Tower is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
 */

import { passwordCompareKey } from './passwords';

// A variable as both pages keep it
export interface VersionedVariable {
	name: string;
	type: string;
	value?: unknown;
	valueKey?: string | undefined;
	valueState?: string | undefined;
	valueTag?: string | undefined;
	forced?: boolean;
	addIfAbsent?: boolean;
}

// What a newer version changed in one variable
export interface VariableChange {
	name: string;
	kind: 'added' | 'removed' | 'changed';
	before?: string | undefined;
	after?: string | undefined;
}

// A save refused because another version was saved since
export interface Conflict {
	basedOn: number;
	current: number;
	changes: Array<VariableChange>;
	// The newer version could not be read: only its number is known
	unknown?: boolean;
}

const MASK = '••••••••';

// Values of passwords are never shown, also not in a conflict
const shown = (variable: VersionedVariable) => {
	if (variable.type === 'password') {
		return MASK;
	}
	const value = Array.isArray(variable.value)
		? variable.value.join(', ')
		: `${variable.value ?? ''}`;
	const key = variable.valueKey ? ` (key ${variable.valueKey})` : '';
	return `${value}${key}`;
};

// Passwords are compared by their tags (D-12)
const keyOf = (variable: VersionedVariable) =>
	JSON.stringify([
		variable.type,
		variable.type === 'password'
			? passwordCompareKey(variable)
			: (variable.value ?? null),
		variable.valueKey ?? null,
		!!variable.forced,
		!!variable.addIfAbsent,
	]);

/**
 * What a newer version changed, compared with the version a change was
 * based on, variable by variable, in name order
 */
export const changesBetween = (
	before: Array<VersionedVariable>,
	after: Array<VersionedVariable>,
): Array<VariableChange> => {
	const old = new Map(before.map((el) => [el.name, el]));
	const now = new Map(after.map((el) => [el.name, el]));
	const result: Array<VariableChange> = [];

	for (const [name, variable] of now) {
		const previous = old.get(name);
		if (!previous) {
			result.push({ name, kind: 'added', after: shown(variable) });
		} else if (keyOf(previous) !== keyOf(variable)) {
			result.push({
				name,
				kind: 'changed',
				before: shown(previous),
				after: shown(variable),
			});
		}
	}
	for (const [name, variable] of old) {
		if (!now.has(name)) {
			result.push({ name, kind: 'removed', before: shown(variable) });
		}
	}

	return result.sort((a, b) => a.name.localeCompare(b.name));
};
