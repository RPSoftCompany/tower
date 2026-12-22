import assert from 'node:assert/strict';
import { expect, test } from '@playwright/test';
import {
	buildVariableHierarchy,
	getGroupDescendants,
	getGroupPath,
	getVisibleRows,
	type VariableGroup,
	type VariableHierarchyNode,
} from '../../src/components/configuration/variableHierarchy';

const fromNames = (names: readonly string[], separator?: string) =>
	buildVariableHierarchy(
		names.map((name, id) => ({ id, name })),
		separator,
	);

function asGroup(
	node: VariableHierarchyNode<number> | undefined,
): VariableGroup<number> {
	assert(node?.kind === 'group');
	return node;
}

const shape = (rows: readonly VariableHierarchyNode<number>[]) =>
	rows.map(({ kind, label, depth }) => [kind, label, depth]);

test('handles empty configurations and validates even an unused separator', () => {
	const hierarchy = fromNames([], '/');
	expect(getVisibleRows(hierarchy, new Set())).toEqual([]);
	expect(hierarchy.findGroup(undefined, 'missing')).toBeUndefined();
	expect(() => fromNames([], '')).toThrow(RangeError);
});

test('references a single original row by ID and drops extra row data', () => {
	const input = Object.freeze([
		Object.freeze({ id: 'existing-id', name: 'database', value: 'sample' }),
	]);
	const hierarchy = buildVariableHierarchy(input, '/');
	expect(getVisibleRows(hierarchy, new Set())).toEqual([
		{
			kind: 'variable',
			label: 'database',
			name: 'database',
			id: 'existing-id',
			depth: 0,
			parent: undefined,
		},
	]);
});

test('keeps names flat with no effective separator', () => {
	const names = ['database', 'database/host', '///', ''];
	expect(shape(fromNames(names).roots)).toEqual(
		names.map((name) => ['variable', name, 0]),
	);
});

test('preserves sibling order and separates identically named groups and variables', () => {
	const names = [
		'database',
		'service/port',
		'database/host',
		'other',
		'service/host',
	];
	const hierarchy = fromNames(names, '/');
	const service = asGroup(hierarchy.findGroup(undefined, 'service'));
	const database = asGroup(hierarchy.findGroup(undefined, 'database'));
	expect(
		shape(getVisibleRows(hierarchy, new Set([service.id, database.id]))),
	).toEqual([
		['variable', 'database', 0],
		['group', 'service', 0],
		['variable', '/port', 1],
		['variable', '/host', 1],
		['group', 'database', 0],
		['variable', '/host', 1],
		['variable', 'other', 0],
	]);
	expect(database.id).not.toBe(hierarchy.roots[0]?.id);
	expect(database.children[0]?.parent).toBe(database);
	expect(shape(fromNames(names, '/').roots)).toEqual(shape(hierarchy.roots));
});

test('uses exact map keys, including case and prototype-like names', () => {
	const hierarchy = fromNames(
		[
			'A/host',
			'a/host',
			'__proto__/host',
			'constructor/host',
			'__proto__',
			'constructor',
		],
		'/',
	);
	const names = ['A', 'a', '__proto__', 'constructor'];
	const groups = names.map((name) =>
		asGroup(hierarchy.findGroup(undefined, name)),
	);
	expect(new Set(groups.map((group) => group.id)).size).toBe(4);
	expect(groups.map((group) => getGroupPath(group))).toEqual(names);
	expect(shape(hierarchy.roots.slice(-2))).toEqual([
		['variable', '__proto__', 0],
		['variable', 'constructor', 0],
	]);
});

