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

import { Base } from 'components/bases/base';
import {
	applicableBases,
	EMPTY,
	PathContext,
	pathKey,
	pathText,
	urlOf,
} from 'components/navigator/configurationPath';
import {
	ConfigurationVariableType,
	typeOptions,
} from 'components/constantVariables/constantVariable';

/**
 * Find variable: results of a search as contexts (a configuration, or the
 * constant variables of a level) identified by their whole path, and the
 * tree and table built from them (DESIGN.md, Find variable).
 */

export type SearchTarget = 'name' | 'value' | 'type' | 'password';
export type SearchMatch = 'contains' | 'exact' | 'regex';
export type ContextKind = 'configuration' | 'constants';

export interface FoundVariable {
	name: string;
	type: string;
	value?: unknown;
	valueKey?: string;
	valueState?: string;
	forced?: boolean;
	addIfAbsent?: boolean;
}

export interface PathPart {
	base: Base;
	// EMPTY for an empty value
	name: string;
}

export interface FoundContext {
	// The kind and the path: two contexts are never merged by a value alone
	id: string;
	kind: ContextKind;
	segments: Array<PathPart>;
	variables: Array<FoundVariable>;
}

export interface FoundRecord {
	__metadata?: Record<string, unknown> | null;
	variables?: Array<FoundVariable>;
	[base: string]: unknown;
}

export interface SearchResponse {
	variables?: Array<FoundRecord>;
	constantVariables?: Array<FoundRecord>;
}

// The path of a record: every base that applies for a configuration, the
// bases up to the last value for constant variables
const segmentsOf = (
	record: FoundRecord,
	kind: ContextKind,
	context: PathContext,
): Array<PathPart> => {
	const values: Record<string, string> = {};
	for (const base of context.bases) {
		const value = record.__metadata?.[base.name] ?? record[base.name];
		if (typeof value === 'string' && value !== '') {
			values[base.name] = value;
		}
	}
	const parts = applicableBases(context, values).map((base) => ({
		base,
		name: values[base.name] ?? EMPTY,
	}));
	if (kind === 'configuration') {
		return parts;
	}
	let depth = parts.length;
	while (depth > 0 && parts[depth - 1]?.name === EMPTY) {
		depth--;
	}
	return parts.slice(0, depth);
};

const collator = new Intl.Collator(undefined, { sensitivity: 'base' });

// Values in their order, Empty value last
const comparePaths = (a: Array<PathPart>, b: Array<PathPart>) => {
	for (let i = 0; i < Math.min(a.length, b.length); i++) {
		const x = a[i] as PathPart;
		const y = b[i] as PathPart;
		if (x.name !== y.name) {
			if (x.name === EMPTY) {
				return 1;
			}
			if (y.name === EMPTY) {
				return -1;
			}
			return collator.compare(x.name, y.name);
		}
	}
	return a.length - b.length;
};

/**
 * The contexts of a response, in the order of their paths, each with its
 * variables in name order
 */
export const contextsOf = (
	response: SearchResponse,
	context: PathContext,
): Array<FoundContext> => {
	const result: Array<FoundContext> = [];
	const add = (records: Array<FoundRecord> | undefined, kind: ContextKind) => {
		for (const record of records ?? []) {
			const segments = segmentsOf(record, kind, context);
			result.push({
				id: `${kind}:${pathKey(segments)}`,
				kind,
				segments,
				variables: [...(record.variables ?? [])].sort((a, b) =>
					collator.compare(a.name, b.name),
				),
			});
		}
	};
	add(response.constantVariables, 'constants');
	add(response.variables, 'configuration');
	return result.sort(
		(a, b) =>
			comparePaths(a.segments, b.segments) ||
			(a.kind === b.kind ? 0 : a.kind === 'constants' ? -1 : 1),
	);
};

export interface ResultNode {
	// The path up to this value
	id: string;
	label: string;
	base: Base;
	name: string;
	icon: string;
	// Contexts whose path ends here: what is defined at this node itself
	direct: Array<FoundContext>;
	directCount: number;
	// Matching variables of the contexts below
	belowCount: number;
	children: Array<ResultNode>;
}

