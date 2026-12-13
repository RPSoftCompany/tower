import { towerAxios } from 'boot/axios';
import {
	ConfigurationVariableType,
	valueConverter,
} from 'components/constantVariables/constantVariable';
import {
	PasswordSource,
	REQUIRED,
	UNREADABLE,
} from 'components/configuration/passwords';

/**
 * Files of variables (docs/import-export-4.0.md). Export is written here,
 * without values of passwords; export with passwords is made by the server
 * from a saved version. Import fills the editor: nothing is saved until the
 * user saves.
 */

export const FORMAT = 'tower/variables/2';
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_VARIABLES = 10000;

export type VariablesKind = 'configuration' | 'constantVariables';

const LIST_OF_3X: Record<VariablesKind, string> = {
	configuration: 'configurationVariables',
	constantVariables: 'constantVariables',
};

const KIND_TEXT: Record<VariablesKind, string> = {
	configuration: 'configuration',
	constantVariables: 'constant variables',
};

const TYPES = Object.values(ConfigurationVariableType) as Array<string>;

/** A variable of the editor, as far as files are concerned */
export interface FileVariable {
	name: string;
	type: ConfigurationVariableType;
	value?: unknown;
	valueKey?: string | undefined;
	forced?: boolean | undefined;
	addIfAbsent?: boolean | undefined;
	source?: PasswordSource | undefined;
	valueState?: string | undefined;
}

/**
 * The variables of the editor, unsaved edits included, as a file without
 * values of passwords
 */
export const exportedFile = (
	kind: VariablesKind,
	models: Record<string, string>,
	version: number | undefined,
	variables: Array<FileVariable>,
) =>
	JSON.stringify({
		format: FORMAT,
		kind,
		exportedAt: new Date().toISOString(),
		source: { models, ...(version && version > 0 ? { version } : {}) },
		passwords: 'omitted',
		variables: variables.map((el) => {
			const out: Record<string, unknown> = { name: el.name, type: el.type };
			if (kind === 'constantVariables') {
				out.forced = !!el.forced;
				out.addIfAbsent = !!el.addIfAbsent;
			}
			if (el.type === ConfigurationVariableType.PASSWORD) {
				out.valueOmitted = true;
				if (el.value === undefined && el.valueState === UNREADABLE) {
					out.valueState = UNREADABLE;
				}
			} else {
				out.value = el.value;
				if (el.valueKey !== undefined) {
					out.valueKey = el.valueKey;
				}
			}
			return out;
		}),
	});

/**
 * A saved version as a file with the values of its passwords, made by the
 * server (the request is recorded in the audit log)
 */
export const exportWithPasswords = async (kind: VariablesKind, id: string) => {
	const response = await towerAxios.post(
		`${kind === 'configuration' ? 'configurations' : 'constantVariables'}/${id}/export`,
		{ passwords: 'included' },
	);
	const omitted = (response.data?.variables ?? []).filter(
		(el: Record<string, unknown>) => el.valueOmitted,
	).length;
	return { data: JSON.stringify(response.data), omitted };
};

export class ImportError extends Error {}

export interface ImportSummary {
	source: string;
	added: Array<string>;
	changed: Array<string>;
	removed: Array<string>;
	passwordsKept: Array<string>;
	passwordsReplaced: Array<string>;
	passwordsRequired: Array<string>;
}

const isScalar = (value: unknown) =>
	['string', 'number', 'boolean'].includes(typeof value);

// A value that fits its type, or a reason why not
const fits = (value: unknown, type: string) => {
	if (value === undefined || value === null) {
		return true;
	}
	switch (type) {
		case ConfigurationVariableType.NUMBER:
			return (
				(typeof value === 'number' && Number.isFinite(value)) ||
				(typeof value === 'string' &&
					value.trim() !== '' &&
					Number.isFinite(Number(value)))
			);
		case ConfigurationVariableType.BOOLEAN:
			return (
				typeof value === 'boolean' || ['true', 'false'].includes(`${value}`)
			);
		case ConfigurationVariableType.LIST:
			return (
				typeof value === 'string' ||
				(Array.isArray(value) && value.every(isScalar))
			);
		default:
			return isScalar(value);
	}
};

const sameValue = (a: unknown, b: unknown) =>
	JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Reads a file for the editor: all or nothing. A password without a value
 * keeps the saved one of that name, or needs a value before saving.
 *
 * @param current The variables of the editor now
 * @param saved The variables of the saved version shown
 * @throws {ImportError} Naming the first problem
 */
