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

/*
 * The comparison of Archive and Time archive, shared by its table and its
 * stacked view: what each configuration holds for a variable, and how it
 * compares with the first configuration, the baseline. Both views show these
 * results; neither compares anything itself.
 */

import { ArchiveConfig } from 'components/basic/basics';
import { ConfigurationVariable } from 'components/configuration/configuration';
import {
	ConfigurationVariableType,
	valueAsString,
	valueConverter,
} from 'components/constantVariables/constantVariable';
import { diffChars } from 'diff';
import { toRaw } from 'vue';

/** At most four configurations are compared, each with a letter of its own */
export const REFERENCES = ['A', 'B', 'C', 'D'] as const;

/**
 * Readable widths of the table, in rem: its variable names, each
 * configuration (two tracks and the gap between them), the gaps between
 * columns and the table's own padding. The table scrolls sideways below its
 * width, and Auto shows the stacked view instead.
 */
export const TABLE = { name: 8, configuration: 11, gap: 0.75, padding: 1 };

/** Width of the table at readable column widths, in rem */
export const tableWidth = (count: number) =>
	TABLE.name +
	count * TABLE.configuration +
	2 * count * TABLE.gap +
	TABLE.padding;

/**
 * The columns of the table and of the tree: the names, then two tracks for
 * each configuration. The names have a fifth of the width, or a third with one
 * configuration, and never less than before with the button of the menu
 * beside them. Scrolled sideways, they have room for the menu and the indent
 * of the tree.
 */
export const columnsOf = (count: number, scroll?: boolean) => {
	const configurations = `repeat(${count * 2}, minmax(0, 1fr))`;
	const names = 12;
	return scroll
		? {
				gridTemplateColumns: `${names}rem ${configurations}`,
				width: `${tableWidth(count) + names - TABLE.name}rem`,
			}
		: {
				gridTemplateColumns: `minmax(${TABLE.name + 2}rem, ${Math.max(1, count / 2)}fr) ${configurations}`,
			};
};

/** The first letter that no configuration has */
export const nextReference = (configs: Array<ArchiveConfig>) =>
	REFERENCES.find((letter) => !configs.some((el) => el.reference === letter));

/** How a configuration is named to assistive technology, never by its letter alone */
export const describe = (config: ArchiveConfig, index: number) =>
	`${config.reference ?? ''}${index === 0 ? ', baseline' : ''}: ${config.path}${
		config.effectiveDate
			? `, as at ${config.effectiveDate.toLocaleString()}`
			: config.version !== undefined
				? `, version ${config.version + 1}`
				: ''
	}`;

/** Variables of the version a configuration shows */
export const variablesOf = (
	config?: ArchiveConfig,
): Array<ConfigurationVariable> =>
	config?.configuration?.[config.version ?? 0]?.variables ?? [];

// The variables of a version never change: they are indexed once, the first of
// a name as before
const indexes = new WeakMap<object, Map<string, ConfigurationVariable>>();
const byName = (variables: Array<ConfigurationVariable>) => {
	const list = toRaw(variables);
	let index = indexes.get(list);
	if (!index) {
		index = new Map();
		for (const variable of list) {
			if (!index.has(variable.name)) {
				index.set(variable.name, variable);
			}
		}
		indexes.set(list, index);
	}
	return index;
};

export const findVariable = (name: string, config?: ArchiveConfig) =>
	byName(variablesOf(config)).get(name);

/**
 * The value of a variable as it is shown, or undefined when the variable is
 * not in the configuration. Values of passwords are not loaded, and not
 * compared: they stay masked.
 */
export const getVariableFromConfiguration = (
	variableName: string,
	variables: Array<ConfigurationVariable>,
) => {
	const variable = byName(variables).get(variableName);

	if (variable) {
		if (variable.type === ConfigurationVariableType.PASSWORD) {
			return variable.valueState === 'unreadable'
				? 'Password (cannot be decrypted)'
				: '••••••••';
		}

		return valueConverter(variable.value, ConfigurationVariableType.STRING);
	}

	return undefined;
};

/**
 * Whether the same variable is a password in a configuration and in the
 * baseline: masked values cannot be compared.
 */
export const passwordComparisonUnavailable = (
	variableName: string,
	config: ArchiveConfig,
	baseline?: ArchiveConfig,
) =>
	findVariable(variableName, config)?.type ===
		ConfigurationVariableType.PASSWORD &&
	findVariable(variableName, baseline)?.type ===
		ConfigurationVariableType.PASSWORD;

/** The text compared: what is shown, or nothing for a missing variable */
export const comparedText = (variableName: string, config?: ArchiveConfig) =>
	valueAsString(
		getVariableFromConfiguration(variableName, variablesOf(config)),
	);

/** The value of a configuration against the baseline, part by part */
export const diffStrings = (current: string, baseline: string) =>
	diffChars(baseline, current);

/**
 * The variables shown: those whose name, or whose value in a configuration,
 * contains the filter, whatever its case.
 */
export const filterVariables = (
	variables: Array<string> | undefined,
	configs: Array<ArchiveConfig> | undefined,
	filter: string | undefined,
) => {
	if (!filter) {
		return variables;
	}

	const lowerFilter = filter.toLowerCase();

	return variables?.filter((el) => {
		if (configs) {
			if (el.toLowerCase().includes(lowerFilter)) {
				return true;
			}

			for (const config of configs) {
				if (config?.configuration?.[config.version ?? 0]?.variables) {
					const variable = getVariableFromConfiguration(
						el,
						variablesOf(config),
					);
					const stringVariable = valueConverter(
						variable,
						ConfigurationVariableType.STRING,
					) as string;
					if (stringVariable.toLowerCase().includes(lowerFilter)) {
						return true;
					}
				}
			}
		}
		return false;
	});
};