test('reconstructs exact original names and prefixes from literal labels', () => {
	const names = [
		'///Application.name//database//host',
		'A////B//',
		'A///B',
		'////',
		' café//e\u0301//資料🧩.[] ',
		'A//',
	];
	const hierarchy = fromNames(names, '//');
	const application = asGroup(
		hierarchy.findGroup(undefined, '///Application.name'),
	);
	const database = asGroup(hierarchy.findGroup(application.id, '//database'));
	const a = asGroup(hierarchy.findGroup(undefined, 'A'));
	const empty = asGroup(hierarchy.findGroup(a.id, '//'));
	const b = asGroup(hierarchy.findGroup(empty.id, '//B'));
	expect(getGroupPath(database)).toBe('///Application.name//database');
	expect(getGroupPath(empty)).toBe('A//');
	expect(getGroupPath(b)).toBe('A////B');
	expect(shape(getGroupDescendants(a))).toEqual([
		['group', '//', 1],
		['group', '//B', 2],
		['variable', '//', 3],
		['variable', '///B', 1],
		['variable', '//', 1],
	]);
	for (const root of hierarchy.roots) {
		const nodes = root.kind === 'group' ? getGroupDescendants(root) : [root];
		for (const node of nodes) {
			if (node.kind === 'variable') {
				const prefix = node.parent ? getGroupPath(node.parent) : '';
				expect(prefix + node.label).toBe(names[node.id]);
				expect(node.name).toBe(names[node.id]);
			}
		}
	}
});

test('allows repeated names with distinct IDs and rejects repeated IDs anywhere', () => {
	const hierarchy = buildVariableHierarchy<number | string>(
		[
			{ id: 1, name: 'A/x' },
			{ id: '1', name: 'A/x' },
		],
		'/',
	);
	const group = hierarchy.findGroup(undefined, 'A');
	assert(group);
	expect(group.children.map((row) => row.id)).toEqual([1, '1']);
	expect(() =>
		buildVariableHierarchy(
			[
				{ id: 1, name: 'A/x' },
				{ id: 1, name: 'B/y' },
			],
			'/',
		),
	).toThrow(TypeError);
});

test('returns only visible rows and honors nested expansion after a parent reopens', () => {
	const hierarchy = fromNames(
		['root', 'A/B/C/leaf', 'A/B/other', 'A/leaf'],
		'/',
	);
	const a = asGroup(hierarchy.findGroup(undefined, 'A'));
	const b = asGroup(hierarchy.findGroup(a.id, '/B'));
	const c = asGroup(hierarchy.findGroup(b.id, '/C'));
	const expanded = new Set([b.id, c.id]);

	expect(getVisibleRows(hierarchy, expanded)).toEqual([hierarchy.roots[0], a]);
	expanded.add(a.id);
	expect(shape(getVisibleRows(hierarchy, expanded))).toEqual([
		['variable', 'root', 0],
		['group', 'A', 0],
		['group', '/B', 1],
		['group', '/C', 2],
		['variable', '/leaf', 3],
		['variable', '/other', 2],
		['variable', '/leaf', 1],
	]);
	expanded.delete(b.id);
	expect(shape(getVisibleRows(hierarchy, expanded))).toEqual([
		['variable', 'root', 0],
		['group', 'A', 0],
		['group', '/B', 1],
		['variable', '/leaf', 1],
	]);
	expect(expanded.has(c.id)).toBe(true);
});

test('does not access children of a collapsed group', () => {
	const hierarchy = fromNames(['A/B/C'], '/');
	const a = asGroup(hierarchy.roots[0]);
	Object.defineProperty(a, 'children', {
		get() {
			throw new Error('Collapsed children were accessed');
		},
	});
	const rows = getVisibleRows(hierarchy, new Set());
	expect(rows.length).toBe(1);
	expect(rows[0] === a).toBe(true);
});

