/*
 * Copyright RPSoft 2019,2026. All Rights Reserved.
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

import type { LocationQuery, LocationQueryRaw } from 'vue-router';

//====================================================
// What the API returns
//====================================================

/** Who made a request, as far as the record tells */
export type AuditUser =
	| { kind: 'anonymous' }
	| { kind: 'unknown' }
	| {
			kind: 'user' | 'deletedUser';
			id: string;
			username?: string;
			usernameSource?: 'recorded' | 'current';
	  };

export interface AuditEventSummary {
	id: string;
	/** ISO 8601 in UTC, with milliseconds */
	date: string | null;
	method: string;
	entity: string;
	url: string;
	status: string;
	statusCode: number | null;
	user: AuditUser;
}

export interface AuditFacets {
	entities: string[];
	methods: string[];
	statusCodes: Array<number | 'unknown'>;
	users: AuditUser[];
}

//====================================================
// Filters, kept in the URL
//====================================================

export const RANGES = ['1h', '24h', '7d', '30d', 'all', 'custom'] as const;
export type AuditRange = (typeof RANGES)[number];

export const SORTS = ['date', 'user', 'method', 'entity', 'outcome'] as const;
export type AuditSort = (typeof SORTS)[number];

export const ROWS_PER_PAGE = [10, 20, 50, 100];

export const DEFAULT_RANGE: AuditRange = '7d';
export const DEFAULT_ROWS = 20;

export interface AuditFilters {
	q: string;
	range: AuditRange;
	/** Of a custom range: ISO 8601 in UTC */
	from: string;
	to: string;
	/** A user's id, or none */
	user: string;
	entity: string;
	method: string;
	notMethod: string;
	outcome: '' | 'success' | 'failure';
	/** A code, a family such as 4xx, or unknown */
	status: string;
}

export interface AuditView extends AuditFilters {
	sort: AuditSort;
	descending: boolean;
	/** From 1 */
	page: number;
	rows: number;
	/** The event shown in the inspector */
	event: string;
}

export const DEFAULT_VIEW: AuditView = {
	q: '',
	range: DEFAULT_RANGE,
	from: '',
	to: '',
	user: '',
	entity: '',
	method: '',
	notMethod: '',
	outcome: '',
	status: '',
	sort: 'date',
	descending: true,
	page: 1,
	rows: DEFAULT_ROWS,
	event: '',
};

const RANGE_TEXT: Record<AuditRange, string> = {
	'1h': 'Last hour',
	'24h': 'Last 24 hours',
	'7d': 'Last 7 days',
	'30d': 'Last 30 days',
	all: 'All available history',
	custom: 'Custom range',
};

export const RANGE_OPTIONS = RANGES.map((value) => ({
	value,
	label: RANGE_TEXT[value],
}));

export const rangeText = (range: AuditRange) => RANGE_TEXT[range];

const RANGE_MS: Partial<Record<AuditRange, number>> = {
	'1h': 3600_000,
	'24h': 24 * 3600_000,
	'7d': 7 * 24 * 3600_000,
	'30d': 30 * 24 * 3600_000,
};

const METHOD = /^[A-Z]{3,7}$/;
const USER = /^([0-9a-f]{24}|none)$/i;
const STATUS = /^([1-5]\d\d|[1-5]xx|unknown)$/;

const one = (value: LocationQuery[string] | undefined) => {
	const text = Array.isArray(value) ? value[0] : value;

	return typeof text === 'string' ? text : '';
};

const isoOf = (text: string) => {
	if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(text)) {
		return '';
	}

	const date = new Date(text);

	return isNaN(date.getTime()) ? '' : date.toISOString();
};

/**
 * The view a URL describes. Values that are not valid are left out, so a
 * hand-edited or old link still opens.
 */
export const viewOf = (query: LocationQuery): AuditView => {
	const view: AuditView = { ...DEFAULT_VIEW };

	view.q = one(query.q).slice(0, 200);

	const range = one(query.range) as AuditRange;
	if (RANGES.includes(range)) {
		view.range = range;
	}

	if (view.range === 'custom') {
		view.from = isoOf(one(query.from));
		view.to = isoOf(one(query.to));
	}

	const user = one(query.user);
	view.user = USER.test(user) ? user : '';

	view.entity = one(query.entity).slice(0, 100);

	const method = one(query.method);
	view.method = METHOD.test(method) ? method : '';

	const notMethod = one(query.notMethod);
	view.notMethod = !view.method && METHOD.test(notMethod) ? notMethod : '';

	const outcome = one(query.outcome);
	view.outcome = outcome === 'success' || outcome === 'failure' ? outcome : '';

	const status = one(query.status);
	view.status = STATUS.test(status) ? status : '';

	const sort = one(query.sort) as AuditSort;
	if (SORTS.includes(sort)) {
		view.sort = sort;
	}

	const order = one(query.order);
	view.descending = order ? order !== 'asc' : view.sort === 'date';

	const page = Number(one(query.page));
	view.page = Number.isInteger(page) && page >= 1 ? page : 1;

	const rows = Number(one(query.rows));
	view.rows = ROWS_PER_PAGE.includes(rows) ? rows : DEFAULT_ROWS;

	const event = one(query.event);
	view.event = /^[0-9a-f]{24}$/i.test(event) ? event : '';

	return view;
};

