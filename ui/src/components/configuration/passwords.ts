import { AxiosResponse } from 'axios';

/**
 * Passwords of configurations and constant variables never come in reads:
 * a password says only that a value is set (valueConfigured), or that it
 * cannot be decrypted (valueState). Its value is revealed one at a time, and
 * a save keeps it by naming where it is saved (source).
 */

export type PasswordKind = 'configurations' | 'constantVariables';

export interface PasswordSource {
	id: string;
	name: string;
	kind: PasswordKind;
}

export interface PasswordFields {
	// Set by the server: a value is saved, or it cannot be decrypted
	valueConfigured?: boolean | undefined;
	valueState?: 'unreadable' | undefined;
	// Where the saved value is. Kept while the value is not replaced
	source?: PasswordSource | undefined;
	// Where the value shown is, when another one overrides it (a forced
	// constant): only revealed, never saved
	revealSource?: PasswordSource | undefined;
}

export const UNREADABLE = 'unreadable';

const isObject = (value: unknown): value is Record<string, any> =>
	value !== null && typeof value === 'object' && !Array.isArray(value);

const isPassword = (value: unknown): value is Record<string, any> =>
	isObject(value) &&
	value.type === 'password' &&
	typeof value.name === 'string';

const mark = (value: unknown, kind: PasswordKind): void => {
	if (Array.isArray(value)) {
		value.forEach((el) => mark(el, kind));
		return;
	}

	if (!isObject(value)) {
		return;
	}

	// A saved record: its passwords are saved there
	if (typeof value._id === 'string' && Array.isArray(value.variables)) {
		for (const variable of value.variables) {
			if (isPassword(variable) && variable.value === undefined) {
				variable.source = { id: value._id, name: variable.name, kind };
			}
		}
	}

	// An inherited constant: saved in the record it comes from
	if (
		isPassword(value) &&
		value.value === undefined &&
		typeof value.sourceId === 'string'
	) {
		value.source = {
			id: value.sourceId,
			name: value.name,
			kind: 'constantVariables',
		};
	}

	Object.values(value).forEach((el) => mark(el, kind));
};

const KINDS: Array<PasswordKind> = ['configurations', 'constantVariables'];

/**
 * Adds the source to every password of a response of configurations or
 * constant variables, so that wherever a version is shown or copied, its
 * passwords can be revealed and kept.
 */
export const markPasswordSources = (response: AxiosResponse) => {
	const path = `${response.config?.url ?? ''}`
		.replace(/^https?:\/\/[^/]+/, '')
		.replace(/^\/+/, '');
	const kind = KINDS.find(
		(el) =>
			path === el || path.startsWith(`${el}/`) || path.startsWith(`${el}?`),
	);

	if (kind) {
		mark(response.data, kind);
	}

	return response;
};

// Fields only the UI and reads carry
const LOCAL_FIELDS = [
	'source',
	'revealSource',
	'valueConfigured',
	'valueState',
] as const;

/**
 * A variable as a save sends it: a password with a new value, or the source
 * of the saved one it keeps.
 */
export const savedVariable = <T extends Record<string, any>>(variable: T) => {
	const saved: Record<string, any> = { ...variable };
	LOCAL_FIELDS.forEach((key) => delete saved[key]);

	if (variable.type !== 'password' || variable.value !== undefined) {
		return saved;
	}

	delete saved.value;
	if (variable.source) {
		saved.source = { id: variable.source.id, name: variable.source.name };
	} else {
		// Not saved as a password before: an empty one
		saved.value = '';
	}

	return saved;
};

/**
 * Whether a password keeps the value saved in a version
 */
export const keepsSaved = (
	variable: Record<string, any> | undefined,
	saved: Record<string, any> | undefined,
) =>
	variable?.value === undefined &&
	!!variable?.source &&
	variable.source.id === saved?.source?.id &&
	variable.source.name === saved?.source?.name;

/**
 * Whether a password cannot be saved as it is: its saved value cannot be
 * decrypted, and no new one was entered
 */
export const needsNewValue = (variable: Record<string, any>) =>
	variable.type === 'password' &&
	variable.value === undefined &&
	variable.valueState === UNREADABLE;