/**
 * The tree of the contexts: one node per path, so the same value under two
 * other values is two nodes. Only branches with matches.
 */
export const treeOf = (contexts: Array<FoundContext>): Array<ResultNode> => {
	const roots: Array<ResultNode> = [];
	const nodes = new Map<string, ResultNode>();

	for (const found of contexts) {
		let level = roots;
		let node: ResultNode | undefined;
		found.segments.forEach((part, index) => {
			const id = pathKey(found.segments.slice(0, index + 1));
			node = nodes.get(id);
			if (!node) {
				node = {
					id,
					label: part.name === EMPTY ? 'Empty value' : part.name,
					base: part.base,
					name: part.name,
					icon: part.base.icon ?? 'sym_o_label',
					direct: [],
					directCount: 0,
					belowCount: 0,
					children: [],
				};
				nodes.set(id, node);
				level.push(node);
			}
			level = node.children;
		});
		if (node) {
			node.direct.push(found);
			node.directCount += found.variables.length;
		}
	}

	const count = (node: ResultNode): number => {
		node.belowCount = node.children.reduce((sum, el) => sum + count(el), 0);
		return node.directCount + node.belowCount;
	};
	roots.forEach(count);
	return roots;
};

/**
 * A node of the tree, by its id
 */
export const nodeOf = (
	roots: Array<ResultNode>,
	id: string | null,
): ResultNode | null => {
	for (const node of roots) {
		if (node.id === id) {
			return node;
		}
		const found = nodeOf(node.children, id);
		if (found) {
			return found;
		}
	}
	return null;
};

/**
 * The first node with matches defined at it, in tree order
 */
export const firstDirect = (roots: Array<ResultNode>): ResultNode | null => {
	for (const node of roots) {
		if (node.direct.length > 0) {
			return node;
		}
		const found = firstDirect(node.children);
		if (found) {
			return found;
		}
	}
	return null;
};

export interface ResultRow {
	key: string;
	context: FoundContext;
	variable: FoundVariable;
}

export const rowsOf = (contexts: Array<FoundContext>): Array<ResultRow> =>
	contexts.flatMap((context) =>
		context.variables.map((variable) => ({
			key: `${context.id}|${variable.name}`,
			context,
			variable,
		})),
	);

export const PASSWORD_MASK = '••••••••';

/**
 * A value as the configuration page shows it. Passwords are never in
 * results: always the same mask, whatever their length.
 */
export const valueText = (variable: FoundVariable) => {
	if (variable.type === ConfigurationVariableType.PASSWORD) {
		return PASSWORD_MASK;
	}
	const value = Array.isArray(variable.value)
		? variable.value.join(', ')
		: variable.value === undefined || variable.value === null
			? ''
			: `${variable.value}`;
	return variable.type === ConfigurationVariableType.AWS && variable.valueKey
		? `${value} : ${variable.valueKey}`
		: value;
};

export const typeText = (type: string) =>
	typeOptions.find((el) => el.value === type)?.label ?? type;

export const contextText = (context: FoundContext) =>
	pathText(context.segments);

export const kindText = (kind: ContextKind) =>
	kind === 'configuration' ? 'Configuration' : 'Constant variables';

/**
 * Where a context opens, with the variable to locate there
 */
export const linkOf = (context: FoundContext, variable?: string) => ({
	path: `/configuration${urlOf(context.segments)}`,
	query: variable ? { variable } : {},
});

/**
 * "12 matching variables in 3 configurations and 2 levels of constant
 * variables"
 */
export const summaryOf = (contexts: Array<FoundContext>) => {
	const variables = contexts.reduce((sum, el) => sum + el.variables.length, 0);
	const configurations = contexts.filter(
		(el) => el.kind === 'configuration',
	).length;
	const constants = contexts.length - configurations;
	const plural = (count: number, one: string, many: string) =>
		`${count} ${count === 1 ? one : many}`;
	const where = [
		configurations > 0
			? plural(configurations, 'configuration', 'configurations')
			: '',
		constants > 0
			? plural(
					constants,
					'level of constant variables',
					'levels of constant variables',
				)
			: '',
	]
		.filter(Boolean)
		.join(' and ');
	return `${plural(variables, 'matching variable', 'matching variables')} in ${where}`;
};