/**
 * The URL of a view: only what differs from the defaults.
 */
export const queryOf = (view: AuditView): LocationQueryRaw => {
	const query: Record<string, string> = {};
	const set = (key: string, value: string, fallback = '') => {
		if (value !== fallback) {
			query[key] = value;
		}
	};

	set('q', view.q.trim());
	set('range', view.range, DEFAULT_RANGE);

	if (view.range === 'custom') {
		set('from', view.from);
		set('to', view.to);
	}

	set('user', view.user);
	set('entity', view.entity);
	set('method', view.method);
	set('notMethod', view.notMethod);
	set('outcome', view.outcome);
	set('status', view.status);
	set('sort', view.sort, 'date');
	set(
		'order',
		view.descending ? 'desc' : 'asc',
		view.sort === 'date' ? 'desc' : 'asc',
	);
	set('page', `${view.page}`, '1');
	set('rows', `${view.rows}`, `${DEFAULT_ROWS}`);
	set('event', view.event);

	return query;
};

/** Whether filters other than the time range are set */
export const hasFilters = (view: AuditFilters) =>
	!!(
		view.q.trim() ||
		view.user ||
		view.entity ||
		view.method ||
		view.notMethod ||
		view.outcome ||
		view.status
	);

/**
 * What a custom range lacks, or null when it is complete and valid.
 */
export const customRangeProblem = (view: AuditFilters): string | null => {
	if (view.range !== 'custom') {
		return null;
	}

	if (!view.from && !view.to) {
		return 'Choose a start, an end, or both.';
	}

	if (view.from && view.to && view.from > view.to) {
		return 'The start must be before the end.';
	}

	return null;
};

/**
 * The parameters of GET /audits/events for a view, at a time.
 */
export const requestOf = (view: AuditView, now = Date.now()) => {
	const params = new URLSearchParams();
	const add = (key: string, value: string) => {
		if (value) {
			params.set(key, value);
		}
	};

	add('q', view.q.trim());

	const span = RANGE_MS[view.range];

	if (span) {
		add('from', new Date(now - span).toISOString());
	} else if (view.range === 'custom') {
		add('from', view.from);
		add('to', view.to);
	}

	add('user', view.user);
	add('entity', view.entity);
	add('method', view.method);
	add('notMethod', view.notMethod);
	add('outcome', view.outcome);
	add('statusCode', view.status);
	add('sort', view.sort);
	add('order', view.descending ? 'desc' : 'asc');
	add('skip', `${(view.page - 1) * view.rows}`);
	add('limit', `${view.rows}`);

	return params;
};

//====================================================
// Quick filters: presets of the method and the outcome
//====================================================

export type QuickFilter = 'all' | 'excludeGet' | 'failed';

export const QUICK_FILTERS: Array<{ value: QuickFilter; label: string }> = [
	{ value: 'all', label: 'All requests' },
	{ value: 'excludeGet', label: 'Exclude GET' },
	{ value: 'failed', label: 'Failed requests' },
];

/**
 * The quick filter the method and outcome amount to, or none when they were
 * set otherwise.
 */
export const quickFilterOf = (view: AuditFilters): QuickFilter | '' => {
	if (!view.method && !view.notMethod && !view.outcome) {
		return 'all';
	}

	if (!view.method && view.notMethod === 'GET' && !view.outcome) {
		return 'excludeGet';
	}

	if (!view.method && !view.notMethod && view.outcome === 'failure') {
		return 'failed';
	}

	return '';
};

/** The method and outcome of a quick filter */
export const withQuickFilter = <T extends AuditFilters>(
	view: T,
	quick: QuickFilter,
): T => ({
	...view,
	method: '',
	notMethod: quick === 'excludeGet' ? 'GET' : '',
	outcome: quick === 'failed' ? 'failure' : '',
});

//====================================================
// Presentation
//====================================================

