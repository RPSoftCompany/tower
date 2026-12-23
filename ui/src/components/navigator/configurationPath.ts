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
import { ConfigurationModel } from 'components/configurationModel/configurationModel';

/**
 * The configuration path: values of bases in their order, from the first.
 *
 * A path of every base that applies is a configuration; a shorter one is a
 * level of constant variables. Empty value is a value: it keeps its place and
 * never ends the path. Which bases apply is decided by the value of the first
 * base, when it has a template.
 *
 * The selection keeps values by base name, also of bases that no longer
 * apply after the template changed, so that they come back when the base
 * applies again. Those are only shown and restored: the path, its URL and
 * everything loaded or saved use segmentsOf, which leaves them out.
 */

// Empty value, as models and the API name it
export const EMPTY = '__NONE__';
// Empty value in URLs
const URL_EMPTY = '_';

export interface PathSelection {
	values: Record<string, string>;
	// Number of bases that apply in the path
	depth: number;
}

export type ModelsByBase = Record<string, Array<ConfigurationModel>>;

export interface PathContext {
	bases: Array<Base>;
	models: ModelsByBase;
}

export interface PathSegment {
	base: Base;
	// EMPTY for Empty value
	name: string;
	// null: the value does not exist or the user cannot see it
	model: ConfigurationModel | null;
	// Why the path cannot be used with it
	problem?: string | undefined;
}

export type PathKind = 'none' | 'constants' | 'configuration';

export const emptySelection = (): PathSelection => ({ values: {}, depth: 0 });

export const emptyModel = (base: string): ConfigurationModel => ({
	base,
	name: EMPTY,
	rules: [],
	restrictions: [],
	options: { hasRestrictions: false },
});

export const valueText = (name: string) =>
	name === EMPTY ? 'Empty value' : name;

export const modelOf = (
	context: PathContext,
	base: string,
	name: string | undefined,
): ConfigurationModel | null => {
	if (name === EMPTY) {
		return emptyModel(base);
	}
	return context.models[base]?.find((el) => el.name === name) ?? null;
};

/**
 * The bases that apply, in order: all of them, unless the value of the first
 * base has a template.
 */
export const applicableBases = (
	context: PathContext,
	values: Record<string, string>,
) => {
	const first = context.bases[0];
	if (!first) {
		return [];
	}
	const model = modelOf(context, first.name, values[first.name]);
	if (model?.options?.templateEnabled && model.template) {
		return context.bases.filter(
			(_, index) => index === 0 || model.template?.[index],
		);
	}
	return context.bases;
};

const restrictionKeys = (restriction: Record<string, unknown>) =>
	Object.keys(restriction).filter((key) => key !== '__id' && key !== '_id');

export const restrictionText = (restriction: Record<string, unknown>) =>
	restrictionKeys(restriction)
		.map((key) => `${key}: ${valueText(`${restriction[key]}`)}`)
		.join(', ');

/**
 * A model with restrictions is a value only with the values of earlier bases
 * one of them names.
 */
export const isAllowed = (
	model: ConfigurationModel,
	earlier: Array<Pick<PathSegment, 'base' | 'name'>>,
) => {
	if (!model.options?.hasRestrictions) {
		return true;
	}
	const chosen: Record<string, string> = {};
	for (const segment of earlier) {
		chosen[segment.base.name] = segment.name;
	}
	return (model.restrictions ?? []).some((restriction) =>
		restrictionKeys(restriction).every(
			(key) => chosen[key] === restriction[key],
		),
	);
};

const problemOf = (segment: PathSegment, earlier: Array<PathSegment>) => {
	const value = `${segment.base.name}: ${valueText(segment.name)}`;
	if (!segment.model) {
		return `${value} is not available: it does not exist, or you cannot see it.`;
	}
	if (!isAllowed(segment.model, earlier)) {
		const allowed = (segment.model.restrictions ?? [])
			.map(restrictionText)
			.filter((el) => el);
		return allowed.length > 0
			? `${value} is only available with ${allowed.join(' or with ')}.`
			: `${value} is not available with these values.`;
	}
	return undefined;
};

/**
 * The path: the values of the bases that apply, up to its depth.
 */
