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

import { RestConfiguration } from 'pages/settings/types/restConfiguration';

/**
 * An endpoint being edited. The key stays the same from creation to deletion,
 * also once a new endpoint is saved and gets an _id
 */
export interface EndpointDraft {
	key: string;
	_id?: string;
	url: string;
	returnType: string;
	template: string;
}

export const RETURN_TYPES = [
	{ value: 'json', label: 'JSON', contentType: 'application/json' },
	{ value: 'xml', label: 'XML', contentType: 'text/xml' },
	{ value: 'plain text', label: 'Plain text', contentType: 'text/plain' },
];

export const returnTypeLabel = (value: string) =>
	RETURN_TYPES.find((el) => el.value === value)?.label ?? value;

// What a new endpoint starts with, as before the redesign
export const DEFAULT_TEMPLATE =
	'{\n' +
	'\t{%- for var in variables -%}\n' +
	'\t{% case var.type -%}\n' +
	'\t{% when "string", "password" %}\n' +
	'\t"{{ var.name }}":"{{ var.value }}"{%- if forloop.last != true -%},{%- endif -%}\n' +
	'\t{% when "number", "boolean" %}\n' +
	'\t"{{ var.name }}":{{ var.value }}{%- if forloop.last != true -%},{%- endif -%}\n' +
	'\t{% when "list" %}\n' +
	'\t"{{ var.name }}":[{% for listVar in var.value -%}"{{ listVar }}"{%- if forloop.last != true -%},{% else %}]{%- endif -%}{%- endfor -%}{%- if forloop.last != true -%},{%- endif -%}\n' +
	'\t{% else %}\n' +
	'\t"{{ var.name }}":"{{ var.value }}"{%- if forloop.last != true -%},{%- endif -%}\n' +
	'\t{% endcase -%}\n' +
	'\t{%- endfor %}\n' +
	'}';

export const placeholder = (base: string) => `{${base}}`;

// Every base, in hierarchy order: {Project}/{Environment}
export const hierarchyPattern = (bases: Array<string>) =>
	bases.map(placeholder).join('/');

export const toDraft = (endpoint: RestConfiguration, key?: string) =>
	({
		key: key ?? endpoint._id ?? '',
		_id: endpoint._id,
		url: endpoint.url,
		returnType: endpoint.returnType,
		template: endpoint.template,
	}) as EndpointDraft;

/**
 * The problems of a URL pattern, with the rules used before the redesign
 */
export const urlProblems = (
	endpoint: EndpointDraft,
	others: Array<EndpointDraft>,
	bases: Array<string>,
) => {
	const url = endpoint.url;
	if (!url) {
		return ["URL can't be empty"];
	}

	const problems: Array<string> = [];
	if (others.some((el) => el.key !== endpoint.key && el.url === url)) {
		problems.push('Endpoint with such URL exists already');
	}
	if (!bases.some((base) => url.includes(placeholder(base)))) {
		problems.push('At least one Base Model needs to be used in URL');
	}
	if (url.includes('}{')) {
		problems.push("Base Models can't be next to each other");
	}
	return problems;
};

/**
 * Puts text where the cursor is, replacing the selection
 */
export const insertAt = (
	value: string,
	text: string,
	start: number,
	end: number,
) => ({
	value: value.slice(0, start) + text + value.slice(end),
	cursor: start + text.length,
});

/**
 * What changed in an endpoint, compared with its saved version
 */
export const changedParts = (
	endpoint: Pick<EndpointDraft, 'url' | 'returnType' | 'template'>,
	saved: RestConfiguration | undefined,
) => {
	if (!saved) {
		return [];
	}
	const parts: Array<string> = [];
	if (endpoint.url !== saved.url) {
		parts.push('URL pattern');
	}
	if (endpoint.returnType !== saved.returnType) {
		parts.push('response type');
	}
	if (endpoint.template !== saved.template) {
		parts.push('response template');
	}
	return parts;
};

export interface ReferenceItem {
	code: string;
	text: string;
}

/**
 * The data a template is rendered with, as the /v1 endpoints give it
 */
export const templateData = (bases: Array<string>): Array<ReferenceItem> => [
	...bases.map((base) => ({
		code: `{{ ${base} }}`,
		text: `Value of the ${base} base model, when the URL pattern has it`,
	})),
	{
		code: '{{ variables }}',
		text: 'The variables of the configuration, with the constant variables merged in and secrets from connections resolved',
	},
	{
		code: '{{ version }}',
		text: 'Version number of the configuration',
	},
	{ code: '{{ effectiveDate }}', text: 'Date and time the version was saved' },
	{
		code: '{{ createdBy }}',
		text: 'Identifier of the user who saved the version',
	},
	{
		code: '{{ promoted }}',
		text: 'Whether the version is marked for promotion',
	},
	{ code: '{{ draft }}', text: 'Whether the version is a draft' },
	{ code: '{{ id }}', text: 'Identifier of the version' },
];

export const VARIABLE_PROPERTIES: Array<ReferenceItem> = [
	{ code: 'var.name', text: 'Name of the variable' },
	{
		code: 'var.type',
		text: 'string, text, number, boolean, list, password, Vault, AWS SM or AZURE keyVault',
	},
	{
		code: 'var.value',
		text: 'Its value. A list is an array; secrets are written in plain text',
	},
];

export const TOWER_FILTERS: Array<ReferenceItem> = [
	{
		code: '{{ variables | tower_getVariableByName: "name" }}',
		text: 'The variable with that name, or nothing',
	},
	{ code: '{{ value | tower_toBase64 }}', text: 'The value encoded in Base64' },
	{ code: '{{ value | tower_toString }}', text: 'The value as text' },
	{
		code: '{{ 1 | tower_random: 10 }}',
		text: 'A random whole number from the first number up to, not including, the second; from 1 to 100 without them',
	},
];

export const LOOP_EXAMPLE =
	'{% for var in variables %}\n{{ var.name }}={{ var.value }}\n{% endfor %}';

export const CONDITION_EXAMPLE =
	'{% if var.type == "number" %}{{ var.value }}{% else %}"{{ var.value }}"{% endif %}';
