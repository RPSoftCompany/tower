import { expect, test } from '@playwright/test';
import {
	findSplitPart,
	joinGuidedName,
	toGuidedName,
} from '../../src/components/configuration/guidedName';
import {
	buildVariableHierarchy,
	getGroupPath,
} from '../../src/components/configuration/variableHierarchy';
import type { VariableGroup } from '../../src/components/configuration/variableHierarchy';

const hierarchyOf = (names: string[], separator?: string) =>
	buildVariableHierarchy(
		names.map((name, i) => ({ id: `${i}`, name })),
		separator,
	);

/** The group at these exact labels. */
const groupAt = (
	hierarchy: ReturnType<typeof hierarchyOf>,
	...labels: string[]
) => {
	let group: VariableGroup<string> | undefined;
	for (const label of labels) {
		group = hierarchy.findGroup(group?.id, label);
		if (!group) {
			throw new Error(`No group ${label}`);
		}
	}
	return group;
};

test('joins the parent, the new groups and the last part', () => {
	const tree = hierarchyOf(['database/host', 'database/primary/port'], '/');
	const root = { parent: undefined, groups: [], label: 'timeout' };
	expect(joinGuidedName(root, '/')).toBe('timeout');
	expect(joinGuidedName(root, undefined)).toBe('timeout');
	expect(joinGuidedName({ ...root, groups: ['cache', 'local'] }, '/')).toBe(
		'cache/local/timeout',
	);
	expect(
		joinGuidedName({ ...root, parent: groupAt(tree, 'database') }, '/'),
	).toBe('database/timeout');
	expect(
		joinGuidedName(
			{
				...root,
				parent: groupAt(tree, 'database', '/primary'),
				groups: ['connection'],
			},
			'/',
		),
	).toBe('database/primary/connection/timeout');
});

test('uses the separator and the parts literally', () => {
	const parts = { parent: undefined, groups: [' a ', 'b$&'], label: ' (c) ' };
	for (const separator of ['.', '::', '.*', '$1', '\\']) {
		const name = joinGuidedName(parts, separator);
		expect(name).toBe(` a ${separator}b$&${separator} (c) `);
		expect(findSplitPart(parts, separator)).toBeUndefined();
		expect(toGuidedName(name, hierarchyOf([], separator))).toEqual(parts);
	}
});

test('finds the part that would become other levels', () => {
	const tree = hierarchyOf(['database/host'], '/');
	const parent = groupAt(tree, 'database');
	expect(
		findSplitPart({ parent, groups: ['primary'], label: 'a/b' }, '/'),
	).toEqual({ index: 1, levels: ['database', '/primary', '/a', '/b'] });
	expect(
		findSplitPart({ parent, groups: ['x/y'], label: 'host' }, '/'),
	).toEqual({ index: 0, levels: ['database', '/x', '/y', '/host'] });
	// Only together with what follows
	expect(
		findSplitPart({ parent: undefined, groups: ['a-'], label: 'b' }, '--'),
	).toEqual({ index: 0, levels: ['a', '---b'] });
	// Separators at the start stay in the first label
	expect(
		findSplitPart({ parent: undefined, groups: [], label: '/etc' }, '/'),
	).toBeUndefined();
	// Without a separator nothing is split
	expect(
		findSplitPart({ parent: undefined, groups: [], label: 'a/b' }, undefined),
	).toBeUndefined();
});

test('puts a full name in its deepest existing group', () => {
	const tree = hierarchyOf(
		['database/primary/host', 'application/primary/host'],
		'/',
	);
	const guided = toGuidedName('database/primary/connection/timeout', tree);
	expect(guided).toEqual({
		parent: groupAt(tree, 'database', '/primary'),
		groups: ['connection'],
		label: 'timeout',
	});
	// Not the group with the same label elsewhere
	expect(guided?.parent && getGroupPath(guided.parent)).toBe(
		'database/primary',
	);
	expect(toGuidedName('primary/host', tree)).toEqual({
		parent: undefined,
		groups: ['primary'],
		label: 'host',
	});
	// A variable named as a group stays beside it
	expect(toGuidedName('database/primary', tree)).toEqual({
		parent: groupAt(tree, 'database'),
		groups: [],
		label: 'primary',
	});
});

test('leaves names with an unnamed new group as full names', () => {
	const tree = hierarchyOf(['a/b'], '/');
	expect(toGuidedName('a//b', tree)).toBeUndefined();
	expect(toGuidedName('x/ /b', tree)).toEqual({
		parent: undefined,
		groups: ['x', ' '],
		label: 'b',
	});
	// Unless the group is there already
	const withEmpty = hierarchyOf(['a//b'], '/');
	expect(toGuidedName('a//c', withEmpty)).toEqual({
		parent: groupAt(withEmpty, 'a', '/'),
		groups: [],
		label: 'c',
	});
});

test('gives back the same name after both ways', () => {
	const existing = ['a/b/c', 'a//b', '//root/x', 'a::b::c', 'x---y', ' /  / '];
	const pieces = ['a', 'b', '', ' ', '/', '::', '--', '-', '.', '😀'];
	const names = pieces.flatMap((first) =>
		pieces.flatMap((second) =>
			pieces.flatMap((third) =>
				pieces.map((fourth) => first + second + third + fourth),
			),
		),
	);
	const changed: string[] = [];
	let shown = 0;
	for (const separator of ['/', '::', '--', '-', undefined]) {
		const tree = hierarchyOf(existing, separator);
		for (const name of names) {
			const guided = toGuidedName(name, tree);
			if (guided) {
				shown++;
				if (
					joinGuidedName(guided, separator) !== name ||
					findSplitPart(guided, separator)
				) {
					changed.push(`${name} by ${separator}`);
				}
			}
		}
	}
	expect(changed).toEqual([]);
	expect(shown).toBeGreaterThan(names.length * 4);
});
