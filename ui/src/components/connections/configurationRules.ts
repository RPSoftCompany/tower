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

// The base values a connection item matches, for each base: a value (only
// that value), null (any value, also none) or missing (only no value)
export interface RuleItem {
	[base: string]: unknown;
}

// One rule being edited: its value now, as saved, and whether it goes
export interface Rule {
	key: string;
	item: RuleItem;
	saved: RuleItem | null;
	removed: boolean;
}

export type RuleState = 'saved' | 'new' | 'modified' | 'removed';

// What a definition matches for one base
export type BaseCondition =
	{ kind: 'any' } | { kind: 'empty' } | { kind: 'value'; value: string };

export const conditionOf = (item: RuleItem, base: string): BaseCondition => {
	const value = item[base];
	if (value === null) {
		return { kind: 'any' };
	}
	if (value === undefined || value === '') {
		return { kind: 'empty' };
	}
	return { kind: 'value', value: String(value) };
};

/**
 * Sets what a definition matches for one base: null for any value, no
 * property for an empty value only
 */
export const setCondition = (
	item: RuleItem,
	base: string,
	condition: BaseCondition,
) => {
	if (condition.kind === 'any') {
		item[base] = null;
	} else if (condition.kind === 'empty') {
		delete item[base];
	} else {
		item[base] = condition.value;
	}
};

// Options of the select of a base: the two conditions, then its values.
// The values of the conditions cannot be names of values.
export interface ConditionOption {
	label: string;
	value: string;
	condition: BaseCondition;
}

const ANY = '\u0000any';
const EMPTY = '\u0000empty';

export const conditionOptions = (values: Array<string>): ConditionOption[] => [
	{ label: 'Any value', value: ANY, condition: { kind: 'any' } },
	{ label: 'Empty value only', value: EMPTY, condition: { kind: 'empty' } },
	...values.map((value) => ({
		label: value,
		value,
		condition: { kind: 'value', value } as BaseCondition,
	})),
];

export const conditionOption = (
	options: ConditionOption[],
	condition: BaseCondition,
): ConditionOption =>
	condition.kind === 'value'
		? (options.find((el) => el.value === condition.value) ?? {
				// A value that no longer exists stays shown as saved
				label: condition.value,
				value: condition.value,
				condition,
			})
		: options[condition.kind === 'any' ? 0 : 1]!;

// The value of a field for comparing: an empty value is undefined, any value
// is null; lists, such as prefixes, by content, an empty one as none
const comparable = (value: unknown) => {
	if (Array.isArray(value)) {
		return value.length > 0 ? JSON.stringify(value) : undefined;
	}
	return value === '' ? undefined : value;
};

// Prefixes of the secrets a rule allows, from what was typed: separated by
// commas, trimmed, without empty ones
export const prefixesFrom = (text: string): Array<string> => [
	...new Set(
		text
			.split(',')
			.map((el) => el.trim())
			.filter((el) => el),
	),
];

export const prefixesOfItem = (item: RuleItem): Array<string> =>
	Array.isArray(item.__prefixes__) ? (item.__prefixes__ as Array<string>) : [];

export const ruleStateOf = (
	rule: Rule,
	bases: Array<{ name: string }>,
): RuleState => {
	if (rule.removed) {
		return 'removed';
	}
	if (!rule.saved) {
		return 'new';
	}
	const saved = rule.saved;
	// Every base, and the other fields of the item, such as a Secret name
	const keys = new Set([
		...bases.map((base) => base.name),
		...Object.keys(rule.item),
		...Object.keys(saved),
	]);
	return [...keys].every(
		(key) => comparable(rule.item[key]) === comparable(saved[key]),
	)
		? 'saved'
		: 'modified';
};