const ENTITIES: Record<string, string> = {
	accessTokens: 'Access tokens',
	baseConfigurations: 'Base configurations',
	configurationModels: 'Configuration models',
	configurations: 'Configurations',
	connections: 'Connections',
	constantVariables: 'Constant variables',
	executions: 'Deliveries',
	groups: 'Groups',
	hooks: 'Hooks',
	members: 'Users',
	pathPreferences: 'Pinned and recent paths',
	promotions: 'Promotions',
	restConfigurations: 'Endpoints and templates',
	Roles: 'Roles',
	roles: 'Roles',
	sso: 'Single sign-on',
	v1: 'Configuration API (v1)',
};

/** A readable name of an entity; unknown ones keep the recorded name */
export const entityText = (entity: string) =>
	ENTITIES[entity] ?? (entity || 'No entity');

const REASONS: Record<number, string> = {
	200: 'OK',
	201: 'Created',
	202: 'Accepted',
	204: 'No content',
	301: 'Moved permanently',
	302: 'Found',
	304: 'Not modified',
	400: 'Bad request',
	401: 'Unauthorized',
	403: 'Forbidden',
	404: 'Not found',
	405: 'Method not allowed',
	409: 'Conflict',
	413: 'Payload too large',
	415: 'Unsupported media type',
	422: 'Unprocessable content',
	429: 'Too many requests',
	500: 'Server error',
	501: 'Not implemented',
	502: 'Bad gateway',
	503: 'Service unavailable',
	504: 'Gateway timeout',
};

export const UNKNOWN_CODE = 'Unknown status code';

/** A code with its reason, such as 403 Forbidden */
export const codeText = (code: number | null) =>
	code === null ? UNKNOWN_CODE : `${code} ${REASONS[code] ?? 'HTTP status'}`;

export interface OutcomeView {
	/** What the icon and color say */
	tone: 'success' | 'failure' | 'mismatch' | 'other';
	/** The main text */
	text: string;
	/** What else was recorded, when the two differ or something is unknown */
	detail: string;
}

/**
 * The recorded outcome with its HTTP code. When the two disagree, both are
 * said; neither is inferred from the other.
 */
export const outcomeOf = (
	event: Pick<AuditEventSummary, 'status' | 'statusCode'>,
): OutcomeView => {
	const code = event.statusCode;
	const failingCode = code !== null && code >= 400;

	if (event.status === 'SUCCESS') {
		if (failingCode) {
			return {
				tone: 'mismatch',
				text: 'Recorded as successful',
				detail: `HTTP ${codeText(code)}`,
			};
		}

		return code === null
			? { tone: 'success', text: 'Success', detail: UNKNOWN_CODE }
			: { tone: 'success', text: `${code} Success`, detail: '' };
	}

	if (event.status === 'ERROR') {
		if (code !== null && !failingCode) {
			return {
				tone: 'mismatch',
				text: 'Recorded as failed',
				detail: `HTTP ${codeText(code)}`,
			};
		}

		return code === null
			? { tone: 'failure', text: 'Failed', detail: UNKNOWN_CODE }
			: { tone: 'failure', text: codeText(code), detail: '' };
	}

	return {
		tone: 'other',
		text: event.status || 'No recorded status',
		detail: codeText(code),
	};
};

export interface UserView {
	text: string;
	detail: string;
	/** The text is a name, not a description */
	isName: boolean;
}

/** How a recorded user is shown */
export const userOf = (user: AuditUser): UserView => {
	switch (user.kind) {
		case 'anonymous':
			return { text: 'No user', detail: 'Anonymous request', isName: false };
		case 'unknown':
			return { text: 'Unknown user', detail: '', isName: false };
		case 'deletedUser':
			return user.username
				? { text: user.username, detail: 'Deleted user', isName: true }
				: {
						text: 'Deleted user',
						detail: `ID ${user.id}`,
						isName: false,
					};
		case 'user':
			return {
				text: user.username ?? user.id,
				// Older records name the user as they are called now
				detail: user.usernameSource === 'current' ? 'Current name' : '',
				isName: true,
			};
	}
};

/** An option of the user filter */
export const userOptionOf = (user: AuditUser) => {
	if (user.kind === 'anonymous') {
		return { value: 'none', label: 'No user (anonymous requests)' };
	}

	if (user.kind === 'unknown') {
		return null;
	}

	const view = userOf(user);

	return {
		value: user.id,
		label:
			user.kind === 'deletedUser'
				? user.username
					? `${user.username} (deleted)`
					: `Deleted user ${user.id}`
				: view.text,
	};
};

