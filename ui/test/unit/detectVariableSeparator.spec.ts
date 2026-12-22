import { expect, test } from '@playwright/test';
import { detectVariableSeparator } from '../../src/components/configuration/detectVariableSeparator';
import { buildVariableHierarchy } from '../../src/components/configuration/variableHierarchy';

const application = [
	'///Application.name//database//host',
	'///Application.name//database//port',
	'///Application.name//logging//level',
];

const detected: Array<
	[description: string, names: string[], separator: string]
> = [
	['slashes', ['database/host', 'database/port'], '/'],
	['dots', ['database.host', 'database.port'], '.'],
	['colons', ['database::host', 'database::port'], '::'],
	['underscores', ['database__host', 'database__port'], '__'],
	['hyphens', ['database-host', 'database-port'], '-'],
	['the complete internal run in the Application example', application, '//'],
	['a complete run amid mixed lengths', ['A//x', 'A//y', 'B/x'], '//'],
	['a run containing different punctuation', ['A::/host', 'A::/port'], '::/'],
	['Unicode punctuation', ['資料。主機', '資料。埠'], '。'],
	['Unicode symbols', ['資料🧩🧩主機', '資料🧩🧩埠'], '🧩🧩'],
	[
		'internal evidence in names with trailing runs',
		['A::x-----', 'A::y-----'],
		'::',
	],
	[
		'exact prefixes even when suffixes only differ in case',
		['A/port', 'A/Port'],
		'/',
	],
	[
		'a stronger candidate over two tied weaker ones',
		['a/x', 'a/y', 'b.x', 'b.y', 'c::x', 'c::y', 'c::z'],
		'::',
	],
];

for (const [description, names, separator] of detected) {
	test(`detects ${description}`, () => {
		expect(detectVariableSeparator(names)).toBe(separator);
	});
}

const rejected: Array<[description: string, names: string[]]> = [
	['empty input', []],
	['one variable', ['app::db::host']],
	['plain names', ['host', 'port', 'timeout']],
	['only duplicate names', ['app::host', 'app::host']],
	['only leading and trailing runs', ['///alpha---', '///beta---', '////']],
	['different prefixes', ['one::host::name', 'two::port::name']],
	['prefixes differing only in case', ['App/host', 'app/port']],
	['canonically equivalent Unicode prefixes', ['é/host', 'e\u0301/port']],
	[
		'different run lengths with no shared complete run',
		['db/host', 'db//port'],
	],
	[
		'equally supported conventions',
		['database/host', 'database/port', 'service::host', 'service::port'],
	],
	[
		'tied split positions across the same names',
		['app/root//a', 'app/root//b'],
	],
];

for (const [description, names] of rejected) {
	test(`declines to guess for ${description}`, () => {
		expect(detectVariableSeparator(names)).toBeUndefined();
	});
}

test('repeated names cannot outweigh a tie or supply a second suffix', () => {
	expect(
		detectVariableSeparator(['app/host', 'app/host', 'api/port']),
	).toBeUndefined();
	expect(
		detectVariableSeparator([
			'app/host',
			'app/host',
			'app/port',
			'api:port',
			'api:host',
		]),
	).toBeUndefined();
});

test('counts distinct supporting names before counting shared prefixes', () => {
	expect(
		detectVariableSeparator([
			'A/B/C/D/E/x',
			'A/B/C/D/E/y',
			'app::host',
			'app::port',
			'app::timeout',
		]),
	).toBe('::');
});

test('favors shared splits over even widespread punctuation with unrelated prefixes', () => {
	const unrelated = Array.from(
		{ length: 60 },
		(_, i) => `host${i}.config.value.environment.tag`,
	);
	expect(
		detectVariableSeparator([...unrelated, 'db/host.name', 'db/port.name']),
	).toBe('/');
});

test('does not count the same name more than once toward candidate coverage', () => {
	const shared = ['A/X/Y/a', 'A/X/Y/b', 'db::x', 'db::y', 'db::z'];
	expect(detectVariableSeparator([...shared, ...shared.slice(0, 2)])).toBe(
		'::',
	);
});

test('produces the same result for shuffled, readonly and iterable input', () => {
	const ordered = Object.freeze([...application]);
	const shuffled = [ordered[2]!, ordered[0]!, ordered[1]!];
	expect(detectVariableSeparator(ordered)).toBe('//');
	expect(detectVariableSeparator(shuffled)).toBe('//');
	expect(detectVariableSeparator(new Set(shuffled))).toBe('//');
	expect(ordered).toEqual(application);
	const ambiguous = ['a/x', 'a/y', 'b:x', 'b:y'];
	expect(detectVariableSeparator(ambiguous)).toBeUndefined();
	expect(detectVariableSeparator([...ambiguous].reverse())).toBeUndefined();
});

test('provides a literal separator compatible with the existing hierarchy', () => {
	const separator = detectVariableSeparator(application);
	const hierarchy = buildVariableHierarchy(
		application.map((name, id) => ({ id, name })),
		separator,
	);
	const root = hierarchy.findGroup(undefined, '///Application.name');
	expect(root?.children.map((node) => node.label)).toEqual([
		'//database',
		'//logging',
	]);
});

test('handles long names and long punctuation runs without enumerating substrings', () => {
	const prefix = '資料'.repeat(50_000);
	const separator = '/'.repeat(100_000);
	expect(
		detectVariableSeparator([
			`${prefix}${separator}host`,
			`${prefix}${separator}port`,
		]),
	).toBe(separator);
});

test('handles 20,000 nested separators without reconstructing full prefixes', () => {
	const prefix = 'root' + '/segment'.repeat(20_000);
	expect(detectVariableSeparator([`${prefix}/host`, `${prefix}/port`])).toBe(
		'/',
	);
});

test('detects across 25,000 distinct names', () => {
	const names = Array.from(
		{ length: 25_000 },
		(_, i) => `application::service-${i % 250}::setting${i}`,
	);
	expect(detectVariableSeparator(names)).toBe('::');
	const ambiguous = Array.from(
		{ length: 25_000 },
		(_, i) => `application::service-${i % 250}::setting-${i}`,
	);
	expect(detectVariableSeparator(ambiguous)).toBeUndefined();
});
