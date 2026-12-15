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

import { Hook } from 'pages/settings/types/hook';

/**
 * Words of an identifier, for display only: ConfigurationModel → Configuration model
 */
export const humanize = (identifier: string) => {
	const words = identifier
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/[_-]+/g, ' ')
		.trim()
		.toLowerCase();
	return words.charAt(0).toUpperCase() + words.slice(1);
};

// Known events first, in the order they happen; others after, by name
const EVENT_ORDER = [
	'beforeCreate',
	'afterCreate',
	'beforeUpdate',
	'afterUpdate',
];

export const compareEvents = (a: string, b: string) => {
	const indexA = EVENT_ORDER.indexOf(a);
	const indexB = EVENT_ORDER.indexOf(b);
	if (indexA >= 0 || indexB >= 0) {
		return (indexA < 0 ? 99 : indexA) - (indexB < 0 ? 99 : indexB);
	}
	return a.localeCompare(b);
};

export const MODEL_ICONS: Record<string, string> = {
	Configuration: 'sym_o_settings',
	ConfigurationModel: 'sym_o_layers',
	ConstantVariable: 'sym_o_data_object',
};

const SUBJECTS: Record<string, string> = {
	Configuration: 'a configuration',
	ConfigurationModel: 'a base model value',
	ConstantVariable: 'a constant variable',
};

/**
 * What an event means, as the backend calls it
 */
export const describeEvent = (model: string, method: string) => {
	const subject = SUBJECTS[model] ?? `a ${humanize(model).toLowerCase()}`;
	const action = method.toLowerCase().includes('update')
		? 'changed'
		: 'created';

	if (method.startsWith('before')) {
		return `Called with the submitted data before ${subject} is ${action}. If a hook fails or answers with an error, the change is rejected and the hooks after it are not called.`;
	}

	if (method.startsWith('after')) {
		if (model === 'Configuration' && method === 'afterCreate') {
			return `Called after ${subject} is ${action}, and for the configurations a changed constant variable applies to. Each call is a delivery, recorded in Deliveries; a failing hook does not undo the change.`;
		}
		return `Called after ${subject} is ${action}. A failing hook is logged and does not undo the change.`;
	}

	return `Hooks of ${humanize(model)} ${humanize(method).toLowerCase()}.`;
};

/**
 * Whether two hooks differ in anything that is saved
 */
// Headers as compared: a sensitive value left as it is counts as no change
const headersKey = (hook: Hook) =>
	JSON.stringify(
		(hook.headers ?? []).map((el) => [
			el.name,
			!!el.sensitive,
			el.value ?? null,
		]),
	);

export const hookDiffers = (a: Hook, b: Hook) =>
	a.url !== b.url ||
	a.method !== b.method ||
	a.template !== b.template ||
	(a.payload ?? 'nonSensitive') !== (b.payload ?? 'nonSensitive') ||
	headersKey(a) !== headersKey(b);

// Headers sent with every request, whatever is typed
export const AUTH_HEADERS = [
	'authorization',
	'proxy-authorization',
	'cookie',
	'x-api-key',
	'api-key',
	'apikey',
	'x-auth-token',
	'x-access-token',
	'x-amz-security-token',
	'private-token',
];

export const isAuthHeader = (name: string) =>
	AUTH_HEADERS.includes(`${name}`.trim().toLowerCase());

export const copyHook = (hook: Hook): Hook => {
	const result: Hook = {
		url: hook.url,
		method: hook.method,
		template: hook.template,
		payload: hook.payload ?? 'nonSensitive',
		headers: (hook.headers ?? []).map((el) => ({ ...el })),
	};
	if (hook._id) {
		result._id = hook._id;
	}
	return result;
};

/**
 * What is sent to save a hook: a sensitive value not changed is left out, so
 * that the backend keeps it.
 */
export const hookRequestOf = (hook: Hook): Hook => ({
	...copyHook(hook),
	headers: (hook.headers ?? []).map((el) => {
		const sensitive = !!el.sensitive || isAuthHeader(el.name);
		return el.value === undefined
			? { name: el.name, sensitive }
			: { name: el.name, value: el.value, sensitive };
	}),
});

export interface TemplateVariable {
	name: string;
	text: string;
}

/**
 * What the request body template can use, as each event passes it: the
 * submitted data before, the saved record after
 */
export const templateVariables = (
	model: string,
	method: string,
	bases: Array<string>,
): Array<TemplateVariable> => {
	const after = method.startsWith('after');
	const baseVariables = bases.map((name) => ({
		name,
		text: `Value of the ${name} base model, when set`,
	}));
	const saved = after
		? [
				{ name: 'id', text: 'Identifier of the saved record' },
				{ name: 'version', text: 'Version number' },
				{ name: 'effectiveDate', text: 'Date and time it was saved' },
				{ name: 'createdBy', text: 'Identifier of the user who saved it' },
			]
		: [];

	if (model === 'Configuration') {
		return [
			...baseVariables,
			{
				name: 'variables',
				text: 'List of variables, each with name, type and value',
			},
			{ name: 'comment', text: 'Comment given when saving, if any' },
			...(after
				? [
						...saved,
						{ name: 'promoted', text: 'Whether it is marked for promotion' },
						{ name: 'draft', text: 'Whether it is a draft' },
					]
				: []),
		];
	}

	if (model === 'ConstantVariable') {
		return [
			...baseVariables,
			{
				name: 'variables',
				text: 'List of variables, each with name, type, value, forced and addIfAbsent',
			},
			...saved,
		];
	}

	if (model === 'ConfigurationModel') {
		return [
			{ name: 'base', text: 'Name of the base model' },
			{ name: 'name', text: 'Name of the value' },
			{ name: 'rules', text: 'List of validation rules' },
			{ name: 'restrictions', text: 'List of restrictions' },
			{ name: 'options', text: 'Options, such as forceComment' },
			...(after
				? [
						{ name: 'id', text: 'Identifier of the saved value' },
						{ name: 'deleted', text: 'Whether the value is deleted' },
					]
				: []),
		];
	}

	return [];
};
