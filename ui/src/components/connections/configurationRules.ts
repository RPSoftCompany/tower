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

// The base values a connection item matches; an empty base matches any value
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

// The value of a field for comparing: empty is null; with strict, a base
// missing from the item stays different from one set to any value (null)
const comparable = (value: unknown, strict: boolean) =>
	strict && value === undefined ? undefined : (value ?? null) || null;

export const ruleStateOf = (
	rule: Rule,
	bases: Array<{ name: string }>,
	strict = false,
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
		(key) =>
			comparable(rule.item[key], strict) === comparable(saved[key], strict),
	)
		? 'saved'
		: 'modified';
};
