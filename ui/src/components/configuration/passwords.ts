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
	// Set by the server: a value is saved, or it cannot be decrypted. Set by
	// an import: the file had no value, and none is saved (required)
	valueConfigured?: boolean | undefined;
	valueState?: 'unreadable' | 'required' | undefined;
	// Set by the server: equal for equal values, so that versions can be
	// compared without them (D-12)
	valueTag?: string | undefined;
	// Where the saved value is. Kept while the value is not replaced
	source?: PasswordSource | undefined;
	// Where the value shown is, when another one overrides it (a forced
	// constant): only revealed, never saved
	revealSource?: PasswordSource | undefined;
}

export const UNREADABLE = 'unreadable';
export const REQUIRED = 'required';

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
	'valueTag',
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
 * What a password is compared by between versions: the tag of its saved
 * value, never the value (D-12). A value typed and not saved yet differs
 * from every saved one.
 */
export const passwordCompareKey = (variable: Record<string, any>) => {
	if (variable.value !== undefined && variable.value !== null) {
		return `typed:${variable.value}`;
	}
	if (variable.valueState === UNREADABLE) {
		return UNREADABLE;
	}
	return `${variable.valueTag ?? ''}`;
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
 * decrypted, or an import had none, and no new one was entered
 */
export const needsNewValue = (variable: Record<string, any>) =>
	variable.type === 'password' &&
	variable.value === undefined &&
	(variable.valueState === UNREADABLE || variable.valueState === REQUIRED);

/**
 * Why the variables cannot be saved as they are, or '' when they can
 */
export const passwordsBlockedText = (variables: Array<Record<string, any>>) => {
	const blocked = variables.filter(needsNewValue);
	const unreadable = blocked.filter((el) => el.valueState === UNREADABLE);
	const required = blocked.length - unreadable.length;
	if (unreadable.length > 0) {
		const count = unreadable.length;
		return `${count} ${count === 1 ? 'password cannot' : 'passwords cannot'} be decrypted: replace or remove`;
	}
	if (required > 0) {
		return `${required} ${required === 1 ? 'password needs' : 'passwords need'} a value: enter or remove`;
	}
	return '';
};
