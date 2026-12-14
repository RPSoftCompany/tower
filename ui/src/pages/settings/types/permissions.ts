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

/**
 * How permissions are presented: categories, labels and explanations.
 * Presentation only: identifiers, assignment and authorization do not depend on it.
 */
export interface PermissionInfo {
	name: string;
	category: string;
	// What it is called; for unknown permissions, the identifier itself
	label: string;
	// Whether label differs from the identifier
	known: boolean;
	description?: string;
	// Changes that deserve a confirmation
	sensitive?: boolean;
}

const KNOWN: Record<string, Omit<PermissionInfo, 'name' | 'known'>> = {
	admin: {
		category: 'Administration',
		label: 'Administrator',
		description:
			'Every permission on every value, and access to Settings: users, groups, connections, API and audit.',
		sensitive: true,
	},
	'configuration.view': {
		category: 'Configuration',
		label: 'View configurations',
		description:
			'Read configurations and constant variables, also through the /v1 endpoints.',
	},
	'configuration.modify': {
		category: 'Configuration',
		label: 'Modify configurations',
		description:
			'Save and promote configurations. Needs View configurations too.',
	},
	'configurationModel.view': {
		category: 'Base values',
		label: 'View base values',
		description: 'See the values of each base, such as PROD, and their rules.',
	},
	'configurationModel.modify': {
		category: 'Base values',
		label: 'Modify base values',
		description:
			'Add, change and delete base values. Needs View base values too.',
	},
	'constantVariable.modify': {
		category: 'Constant variables',
		label: 'Modify constant variables',
		description: 'Needs View configurations too.',
	},
};

// Order of the fixed categories; per-base ones follow, then Other permissions
export const CATEGORY_ORDER = [
	'Administration',
	'Configuration',
	'Base values',
	'Constant variables',
];

export const OTHER_CATEGORY = 'Other permissions';

// Made on the Custom permissions page, for one value of a base
const CUSTOM =
	/^(configurationModel|constantVariable)\.([^.]+)\.(.+)\.(view|modify)$/;

export const describePermission = (name: string): PermissionInfo => {
	const known = KNOWN[name];
	if (known) {
		return { name, known: true, ...known };
	}

	const custom = CUSTOM.exec(name);
	if (custom) {
		const [, kind, base, value, action] = custom;
		const where = `${base}: ${value}`;
		let label = '';
		let description = '';
		if (kind === 'constantVariable') {
			label = `Modify constants of ${value}`;
			description = `Add and change constant variables set at ${where}, with Modify constant variables. Needs View ${value} too.`;
		} else if (action === 'view') {
			label = `View ${value}`;
			description = `See ${where}, its configurations and constants. Other users, except administrators, do not see the value at all.`;
		} else {
			label = `Modify ${value}`;
			description = `Change or delete ${where} and its rules, and edit its configurations with Modify configurations. Needs View ${value} too.`;
		}

		return {
			name,
			known: true,
			category: `${base} values`,
			label,
			description,
		};
	}

	return { name, known: false, category: OTHER_CATEGORY, label: name };
};

export const categoryRank = (category: string) => {
	const index = CATEGORY_ORDER.indexOf(category);
	if (index >= 0) {
		return index;
	}

	return category === OTHER_CATEGORY ? 1000 : 100;
};
