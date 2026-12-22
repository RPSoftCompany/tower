import { expect, test } from '@playwright/test';
import { describeVariable } from '../../src/components/variableActions/variableDetails';
import type { DescribedRow } from '../../src/components/variableActions/variableDetails';
import { ConfigurationVariableType as Type } from '../../src/components/constantVariables/constantVariable';
import {
	ConfigurationModelRuleConditionType as Condition,
	ConfigurationModelRuleTargetType as Target,
} from '../../src/components/configurationModel/configurationModel';

const secret = 'fictional-details-secret-901';
const source = { id: 'a', name: 'p', kind: 'configurations' as const };
const row = (more: Partial<DescribedRow> = {}): DescribedRow => ({
	name: 'database/primary/host',
	type: Type.STRING,
	value: 'one',
	...more,
});
const describe = (
	el: DescribedRow,
	context: Partial<Parameters<typeof describeVariable>[1]> = {},
) => describeVariable(el, { saved: el, separator: '/', ...context });

test('a password is described without its value, whatever its state', () => {
	const password = (more: Partial<DescribedRow>) =>
		row({ type: Type.PASSWORD, value: undefined, ...more });
	for (const [el, state] of [
		[password({ source }), 'Saved'],
		[password({ revealSource: source, valueState: 'unreadable' }), 'Saved'],
		[
			password({ source, valueState: 'unreadable' }),
			'Saved, but it cannot be decrypted',
		],
		[password({ valueState: 'required' }), 'Missing: the file had none'],
		[password({ value: secret, source }), 'A new value, not saved yet'],
		[password({ value: '' }), 'Empty, not saved yet'],
		[password({}), 'Empty'],
	] as const) {
		const details = describe(el);
		expect(details.value).toEqual({ kind: 'password', state });
		expect(JSON.stringify(details)).not.toContain(secret);
	}
});

test('names and groups are exact, also of unusual names', () => {
	for (const [name, separator, group] of [
		['database/primary/host', '/', 'database/primary'],
		['top', '/', ''],
		['top', undefined, undefined],
		[' a ::b', '::', ' a '],
		['/lead', '/', ''],
		['a//b', '/', 'a/'],
		['a/', '/', 'a'],
		['<b>x</b>.y', '.', '<b>x</b>'],
	] as const) {
		const details = describe(row({ name }), { separator });
		expect([name, details.name, details.group]).toEqual([name, name, group]);
	}
});

test('tells what is saved, new, changed, removed or of a constant', () => {
	const state = (
		el: Partial<DescribedRow>,
		saved: DescribedRow | undefined = row(),
		flags = false,
	) => describe(row(el), { saved, flags }).states.join();
	expect(state({})).toBe('Saved');
	expect(describe(row(), { saved: undefined }).states).toEqual([
		'New, not saved yet',
	]);
	expect(state({ value: 'two' })).toMatch(/^Changed/);
	expect(state({ type: Type.TEXT })).toMatch(/^Changed/);
	expect(state({ deleted: true })).toMatch(/^Removed/);
	expect(state({ constantVariable: true, forced: true })).toMatch(/^Forced/);
	expect(state({ constantVariable: true })).toMatch(/^Added/);

	// The switches count for constants
	expect(state({ forced: true }, row({ forced: false }), true)).toMatch(
		/^Changed/,
	);
	// The key of a secret, and a password that keeps its saved value or not
	const aws = row({ type: Type.AWS, valueKey: 'k' });
	expect(state({ ...aws, valueKey: 'other' }, aws)).toMatch(/^Changed/);
	expect(describe(aws).key).toBe('k');
	const password = row({ type: Type.PASSWORD, value: undefined, source });
	expect(state(password, password)).toBe('Saved');
	expect(state({ ...password, value: secret }, password)).toMatch(/^Changed/);
});

test('shows lists, switches, the constant, errors and the rules that apply', () => {
	expect(describe(row({ type: Type.LIST, value: ['a', ''] })).value).toEqual({
		kind: 'list',
		items: ['a', ''],
	});
	expect(describe(row({ type: Type.BOOLEAN, value: false })).value).toEqual({
		kind: 'text',
		text: 'false',
	});
	expect(
		describe(row({ forced: true, addIfAbsent: false }), { flags: true }).flags,
	).toEqual([
		{ label: 'Forced', on: true },
		{ label: 'Add if missing', on: false },
	]);
	expect(describe(row()).flags).toEqual([]);
	expect(
		describe(
			row({
				constantVariable: true,
				sourceBase: 'Environment',
				sourceModel: 'PROD',
			}),
		).constant,
	).toBe('Environment PROD');

	const rule = {
		_id: '1',
		targetValue: 'host$',
		targetType: Target.NAME,
		targetRegEx: true,
		conditionValue: '^db-',
		conditionType: Condition.VALUE,
		conditionRegEx: true,
		error: 'Wrong host',
	};
	const rules = [
		rule,
		{ ...rule, targetValue: 'port$' },
		{
			...rule,
			targetValue: 'string',
			targetType: Target.TYPE,
			targetRegEx: false,
			conditionType: Condition.TYPE,
			conditionRegEx: false,
			conditionValue: 'string',
		},
	];
	const details = describe(row({ error: 'Wrong host' }), { rules });
	expect(details.error).toBe('Wrong host');
	expect(details.rules).toEqual([
		{ text: 'Value matches', value: '^db-' },
		{ text: 'Type is', value: 'string' },
	]);
	// Neither concerns a constant that is forced
	expect(
		describe(row({ constantVariable: true, forced: true }), { rules }).rules,
	).toEqual([]);
});