export const segmentsOf = (
	selection: PathSelection,
	context: PathContext,
): Array<PathSegment> => {
	const result: Array<PathSegment> = [];
	for (const base of applicableBases(context, selection.values).slice(
		0,
		selection.depth,
	)) {
		const name = selection.values[base.name];
		if (name === undefined || name === '') {
			break;
		}
		const segment: PathSegment = {
			base,
			name,
			model: modelOf(context, base.name, name),
		};
		segment.problem = problemOf(segment, result);
		result.push(segment);
	}
	return result;
};

export const isValid = (segments: Array<PathSegment>) =>
	segments.every((el) => !el.problem);

/**
 * What a path is: a configuration when every base that applies has a value,
 * constant variables of the level of its last value otherwise. A path of
 * Empty values only, or one ending with Empty value before the last base,
 * has nothing to show, as before.
 */
export const kindOf = (
	segments: Array<PathSegment>,
	context: PathContext,
): PathKind => {
	if (segments.length === 0 || segments.every((el) => el.name === EMPTY)) {
		return 'none';
	}
	const values: Record<string, string> = {};
	for (const segment of segments) {
		values[segment.base.name] = segment.name;
	}
	if (segments.length === applicableBases(context, values).length) {
		return 'configuration';
	}
	return segments[segments.length - 1]?.name === EMPTY ? 'none' : 'constants';
};

/**
 * One base set to a value; the values of the other bases stay. Setting the
 * base after the path extends it.
 */
export const withValue = (
	selection: PathSelection,
	context: PathContext,
	base: string,
	name: string,
): PathSelection => {
	const values = { ...selection.values, [base]: name };
	const index = applicableBases(context, values).findIndex(
		(el) => el.name === base,
	);
	return { values, depth: Math.max(selection.depth, index + 1) };
};

/**
 * The path up to a number of its values; the values after them are dropped.
 */
export const truncated = (
	selection: PathSelection,
	context: PathContext,
	depth: number,
): PathSelection => replaced(segmentsOf(selection, context).slice(0, depth));

/**
 * A path chosen as a whole: values kept before are dropped.
 */
export const replaced = (
	segments: Array<Pick<PathSegment, 'base' | 'name'>>,
): PathSelection => ({
	values: Object.fromEntries(segments.map((el) => [el.base.name, el.name])),
	depth: segments.length,
});

const encodePathKey = (pairs: readonly (readonly [string, string])[]) =>
	JSON.stringify(pairs);

// The same values of the same bases
export const pathKey = (segments: Array<Pick<PathSegment, 'base' | 'name'>>) =>
	encodePathKey(segments.map((el) => [el.base.name, el.name]));

// The canonical encoding for the structured paths emitted by the navigator.
export const pathValuesKey = (
	path: readonly { readonly base: string; readonly value: string }[],
) => encodePathKey(path.map(({ base, value }) => [base, value]));

export const pathText = (segments: Array<Pick<PathSegment, 'name'>>) =>
	segments.map((el) => valueText(el.name)).join(' / ');

// /emea/_/prod: Empty value is _, as in existing links
export const urlOf = (segments: Array<Pick<PathSegment, 'name'>>) =>
	segments
		.map((el) => (el.name === EMPTY ? URL_EMPTY : encodeURIComponent(el.name)))
		.map((el) => `/${el}`)
		.join('');

/**
 * The selection of a URL path: its parts are the values of the bases that
 * apply, in order, as urlOf writes them.
 */
export const selectionOfUrl = (
	parts: Array<string>,
	context: PathContext,
): PathSelection => {
	const names = parts
		.filter((el) => el !== '')
		.map((el) => (el === URL_EMPTY ? EMPTY : el));
	const first = context.bases[0];
	if (!first || names.length === 0) {
		return emptySelection();
	}
	const values: Record<string, string> = { [first.name]: names[0] ?? '' };
	const bases = applicableBases(context, values);
	names.slice(0, bases.length).forEach((name, index) => {
		values[(bases[index] as Base).name] = name;
	});
	return { values, depth: Math.min(names.length, bases.length) };
};

/**
 * The values of a base the path can have at a position: Empty value, then
 * the models allowed with the values before it.
 */
export const optionsAt = (
	context: PathContext,
	base: string,
	earlier: Array<PathSegment>,
) => [
	EMPTY,
	...(context.models[base] ?? [])
		.filter((el) => isAllowed(el, earlier))
		.map((el) => el.name),
];