export type CellState =
	| 'loading'
	| 'missing'
	| 'baseline'
	| 'same'
	| 'different'
	| 'notCompared'
	| 'baselineMissing';

/** What a configuration holds for a variable, and how it compares */
export interface ComparisonCell {
	config: ArchiveConfig;
	index: number;
	state: CellState;
	/** The value as shown; undefined when missing */
	text?: string | undefined;
	type?: string | undefined;
	password: boolean;
}

export interface ComparisonRow {
	name: string;
	cells: Array<ComparisonCell>;
	/** Types of the variable, once each, in the order of the configurations */
	types: Array<string>;
	/** What the comparison says, in words; nothing with one configuration */
	status?: string;
	tone?: 'different' | 'missing' | 'notCompared' | 'same';
}

/**
 * A cell compares with the baseline as the table always did: masked
 * passwords on both sides are not compared, and two values are the same when
 * their texts are, that is when the table highlights no difference.
 */
export const cellOf = (
	name: string,
	config: ArchiveConfig,
	index: number,
	baseline: ArchiveConfig | undefined,
): ComparisonCell => {
	const variable = findVariable(name, config);
	const password = variable?.type === ConfigurationVariableType.PASSWORD;
	const base = { config, index, password, type: variable?.type };
	if (config.loading || !config.configuration) {
		return { ...base, state: 'loading' };
	}
	if (!variable) {
		return { ...base, state: 'missing' };
	}
	const text = getVariableFromConfiguration(name, variablesOf(config)) as
		string | undefined;
	if (index === 0) {
		return { ...base, text, state: 'baseline' };
	}
	if (!findVariable(name, baseline)) {
		return { ...base, text, state: 'baselineMissing' };
	}
	if (passwordComparisonUnavailable(name, config, baseline)) {
		return { ...base, text, state: 'notCompared' };
	}
	return {
		...base,
		text,
		state:
			comparedText(name, config) === comparedText(name, baseline)
				? 'same'
				: 'different',
	};
};

const list = (cells: Array<ComparisonCell>) =>
	cells.map((el) => el.config.reference).join(', ');

/**
 * The status of a variable, from its cells. Same only when every
 * configuration was compared, none differs and the types are the same; what
 * was not compared is named, never counted as the same.
 */
export const statusOf = (
	cells: Array<ComparisonCell>,
	types: Array<string> = [],
): Pick<ComparisonRow, 'status' | 'tone'> => {
	if (cells.length < 2 || cells.some((el) => el.state === 'loading')) {
		return {};
	}
	const missing = cells.filter((el) => el.state === 'missing');
	const different = cells.filter((el) => el.state === 'different');
	const notCompared = cells.filter((el) => el.state === 'notCompared');
	const parts: Array<string> = [];
	if (different.length > 0) {
		parts.push('Different');
	}
	// The values are compared as they are shown: a number and a text that
	// read the same are, but their types are named
	if (types.length > 1) {
		parts.push('Different types');
	}
	if (missing.length > 0) {
		parts.push(`Missing in ${list(missing)}`);
	}
	if (notCompared.length > 0) {
		const compared = cells.length - 1 - missing.length;
		parts.push(
			notCompared.length === compared && different.length === 0
				? 'Not compared'
				: `Not compared: ${list(notCompared)}`,
		);
	}
	if (parts.length === 0) {
		return { status: 'Same', tone: 'same' };
	}
	return {
		status: parts.join(' · '),
		tone:
			different.length > 0 || types.length > 1
				? 'different'
				: missing.length > 0
					? 'missing'
					: 'notCompared',
	};
};

/** The comparison of every variable shown */
export const compare = (
	names: Array<string>,
	configs: Array<ArchiveConfig>,
): Array<ComparisonRow> =>
	names.map((name) => {
		const cells = configs.map((config, index) =>
			cellOf(name, config, index, configs[0]),
		);
		const types = [
			...new Set(cells.flatMap((el) => (el.type ? [el.type] : []))),
		];
		return { name, cells, types, ...statusOf(cells, types) };
	});

/** The menu of a variable: what is compared is only read */
export const targetOf = (name: string) => ({
	kind: 'variable' as const,
	id: name,
	name,
	deleted: false,
});

/** The version a configuration shows: its number, date, author and comment */
export const versionOf = (config: ArchiveConfig) => {
	const shown = config.configuration?.[config.version ?? 0];
	const by = shown?.createdBy;
	return {
		// Archive counts the versions it loaded; Time archive has the one
		// found at its time, with its own number
		number: config.effectiveDate ? shown?.version : (config.version ?? 0) + 1,
		// As History shows dates: in the user's language and time zone
		created: shown?.effectiveDate
			? new Date(shown.effectiveDate).toLocaleString()
			: '',
		// The time asked for, in Time archive
		requested: config.effectiveDate?.toLocaleString() ?? '',
		by: by ? (by.type === 'ldap' ? by.display : by.username) : '',
		comment: shown?.comment ?? '',
	};
};

/**
 * Tells whether an answer is still the last one asked for: a column that is
 * changed twice shows its second version, whichever arrives first.
 */
export const createRequests = () => {
	const last = new Map<string, number>();
	return (id: string) => {
		const own = (last.get(id) ?? 0) + 1;
		last.set(id, own);
		return () => last.get(id) === own;
	};
};