test('preserves expansion for exact paths across edits and reordering', () => {
	const before = fromNames(['A/B/one', 'A/C/two', 'a/B/one'], '/');
	const a = asGroup(before.findGroup(undefined, 'A'));
	const b = asGroup(before.findGroup(a.id, '/B'));
	const lower = asGroup(before.findGroup(undefined, 'a'));
	const updated = [
		{ id: 2, name: 'a/B/one' },
		{ id: 0, name: 'A/B/renamed' },
		{ id: 3, name: 'A/B/added' },
	];
	const after = buildVariableHierarchy(updated, '/', before);

	expect(after.findGroup(undefined, 'A')?.id).toBe(a.id);
	expect(after.findGroup(undefined, 'a')?.id).toBe(lower.id);
	expect(after.findGroup(a.id, '/B')?.id).toBe(b.id);
	expect(after.findGroup(a.id, '/C')).toBeUndefined();
	expect(shape(getVisibleRows(after, new Set([a.id, b.id])))).toEqual([
		['group', 'a', 0],
		['group', 'A', 0],
		['group', '/B', 1],
		['variable', '/renamed', 2],
		['variable', '/added', 2],
	]);
	const restored = buildVariableHierarchy(
		[{ id: 1, name: 'A/C/two' }],
		'/',
		after,
	);
	expect(restored.findGroup(a.id, '/C')?.id).not.toBe(
		before.findGroup(a.id, '/C')?.id,
	);
	expect(
		buildVariableHierarchy(updated, '/', undefined).findGroup(undefined, 'A')
			?.id,
	).not.toBe(a.id);
	const changed = buildVariableHierarchy(
		[{ id: 0, name: 'A::B' }],
		'::',
		before,
	);
	expect(changed.findGroup(undefined, 'A')?.id).not.toBe(a.id);
	expect(before.findGroup(a.id, '/C')).toBeDefined();
});

test('construction and traversal preserve frozen input and hierarchy order', () => {
	const input = Object.freeze([
		Object.freeze({ id: 1, name: 'A/z' }),
		Object.freeze({ id: 2, name: 'A/a' }),
	]);
	const hierarchy = buildVariableHierarchy(input, '/');
	const a = asGroup(hierarchy.roots[0]);
	a.children.forEach((node) => Object.freeze(node));
	Object.freeze(a.children);
	Object.freeze(a);
	Object.freeze(hierarchy.roots);
	Object.freeze(hierarchy);
	expect(getVisibleRows(hierarchy, new Set([a.id])).slice(1)).toEqual(
		a.children,
	);
	expect(getGroupDescendants(a).map((row) => row.label)).toEqual(['/z', '/a']);
	expect(input.map(({ name }) => name)).toEqual(['A/z', 'A/a']);
});

test('handles a large configuration without dropping or reordering rows within a branch', () => {
	const count = 25_000;
	const names = Array.from(
		{ length: count },
		(_, index) => `app/${index % 100}/v${index}`,
	);
	const hierarchy = fromNames(names, '/');
	const app = asGroup(hierarchy.roots[0]);
	expect(shape(getVisibleRows(hierarchy, new Set()))).toEqual([
		['group', 'app', 0],
	]);
	const expanded = new Set([
		app.id,
		...app.children.map((node) => asGroup(node).id),
	]);
	const visible = getVisibleRows(hierarchy, expanded);
	expect(visible.length).toBe(101 + count);
	const ids = visible
		.filter((node) => node.kind === 'variable')
		.map((node) => node.id);
	expect(new Set(ids).size).toBe(count);
	expect(ids.slice(0, 3)).toEqual([0, 100, 200]);
	expect(ids.at(-1)).toBe(count - 1);
});

test('builds, traverses and retrieves a path through 20,000 group levels', () => {
	const levels = 20_000;
	const prefix = 'A' + '/x'.repeat(levels - 1);
	const hierarchy = fromNames([prefix + '/leaf'], '/');
	const root = asGroup(hierarchy.roots[0]);
	expect(getVisibleRows(hierarchy, new Set()).length).toBe(1);
	const descendants = getGroupDescendants(root);
	expect(descendants.length).toBe(levels);
	const deepest = asGroup(descendants[levels - 2]);
	expect(deepest.depth).toBe(levels - 1);
	expect(getGroupPath(deepest)).toBe(prefix);
	const expanded = new Set([root.id]);
	for (const node of descendants) {
		if (node.kind === 'group') expanded.add(node.id);
	}
	const visible = getVisibleRows(hierarchy, expanded);
	expect(visible.length).toBe(levels + 1);
	const leaf = visible[levels];
	assert(leaf?.kind === 'variable');
	expect(leaf.depth).toBe(levels);
	expect(leaf.name).toBe(prefix + '/leaf');
	expect(leaf.parent === deepest).toBe(true);
});