export const importedVariables = (
	text: string,
	kind: VariablesKind,
	current: Array<FileVariable>,
	saved: Array<FileVariable>,
) => {
	if (new Blob([text]).size > MAX_FILE_BYTES) {
		throw new ImportError('The file is larger than 5 MiB');
	}

	let data: any;
	try {
		data = JSON.parse(text);
	} catch {
		throw new ImportError('The file is not valid JSON');
	}
	if (data === null || typeof data !== 'object' || Array.isArray(data)) {
		throw new ImportError('The file is not a file of variables');
	}

	let list: unknown;
	let source = 'a file of Tower 3';
	if (data.format !== undefined) {
		if (data.format !== FORMAT) {
			throw new ImportError(`Unknown format ${JSON.stringify(data.format)}`);
		}
		if (data.kind !== kind) {
			throw new ImportError(
				`The file holds ${KIND_TEXT[data.kind as VariablesKind] ?? 'other variables'}, not ${KIND_TEXT[kind]}`,
			);
		}
		list = data.variables;
		const models = Object.entries(data.source?.models ?? {})
			.map(([base, name]) => `${base}: ${name}`)
			.join(', ');
		source = [
			models,
			data.source?.version ? `version #${data.source.version}` : '',
		]
			.filter((el) => el)
			.join(', ');
	} else {
		const other = Object.entries(LIST_OF_3X).find(
			([key, field]) => key !== kind && field in data,
		);
		if (!(LIST_OF_3X[kind] in data) && other) {
			throw new ImportError(
				`The file holds ${KIND_TEXT[other[0] as VariablesKind]}, not ${KIND_TEXT[kind]}`,
			);
		}
		list = data[LIST_OF_3X[kind]];
	}

	if (!Array.isArray(list) || list.length === 0) {
		throw new ImportError('The file has no variables');
	}
	if (list.length > MAX_VARIABLES) {
		throw new ImportError(`The file has more than ${MAX_VARIABLES} variables`);
	}

	const savedPasswords = new Map(
		saved
			.filter(
				(el) => el.type === ConfigurationVariableType.PASSWORD && el.source,
			)
			.map((el) => [el.name, el]),
	);
	const names = new Set<string>();
	const summary: ImportSummary = {
		source,
		added: [],
		changed: [],
		removed: [],
		passwordsKept: [],
		passwordsReplaced: [],
		passwordsRequired: [],
	};

	const variables = list.map((el: any, index: number) => {
		if (el === null || typeof el !== 'object' || Array.isArray(el)) {
			throw new ImportError(`Variable ${index + 1} is not a variable`);
		}
		const name = el.name;
		if (typeof name !== 'string' || name.trim() === '') {
			throw new ImportError(`Variable ${index + 1} has no name`);
		}
		if (names.has(name)) {
			throw new ImportError(`Variable ${name} is in the file twice`);
		}
		names.add(name);
		if (!TYPES.includes(el.type)) {
			throw new ImportError(`Variable ${name} has an unknown type`);
		}
		const type = el.type as ConfigurationVariableType;

		const out: FileVariable = { name, type };
		if (kind === 'constantVariables') {
			out.forced = el.forced === true;
			out.addIfAbsent = el.addIfAbsent === true;
		}

		if (type === ConfigurationVariableType.PASSWORD) {
			if (typeof el.value === 'string' && !el.valueOmitted) {
				out.value = el.value;
				summary.passwordsReplaced.push(name);
			} else if (
				el.value !== undefined &&
				el.value !== null &&
				!el.valueOmitted
			) {
				throw new ImportError(`The value of ${name} is not text`);
			} else {
				const kept = savedPasswords.get(name);
				if (kept) {
					out.source = kept.source;
					out.valueState = kept.valueState;
					summary.passwordsKept.push(name);
				} else {
					out.valueState = REQUIRED;
					summary.passwordsRequired.push(name);
				}
			}
		} else {
			if (!fits(el.value, type)) {
				throw new ImportError(`The value of ${name} is not a valid ${type}`);
			}
			out.value = valueConverter(el.value, type);
			if (typeof el.valueKey === 'string') {
				out.valueKey = el.valueKey;
			}
		}
		return out;
	});

	const before = new Map(current.map((el) => [el.name, el]));
	for (const el of variables) {
		const old = before.get(el.name);
		if (!old) {
			summary.added.push(el.name);
		} else if (
			old.type !== el.type ||
			(el.type === ConfigurationVariableType.PASSWORD
				? el.value !== undefined ||
					old.value !== undefined ||
					old.source?.id !== el.source?.id
				: !sameValue(old.value, el.value) || old.valueKey !== el.valueKey) ||
			(kind === 'constantVariables' &&
				(!!old.forced !== !!el.forced ||
					!!old.addIfAbsent !== !!el.addIfAbsent))
		) {
			summary.changed.push(el.name);
		}
	}
	summary.removed = current
		.map((el) => el.name)
		.filter((name) => !names.has(name));

	return { variables, summary };
};
