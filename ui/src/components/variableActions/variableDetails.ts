import {
	ConfigurationVariableType,
	typeOptions,
	valueAsString,
} from 'components/constantVariables/constantVariable';
import { ConfigurationModelRuleConditionType } from 'components/configurationModel/configurationModel';
import type { ConfigurationModelRule } from 'components/configurationModel/configurationModel';
import { parseVariableName } from 'components/configuration/parseVariableName';
import {
	keepsSaved,
	REQUIRED,
	UNREADABLE,
} from 'components/configuration/passwords';
import type { PasswordFields } from 'components/configuration/passwords';

const { PASSWORD, LIST, AWS } = ConfigurationVariableType;

type Value = string | number | Array<string> | boolean | null | undefined;

interface SavedVariable extends PasswordFields {
	name: string;
	type: ConfigurationVariableType;
	value: Value;
	valueKey?: string | undefined;
	forced?: boolean | undefined;
	addIfAbsent?: boolean | undefined;
}

/** A row of Configuration or Constants, as its page holds it. */
export interface DescribedRow extends SavedVariable {
	deleted?: boolean | undefined;
	error?: string | undefined;
	constantVariable?: boolean | undefined;
	sourceBase?: string | undefined;
	sourceModel?: string | undefined;
}

/** What the dialog shows. A password is only said to be there or not. */
export interface VariableDetails {
	name: string;
	type: string;
	states: string[];
	/** '' at the root; undefined while the names are not grouped */
	group: string | undefined;
	value:
		| { kind: 'text'; text: string }
		| { kind: 'list'; items: string[] }
		| { kind: 'password'; state: string };
	/** Of a secret with one */
	key: string | undefined;
	/** The constant a variable of a configuration comes from */
	constant: string | undefined;
	/** The switches of a constant */
	flags: Array<{ label: string; on: boolean }>;
	error: string | undefined;
	rules: Array<{ text: string; value: string }>;
}

/** Whether a rule of the configuration model is about a variable. */
export const ruleApplies = (
	rule: ConfigurationModelRule,
	variable: { name: string; type: string },
) =>
	rule.targetRegEx
		? new RegExp(rule.targetValue).test(variable[rule.targetType])
		: variable[rule.targetType] === rule.targetValue;

/** Never the value itself. */
function passwordState(row: DescribedRow): string {
	if (row.value !== undefined) {
		return row.value === ''
			? 'Empty, not saved yet'
			: 'A new value, not saved yet';
	}
	if (!row.revealSource && row.valueState === UNREADABLE) {
		return 'Saved, but it cannot be decrypted';
	}
	if (row.revealSource || row.source) {
		return 'Saved';
	}
	return row.valueState === REQUIRED ? 'Missing: the file had none' : 'Empty';
}

/** Whether a variable differs from its saved one, as the rows mark it. */
function isChanged(row: DescribedRow, saved: SavedVariable, flags: boolean) {
	if (
		row.type !== saved.type ||
		(row.type === AWS && (row.valueKey ?? '') !== (saved.valueKey ?? '')) ||
		(flags &&
			(row.forced !== saved.forced || row.addIfAbsent !== saved.addIfAbsent))
	) {
		return true;
	}
	return row.type === PASSWORD && saved.value === undefined && saved.source
		? !keepsSaved(row, saved)
		: valueAsString(row.value) !== valueAsString(saved.value);
}

function statesOf(
	row: DescribedRow,
	saved: SavedVariable | undefined,
	flags: boolean,
): string[] {
	if (row.deleted) {
		return ['Removed, will be deleted when you save'];
	}
	if (row.constantVariable) {
		return [
			row.forced
				? 'Forced by a constant: it can only be changed there'
				: 'Added by a constant',
		];
	}
	if (!saved) {
		return ['New, not saved yet'];
	}
	return [isChanged(row, saved, flags) ? 'Changed, not saved yet' : 'Saved'];
}

/** The details of a row, from what its page already holds. */
export function describeVariable(
	row: DescribedRow,
	context: {
		/** The same variable in the latest saved version */
		saved: SavedVariable | undefined;
		/** What the names are split with */
		separator: string | undefined;
		/** Constants: with their two switches */
		flags?: boolean;
		/** Of the configuration model */
		rules?: readonly ConfigurationModelRule[];
	},
): VariableDetails {
	const { saved, separator, flags = false, rules = [] } = context;
	const forced = !!row.constantVariable && !!row.forced;

	return {
		name: row.name,
		type: typeOptions.find((el) => el.value === row.type)?.label ?? row.type,
		states: statesOf(row, saved, flags),
		group:
			separator === undefined
				? undefined
				: parseVariableName(row.name, separator).slice(0, -1).join(''),
		value:
			row.type === PASSWORD
				? { kind: 'password', state: passwordState(row) }
				: row.type === LIST && Array.isArray(row.value)
					? { kind: 'list', items: row.value.map(String) }
					: { kind: 'text', text: valueAsString(row.value) },
		key: row.type === AWS && row.valueKey ? row.valueKey : undefined,
		constant: row.constantVariable
			? [row.sourceBase, row.sourceModel].filter((el) => !!el).join(' ') ||
				undefined
			: undefined,
		flags: flags
			? [
					{ label: 'Forced', on: !!row.forced },
					{ label: 'Add if missing', on: !!row.addIfAbsent },
				]
			: [],
		error: row.deleted ? undefined : row.error,
		// A forced constant is not checked here
		rules: forced
			? []
			: rules
					.filter((rule) => ruleApplies(rule, row))
					.map((rule) => ({
						text: `${
							rule.conditionType === ConfigurationModelRuleConditionType.TYPE
								? 'Type'
								: 'Value'
						} ${rule.conditionRegEx ? 'matches' : 'is'}`,
						value: rule.conditionValue,
					})),
	};
}