/** The browser's time zone, which times are shown in */
export const timeZone = () =>
	Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const timeFormat = new Intl.DateTimeFormat(undefined, {
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
	fractionalSecondDigits: 3,
	hourCycle: 'h23',
});

const dateFormat = new Intl.DateTimeFormat(undefined, {
	day: 'numeric',
	month: 'short',
	year: 'numeric',
});

/** The time, with milliseconds, and the date, in the browser's time zone */
export const timeOf = (iso: string | null) => {
	const date = iso ? new Date(iso) : null;

	if (!date || isNaN(date.getTime())) {
		return { time: 'No time recorded', date: '' };
	}

	return { time: timeFormat.format(date), date: dateFormat.format(date) };
};

/** A UTC time as a value of a datetime-local field, in the browser's zone */
export const localInputOf = (iso: string) => {
	if (!iso) {
		return '';
	}

	const date = new Date(iso);
	const pad = (value: number) => `${value}`.padStart(2, '0');

	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/**
 * A value of a datetime-local field, a time in the browser's zone, in UTC.
 * Times that do not exist in that zone, skipped when the clocks go forward,
 * move forward as the browser does.
 */
export const isoOfLocalInput = (value: string) => {
	if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) {
		return '';
	}

	const date = new Date(value);

	return isNaN(date.getTime()) ? '' : date.toISOString();
};

/** The number of events, as a phrase */
export const eventsText = (count: number) =>
	`${count.toLocaleString()} ${count === 1 ? 'event' : 'events'}`;

//====================================================
// One event, with what the request contained
//====================================================

/** A request part or error, as the API returns it, without credentials */
export type AuditPayload =
	| { state: 'notRecorded' }
	| { state: 'empty' }
	| {
			state: 'withheld';
			/**
			 * historical: an error saved as free text; omitted: the message of the
			 * error was not recorded, nothing else was
			 */
			reason: 'unparseable' | 'unsupported' | 'historical' | 'omitted';
	  }
	| {
			state: 'recorded';
			format: 'json' | 'text';
			text: string;
			/** true or false when known; null when the record does not say */
			redactedBeforeSaving: boolean | null;
			redactedOnReading: boolean;
	  };

export interface AuditEventDetail extends AuditEventSummary {
	query: AuditPayload;
	body: AuditPayload;
	error: AuditPayload;
	redactionRecorded: boolean;
	urlRedacted: boolean;
}

export type AuditPart = 'query' | 'body' | 'error';

/** The time with milliseconds and its date, in one line */
export const fullTimeOf = (iso: string | null) => {
	const { time, date } = timeOf(iso);

	return date ? `${date}, ${time}` : time;
};

/** The zone and its offset from UTC at that time, such as UTC+01:00 */
export const zoneAt = (iso: string | null, zone = timeZone()) => {
	const date = iso ? new Date(iso) : new Date();

	if (isNaN(date.getTime())) {
		return zone;
	}

	const offset =
		new Intl.DateTimeFormat('en-US', {
			timeZone: zone,
			timeZoneName: 'longOffset',
		})
			.formatToParts(date)
			.find((el) => el.type === 'timeZoneName')
			?.value.replace('GMT', 'UTC') ?? '';

	return `${zone} (${offset === 'UTC' ? 'UTC+00:00' : offset})`;
};

export interface JsonToken {
	kind: 'key' | 'string' | 'number' | 'literal' | 'redacted' | 'plain';
	text: string;
}

const REDACTED_TOKEN = '"[REDACTED]"';

/**
 * Formatted JSON cut into tokens to color. Shown as text, never as markup.
 */
export const jsonTokensOf = (text: string): JsonToken[] => {
	const tokens: JsonToken[] = [];
	const pattern =
		/("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b/g;
	let last = 0;

	for (const match of text.matchAll(pattern)) {
		if (match.index > last) {
			tokens.push({ kind: 'plain', text: text.slice(last, match.index) });
		}

		if (match[1] !== undefined) {
			tokens.push({
				kind: match[2]
					? 'key'
					: match[1] === REDACTED_TOKEN
						? 'redacted'
						: 'string',
				text: match[1],
			});

			if (match[2]) {
				tokens.push({ kind: 'plain', text: match[2] });
			}
		} else if (match[3] !== undefined) {
			tokens.push({ kind: 'number', text: match[3] });
		} else {
			tokens.push({ kind: 'literal', text: match[4] ?? '' });
		}

		last = match.index + match[0].length;
	}

	if (last < text.length) {
		tokens.push({ kind: 'plain', text: text.slice(last) });
	}

	return tokens;
};
